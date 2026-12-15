// ============================================================================
// lib/tool-usage.js —— 模型工具的本会话调用计数 (纯内存, 供会话面板分栏展示)
// ----------------------------------------------------------------------------
// v0.14.0: 会话面板(Session panel)的「Workbench ECS」分栏要回答"本插件哪些工具
// 正在用 / 用过"。这里给每个注册的模型工具包一层 execute 包装:
//   exec.agent.session.id -> { counts: {tool: n}, active: {tool: n}, lastTool, lastAt }
// 只统计内存中的当前 Host 进程生命周期(重启/重载后归零); 最多保留 200 个会话。
// 不写 session 日志, 不改变任何工具的参数、返回值或审批语义。
// ============================================================================

// 工具中文短标签(展示用; 以实际注册的 tool name 为准, 未收录时回退为 name 本身)
export const TOOL_LABELS = {
  ecs_find: '跨地域检索',
  ecs_list: '列出实例',
  ecs_exec: '远程命令 / 脚本',
  ecs_log: '按游标读日志',
  ecs_upload: '上传文件 / 目录',
  ecs_download: '下载远端文件',
  ecs_diagnose: '只读体检',
  ecs_deploy: '受控发布 / 编排',
  ecs_runbook: '跑书清单 / 校验',
  ecs_snapshot: '发布快照 / 对比',
  ecs_session: '会话管理',
}

export const MAX_TRACKED_SESSIONS = 200

// 从工具 execute 的第二个参数(exec)里取当前会话 ID; 取不到时返回 ''(不计数)。
export function sessionIdOfExec(exec) {
  const agent = exec !== undefined && exec !== null ? exec.agent : undefined
  const session = agent !== undefined && agent !== null ? agent.session : undefined
  if (session === undefined || session === null) return ''
  if (session.id !== undefined && session.id !== null && String(session.id) !== '') return String(session.id)
  if (session.header !== undefined && session.header !== null &&
      session.header.id !== undefined && session.header.id !== null && String(session.header.id) !== '') {
    return String(session.header.id)
  }
  return ''
}

// 创建用量跟踪器: wrap(def, name) 包装工具, snapshot(sessionId) 读该会话的计数快照。
export function createToolUsage(opts = {}) {
  const maxSessions = Number.isSafeInteger(opts.maxSessions) && opts.maxSessions > 0
    ? opts.maxSessions : MAX_TRACKED_SESSIONS
  const sessions = new Map()

  function recordFor(sessionId) {
    if (sessionId === '') return undefined
    let rec = sessions.get(sessionId)
    if (rec === undefined) {
      if (sessions.size >= maxSessions) {
        const oldest = sessions.keys().next().value
        if (oldest !== undefined) sessions.delete(oldest)
      }
      rec = { counts: {}, active: {}, lastTool: '', lastAt: 0 }
      sessions.set(sessionId, rec)
    }
    return rec
  }

  function begin(exec, toolName) {
    const sessionId = sessionIdOfExec(exec)
    const rec = recordFor(sessionId)
    if (rec === undefined) return null
    const name = String(toolName)
    rec.counts[name] = (rec.counts[name] || 0) + 1
    rec.active[name] = (rec.active[name] || 0) + 1
    rec.lastTool = name
    rec.lastAt = Date.now()
    return { sessionId, name }
  }

  function end(handle) {
    if (handle === null || handle === undefined) return
    const rec = sessions.get(handle.sessionId)
    if (rec === undefined) return
    rec.active[handle.name] = Math.max(0, (rec.active[handle.name] || 0) - 1)
  }

  function wrap(def, toolName) {
    const inner = def !== null && typeof def === 'object' ? def.execute : undefined
    if (typeof inner !== 'function') return def
    const name = String(toolName)
    return Object.assign({}, def, {
      execute: async (args, exec) => {
        const handle = begin(exec, name)
        try {
          return await inner(args, exec)
        } finally {
          end(handle)
        }
      },
    })
  }

  function snapshot(sessionId) {
    const rec = sessionId !== '' ? sessions.get(String(sessionId)) : undefined
    if (rec === undefined) return undefined
    return {
      counts: Object.assign({}, rec.counts),
      active: Object.assign({}, rec.active),
      lastTool: rec.lastTool,
      lastAt: rec.lastAt,
    }
  }

  return { begin, end, wrap, snapshot, size: () => sessions.size, maxSessions }
}
