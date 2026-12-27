# 开发与发布

> 中文 | [English](../en/development.md) · 返回 [README](../../README.md)

## 开发

```bash
npm install          # 安装 devDependencies(@deepseek-ai/dsh-tools)
npm test             # 单元回归(不触达实例) + 冒烟测试(模块导出 + 11 工具注册契约 + body 一致性)
npm run test:unit    # 只跑单元回归: base64/只读护栏/超时默认/输出清洗/sha256 链路/runbook/lint
npm run test:ui      # 面板 RPC 真机测试(内存 fake ctx + 真实 CLI, 含 runbook-list/validate/plan/run)
npm run test:e2e     # 真实 CLI 端到端测试(需要本机 Workbench CLI + 有效凭据 + 可达实例)
npm run build:body   # 生成动态挂载用 body(与 lib/ 同源, 共享模块递归自动发现)
```

- 源码结构: `lib/common.js`(共享层) · `lib/steps-engine.js`(编排引擎, 工具与面板共用) · `lib/runbooks.js`(跑书机制 + 静态校验) · `lib/snapshots.js`(发布快照机制, v0.8.0+) · `lib/regions.js`(公共地域清单与跨地域检索, v0.7.0+) · `lib/anchors.js`(项目级实例锚点, v0.7.0+) · `lib/settings-api.js`(面板 RPC, 文件名保留以兼容既有 RPC 与测试) · `lib/tool-usage.js`(会话级工具调用/运行中计数, v0.14.0+) · `lib/tools/*.js`(每工具一个模块) · `lib/index.js`(入口)
- 客户端入口(v0.13.0+): `lib/client.js` 在 `sidebar.panellist` 注册左侧栏「Workbench ECS」入口、在 `main` keyed slot 注册同一 id 的整页, 不再使用 `settings.section`; 本地联调需 DSH ≥ 0.2.0-rc.2。v0.14.0 起另在 `conversation.session.panel.section` 注册同 id 的会话面板分栏(需 DSH 0.3+), 并注入 `layout` 以在分栏里切换到整页面板; 本地修改 Host 端文件后可在插件管理里对 `include:workbench-ecs` 执行一次 set_plugin(enabled=true) 触发热重载
- 动态挂载(临时会话): `npm run build:body` 后把生成的 body 用于 `cordis_define` 的 `code.host`
- DSH 0.4 兼容(v0.15.0): timer 服务键为 `std:timer`(旧版是 `timer`, 由 `lib/common.js` 的 `timerOf` 统一解析并保留本机定时器兜底); `engines.dsh` 与 peer 区间含 `^0.4.0-rc.1`, devDependency 的 `@deepseek-ai/dsh-tools` 升到 0.4 内核用于离线复核工具定义
- CI: [GitHub Actions](../../.github/workflows/ci.yml) —— push/PR 跑测试, `v*` tag 自动发布 npm
- 发版前请读下面的「发布流程(踩过的坑)」
- 类型声明: [`lib/types/index.d.ts`](../../lib/types/index.d.ts)
- 一键配置脚本: [`scripts/workbench-setup.ps1`](../../scripts/workbench-setup.ps1)

### 发布流程(踩过的坑)

1. **CI 发布需要 `NPM_TOKEN` secret**(Settings → Secrets and variables → Actions;值用 npm Automation token)。
   未配置时工作流会打一条 warning 并**优雅跳过**发布(tag 仍然有效), 不会让流水线变红;
   此时可本机 `npm login` 后直接 `npm publish`(两条路径产出的包一致)。
2. **一次推送不超过 3 个 tag**:GitHub 对"单次推送超过 3 个 tag"的 push **完全不触发** workflow
   (既不报错也不排队) —— 补推历史 tag 时要分批, 每次 ≤3 个。
3. **回填老版本别把 `latest` 拽回去**:补发历史版本用 `npm publish --tag backfill`,
   否则 `latest` 会被指到刚发布的旧版本上(清理该临时 tag 用 `npm dist-tag rm dsh-workbench-ecs backfill`)。
