# dsh-workbench-ecs 全面审查报告(功能 / 性能 / 安全)

> 审查对象: 本仓库插件源码 **v0.9.2**(HEAD 快照)
> 审查日期: 2026-12-01
> 审查方式: 全量代码走查 + 离线回归基线(106 项) + 13 项针对性探针/基准(复现方式见第八节)
> 落地版本: **v0.10.0**(单一版本): 11 项修复 —— 9 项功能/性能/安全 + P1-3 本机路径边界(含软链接复核与面板闸门), 另含 P3-3 行尾治理
> 回归结果: `compat` + `unit 120/120` + `smoke` + `body` + `ui-rpc 26/26(真实 Workbench CLI)` 全绿; 基线为 unit 106/106

---

## 一、审查结论(先给判断)

| 维度 | 结论 | 评级 |
|---|---|---|
| **核心定位** | 定位正确且稀缺: 把"本机 Workbench CLI"包装成模型可用工具, 并用实例锚点、跑书(runbook)、快照、steps 编排把"零散命令"抬成"可复核的发布流程"。11 个工具的分层(发现 → 执行 → 观测 → 编排 → 回滚)是完整的 | A |
| **功能表现** | 主链路可靠, 但存在**"注释/文档承诺 > 代码实际"**的系统性问题: 3 处承诺与实现不符(投递原子性、超时上限、批量失败项的 exit_code), 均已修复 | B+ → A- |
| **运行性能** | 单条命令的固定开销被低估: **每次 CLI 调用都重新探测可执行文件**、**每次日志块统计都建一个 26 万元素的字节数组**、**一条脚本命令要发 3~20 次 CLI 往返**。三处都是纯浪费, 已在不动语义的前提下削掉 | B → A- |
| **安全风险** | 远端执行侧设计扎实(破坏性命令审批 fail-closed、只读护栏、快照恒只读、sha256 传输校验), **但"本机/浏览器"这一侧是缺口**: 设置页 RPC 缺跨站校验(可被 DNS rebinding / 简单请求 CSRF 利用, 效果 = 对云主机执行命令)、伪会话 cwd 存在远端 shell 注入、本地上传/下载路径无边界。三项均已修 | C+ → A- |

**一句话**: 这是一个设计方向对、工程质量高的插件, 它的问题几乎都不是"写错了", 而是**边界没画完** —— 远端执行侧想到了审批与护栏, 本机侧的 HTTP 入口与本地路径却按"内部接口"对待; 性能侧的浪费来自"每次重来一遍"的默认习惯。本轮把这两类都收了。

---

## 二、插件在该做什么(用于判断"哪些算问题")

插件的中轴是三段闭环, 任何偏离都应按"是否破坏了这三段"来评级:

1. **发现**: `ecs_find`(跨 22 地域)/`ecs_list` + 工作区实例锚点(`.dsh/workbench-ecs/instances.json`)—— 解决"实例在哪、叫什么"。
2. **执行**: `ecs_exec`(command/script 二选一、只读护栏、审批、批量、后台、detach)/`ecs_upload`/`ecs_download`/`ecs_log` —— 解决"稳、可续读、不误杀"。
3. **编排与回滚**: `ecs_deploy`(三步 + steps + runbook)/`ecs_runbook`(纯数据跑书, 只读校验)/`ecs_snapshot`(回滚点与差异核对) —— 解决"可复核、可重跑、可回退"。

由此得出的判据: **"让人放心把生产发布交给模型"的每一环, 都必须是可预演、可断言、可回滚、失败可归因的**。本轮的修复全部落在这条判据上。

---

## 三、问题清单(按严重度, 含证据)

### P0-1 设置页 RPC 可被跨站调用 → 等价于对云主机执行命令 【已修 v0.10.0】

- **位置**: `lib/index.js` 路由 `POST /dsh-workbench-ecs/rpc`。
- **证据**: 修复前该 handler 只判 `method === 'POST'` 与体积, 无 `Content-Type`/`Origin`/`Host` 校验, 直接 `JSON.parse(body)` 后按 `op` 分发到 `exec`/`deploy`/`runbook-run`。而 `lib/client.js` 自己是用 `application/json` 发的 —— 说明服务端从未校验这个事实。
- **两条可利用路径**:
  1. **简单请求 CSRF**: 任意网页用 `text/plain` POST 一段 JSON —— 不触发预检, 请求真的会到达; 攻击者读不到响应, 但**副作用已经发生**。
  2. **DNS rebinding**: 攻击者域名重绑定到 `127.0.0.1` 后页面与目标**同源**, 连 CORS 都不再是障碍, `application/json` 也能正常发。任何"Origin == Host"的比对在此场景下都会通过。
- **影响**: 用户打开一个恶意页面, 其 ECS 实例即可被以用户身份执行任意命令。

### P0-2 伪会话的 cwd 造成远端 shell 注入 【已修 v0.10.0】

- **位置**: `lib/tools/ecs-exec.js` `buildSessionScript`。
- **证据**(实测生成脚本):
  ```text
  input cwd = /tmp/x"; touch /tmp/PWNED; echo "
  生成       = cd '/tmp/x"; touch /tmp/PWNED; echo "' 2>/dev/null || { echo "dsh-ecs: 会话工作目录不可用: /tmp/x"; touch /tmp/PWNED; echo "" >&2; }
  ```
  `cd` 后的路径过了 `shellQuote`, 但 `||` 分支的提示文案把 `state.cwd` 原样拼进双引号字符串 —— 引号提前闭合, 后面的 `touch` 变成独立命令。`state.cwd` 来自**上一次远端回传的 `$PWD`**(CWE-78)。

### P1-1 脚本投递与执行不在同一临界区 【已修 v0.10.0】

- **证据**: 注释写"前置命令在同一个实例锁内串行", 但 `runPrep` 对**每条**前置命令各取一次锁, 投递与执行之间对同实例其它调用**敞开**。
- **验证**: 新增并发用例 —— 旧实现下两次并发 script 调用的"投递间距"为 1(交错), 新实现为 2(连续)。
- **影响**: 插队方可能删掉远端临时文件或复用同一伪会话, 表现为**偶发**的"落盘字节数不符"/跑错目录。

### P1-2 "单步上限 3600s" 只在 steps 引擎生效 【已修 v0.10.0】

- **证据**: `resolveTimeout` 无上限, `ecs_exec/ecs_log/ecs_diagnose` 直接把任意值下发给 CLI, 而 `timeoutAdvice()` 与文档承诺"上限 3600s"; 实测 `resolveTimeout(999999, 180)` 返回 `999999`。

### P1-3 本地文件路径无边界(上传可外带凭据, 下载可任意写盘) 【已修 v0.10.0】

- **位置**: `ecs_upload`(`local_file`/`local_dir`)、`ecs_download`(`local_path`)、`ecs_deploy`(`local_file` 与 `steps[].upload.local_file`)。
- **证据**: 三个工具都只做"是否提供/二选一"校验, 没有任何"是否在会话工作区内"的判断 —— 而工作区本身已由 `resolveWorkspaceRoot` 正确解析, 只是从未用于约束路径。
- **影响**: 被诱导的模型可 `ecs_upload { local_file: "~/.workbench/config.json", remote_path: "/tmp/c.json" }` 把 AK/SK 推到某台实例再取走; 反向可 `ecs_download { local_path: "<任意绝对路径>" }` 覆盖本机文件。

### P1-4 一条脚本命令的 CLI 往返次数过多 【已修 v0.10.0】

| 脚本大小 | 修复前 CLI 往返 | 修复后 CLI 往返 |
|---|---|---|
| 1 KB | 3 | **2** |
| 12 KB | 3 | **2** |
| 20 KB | 7 | **3** |
| 100 KB | 20 | **7** |
| 400 KB | 69 | **23** |

成因: ①"写 base64 中转文件"与"解码落盘"各占一次调用; ②内联阈值 16KB / 分片 8KB 远低于 Windows `CreateProcess` 的 ~32KB 命令行预算。

### P2-1 每次 CLI 调用都重新探测可执行文件 【已修 v0.10.0】

`runWorkbench` → `resolveWorkbenchCli` → `subprocess.resolveExecutable('workbench')`(失败再试 2 个候选)。脚本模式一条命令 2~23 次调用即 2~23 次 PATH 探测; 实测 3 次调用触发 3 次探测。

### P2-2 UTF-8 字节统计每次都分配整个字节数组 【已修 v0.10.0】

`utf8ByteLength = utf8Bytes(text).length`。实测 256KB 文本: **3.72 ms/次, 堆垃圾 56.4 MB**(200 次)。该函数在 `detach` 轮询里**每块都调**(单块 256KB), 3600s/2s = 1800 次轮询 ≈ **6.7 秒 CPU + 3.6 GB 垃圾**。修复后 **0.549 ms/次(−85.3%), 堆垃圾 0.8 MB(−98.6%)**。

### P2-3 批量失败项伪造 `exit_code: 0` 【已修 v0.10.0】

`{ is_error: true, exit_code: 0 }` 会让 `output_json` 的消费方读到自相矛盾的结果; 没有远端退出码时正确做法是**没有这个字段**。

### P2-4 伪会话表无界 【已修 v0.10.0】

`SESSION_STATE` 只增不删(`SESSION_IDLE_MS` 仅用于"读到就判过期")。

### P3-1 面板 `exec` 无审批路径(残余)

`lib/settings-api.js` 的 `exec` 只走 `checkDangerous()` 正则, 非法则提示"请改用 Agent 的 ecs_exec"。这是**有意的设计**(面板没有审批上下文), 但面板执行的动作不进 Harness 审批链。CSRF 修好后风险显著下降; 建议再加一次显式 UI 确认。

### P3-2 日志/退出码标记可被远端内容伪造(低) 【未修, 设计已定, 见第六节】

`parseLogRead` 依赖固定的 `__DSH_ECS_META__` / `__DSH_ECS_EXIT__` 标记; 日志正文若出现这两个串会污染游标/退出码。建议改为每次带随机 nonce 的标记。

### P3-3 仓库内行尾混用(CRLF / LF) 【已修】

实测 `lib/tools/ecs-download.js`、`lib/tools/ecs-deploy.js` 为 **CRLF**, 而 HEAD 里是 LF(其余文件也是 LF)。后果有两个: ① 本轮两次编辑直接报 `EDIT_CONFLICT`(多行 oldText 匹配不上, 只能退回单行编辑); ② `git diff` 显示 650 / 92 行的"幽灵改动"(全是行尾差异, `git diff -w` 只剩 +11/−3 与 +7/−2)。本轮把 **4 个** CRLF 文件(`ecs-deploy`/`ecs-download`/`ecs-list`/`ecs-session`, 其中后两个内容与 HEAD **逐字节一致**, 属纯行尾漂移)归一为 LF, 并补上 `.gitattributes`(`* text=auto eol=lf`, PowerShell/bat/cmd 保持 CRLF), 由 git 在 checkout 时统一; `test/body.generated.js` 随之 0 CRLF(此前 231 行)。

---

## 四、改进方案(优先级与判据)

| # | 方案 | 为什么这个顺序 | 风险控制 |
|---|---|---|---|
| 1 | RPC 三层校验: 强制 `application/json` → Host 必须是回环名/IP 字面量(可白名单) → Origin 必须等于 Host; 判定在**读 body 之前** | 唯一一条"浏览器 → 云主机"的通路, 收益最高 | 抽成纯函数 `checkRpcRequest`, 单测 12 例; 自定义域名用 `DSH_WORKBENCH_ECS_TRUSTED_HOSTS` 兜底 |
| 2 | 伪会话提示文案整体 `shellQuote` | 注入一旦成立就是远端命令执行 | 精确等值断言 + 引号成对断言 |
| 3 | 投递 + 执行收进**一个** `withInstanceLock`; 后台任务把投递搬进 job 的 `run` | 让代码与承诺一致 | 引入 `runRemoteUnlocked`/`runPrepUnlocked` 两层规避不可重入死锁; 用"投递间距必须为 2"钉死 |
| 4 | `resolveTimeout` 统一截断 3600s | 一行消灭"承诺与行为不一致" | 与 `STEPS_MAX_STEP_TIMEOUT` 同值 |
| 5 | 可执行文件解析加 WeakMap 缓存(**失败不入缓存**) | 零语义变更 | 缓存键是 subprocess 服务对象; 失败即删 |
| 6 | `utf8ByteLength` 改计数实现 | 热路径, 收益可测 | 与 `Buffer.byteLength`/`utf8Bytes` 三方交叉验证 |
| 7 | 投递合并 + 阈值 16/8KB → 24/24KB | 直接减往返次数 | argv 预算写在注释里(24.2KB < 32KB); 单片上限用例 |
| 8 | 批量失败项去 `exit_code`; 会话表 LRU | 低风险一致性 | 各配一条回归用例 |
| 9 | **本机路径边界**: 会话工作区为基准词法归一 → 区内零审批放行 → 区外走 `approval`, fail closed(无审批/无上下文/never/拒绝/无应答各有文案) | 上传=读本机(凭据), 下载=写本机, 是最后一条"数据外带"通路 | 抽成 `guardLocalPath` 纯逻辑; 三类 fail-closed 分支各配用例; `~` 与盘符相对路径按区外; 说明词法限制(软链接) |

---

## 五、实施结果

| 问题 | 改动 | 落点 | 验证 |
|---|---|---|---|
| P0-1 | `checkRpcRequest` + 路由接线 | `lib/index.js:93`, `:308` | smoke 12 例 + 路由层正/反向用例("被拒请求不挂 body 回调") |
| P0-2 | cwd 文案 `shellQuote` | `lib/tools/ecs-exec.js:56` | 生成脚本与期望**全等**、引号成对 |
| P1-1 | `runScriptLocked`/`runRemoteUnlocked`/`runPrepUnlocked`; 后台投递搬进 `run` | `lib/tools/ecs-exec.js:150,165` | 并发用例: 投递间距必须为 2 |
| P1-2 | `TIMEOUT_MAX_SECONDS` + 截断 | `lib/common.js:722` | 8 例(NaN/字符串/负数/等于上限) |
| P1-3 | `guardLocalPath` + 归一/归属判定; 三工具 4 处接线; 参数说明与文档同步 | `lib/common.js`(新增一节), `ecs-upload.js`, `ecs-download.js`, `ecs-deploy.js` | 6 例(归一/前缀陷阱/区内零审批/never/rejected/unavailable/缺上下文) + 2 例集成(凭据外带、下载越界) |
| P1-3 增强 | 软链接复核: `realpath`/`readlink` 二次判定(根与目标都能解析才采信), 结果带 `realpath_checked` | `lib/common.js` | 2 例(链接指向区外被拦 / 区内放行且 `realpath_checked: true`) |
| P1-3 面板 | 面板 `deploy`/`runbook-run` 的越界路径**直接拒绝**(无审批上下文 → fail closed) | `lib/settings-api.js`, `lib/index.js` | 3 例(面板 deploy 拦截且零 CLI 下发 / 面板 runbook 上传拦截 / 区内路径不误伤) |
| P3-3 | 4 个 CRLF 文件归一 + `.gitattributes` | 仓库根 | `test/body.generated.js` CRLF 231 → 0 |
| P1-4 | 投递合并 + 预算 24KB | `lib/common.js:1139,1182` | 内联 2 次调用; 分片数 = `ceil(base64/24576)`; 末片自带解码 |
| P2-1 | `workbenchExeCache` | `lib/common.js:196` | 3 次调用只探测 1 次; 失败后可重新探测 |
| P2-2 | 计数版 `utf8ByteLength` | `lib/common.js:801` | 与 `Buffer.byteLength`/`utf8Bytes` 三方一致(含孤立代理项) |
| P2-3 | 失败项不带 `exit_code` | `lib/tools/ecs-exec.js` | 2 台全失败时无该字段 |
| P2-4 | `pruneSessions` + 上限 64 + LRU | `lib/tools/ecs-exec.js:43` | 现有会话用例通过 |

**性能实测(同机同日同探针)**

| 指标 | 修复前 | 修复后 | 变化 |
|---|---|---|---|
| `utf8ByteLength(256KB)` | 3.72 ms | **0.549 ms** | −85.3% |
| 200 次调用的堆垃圾 | 56.4 MB | **0.8 MB** | −98.6% |
| 1KB 脚本 CLI 往返 | 3 | **2** | −33% |
| 100KB 脚本 CLI 往返 | 20 | **7** | −65% |
| 400KB 脚本 CLI 往返 | 69 | **23** | −67% |
| 3 次 CLI 调用的 PATH 探测 | 3 | **1** | −67% |
| `resolveTimeout(999999)` | 999999 | **3600** | 与文档一致 |
| `scanWriteCommands(147KB)` | 1.7 ms | 1.7 ms | 无回归 |

**行为验证(不止断言字符串)**

- 用**真实 bash** 执行生成的投递命令, 三种负载(ASCII / 中文+引号+`$(...)` / 80KB 分片)落地文件与原文 `cmp` **逐字节一致** —— 证明"合并成一条命令"是真能跑, 而不只是形状对;
- `node test/ui-rpc.mjs` → **26/26**(真实 Workbench CLI);
- `npm test` → `compat OK` + **unit 120/120**(基线 106, +14) + `smoke OK` + `body 与 lib 注册一致`。

---

## 六、残余风险(能修的已修, 修不了的记录在案)

**本轮修掉的(原"残余")**

| 残余 | 处理 | 现状 |
|---|---|---|
| 软链接越界 | **已修**: 词法通过后用本机 `realpath`/`readlink` 复核真实路径(根与目标都能解析才采信) | 两个工具都不可用时退回词法结论, 并在结果里标 `realpath_checked: false` —— 不假装查过 |
| 设置面板的本机路径 | **已修**: 面板 `deploy`/`runbook-run` 的越界路径**直接拒绝**(面板无审批上下文 → fail closed) | 提示改用 Agent 工具或先把文件放进会话工作区 |
| 行尾混用(P3-3) | **已修**: 4 个 CRLF 文件归一为 LF + 新增 `.gitattributes` | `test/body.generated.js` 从 231 行 CRLF 降到 0 |

**仍记录在案(未修, 附理由与做法)**

1. **P3-2 日志标记 nonce —— 设计已定, 本轮未落地**。
   做法: 给 `buildLogReadCommand` / `parseLogRead` / `buildMultiLogReadCommand` / `splitLogSegments` 各加一个可选 `nonce`, 标记变为 `__DSH_ECS_META_<nonce>__` / `__DSH_ECS_EXIT_<nonce>__` / `__DSH_ECS_FILE_<nonce>__`(不传 nonce 时保持旧标记, 向后兼容), 调用点分别用 `launch.job_id`(detach) 与 `shortId()`(ecs_log / steps tail)。
   **为什么没做**: 它要改的是本文件里最脆弱的解析路径(字节游标 + detach 轮询), 而那两行 `printf` 里含双反斜杠, 在编辑通道里极易改错; 收益只是"远端日志正文出现固定标记串时不污染游标/退出码", 属于**低危完整性**问题(能往日志里写字的人通常已经拿到远端)。建议与"能在真实远端 shell 里跑一遍解析"的测试一起做。
2. **P3-1 面板 `exec` 的显式确认 —— 记录在案**。
   服务端加"必须带 `confirm: true`"的闸门很容易, 但 `lib/client.js` 是随包分发的构建产物: 不同步改客户端会让面板的"执行"按钮直接失败。正确顺序是**先改客户端交互(点击 → 二次确认 → 带 confirm 调用), 再收紧服务端**。本轮不动客户端 bundle。
3. **`.gitattributes` 只防未来**: 已被 checkout 成 CRLF 的文件不会自动归一; 换机器若再现"幽灵 diff", 按 P3-3 的办法再归一一次即可。

---

## 七、给后续维护的三条硬规则

1. **"注释即契约"要能被测试钉住**: 本轮三个 P1 全都是"注释/文档说了一套, 代码做了另一套"(原子性、超时上限、exit_code)。凡在注释里写下"不会被插进来""上限 X", 就该同时写一条会失败的用例。
2. **本机侧与远端侧要同一套威胁模型**: 远端侧做足了审批与护栏, 本机侧却按内网接口对待。新增任何"能触达远端"的本机入口时, 先问三句: 谁能访问到它? 它代表谁的身份? 越权后的最坏结果是什么?
3. **新增"读/写本机"的能力必须过同一条边界**: 本轮把 `ecs_upload`/`ecs_download`/`ecs_deploy`(含 steps 与 runbook 展开的 upload)统一到 `guardLocalPath`; 今后任何新工具只要碰本机文件, 都应调用它, 而不是自己写一遍路径判断。

---

## 八、工具用法速览(图)

| 图 | 内容 |
|---|---|
| [工具命令对照](assets/tool-commands.png) | 11 个工具 / 13 种主要用法: 你写的参数 → 插件**实际下发**的 argv → 返回要点 |
| [会话效果](assets/session-flow.png) | 一次 502 排障到发布预演的卡片流(只读护栏、脚本直送、字节游标、dry_run 预演、零远程校验) |

> 两图由 `docs/internal/assets/*.html` 经 Chrome headless 渲染; 命令取自插件里**真实构造 argv 的代码路径**(随机 id 与临时文件名以 … / x 省略), 不是示意性伪代码。

## 九、复现方式

```bash
# 重出上面两张图
python -c "..."            # 见 docs/internal/assets/*.html (Chrome: --headless --screenshot)
# 全量回归(需 Node 22+; 本机用 E:/nodejs/node.exe)
npm test                 # compat + unit(118) + smoke
node test/ui-rpc.mjs     # 设置页 RPC 真机(26 项)
npm run build:body       # 改了 lib/*.js 后必须重生成动态挂载 body

# 性能探针(纯函数, 无需实例)
node -e "import('./lib/common.js').then(m => {
  const t=process.hrtime.bigint(); for(let i=0;i<200;i++) m.utf8ByteLength('x'.repeat(262144));
  console.log('utf8ByteLength 256KB:', Number(process.hrtime.bigint()-t)/1e6/200, 'ms')
  for (const n of [1024,20000,100000,400000]) console.log(n, '->', m.buildScriptDelivery('x'.repeat(n)).commands.length, 'CLI calls')
  console.log('resolveTimeout(999999):', m.resolveTimeout(999999,180))
})"
```

---

*本文件位于 `docs/internal/`, 属审查过程记录; 不作为 npm 发布物(发布物 = `lib/` + `templates/` + `cordis.patch.yml` + README)。*
