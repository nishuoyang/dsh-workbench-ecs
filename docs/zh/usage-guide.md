# 使用指南：左侧栏 Workbench ECS 面板、工作原理、实例锚点、典型用法

> 中文 | [English](../en/usage-guide.md) · 返回 [README](../../README.md)

## 左侧栏 Workbench ECS 面板

v0.13.0 起，入口位于左侧栏「新会话」下方的导航区（与「插件」「自动化任务」同级，`order: 20`）。点击后在主内容区打开整页，不再占用设置弹窗，也不影响当前会话；侧栏折叠后的形态（图标轨道或标题栏入口）、悬停提示与窄窗口抽屉全部沿用宿主行为。

| 区域 | 能力 |
|---|---|
| CLI 状态 | Workbench CLI 可用性 / 版本 / 凭据 Profile / Daemon; **20 秒缓存 + 本地秒显**(面板即时渲染, 后台静默刷新; [刷新] 强制重查) |
| ECS 实例 | 地域/状态筛选 + 名称/ID 搜索 + 状态分布条 + 复选框(批量执行) + **30s 自动刷新** |
| 实例行操作 | [执行] 选中目标 / [诊断] 一键体检(磁盘·内存仪表盘) / [发布] 受控发布向导 / [详情] 属性 + 最近日志 |
| 实例头卡(v0.11.0+) | 名称/ID/状态 + [远程命令 · 一键诊断 · 受控发布 · 实例详情 · 查看日志 · 立即采样] 六个操作; CPU / 内存 / 云盘 / 网络四张指标磁贴与 SVG 曲线; 底部参数条含「最近采样」时间 |
| 监控(v0.11.0+) | 自动采样开关(10/15/30/60 秒)+ 手动「立即采样」; 只读命令采集 CPU / 内存 / 云盘 / 网络 / 负载 / TCP 连接 / Top 进程, 曲线存本机 `localStorage` |
| 远程命令 | 命令历史(datalist)、破坏性命令两次点击确认(Host 端仍二次拦截); 批量执行逐台结果表 |
| 受控发布 | 上传本地文件(OSS 中继 ≤1GB) + 重启/生效命令 + 健康检查, 三阶段进度; 可保存/复用模板; **模式可切换为「Runbook」**(直接跑工作区跑书, 带预演)(v0.6.2+) |
| Runbook(发布跑书) | 扫描 `<工作区>/.dsh/workbench-ecs/runbooks/*.json`, 列出名称/说明/步数/类型/参数占位与**静态校验结论**(坏文件标为无效而不影响其它条目); 逐条 **校验**(只读, 逐条列出 error/warn 与步骤定位)/ **预演**(零副作用) / **执行**; 结果按步骤渲染(含 `skipped` 标记与断言逐条 ✔/✘)(v0.6.2+, 校验 v0.6.3+, **参数契约与重跑建议 v0.8.0+** —— 面板与执行前检查共用同一套实现) |
| Workbench 会话 | 会话列表 / 关闭单会话 / 关闭全部(排障与资源回收) |
| 操作时间线 | 本次会话面板内所有操作留痕 |

面板直连**本机** Workbench CLI(同源路由 `/dsh-workbench-ecs/rpc`, 由 `lib/index.js` 注册), 不经过 Agent/LLM——因此远程命令的破坏性守卫为「拒绝优先」(要审批放行请走 Agent 的 `ecs_exec` 工具)。面板 RPC 与工具侧口径一致: 远端命令超时同样结算为 **`exit_code 124` + `timed_out: true`**(v0.7.0+), 不会把被掐断的命令显示成成功。界面自动适配深/浅色主题。

## 会话面板小窗：Workbench ECS 分栏（v0.14.0+）

会话面板（Session panel）是 DSH 0.3+ 的内置小窗，从对话标题栏的开关打开；内置的「环境」、dsh-context 的「上下文」、子智能体、后台任务都注册在这里（通过 `conversation.session.panel.section` 与 `sessionPanelActivities`）。本插件按同一契约贡献一个 `order: 20` 的 **「Workbench ECS」** 分栏，位置在「上下文」之后、子智能体等活动分栏之前：

| 区块 | 说明 |
|---|---|
| 状态徽标 | CLI 可用性 / 版本 / Daemon / Profile，读取自现有 `status` RPC（20s Host 缓存 + 本地缓存秒显；点「刷新」强制重查 CLI 状态） |
| 工具用量 | `11 工具 · 本次加载调用 N 次`（有运行中工具时追加 `· 运行中 M`）；每行显示工具名、中文短标签、本会话调用次数或「运行中」。运行中 / 已用工具优先排序；默认显示 3 个，可展开全部 11 个并收起 |
| 打开面板 | 「打开完整面板 →」把主内容区切到整屏控制台；浮层模式下同时关闭小窗 |

- 数据来自 `plugin-info` RPC（Host 端 `lib/tool-usage.js` 在工具执行的 `execute` 包装层按 `session.id` 统计调用次数与运行中数量），分栏可见期间每秒轮询一次；该 RPC 纯内存读取，不启动 CLI，也不写 session 日志。
- 统计范围是当前 Host 进程生命周期内的本会话调用（分栏文案为「本次加载调用」）：重启 DSH 或重载本插件后归零；最多保留最近 200 个会话的记录。
- **仅 DSH 0.3+ 提供会话面板 slot**；在 DSH 0.2 上这个分栏自动跳过，左侧栏入口与整页面板不受影响。

## 工作原理

本包是 DSH **静态双半插件**, 以 **bundle 层** 编入 DSH profile 组合。它**两个宿主都能跑** —— 浏览器端(`dsh web`)与桌面应用(`dsh-desktop-host`)在 DSH 0.2 / 0.3 / 0.4 上均可加载(v0.13.0 起最低 DSH 0.2.0-rc.2; v0.15.0 起适配 DSH 0.4): 桌面端服务的仍是同一个 web 面, 客户端半的筛选规则也一样(`dsh.client.platform === "web"`)。

| 半 | 文件 | 职责 |
|---|---|---|
| Host 半(Node) | `lib/index.js` | 通过 `tools` 注册 11 个模型工具; 通过 `webServer` 注册同源路由 `/dsh-workbench-ecs/health` 与 `/dsh-workbench-ecs/rpc`; 面板 RPC 经 `subprocess` 执行本机 CLI(共享 `lib/common.js` / `lib/settings-api.js` / `lib/steps-engine.js`; runbook 机制在 `lib/runbooks.js`, 跨地域检索在 `lib/regions.js`, 实例锚点在 `lib/anchors.js`, 发布快照在 `lib/snapshots.js`(v0.8.0+)); v0.14.0 起 `lib/tool-usage.js` 在工具执行包装层按会话统计调用/运行中数量, 由 `plugin-info` RPC 提供给会话面板分栏 |
| 浏览器半 | `lib/client.js` | 单文件 client bundle(`window.__ModuleLoader__` 工厂形式): 在 `sidebar.panellist` 注册「Workbench ECS」左侧栏入口(图标 + 标签), 在 `main` keyed slot 注册同 id 的整页(v0.13.0+), 并在 `conversation.session.panel.section` 注册同 id 的会话面板分栏(v0.14.0+, DSH 0.3+); 经同源 RPC 路由与 Host 通信, 通过注入的 `layout` 服务切换到整页面板 |
| 组合层 | `cordis.patch.yml` | `dsh.bundle` patch: 把插件行插入 profile 组合 —— 任一宿主启动该 profile 即生效, 由 `dsh plugin --profile <web\|desktop> add` 自动装载 |
| 兼容性守卫 | `test/compat.mjs` | 断言 `engines.dsh`(DSH 0.2.1-alpha.3+ 优先读取)与 `peerDependencies` 区间覆盖**每一个**已实测的运行时(0.2.x + 0.3.0-rc.1/rc.2 + 0.4.0-rc.1; v0.13.0 起最低 0.2.0-rc.2, 因为侧栏全局面板接口在 0.1.1-rc.2 中不存在)—— 不被覆盖的运行时会让宿主**静默跳过整个 bundle**; 随后用真 `@deepseek-ai/dsh-tools` 内核复核全部 11 个工具定义(v0.9.0+; v0.12.0 起覆盖 DSH 0.3; v0.15.0 起覆盖 DSH 0.4; v0.14.0 的会话面板分栏另需 DSH 0.3+) |

两端零构建: `lib/client.js` 为手写单文件 bundle, 无需打包器; 同一套 `lib/` 源码也可临时挂载为动态 body(`npm run build:body`)。

DSH 0.4 起 Cordis timer 服务键改为 `std:timer`(`ctx.timer` 已移除); 本包优先读取 `std:timer`, 兼容旧版 `timer`, 两者都不可用时回落本机定时器(v0.15.0)。

## 项目级实例锚点 `instances.json`(v0.7.0+)

目标机的 `instance_id` / `region` 此前只存在于会话记录里 —— 换个会话就得重新"猜地域"。v0.7.0 起约定一个**项目级文件**, 同样遵循「**插件定义格式、项目填内容**」这条原则(与 runbook 一致):

```jsonc
{
  "//1": "以 // 或 _ 开头的键会被当作注释忽略(JSON 里写注释的常见约定)",
  "prod":    { "instance_id": "i-uf66ct2o35p7fjcd0sru", "region": "cn-shanghai", "repo": "/root/app" },
  "staging": { "instance_id": "i-bp1xxxxxxxxxxxxxxxxx", "region": "cn-hangzhou", "repo": "/root/app-staging" }
}
```

随包提供模板 [`templates/instances.json`](../../templates/instances.json)(连同 `templates/runbooks/` 一起拷进项目即可用):

```bash
cp node_modules/dsh-workbench-ecs/templates/instances.json  .dsh/workbench-ecs/
```

**作用一 —— 所有工具都可以写锚点名**: **凡是接受 `instance_id` / `instance_ids` 的工具**(`ecs_exec` / `ecs_upload` / `ecs_download` / `ecs_diagnose` / `ecs_deploy` / `ecs_log`, 以及 `ecs_runbook` 的 `instance_id` 等)都可以直接写锚点名:

```text
ecs_exec { instance_id: "prod", command: "df -h" }        # 等价于 i-uf66ct2o35p7fjcd0sru @ cn-shanghai
ecs_exec { instance_ids: ["prod", "staging"], command: "uptime" }
```

插件在**工具注册边界**统一解析成真实 `instance_id`, 并在 `region` 未显式给出时用锚点的 region 补齐 —— 因此**各工具零改动**, 参数表里也没有新增字段。

**作用二 —— 锚点字段成为 runbook 的隐式参数**: 锚点里除 `instance_id` / `region` 之外的字段(如 `repo` / `note`)会作为**隐式参数**注入跑书, 于是 `${repo}` 不必每次手传。参数优先级不变:

```text
隐式参数(含锚点字段 / ${instance_id} / ${region}) < runbook 的 params 默认值 < 调用方 runbook_params
```

**向后兼容与失败姿态**:

| 情形 | 行为 |
|---|---|
| 没有该文件 | 与从前**完全一致**(锚点名会原样下发给 CLI 报错, 不额外拦截) |
| 文件损坏(非法 JSON / 顶层不是对象) | 降级为"**按原值下发**", 不阻断工具调用 |
| 锚点名写错 | 报错并**列出可用锚点**(比交给 CLI 报"实例不存在"有用得多) |
| 环境未挂载 `fs` 服务 | 同上降级, 并按原值下发 |

`ecs_find` 会在结果末尾同时列出工作区锚点(命中哪些锚点、各自指向哪个实例与地域), 一次查询就能回答"机器在哪 + 项目里有没有记过这台机器"。

## 典型用法(生产修复闭环)

```text
# 1. 找到实例(不知道在哪个地域时, 先用 ecs_find 跨地域检索 —— 不必猜地域)
ecs_find { keyword: "nailong" }
ecs_list { region: "cn-shanghai", status: "Running" }

# 2. 一键体检定位问题
ecs_diagnose { instance_id: "i-uf66ct2o35p7fjcd0sru" }

# 3. 看日志
ecs_exec { instance_id: "i-uf66ct2o35p7fjcd0sru", command: "cd /var/log/nginx && tail -n 100 error.log" }

# 3b. 复杂命令一律用 script(零转义, 含容器内验证)
ecs_exec {
  instance_id: "i-uf66ct2o35p7fjcd0sru",
  script: "docker exec nailong-server node -e \"fetch('http://127.0.0.1/health').then(r=>console.log(r.status))\""
}

# 4. 修改代码后受控发布(上传 + sha256 校验 + 重启 + 健康检查)
ecs_deploy {
  instance_id: "i-uf66ct2o35p7fjcd0sru",
  local_file: "./app.jar", remote_path: "/opt/app/app.jar",
  command: "docker compose -f /opt/app/docker-compose.yml restart app",
  health_check: "curl -fsS http://127.0.0.1:3000/health || true"
}

# 4b. 发布前后各留一份快照(回滚点), 再用 diff 一键核对差异
ecs_snapshot { action: "create", instance_id: "i-uf66ct2o35p7fjcd0sru", name: "pre-abc1234", profile: "web" }
#   ... 发布 ...
ecs_snapshot { action: "diff",   name: "pre-abc1234" }

# 5. 长任务后台执行
ecs_exec { instance_id: "i-uf66ct2o35p7fjcd0sru", command: "npm run build", run_in_background: true }
```
