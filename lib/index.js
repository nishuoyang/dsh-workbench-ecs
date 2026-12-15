// ============================================================================
// dsh-workbench-ecs —— 阿里云 Workbench CLI 包装插件 (DeepSeek Harness / Cordis)
// ----------------------------------------------------------------------------
// 入口: 标准 Cordis 插件形态, 提供两部分能力:
//   A. 模型可见工具 (agent 会话):
//      ecs_list       列出指定地域的 ECS 实例
//      ecs_find       跨地域检索实例(破解"猜地域"): 关键词/过滤 + 地域清单 + 并发查询
//      ecs_exec       在实例上执行远程命令/脚本(守卫/只读护栏/批量/后台/detach)
//      ecs_log        按字节游标续读远端文件(长任务日志)
//      ecs_upload     上传本地文件到实例(OSS 中继, ≤1GB, 可选 sha256 校验)
//      ecs_download   从实例下载文件到本地
//      ecs_diagnose   一键只读体检(主机/负载/内存/磁盘/服务/进程/端口)
//      ecs_deploy     受控发布(上传 + sha256 校验 + 重启 + 健康检查 / steps 编排 / runbook)
//      ecs_runbook    工作区跑书的只读清点与静态校验(list/validate/plan, 不触达实例)
//      ecs_snapshot   发布快照 create/list/diff(回滚点 + 差异核对, 采集恒为只读)
//      ecs_session    会话管理(list/close)
//   B. 设置页同源 RPC (web profile):
//      GET  /dsh-workbench-ecs/health         健康检查
//      POST /dsh-workbench-ecs/rpc            设置页 JSON RPC
//        op: status(20s缓存/force重查) | list | exec(守卫) | deploy |
//            runbook-list | runbook-validate(静态校验) | runbook-plan(预演) |
//            runbook-run(执行) | session-list | session-close
//        v0.14.0 新增 plugin-info: 工具目录 + 指定会话的工具调用/运行中计数
//        (供会话面板 Session panel 的「Workbench ECS」分栏展示)
//
// 前置要求: 本机安装并配置阿里云 Workbench CLI(见 README):
//   Windows: irm https://workbench-cli.oss-cn-hangzhou.aliyuncs.com/install.ps1 | iex
//   Linux/macOS: curl -fsSL https://workbench-cli.oss-cn-hangzhou.aliyuncs.com/install.sh | bash
//   凭据: ~/.workbench/config.json(支持 AK/StsToken/RamRoleArn/CredentialsCmd/CredentialsURI)
// ============================================================================
import { defineTool } from '@deepseek-ai/dsh-tools'
import {
  runWorkbench, PLUGIN_VERSION, omitUndefined, localSha256, remoteSha256, delay, hasLocalTimer,
  resolveWorkspaceRoot, guardLocalPath,
} from './common.js'
import { resolveAnchorsInArgs } from './anchors.js'
import { createSettingsCore } from './settings-api.js'
import { listRunbookNames, loadRunbook, runbookDirOf } from './runbooks.js'
import { ecsListDefinition } from './tools/ecs-list.js'
import { ecsFindDefinition } from './tools/ecs-find.js'
import { ecsExecDefinition } from './tools/ecs-exec.js'
import { ecsLogDefinition } from './tools/ecs-log.js'
import { ecsUploadDefinition } from './tools/ecs-upload.js'
import { ecsDownloadDefinition } from './tools/ecs-download.js'
import { ecsDiagnoseDefinition } from './tools/ecs-diagnose.js'
import { ecsDeployDefinition } from './tools/ecs-deploy.js'
import { ecsRunbookDefinition } from './tools/ecs-runbook.js'
import { ecsSnapshotDefinition } from './tools/ecs-snapshot.js'
import { ecsSessionDefinition } from './tools/ecs-session.js'
import { createToolUsage, TOOL_LABELS } from './tool-usage.js'

// ----------------------------------------------------------------------------
// 同源 RPC 的跨站防护(v0.10.0):
// 这条路由能让调用方在**本机**跑 workbench CLI —— 等价于对用户的云主机执行命令,
// 所以必须挡住两类浏览器侧攻击:
//
//   1. 简单请求 CSRF: text/plain 等"简单请求"不触发 CORS 预检, 于是任何网页都能
//      向 http://127.0.0.1:<port>/dsh-workbench-ecs/rpc POST 一段 JSON 并产生
//      真实副作用(读不到响应并不影响副作用)。→ 强制 application/json:
//      跨站发这个类型必然先预检, 而本服务从不回 CORS 头, 预检一定失败。
//   2. DNS rebinding: 攻击者域名解析到 127.0.0.1 之后, Origin 与 Host 同名,
//      任何"Origin == Host"的比对都会通过 → 唯一可靠判据是 **Host 必须是回环名
//      或 IP 字面量**(域名可以被重绑定, IP 字面量不会)。自定义域名部署可用
//      DSH_WORKBENCH_ECS_TRUSTED_HOSTS 白名单显式放行。
//
// 返回 { ok: true } 或 { ok: false, status, error }。
// ----------------------------------------------------------------------------
const LOOPBACK_HOSTS = ['localhost', '127.0.0.1', '::1']

export function trustedHostsFromEnv(env) {
  const raw = env !== undefined && env !== null && env.DSH_WORKBENCH_ECS_TRUSTED_HOSTS !== undefined
    ? String(env.DSH_WORKBENCH_ECS_TRUSTED_HOSTS) : ''
  return raw.split(',').map((part) => part.trim().toLowerCase()).filter((part) => part.length > 0)
}

// 去掉端口(IPv6 需先脱括号)
function hostOnly(hostHeader) {
  const h = String(hostHeader != null ? hostHeader : '').trim().toLowerCase()
  if (h.length === 0) return ''
  if (h.startsWith('[')) {
    const close = h.indexOf(']')
    return close > 0 ? h.slice(1, close) : h
  }
  const colon = h.lastIndexOf(':')
  return colon > 0 ? h.slice(0, colon) : h
}

// IP 字面量: DNS rebinding 对字面量无效, 因此可以放行(含内网/公网 IP 直连)
function isIpLiteralHost(host) {
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    return host.split('.').every((part) => Number(part) <= 255)
  }
  return host.includes(':') && /^[0-9a-f:.]+$/.test(host)
}

export function checkRpcRequest(req, env) {
  const headers = req !== undefined && req !== null && req.headers !== undefined ? req.headers : {}
  const contentType = String(headers['content-type'] != null ? headers['content-type'] : '').toLowerCase()
  if (!contentType.startsWith('application/json')) {
    return { ok: false, status: 415, error: 'rpc 只接受 Content-Type: application/json(跨站"简单请求"一律拒绝)' }
  }
  const hostHeader = String(headers.host != null ? headers.host : '').trim()
  const host = hostOnly(hostHeader)
  if (host.length === 0) return { ok: false, status: 403, error: '缺少 Host 头, 拒绝处理' }
  const trusted = trustedHostsFromEnv(env)
  const allowed = trusted.includes(hostHeader.toLowerCase()) || trusted.includes(host) ||
    LOOPBACK_HOSTS.includes(host) || isIpLiteralHost(host)
  if (!allowed) {
    return {
      ok: false,
      status: 403,
      error: 'Host ' + host + ' 不在信任范围: 只接受回环地址或 IP 字面量(DNS rebinding 防护); ' +
        '自定义域名部署请设置环境变量 DSH_WORKBENCH_ECS_TRUSTED_HOSTS(逗号分隔, 可写 host 或 host:port)',
    }
  }
  const origin = String(headers.origin != null ? headers.origin : '')
  if (origin.length > 0 && origin !== 'null') {
    let originHost = ''
    try {
      originHost = new URL(origin).host.toLowerCase()
    } catch (err) {
      originHost = ''
    }
    if (originHost.length === 0 || originHost !== hostHeader.toLowerCase()) {
      return { ok: false, status: 403, error: 'Origin(' + origin + ')与 Host(' + hostHeader + ')不一致, 拒绝跨站调用' }
    }
  }
  return { ok: true }
}

export const name = 'dsh-workbench-ecs'

// 注入三项宿主服务:
//   tools       —— agent 会话的工具注册表 (A 部分)
//   webServer   —— web profile 的同源 HTTP 路由注册表 (B 部分)
//   subprocess  —— 本机进程执行服务; 设置页 RPC 与工具共用
// 面向部署: web profile 与 agent 会话均提供这三项服务。
export const inject = ['tools', 'webServer', 'subprocess']

// 工具工厂表: 每次 apply 生成定义并注册(注册随 fiber 自动清理)
const TOOL_FACTORIES = [
  ecsListDefinition,
  ecsFindDefinition,
  ecsExecDefinition,
  ecsLogDefinition,
  ecsUploadDefinition,
  ecsDownloadDefinition,
  ecsDiagnoseDefinition,
  ecsDeployDefinition,
  ecsRunbookDefinition,
  ecsSnapshotDefinition,
  ecsSessionDefinition,
]

// DSH 工具管线对 execute 返回值与各展示投影做 lossless JSON 校验(isJsonValue):
// 任何 undefined 值属性 / NaN / -0 都会使整次调用失败(如 ecs_exec 报
// "value is not lossless JSON")。在注册边界统一剔除 undefined 值属性,
// 保证单个工具遗漏时也不会再次打断整次调用; 可表达内容原样保留。
// 结构: execute / presentCall / presentResult 在顶层, render / presentationMeta 在 output 下。
const OUTPUT_PROJECTOR_KEYS = ['render', 'presentationMeta']
const TOP_PROJECTOR_KEYS = ['presentCall', 'presentResult']
function wrapProjector(fn) {
  return (...fnArgs) => {
    const r = fn(...fnArgs)
    return r === undefined ? r : omitUndefined(r)
  }
}
function toLossless(def) {
  const wrapped = { ...def }
  if (typeof def.execute === 'function') {
    wrapped.execute = async (args, exec) => omitUndefined(await def.execute(args, exec))
  }
  if (def.output !== undefined && typeof def.output === 'object') {
    const out = { ...def.output }
    for (const key of OUTPUT_PROJECTOR_KEYS) {
      if (typeof out[key] === 'function') out[key] = wrapProjector(out[key])
    }
    wrapped.output = out
  }
  for (const key of TOP_PROJECTOR_KEYS) {
    if (typeof def[key] === 'function') wrapped[key] = wrapProjector(def[key])
  }
  return wrapped
}

export function apply(ctx) {
  // 最近一次 Agent 会话的工作区(v0.6.4 / D11): 设置页 RPC 没有会话上下文,
  // 但跑书目录必须与 Agent 看到的一致 —— 于是记住工具调用里解析出的会话工作区,
  // 面板默认跟随它(仍可用 dir 参数显式覆盖)。
  let lastSessionRoot

  // 工具注册边界的统一预处理(v0.7.0):
  //   1. 记录会话工作区(供设置页面板跟随);
  //   2. **实例锚点解析**(A1): instance_id/instance_ids 可写 .dsh/workbench-ecs/instances.json
  //      里的锚点名, 这里换成真实 instance_id 并补齐缺省的 region —— 各工具零改动。
  //   锚点名写错时直接抛错(并列出可用锚点), 比交给 CLI 报"实例不存在"更有用;
  //   没有锚点文件时原样下发, 与旧行为完全一致。
  function withSessionRoot(def) {
    const inner = def !== null && typeof def === 'object' ? def.execute : undefined
    if (typeof inner !== 'function') return def
    return Object.assign({}, def, {
      execute: async (args, exec) => {
        try {
          const root = resolveWorkspaceRoot(ctx, exec)
          if (root !== undefined) lastSessionRoot = root
        } catch (err) {
          /* 解析失败不影响工具本身 */
        }
        const resolved = await resolveAnchorsInArgs(ctx, args, exec)
        return await inner(resolved.args, exec)
      },
    })
  }

  // ---- A. 注册模型可见工具 ----
  // 工具目录 + 会话级用量(v0.14.0): 目录名取自实际注册的 definition, 标签表只负责
  // 展示文案; 每次 execute 经 toolUsage 包装按会话计数(内存, 不落日志)。
  const toolUsage = createToolUsage()
  const toolCatalog = []
  for (const factory of TOOL_FACTORIES) {
    const base = factory(ctx)
    const toolName = String(base.name)
    toolCatalog.push({
      name: toolName,
      label: TOOL_LABELS[toolName] !== undefined ? TOOL_LABELS[toolName] : toolName,
    })
    const tracked = toolUsage.wrap(withSessionRoot(base), toolName)
    ctx.tools.register(defineTool(toLossless(tracked)))
  }

  // ---- B. 设置页同源 RPC 路由 ----
  const webServer = ctx.webServer
  if (webServer === undefined || typeof webServer.register !== 'function') return

  // runCli 适配层: common.runWorkbench 需要 ctx(subprocess/sandboxPolicy);
  // 设置页 RPC 只关心退出码与输出文本(runCli), runbook 编排则要完整的
  // 结果对象(runCliRaw: 含 stdout 截断/spill 信息), 两者同一实现。
  const runCliRaw = async (argv) => await runWorkbench(ctx, argv, undefined)
  const runCli = async (argv) => {
    const r = await runCliRaw(argv)
    return { exitCode: r.exitCode, stdout: r.stdout, stderr: r.stderr }
  }

  // 设置页的跑书目录: 显式 args.dir > 最近会话工作区 > 部署兜底。
  // (会话工作区来源见 common.resolveWorkspaceRoot: exec.agent.session.header.cwd)
  function runbookDirFor(args) {
    const raw = args !== null && typeof args === 'object' && args.dir !== undefined && args.dir !== null
      ? String(args.dir).trim() : ''
    if (raw.length > 0) return raw.replace(/[\\/]+$/, '')
    const root = lastSessionRoot !== undefined ? lastSessionRoot : resolveWorkspaceRoot(ctx, undefined)
    return runbookDirOf({ workspaceRoot: root })
  }

  const core = createSettingsCore(runCli, {
    runbookDirOf: (args) => runbookDirFor(args),
    listRunbooks: async (args) => await listRunbookNames(ctx, { runbookDir: runbookDirFor(args) }),
    loadRunbook: async (name, args) => await loadRunbook(ctx, name, { runbookDir: runbookDirFor(args) }),
    // 面板执行 runbook 时的本机执行适配器(与 ecs_deploy 的 stepAdapter 同形):
    // 差别只在"整段编排的实例锁由 settings 核心持", 因此这里同样用 locked: true
    // 拿远端 sha256, 不再二次取锁(不可重入)。
    // 面板的本机路径闸门(P1-3): 面板没有 agent/callId, 越界路径会 fail closed;
    // 基准工作区与面板的跑书目录同源(lastSessionRoot → 部署兜底)。
    guardLocalPath: async (localPath, label) => {
      const root = lastSessionRoot !== undefined ? lastSessionRoot : resolveWorkspaceRoot(ctx, undefined)
      return await guardLocalPath(ctx, undefined, localPath, { label, workspaceRoot: root })
    },
    makeStepsAdapter: (args) => ({
      run: async (argv) => await runCliRaw(argv),
      cwd: runbookDirFor({}),
      localSha256: async (file) => await localSha256(ctx, file, undefined),
      remoteSha256: async (remotePath, opts = {}) => await remoteSha256(ctx, args.instance_id, remotePath,
        { region: args.region, timeout: opts.timeout, locked: true }),
      sleep: (ms) => delay(ctx, ms),
      hasTimer: hasLocalTimer(ctx),
    }),
  })

  // 插件自述 + 指定会话的工具用量(会话面板分栏用; 纯内存读取, 不启动 CLI)。
  function pluginInfoFor(args) {
    const sessionId = args !== null && typeof args === 'object' && args.session_id !== undefined && args.session_id !== null
      ? String(args.session_id) : ''
    const usage = toolUsage.snapshot(sessionId)
    const tools = toolCatalog.map((tool) => {
      const calls = usage !== undefined && usage.counts[tool.name] !== undefined ? usage.counts[tool.name] : 0
      const running = usage !== undefined && usage.active[tool.name] !== undefined ? usage.active[tool.name] : 0
      return { name: tool.name, label: tool.label, calls, running }
    })
    let totalCalls = 0
    let usedTools = 0
    let runningTools = 0
    for (const tool of tools) {
      totalCalls += tool.calls
      if (tool.calls > 0) usedTools += 1
      runningTools += tool.running
    }
    return {
      ok: true,
      plugin: name,
      version: PLUGIN_VERSION,
      session_id: sessionId,
      tools,
      total_tools: tools.length,
      used_tools: usedTools,
      total_calls: totalCalls,
      running_tools: runningTools,
      last_tool: usage !== undefined ? usage.lastTool : '',
      last_at: usage !== undefined ? usage.lastAt : 0,
    }
  }

  // 请求体上限: 防御面板误发巨型载荷 (正常 RPC 请求仅 KB 级)
  const MAX_BODY = 512 * 1024

  function sendJson(res, code, obj) {
    try {
      res.writeHead(code, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      })
      res.end(JSON.stringify(obj))
    } catch {
      /* 连接已断开 */
    }
  }

  function readBody(req) {
    return new Promise((resolveBody) => {
      const chunks = []
      let size = 0
      req.on('data', (chunk) => {
        size += chunk.length
        if (size > MAX_BODY) {
          req.destroy()
          resolveBody(null)
          return
        }
        chunks.push(chunk)
      })
      req.on('end', () => resolveBody(Buffer.concat(chunks).toString('utf8')))
      req.on('error', () => resolveBody(null))
    })
  }

  ctx.effect(() => webServer.register({
    kind: 'prefix',
    path: '/dsh-workbench-ecs',
    handler: async (req, res) => {
      try {
        const url = new URL(req.url, 'http://localhost')
        const p = url.pathname
        if (p === '/dsh-workbench-ecs/health') {
          return sendJson(res, 200, { ok: true, plugin: 'dsh-workbench-ecs', version: PLUGIN_VERSION })
        }
        if (p !== '/dsh-workbench-ecs/rpc') {
          return sendJson(res, 404, { ok: false, error: '未知路由: ' + p })
        }
        if (req.method !== 'POST') {
          return sendJson(res, 405, { ok: false, error: 'rpc 仅接受 POST' })
        }
        // 跨站防护: 先判来源与类型, 再读请求体(被拒的请求不消耗解析成本)
        const verdict = checkRpcRequest(req, typeof process !== 'undefined' ? process.env : undefined)
        if (verdict.ok !== true) {
          return sendJson(res, verdict.status, { ok: false, error: verdict.error })
        }
        const raw = await readBody(req)
        if (raw === null) return sendJson(res, 400, { ok: false, error: '请求体过大或已断开' })
        let payload
        try {
          payload = JSON.parse(raw)
        } catch (e) {
          return sendJson(res, 400, { ok: false, error: '请求体不是合法 JSON' })
        }
        const op = payload != null ? payload.op : undefined
        const args = payload != null && payload.args !== undefined ? payload.args : {}
        switch (op) {
          case 'status': return sendJson(res, 200, await core.status(args))
          case 'list': return sendJson(res, 200, await core.list(args))
          case 'exec': return sendJson(res, 200, await core.exec(args))
          case 'deploy': return sendJson(res, 200, await core.deploy(args))
          case 'runbook-list': return sendJson(res, 200, await core.runbookList(args))
          case 'runbook-validate': return sendJson(res, 200, await core.runbookValidate(args))
          case 'runbook-plan': return sendJson(res, 200, await core.runbookPlan(args))
          case 'runbook-run': return sendJson(res, 200, await core.runbookRun(args))
          case 'session-list': return sendJson(res, 200, await core.sessionList())
          case 'session-close': return sendJson(res, 200, await core.sessionClose(args))
          case 'plugin-info': return sendJson(res, 200, pluginInfoFor(args))
          default: {
            // 单个操作失败时返回 JSON 错误而非裸 500, 面板可直接展示
            const safe = String(op != null ? op : '(missing)').slice(0, 80)
            return sendJson(res, 400, { ok: false, error: '未知操作: ' + safe })
          }
        }
      } catch (err) {
        return sendJson(res, 500, {
          ok: false,
          error: String((err != null && err.message != null) ? err.message : err),
        })
      }
    },
  }))
}
