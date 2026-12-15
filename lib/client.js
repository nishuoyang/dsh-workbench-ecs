// ============================================================================
// lib/client.js —— dsh-workbench-ecs 浏览器半 (单文件 client bundle)
// ----------------------------------------------------------------------------
// 以 DSH 客户端模块系统的工厂形式注册: window.__ModuleLoader__.load({id, factory})。
// 仅 require 平台种子 'react'; 宿主交互全部走同源路由 /dsh-workbench-ecs/rpc
// (host 侧由 lib/index.js 的 webServer.register 提供, 见 cordis.patch.yml)。
//
// 入口(v0.13.0 起): 左侧栏「新会话」下方的一级全局面板(sidebar.panellist
// + main keyed slot, 同一个 id 'workbench-ecs'), 点击在主内容区打开整页,
// 不再占用设置弹窗; 旧 settings.section 注册与弹窗加宽逻辑已移除。
// v0.14.0 起再向宿主「会话面板」(Session panel)贡献一个同 id 的分栏
// (conversation.session.panel.section, DSH 0.3+): 小窗里展示 CLI 状态、
// 本插件 11 个工具及本会话调用/运行中计数, 并可一键打开完整面板。
//
// 面板能力(全部保留, 云控制台形态):
//   CLI 状态 / 实例列表(搜索·批量·30s 自动刷新) / 一键诊断 + 磁盘内存仪表盘 /
//   受控发布向导 + 模板 / 远程命令(破坏性两次确认 + 历史) / 会话管理 /
//   操作时间线 / 实例详情 + 日志 / Runbook 列出·校验·预演·执行。
//   云控制台形态: 实例头卡(名称/ID/状态/关键参数/操作) + 四个指标磁贴
//   (CPU / 内存 / 云盘 / 网络, 各带迷你曲线) + 标签页(基本信息·监控·
//   远程命令·发布与跑书·会话·时间线)。
//   指标采样: 面板按间隔对**当前聚焦实例**下发一条只读命令(两次 /proc 快照
//   相隔 1s), 在浏览器侧解析成结构化指标并维护时间序列(内存 + localStorage),
//   用纯 SVG 画面积曲线 —— 不引入任何第三方图表库。
// 采样命令恒为只读(读 /proc、df、ps、ss、IMDS), 不触碰 DANGEROUS_PATTERNS。
// ============================================================================
window.__ModuleLoader__.load({
  id: 'dsh-workbench-ecs',
  factory: function (require) {
    var module = { exports: {} }
    var exports = module.exports
    var React = require('react')

    // ---------- 样式 (双主题; 令牌全部收在 .wbecs-panel 上) ----------
    var CSS_TEXT = [
      // ---- 主题令牌: 浅色 ----
      '.wbecs-panel{--wb-layer1:#ffffff;--wb-layer2:#f6f8fb;--wb-layer3:#eef1f6;--wb-border1:#e7e9ee;--wb-border2:#d6dae2;' +
      '--wb-label1:#1b1f27;--wb-label2:#5a6372;--wb-label3:#8b94a3;--wb-brand:#1664ff;--wb-brand-weak:rgba(22,100,255,.08);' +
      '--wb-ok:#00a854;--wb-warn:#ff7d00;--wb-err:#e34d59;--wb-s1:#1664ff;--wb-s2:#7c5cff;--wb-s3:#00b3a4;--wb-s4:#ff8a00;' +
      '--wb-s5:#e34d59;--wb-s6:#0ea5e9;--wb-hero:linear-gradient(180deg,#f3f7ff 0%,#ffffff 58%);' +
      '--wb-shadow:0 1px 2px rgba(16,24,40,.04);--wb-shadow-lg:0 6px 20px rgba(16,24,40,.10);' +
      'display:flex;flex-direction:column;width:100%;height:100%;min-height:0;flex:1 1 auto;box-sizing:border-box;' +
      'background:var(--dsw-alias-bg-base,var(--wb-layer1));color:var(--wb-label1);font-size:13px;line-height:1.55;' +
      '-webkit-font-smoothing:antialiased}',
      // ---- 主题令牌: 深色 ----
      'body[data-ds-dark-theme] .wbecs-panel{--wb-layer1:#1c1f26;--wb-layer2:#23272f;--wb-layer3:#2a2f39;--wb-border1:#2f343e;' +
      '--wb-border2:#404653;--wb-label1:#f1f3f7;--wb-label2:#b4bdcb;--wb-label3:#848e9e;--wb-brand:#4d8dff;' +
      '--wb-brand-weak:rgba(77,141,255,.14);--wb-ok:#3ddc84;--wb-warn:#ffab40;--wb-err:#ff6b6b;--wb-s1:#4d8dff;' +
      '--wb-s2:#9b85ff;--wb-s3:#2fd4c1;--wb-s4:#ffab40;--wb-s5:#ff6b6b;--wb-s6:#38bdf8;' +
      '--wb-hero:linear-gradient(180deg,#1f2735 0%,#1c1f26 58%);--wb-shadow:0 1px 2px rgba(0,0,0,.25);' +
      '--wb-shadow-lg:0 8px 24px rgba(0,0,0,.38)}',
      // ---- 全局面板页面外壳: 宿主入口页规范(960px 内容列 / 28px 顶距 / macOS 标题安全区 / 20px 窄屏边距) ----
      '.wbecs-nav-icon{display:block;flex:none}',
      // 容器查询与滚动裁剪只作用于 .wbecs-page(页面内容)。三个 fixed 弹窗是 .wbecs-panel 的兄弟节点、位于 .wbecs-page 之外,
      // 因此定位参照是视口而不是面板容器: 不会被挤窄的主栏裁切, 遮罩也能盖住整个窗口(含侧栏)。
      '.wbecs-page{position:relative;display:flex;flex-direction:column;flex:1 1 auto;width:100%;min-height:0;overflow:hidden;' +
      'container-type:inline-size}',
      '.wbecs-page-scroll{flex:1 1 auto;min-height:0;overflow-y:auto;overflow-x:hidden;scrollbar-gutter:stable}',
      '.wbecs-page-inner{width:100%;max-width:calc(960px + 2 * clamp(24px,4vw,48px));margin:0 auto;box-sizing:border-box;' +
      'padding:0 clamp(24px,4vw,48px) 48px;display:flex;flex-direction:column;gap:14px;min-height:100%}',
      '.wbecs-page-head{display:flex;flex-direction:column;gap:12px;padding-top:28px;margin-bottom:10px}',
      'html[data-platform="darwin"] .wbecs-page-head{padding-top:calc(28px + var(--dsh-frame-top-clearance,0px))}',
      '.wbecs-page-title{margin:0;font-size:20px;line-height:28px;font-weight:500;letter-spacing:0;color:var(--dsw-alias-label-primary,var(--wb-label1))}',
      '.wbecs-page-sub{margin:4px 0 0;font-size:13px;line-height:20px;color:var(--dsw-alias-label-secondary,var(--wb-label2))}',
      '.wbecs-page-status{min-width:0}',
      '@media (max-width:767px){.wbecs-page-inner{padding-left:20px;padding-right:20px}}',
      // ---- 会话面板(Session panel)分栏「Workbench ECS」(v0.14.0+): 挂在宿主小窗内, 不继承 .wbecs-panel 的令牌, 全部用宿主语义令牌 ----
      '.wbecs-sp{display:flex;flex-direction:column;gap:7px;min-width:0;padding:2px 2px 3px;font-size:12px;line-height:1.5;' +
      'color:var(--dsw-alias-label-primary,inherit)}',
      '.wbecs-sp-badges{display:flex;flex-wrap:wrap;gap:5px;align-items:center;min-width:0}',
      '.wbecs-sp-badge{display:inline-flex;align-items:center;gap:4px;min-width:0;max-width:100%;padding:0;' +
      'color:var(--dsw-alias-label-secondary,inherit);font-size:11px;line-height:18px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.wbecs-sp-badge.is-ok{color:var(--dsw-alias-state-success-primary,#00a854)}',
      '.wbecs-sp-badge.is-warn{color:var(--dsw-alias-state-warn-primary,#ff7d00)}',
      '.wbecs-sp-badge.is-err{color:var(--dsw-alias-state-error-primary,#e34d59)}',
      '.wbecs-sp-mono{font-family:ui-monospace,Consolas,monospace;font-size:11px}',
      '.wbecs-sp-dot{display:inline-block;width:6px;height:6px;border-radius:50%;background:currentColor;flex:none}',
      '.wbecs-sp-dot.is-pulse{animation:wbecs-pulse 1s ease-in-out infinite}',
      '.wbecs-sp-meta{display:flex;align-items:center;justify-content:space-between;gap:8px;min-width:0;' +
      'color:var(--dsw-alias-label-primary,inherit);font-size:12px;font-weight:500;line-height:1.45}',
      '.wbecs-sp-link{appearance:none;flex:none;border:0;background:none;padding:0;font:inherit;color:var(--dsw-alias-label-secondary,inherit);cursor:pointer}',
      '.wbecs-sp-link:hover:not(:disabled){color:var(--dsw-alias-label-primary,inherit);text-decoration:underline}',
      '.wbecs-sp-link:disabled{opacity:.5;cursor:default}',
      '.wbecs-sp-tools{display:flex;flex-direction:column;gap:1px;min-width:0}',
      '.wbecs-sp-tool{display:flex;align-items:center;gap:6px;min-width:0;min-height:23px;padding:0 2px;border-radius:5px}',
      '.wbecs-sp-tool:hover{background:var(--dsw-alias-interactive-bg-hover,transparent)}',
      '.wbecs-sp-tool-name{flex:none;font-family:ui-monospace,Consolas,monospace;font-size:11.5px;font-weight:600;white-space:nowrap;' +
      'color:var(--dsw-alias-label-primary,inherit)}',
      '.wbecs-sp-tool.is-idle .wbecs-sp-tool-name{color:var(--dsw-alias-label-secondary,inherit);font-weight:500}',
      '.wbecs-sp-tool-label{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;' +
      'color:var(--dsw-alias-label-secondary,inherit);font-size:11.5px}',
      '.wbecs-sp-tool-tail{flex:none;display:inline-flex;align-items:center;gap:4px;font-size:11px;font-variant-numeric:tabular-nums;' +
      'color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary,inherit))}',
      '.wbecs-sp-tool.is-used .wbecs-sp-tool-tail{color:var(--dsw-alias-label-primary,inherit)}',
      '.wbecs-sp-tool.is-running .wbecs-sp-tool-tail{color:var(--dsw-alias-state-business-primary,var(--dsw-alias-brand-primary,#1664ff))}',
      '.wbecs-sp-fold{appearance:none;display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;min-height:23px;margin-top:1px;padding:0 4px;' +
      'border:0;border-radius:5px;background:none;font:inherit;font-size:11.5px;color:var(--dsw-alias-label-secondary,inherit);cursor:pointer;text-align:left}',
      '.wbecs-sp-fold:hover{background:var(--dsw-alias-interactive-bg-hover,transparent);color:var(--dsw-alias-label-primary,inherit)}',
      '.wbecs-sp-open{appearance:none;display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;min-height:24px;box-sizing:border-box;' +
      'padding:1px 2px;border:0;border-radius:5px;background:none;font:inherit;font-size:12px;color:var(--dsw-alias-label-secondary,inherit);cursor:pointer;text-align:left}',
      '.wbecs-sp-open:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,transparent);color:var(--dsw-alias-label-primary,inherit)}',
      '.wbecs-sp-open:disabled{opacity:.55;cursor:default}',
      '.wbecs-sp-err{padding:1px 2px;color:var(--dsw-alias-state-error-primary,#e34d59);font-size:11.5px;overflow-wrap:anywhere}',
      '.wbecs-pills{display:flex;align-items:center;gap:6px;flex-wrap:wrap}',
      // ---- 卡片 ----
      '.wbecs-card{background:var(--wb-layer1);border:1px solid var(--wb-border1);border-radius:12px;padding:14px 16px;' +
      'box-sizing:border-box;min-width:0;max-width:100%;box-shadow:var(--wb-shadow)}',
      '.wbecs-card-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px;flex-wrap:wrap}',
      '.wbecs-card-title{font-size:14px;font-weight:600;display:flex;align-items:center;gap:8px;min-width:0}',
      '.wbecs-card-sub{font-size:12px;color:var(--wb-label3);font-weight:400}',
      '.wbecs-card-extra{display:flex;align-items:center;gap:8px;flex-wrap:wrap}',
      // ---- 表单控件 ----
      '.wbecs-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:10px}',
      '.wbecs-input,.wbecs-select{background:var(--wb-layer1);border:1px solid var(--wb-border2);border-radius:7px;' +
      'color:var(--wb-label1);padding:5px 9px;font-size:13px;min-width:110px;font-family:inherit}',
      '.wbecs-input:focus,.wbecs-select:focus{outline:none;border-color:var(--wb-brand);box-shadow:0 0 0 3px var(--wb-brand-weak)}',
      '.wbecs-btn{background:var(--wb-layer1);border:1px solid var(--wb-border2);border-radius:7px;color:var(--wb-label1);' +
      'padding:5px 12px;font-size:13px;line-height:20px;cursor:pointer;font-family:inherit;white-space:nowrap}',
      '.wbecs-btn:hover:not(:disabled){border-color:var(--wb-brand);color:var(--wb-brand)}',
      '.wbecs-btn:disabled{opacity:.45;cursor:default}',
      '.wbecs-btn-primary{background:var(--wb-brand);border-color:var(--wb-brand);color:#fff}',
      '.wbecs-btn-primary:hover:not(:disabled){color:#fff;border-color:var(--wb-brand);filter:brightness(1.08)}',
      '.wbecs-btn-danger{border-color:var(--wb-err);color:var(--wb-err)}',
      '.wbecs-btn-danger:hover:not(:disabled){border-color:var(--wb-err);color:var(--wb-err)}',
      '.wbecs-btn-confirm{border-color:var(--wb-err);color:#fff;background:var(--wb-err)}',
      '.wbecs-btn-confirm:hover:not(:disabled){color:#fff;filter:brightness(1.08)}',
      '.wbecs-btn-sm{padding:3px 9px;font-size:12px;border-radius:6px;line-height:18px}',
      '.wbecs-check{width:15px;height:15px;accent-color:var(--wb-brand);cursor:pointer}',
      '.wbecs-actions{display:flex;gap:6px;align-items:center;flex-wrap:wrap}',
      '.wbecs-table .wbecs-actions{flex-wrap:nowrap}',
      '.wbecs-flex{display:flex;gap:12px;align-items:center;flex-wrap:wrap}',
      // ---- 徽标 ----
      '.wbecs-badge{display:inline-flex;align-items:center;gap:5px;border-radius:5px;padding:1px 8px;font-size:11.5px;' +
      'background:var(--wb-layer2);border:1px solid var(--wb-border1);color:var(--wb-label2);white-space:nowrap}',
      '.wbecs-badge-ok{color:var(--wb-ok);border-color:color-mix(in srgb,var(--wb-ok) 38%,transparent);' +
      'background:color-mix(in srgb,var(--wb-ok) 10%,transparent)}',
      '.wbecs-badge-warn{color:var(--wb-warn);border-color:color-mix(in srgb,var(--wb-warn) 38%,transparent);' +
      'background:color-mix(in srgb,var(--wb-warn) 10%,transparent)}',
      '.wbecs-badge-err{color:var(--wb-err);border-color:color-mix(in srgb,var(--wb-err) 38%,transparent);' +
      'background:color-mix(in srgb,var(--wb-err) 10%,transparent)}',
      '.wbecs-dot{width:7px;height:7px;border-radius:50%;background:currentColor;flex:none}',
      // ---- 表格(控制台风格) ----
      '.wbecs-table-wrap{width:100%;overflow-x:auto;border:1px solid var(--wb-border1);border-radius:10px}',
      '.wbecs-table{width:100%;border-collapse:separate;border-spacing:0;font-size:12.5px}',
      '.wbecs-table th{text-align:left;padding:9px 12px;color:var(--wb-label2);background:var(--wb-layer2);' +
      'border-bottom:1px solid var(--wb-border1);font-weight:500;white-space:nowrap}',
      '.wbecs-table td{padding:9px 12px;border-bottom:1px solid var(--wb-border1);white-space:nowrap}',
      '.wbecs-table tbody tr:last-child td{border-bottom:0}',
      '.wbecs-table tbody tr{cursor:pointer}',
      '.wbecs-table tbody tr:hover td{background:var(--wb-layer2)}',
      '.wbecs-table tbody tr.wbecs-row-focus td{background:var(--wb-brand-weak)}',
      '.wbecs-table tbody tr.wbecs-row-focus td:first-child{box-shadow:inset 2px 0 0 var(--wb-brand)}',
      '.wbecs-cell-name{display:flex;flex-direction:column;gap:1px}',
      '.wbecs-cell-name b{font-weight:600}',
      '.wbecs-cell-name span{font-size:11.5px;color:var(--wb-label3)}',
      // ---- 实例头卡 ----
      '.wbecs-hero{background:var(--wb-hero);border:1px solid var(--wb-border1);border-radius:12px;padding:16px 18px;' +
      'box-shadow:var(--wb-shadow);display:flex;flex-direction:column;gap:14px;min-width:0}',
      // 宽主栏下头卡左区与右侧操作组必须同一行, 右侧操作组恒定锚定: 采样状态只改
      // 小圆点且按钮文案固定, 不会因 15s 采样的 busy/结束把单个按钮顶走。主栏变窄时
      // 由下方容器查询把整组操作移到标题下方 / 整组换行, 不做逐按钮重排。
      '.wbecs-hero-head{display:flex;align-items:flex-start;justify-content:space-between;gap:14px;flex-wrap:nowrap}',
      '.wbecs-hero-idblock{flex:1 1 auto;min-width:0;overflow:hidden;display:flex;flex-direction:column;gap:4px}',
      '.wbecs-hero-title{display:flex;align-items:center;gap:10px;font-size:19px;font-weight:600;line-height:26px;min-width:0}',
      '.wbecs-hero-title span.name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.wbecs-hero-id{display:flex;align-items:center;gap:6px;color:var(--wb-label2);font-size:12.5px;flex-wrap:wrap;min-width:0;overflow:hidden}',
      // 采样状态不占 flex 流: 时间固定放在底部参数条, 状态只用绝对定位的小圆点表达。
      // 这样既不会把徽标/按钮顶到下一行, 也不会留下空槽位造成的孤零零一行。
      '.wbecs-hero-actions{flex:0 0 auto;min-width:0;display:flex;gap:8px;flex-wrap:nowrap;justify-content:flex-end}',
      '.wbecs-meta-time{position:relative;display:inline-block;min-width:64px;font-variant-numeric:tabular-nums}',
      '.wbecs-meta-time::before{content:"";position:absolute;left:-12px;top:50%;width:6px;height:6px;' +
      'border-radius:50%;transform:translateY(-50%);background:transparent}',
      '.wbecs-meta-time.wbecs-meta-busy::before{background:var(--wb-brand);animation:wbecs-pulse 1s ease-in-out infinite}',
      '.wbecs-meta-time.wbecs-meta-err::before{background:var(--wb-err)}',
      '@keyframes wbecs-pulse{0%,100%{opacity:1}50%{opacity:.25}}',
      '.wbecs-btn-sampling{position:relative}',
      '.wbecs-btn-sampling::after{content:"";position:absolute;right:4px;top:50%;width:6px;height:6px;' +
      'margin-top:-3px;border-radius:50%;background:var(--wb-brand);animation:wbecs-pulse 1s ease-in-out infinite}',
      '.wbecs-hero-meta{display:flex;flex-wrap:wrap;gap:10px 24px;padding-top:12px;border-top:1px dashed var(--wb-border1)}',
      '.wbecs-meta-item{display:flex;flex-direction:column;gap:1px;min-width:0}',
      '.wbecs-meta-item .k{font-size:11.5px;color:var(--wb-label3)}',
      '.wbecs-meta-item .v{font-size:12.5px;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}',
      // ---- 指标磁贴 ----
      '.wbecs-tiles{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}',
      '.wbecs-tile{background:var(--wb-layer1);border:1px solid var(--wb-border1);border-radius:10px;padding:10px 12px;' +
      'display:flex;flex-direction:column;gap:4px;min-width:0}',
      '.wbecs-tile-label{font-size:12px;color:var(--wb-label2);display:flex;align-items:center;gap:6px}',
      '.wbecs-tile-value{font-size:22px;font-weight:600;line-height:28px;font-variant-numeric:tabular-nums;letter-spacing:-.01em}',
      '.wbecs-tile-unit{font-size:12px;font-weight:500;color:var(--wb-label2);margin-left:3px}',
      '.wbecs-tile-spark{height:30px}',
      '.wbecs-tile-sub{font-size:11.5px;color:var(--wb-label3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      // ---- 标签页 ----
      '.wbecs-tabs{display:flex;gap:2px;border-bottom:1px solid var(--wb-border1);padding:0 2px;overflow-x:auto;' +
      'position:sticky;top:0;z-index:5;background:var(--wb-layer1)}',
      '.wbecs-tab{appearance:none;background:none;border:0;border-bottom:2px solid transparent;padding:9px 14px;' +
      'font-size:13px;color:var(--wb-label2);cursor:pointer;white-space:nowrap;margin-bottom:-1px;font-family:inherit}',
      '.wbecs-tab:hover{color:var(--wb-label1)}',
      '.wbecs-tab.wbecs-tab-active{color:var(--wb-brand);border-bottom-color:var(--wb-brand);font-weight:600}',
      '.wbecs-tabpanel{display:flex;flex-direction:column;gap:12px;scroll-margin-top:52px;min-width:0}',
      // ---- 键值网格(基本信息) ----
      '.wbecs-kvgrid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px 24px}',
      '.wbecs-kv{display:flex;flex-direction:column;gap:3px;min-width:0}',
      '.wbecs-kv .k{color:var(--wb-label3);font-size:12px}',
      '.wbecs-kv .v{font-weight:500;min-width:0;overflow-wrap:anywhere}',
      // ---- 图表 ----
      '.wbecs-charts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}',
      '.wbecs-chart{background:var(--wb-layer1);border:1px solid var(--wb-border1);border-radius:10px;padding:12px 14px;' +
      'display:flex;flex-direction:column;gap:8px;min-width:0}',
      '.wbecs-chart-head{display:flex;align-items:baseline;justify-content:space-between;gap:10px;flex-wrap:wrap}',
      '.wbecs-chart-title{font-size:13px;font-weight:600}',
      '.wbecs-chart-legend{display:flex;gap:12px;font-size:12px;color:var(--wb-label2);font-variant-numeric:tabular-nums;flex-wrap:wrap}',
      '.wbecs-legend-dot{display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:5px}',
      '.wbecs-chart-body{position:relative;border-radius:6px;background:var(--wb-layer2);overflow:hidden}',
      '.wbecs-chart-grid{position:absolute;inset:0;display:flex;flex-direction:column;justify-content:space-between;pointer-events:none}',
      '.wbecs-chart-grid i{display:block;border-top:1px dashed var(--wb-border2);opacity:.55}',
      '.wbecs-chart-ylabels{position:absolute;left:6px;top:3px;bottom:3px;display:flex;flex-direction:column;' +
      'justify-content:space-between;font-size:10.5px;color:var(--wb-label3);pointer-events:none;font-variant-numeric:tabular-nums}',
      '.wbecs-chart-hover{position:absolute;top:0;bottom:0;width:1px;background:var(--wb-label3);pointer-events:none}',
      '.wbecs-chart-tip{position:absolute;top:6px;padding:5px 8px;border-radius:6px;background:var(--wb-layer1);' +
      'border:1px solid var(--wb-border2);box-shadow:var(--wb-shadow-lg);font-size:11.5px;pointer-events:none;' +
      'white-space:nowrap;z-index:2;font-variant-numeric:tabular-nums}',
      '.wbecs-chart-foot{display:flex;justify-content:space-between;font-size:11px;color:var(--wb-label3);font-variant-numeric:tabular-nums}',
      // ---- 进度条 / 文本块 ----
      '.wbecs-bar{background:var(--wb-layer3);border-radius:999px;height:6px;overflow:hidden;flex:1;min-width:60px}',
      '.wbecs-barFill{height:100%;border-radius:999px}',
      '.wbecs-pre{background:var(--wb-layer2);border:1px solid var(--wb-border1);border-radius:8px;padding:10px 12px;' +
      'font-family:ui-monospace,Consolas,monospace;font-size:12px;line-height:1.55;white-space:pre-wrap;word-break:break-all;' +
      'max-height:320px;max-width:100%;overflow:auto;box-sizing:border-box;color:var(--wb-label1);margin:0}',
      '.wbecs-empty{color:var(--wb-label3);padding:8px 0}',
      '.wbecs-mono{font-family:ui-monospace,Consolas,monospace;font-size:12px}',
      '.wbecs-hint{font-size:12px;color:var(--wb-label3);line-height:1.6}',
      '.wbecs-strip{display:flex;gap:14px;flex-wrap:wrap;margin:0 0 10px;font-size:12px;color:var(--wb-label2)}',
      '.wbecs-strip .seg{display:inline-flex;align-items:center;gap:5px}',
      '.wbecs-exec-form{display:flex;gap:8px;flex-wrap:wrap}',
      '.wbecs-exec-form .wbecs-input{flex:1;min-width:0}',
      // ---- 弹窗 ----
      '.wbecs-modal-back{position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:1000;display:flex;align-items:center;justify-content:center}',
      '.wbecs-modal{background:var(--wb-layer1);border:1px solid var(--wb-border2);border-radius:14px;padding:18px 20px;' +
      'width:min(720px,92vw);max-height:82vh;overflow:auto;box-shadow:0 12px 40px rgba(0,0,0,.35)}',
      '.wbecs-modal h3{margin:0 0 12px;font-size:15px}',
      '.wbecs-modal .wbecs-row{margin-bottom:8px}',
      '.wbecs-modal .wbecs-input{max-width:100%;box-sizing:border-box}',
      '.wbecs-stage{display:flex;gap:8px;align-items:center;padding:8px 0;border-bottom:1px solid var(--wb-border1)}',
      '.wbecs-tl{font-family:ui-monospace,Consolas,monospace;font-size:12px;color:var(--wb-label2);padding:2px 0}',
      // ---- 容器查询: 面板变窄时逐级降级(弹窗宽度是动态的, 视口媒体查询不可靠) ----
      '@container (max-width:900px){.wbecs-tiles{grid-template-columns:repeat(2,minmax(0,1fr))}}',
      // 头卡在窄主栏里允许整组换行(采样状态本身不改变任何按钮宽度, 不会引起抖动)
      '@container (max-width:840px){.wbecs-hero-head{flex-wrap:wrap}' +
      '.wbecs-hero-actions{flex:1 1 100%;justify-content:flex-start}}',
      '@container (max-width:620px){.wbecs-hero-actions{flex-wrap:wrap}}',
      '@container (max-width:860px){.wbecs-kvgrid{grid-template-columns:repeat(2,minmax(0,1fr))}' +
      '.wbecs-charts{grid-template-columns:minmax(0,1fr)}}',
      '@container (max-width:560px){.wbecs-tiles{grid-template-columns:minmax(0,1fr)}' +
      '.wbecs-kvgrid{grid-template-columns:minmax(0,1fr)}}',
    ].join('')

    // ---------- 同源 RPC: POST /dsh-workbench-ecs/rpc ----------
    function rpc(op, args) {
      return fetch('/dsh-workbench-ecs/rpc', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ op: op, args: args === undefined || args === null ? {} : args }),
      }).then(function (resp) {
        if (!resp.ok) {
          return resp.json().catch(function () { return { ok: false, error: 'RPC HTTP ' + resp.status } })
        }
        return resp.json()
      })
    }

    // ---------- 纯辅助 ----------
    function el(type, props) {
      return React.createElement.apply(null, [type, props].concat(Array.prototype.slice.call(arguments, 2)))
    }
    function pad2(n) { return String(n).padStart(2, '0') }
    function timestamps(now) {
      const d = new Date(now)
      return pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds())
    }
    function clockOf(ms) {
      if (ms == null) return '--:--:--'
      return timestamps(ms)
    }
    function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)) }
    function num(v) { return typeof v === 'number' && isFinite(v) ? v : null }
    // 百分比: 小值多给两位小数, 避免 0.02% 被显示成 0.0%
    function fmtPct(v) {
      if (v == null || !isFinite(v)) return '--'
      return v.toFixed(v < 10 ? 2 : 1)
    }
    function fmtBytes(b) {
      if (b == null || !isFinite(b)) return '--'
      const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB']
      let v = Math.abs(b)
      let i = 0
      while (v >= 1024 && i < units.length - 1) { v /= 1024; i += 1 }
      return (b < 0 ? '-' : '') + (v >= 100 || i === 0 ? v.toFixed(0) : v.toFixed(v >= 10 ? 1 : 2)) + ' ' + units[i]
    }
    // 速率: 内部统一用 bit/s(与云控制台"网络流量"口径一致)
    function fmtBps(bps) {
      if (bps == null || !isFinite(bps)) return '--'
      const units = ['bit/s', 'Kbit/s', 'Mbit/s', 'Gbit/s']
      let v = Math.abs(bps)
      let i = 0
      while (v >= 1000 && i < units.length - 1) { v /= 1000; i += 1 }
      return (v >= 100 || i === 0 ? v.toFixed(0) : v.toFixed(v >= 10 ? 1 : 2)) + ' ' + units[i]
    }
    function fmtUptime(sec) {
      if (sec == null || !isFinite(sec) || sec < 0) return '--'
      const d = Math.floor(sec / 86400)
      const h = Math.floor((sec % 86400) / 3600)
      const m = Math.floor((sec % 3600) / 60)
      if (d > 0) return d + ' 天 ' + h + ' 小时 ' + m + ' 分'
      if (h > 0) return h + ' 小时 ' + m + ' 分'
      return m + ' 分 ' + Math.floor(sec % 60) + ' 秒'
    }
    function niceMax(v) {
      if (!(v > 0)) return 1
      const exp = Math.pow(10, Math.floor(Math.log10(v)))
      const f = v / exp
      const nice = f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10
      return nice * exp
    }
    function copyText(text) {
      const s = String(text == null ? '' : text)
      try {
        if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
          return navigator.clipboard.writeText(s).then(function () { return true }, function () { return legacyCopy(s) })
        }
      } catch (e) { /* 落到 legacyCopy */ }
      return Promise.resolve(legacyCopy(s))
    }
    function legacyCopy(s) {
      try {
        const ta = document.createElement('textarea')
        ta.value = s
        ta.style.position = 'fixed'
        ta.style.opacity = '0'
        document.body.appendChild(ta)
        ta.select()
        const ok = document.execCommand('copy')
        document.body.removeChild(ta)
        return ok
      } catch (e) { return false }
    }

    // ---------- 面板侧预检(双保险, 真源是 host 的 DANGEROUS_PATTERNS —— lib/common.js;
    //            面板仅做快速提示, 最终拦截始终由 host 完成。
    //            修改模式时请与 DANGEROUS_PATTERNS 保持同步。) ----------
    function isDangerousCommand(cmd) {
      const c = String(cmd || '')
      return /(^|[;&|]\s*)rm\s+-[a-zA-Z]*(?:r[a-zA-Z]*f|f[a-zA-Z]*r)/.test(c) ||
        /(^|[;&|]\s*|\b)(shutdown|poweroff|reboot|halt)\b/.test(c) ||
        /\bmkfs(\.[a-z0-9]+)?\s/.test(c) || /\bdd\b\s+(if=|of=\/dev\/)/.test(c) ||
        /\binit\s+[06]\b/.test(c) || /\bsystemctl\s+(stop|disable|mask)\b/.test(c) ||
        /\bservice\s+[a-z0-9_.-]+\s+stop\b/.test(c) || /\biptables\s+-[FX]\b/.test(c) ||
        /\b(userdel|groupdel)\b/.test(c)
    }

    // ---------- 诊断输出解析(既有能力) ----------
    function parseDisk(text) {
      const rows = []
      const lines = String(text).split('\n')
      for (const line of lines) {
        const m = /(\d+)%\s+(\/[^\s]+)\s*$/.exec(line)
        if (m != null) rows.push({ mount: m[2], pct: Number(m[1]) })
      }
      return rows
    }
    function parseMem(text) {
      const line = String(text).split('\n').find((l) => /^Mem:/i.test(l.trim()))
      if (line == null) return null
      const nums = line.trim().split(/\s+/).slice(1).map((x) => Number(x)).filter((n) => Number.isFinite(n) && n >= 0)
      if (nums.length < 2) return null
      const total = nums[0]
      const used = nums[1]
      return { total, used, pct: total > 0 ? Math.round((used / total) * 100) : 0 }
    }

    // ========================================================================
    // 指标采样: 一条只读命令, 两次 /proc 快照相隔 1s → 浏览器侧算速率与使用率
    // ========================================================================
    var METRICS_CMD = [
      'echo "##S1##"',
      'grep -E "^cpu[0-9]* " /proc/stat',
      'cat /proc/net/dev',
      'cat /proc/diskstats',
      'sleep 1',
      'echo "##S2##"',
      'grep -E "^cpu[0-9]* " /proc/stat',
      'cat /proc/net/dev',
      'cat /proc/diskstats',
      'echo "##MEM##"',
      'grep -E "^(MemTotal|MemAvailable|MemFree|Buffers|Cached|SwapTotal|SwapFree):" /proc/meminfo',
      'echo "##DISK##"',
      'df -k -P 2>/dev/null',
      'echo "##LOAD##"',
      'cat /proc/loadavg',
      'echo "##UP##"',
      'cat /proc/uptime',
      'echo "##NPROC##"',
      'nproc',
      'echo "##HOST##"',
      'hostname',
      'uname -srm',
      'echo "##OS##"',
      'grep -E "^(PRETTY_NAME|VERSION)=" /etc/os-release 2>/dev/null',
      'echo "##CPUINFO##"',
      'grep -m1 "model name" /proc/cpuinfo 2>/dev/null',
      'echo "##CONN##"',
      'ss -tan 2>/dev/null | tail -n +2 | wc -l',
      'ss -tan state established 2>/dev/null | tail -n +2 | wc -l',
      'echo "##TOP##"',
      'ps -eo comm,pcpu,pmem --sort=-pcpu 2>/dev/null | head -6',
      'echo "##META##"',
      'T=$(curl -s -X PUT -H "X-aliyun-ecs-metadata-token-ttl-seconds: 60" --max-time 2 http://100.100.100.200/latest/api/token 2>/dev/null); ' +
      'if [ -n "$T" ]; then for k in instance-id region-id zone-id private-ipv4 hostname; do printf "%s=" "$k"; ' +
      'curl -s -H "X-aliyun-ecs-metadata-token: $T" --max-time 2 "http://100.100.100.200/latest/meta-data/$k"; echo; done; fi',
      'echo "##END##"',
    ].join('; ')

    function splitSections(text) {
      const out = {}
      const parts = String(text == null ? '' : text).split(/##([A-Z0-9]+)##/)
      for (let i = 1; i + 1 < parts.length; i += 2) out[parts[i]] = parts[i + 1]
      return out
    }
    function parseCpuStat(text) {
      const res = { total: null, cores: [] }
      const lines = String(text == null ? '' : text).split('\n')
      for (const raw of lines) {
        const line = raw.trim()
        if (!/^cpu/.test(line)) continue
        const parts = line.split(/\s+/)
        const name = parts[0]
        const nums = parts.slice(1).map(Number)
        if (nums.length < 4 || nums.some((n) => !isFinite(n))) continue
        const rec = {
          name: name,
          user: nums[0], nice: nums[1], system: nums[2], idle: nums[3],
          iowait: nums[4] || 0, irq: nums[5] || 0, softirq: nums[6] || 0, steal: nums[7] || 0,
        }
        rec.total = rec.user + rec.nice + rec.system + rec.idle + rec.iowait + rec.irq + rec.softirq + rec.steal
        rec.idleAll = rec.idle + rec.iowait
        if (name === 'cpu') res.total = rec
        else res.cores.push(rec)
      }
      return res
    }
    // 两次快照之间的 CPU 使用率(%), 以及 user/system/iowait 拆分
    function cpuUsageOf(a, b) {
      if (a == null || b == null) return null
      const dt = b.total - a.total
      if (!(dt > 0)) return null
      return clamp(100 * (1 - (b.idleAll - a.idleAll) / dt), 0, 100)
    }
    function cpuBreakOf(a, b) {
      if (a == null || b == null) return null
      const dt = b.total - a.total
      if (!(dt > 0)) return null
      const pct = (x, y) => clamp(100 * (y - x) / dt, 0, 100)
      return {
        user: pct(a.user + a.nice, b.user + b.nice),
        system: pct(a.system + a.irq + a.softirq, b.system + b.irq + b.softirq),
        iowait: pct(a.iowait, b.iowait),
        steal: pct(a.steal, b.steal),
        idle: pct(a.idleAll, b.idleAll),
      }
    }
    function parseNetDev(text) {
      const rows = []
      const lines = String(text == null ? '' : text).split('\n')
      for (const raw of lines) {
        const line = raw.trim()
        if (line.indexOf(':') < 0) continue
        const idx = line.indexOf(':')
        const name = line.slice(0, idx).trim()
        if (name === '' || name === 'Inter-' || name === 'face') continue
        const nums = line.slice(idx + 1).trim().split(/\s+/).map(Number)
        if (nums.length < 16 || nums.some((n) => !isFinite(n))) continue
        rows.push({ name: name, rxBytes: nums[0], rxPackets: nums[1], txBytes: nums[8], txPackets: nums[9] })
      }
      return rows
    }
    function parseDiskStats(text) {
      const rows = []
      const lines = String(text == null ? '' : text).split('\n')
      for (const raw of lines) {
        const parts = raw.trim().split(/\s+/)
        if (parts.length < 14) continue
        const name = parts[2]
        const nums = parts.slice(3).map(Number)
        if (nums.some((n) => !isFinite(n))) continue
        rows.push({ name: name, reads: nums[0], sectorsRead: nums[2], writes: nums[4], sectorsWritten: nums[6] })
      }
      return rows
    }
    function parseMemInfo(text) {
      const out = {}
      const lines = String(text == null ? '' : text).split('\n')
      for (const raw of lines) {
        const m = /^([A-Za-z]+):\s+(\d+)/.exec(raw.trim())
        if (m != null) out[m[1]] = Number(m[2])
      }
      return out
    }
    // df -k -P / df -h 通用: 认表头 "Filesystem", 之后每行 6 列
    function parseDfRows(text) {
      const rows = []
      const lines = String(text == null ? '' : text).split('\n')
      let started = false
      for (const raw of lines) {
        const line = raw.trim()
        if (!started) {
          if (/^Filesystem\s/i.test(line)) started = true
          continue
        }
        if (line === '') continue
        const m = /^(\S+)\s+(\S+)\s+(\S+)\s+(\S+)\s+(\d+)%\s+(.+)$/.exec(line)
        if (m == null) continue
        rows.push({ fs: m[1], size: m[2], used: m[3], avail: m[4], pct: Number(m[5]), mount: m[6].trim() })
      }
      return rows
    }
    // df -k 的数值列是 KB; df -h 带单位后缀 —— 统一换算成 KB
    function sizeToKb(text) {
      const s = String(text == null ? '' : text).trim()
      const m = /^([0-9.]+)([KMGTP]?)i?B?$/i.exec(s)
      if (m == null) return null
      const v = Number(m[1])
      if (!isFinite(v)) return null
      const unit = (m[2] || '').toUpperCase()
      const mul = unit === 'K' ? 1 : unit === 'M' ? 1024 : unit === 'G' ? 1048576 : unit === 'T' ? 1073741824 : unit === 'P' ? 1099511627776 : 1
      return v * mul
    }
    function pickPrimaryIface(ifaces) {
      const real = ifaces.filter((i) => i.name !== 'lo' && !/^(docker|br-|veth|virbr|cni|flannel)/.test(i.name))
      const phys = real.filter((i) => /^(eth|ens|enp|eno|em)\d*/.test(i.name))
      if (phys.length > 0) return phys[0]
      if (real.length > 0) return real[0]
      return ifaces.length > 0 ? ifaces[0] : null
    }

    /** 把一次采样输出解析成结构化指标; 任何段落缺失都降级为 null, 不抛错。 */
    function parseMetrics(output, at) {
      const sec = splitSections(output)
      const s1 = parseCpuStat(sec.S1)
      const s2 = parseCpuStat(sec.S2)

      const cpu = cpuUsageOf(s1.total, s2.total)
      const cpuBreak = cpuBreakOf(s1.total, s2.total)
      const cores = []
      const coreCount = Math.min(s1.cores.length, s2.cores.length)
      for (let i = 0; i < coreCount; i++) {
        const u = cpuUsageOf(s1.cores[i], s2.cores[i])
        if (u != null) cores.push(u)
      }

      // 网络: 两次快照相隔约 1s, 速率 = 差值 / 实测间隔
      const n1 = parseNetDev(sec.S1)
      const n2 = parseNetDev(sec.S2)
      const ifaces = []
      for (const cur of n2) {
        const prev = n1.find((x) => x.name === cur.name)
        if (prev == null) continue
        ifaces.push({
          name: cur.name,
          rxBytes: cur.rxBytes, txBytes: cur.txBytes,
          rxBps: Math.max(0, (cur.rxBytes - prev.rxBytes) * 8),
          txBps: Math.max(0, (cur.txBytes - prev.txBytes) * 8),
          rxPps: Math.max(0, cur.rxPackets - prev.rxPackets),
          txPps: Math.max(0, cur.txPackets - prev.txPackets),
        })
      }
      const primary = pickPrimaryIface(ifaces)
      const net = primary != null
        ? { iface: primary.name, rxBps: primary.rxBps, txBps: primary.txBps, rxBytes: primary.rxBytes, txBytes: primary.txBytes }
        : { iface: '', rxBps: null, txBps: null, rxBytes: null, txBytes: null }

      // 磁盘 IO: 只认整盘(排除分区与 loop/ram)
      const d1 = parseDiskStats(sec.S1)
      const d2 = parseDiskStats(sec.S2)
      let ioRead = 0
      let ioWrite = 0
      let ioReadIops = 0
      let ioWriteIops = 0
      let ioSeen = false
      for (const cur of d2) {
        if (!/^(vd[a-z]+|xvd[a-z]+|sd[a-z]+|nvme\d+n\d+)$/.test(cur.name)) continue
        const prev = d1.find((x) => x.name === cur.name)
        if (prev == null) continue
        ioSeen = true
        ioRead += Math.max(0, (cur.sectorsRead - prev.sectorsRead) * 512)
        ioWrite += Math.max(0, (cur.sectorsWritten - prev.sectorsWritten) * 512)
        ioReadIops += Math.max(0, cur.reads - prev.reads)
        ioWriteIops += Math.max(0, cur.writes - prev.writes)
      }

      // 内存
      const mem = parseMemInfo(sec.MEM)
      const memTotalKb = num(mem.MemTotal)
      const memAvailKb = mem.MemAvailable != null ? num(mem.MemAvailable) : num(mem.MemFree)
      const memUsedKb = memTotalKb != null && memAvailKb != null ? Math.max(0, memTotalKb - memAvailKb) : null
      const memPct = memTotalKb != null && memTotalKb > 0 && memUsedKb != null ? (memUsedKb / memTotalKb) * 100 : null
      const swapTotalKb = num(mem.SwapTotal)
      const swapFreeKb = num(mem.SwapFree)

      // 磁盘容量: 只取真实块设备(排除 tmpfs / overlay / squashfs)
      const allDf = parseDfRows(sec.DISK)
      const disks = allDf
        .filter((r) => /^\/dev\//.test(r.fs))
        .map((r) => ({
          fs: r.fs, mount: r.mount, pct: r.pct,
          totalKb: sizeToKb(r.size), usedKb: sizeToKb(r.used), availKb: sizeToKb(r.avail),
        }))
      const rootDisk = disks.find((d) => d.mount === '/') ||
        disks.slice().sort((a, b) => (b.usedKb || 0) - (a.usedKb || 0))[0] || null

      const loadParts = String(sec.LOAD == null ? '' : sec.LOAD).trim().split(/\s+/).map(Number)
      const load = loadParts.length >= 3 && loadParts.slice(0, 3).every((n) => isFinite(n))
        ? [loadParts[0], loadParts[1], loadParts[2]] : null

      const upParts = String(sec.UP == null ? '' : sec.UP).trim().split(/\s+/)
      const uptime = upParts.length > 0 && isFinite(Number(upParts[0])) ? Number(upParts[0]) : null

      const nprocRaw = String(sec.NPROC == null ? '' : sec.NPROC).trim()
      const nproc = /^\d+$/.test(nprocRaw) ? Number(nprocRaw) : null

      const hostLines = String(sec.HOST == null ? '' : sec.HOST).trim().split('\n').map((x) => x.trim()).filter(Boolean)
      const osText = String(sec.OS == null ? '' : sec.OS)
      const pretty = /PRETTY_NAME="?([^"\n]+)"?/.exec(osText)
      const cpuModel = String(sec.CPUINFO == null ? '' : sec.CPUINFO).split(':').slice(1).join(':').trim()

      const connLines = String(sec.CONN == null ? '' : sec.CONN).trim().split('\n').map((x) => Number(x.trim()))
      const conn = connLines.length >= 2 && connLines.every((n) => isFinite(n))
        ? { total: connLines[0], established: connLines[1] } : null

      const top = []
      const topLines = String(sec.TOP == null ? '' : sec.TOP).trim().split('\n')
      for (const raw of topLines) {
        const m = /^(\S+)\s+([0-9.]+)\s+([0-9.]+)$/.exec(raw.trim())
        if (m == null) continue
        top.push({ name: m[1], cpu: Number(m[2]), mem: Number(m[3]) })
      }

      // IMDS: 只接受安全字符, 防止 404 HTML 混进来
      const meta = {}
      const metaLines = String(sec.META == null ? '' : sec.META).trim().split('\n')
      for (const raw of metaLines) {
        const idx = raw.indexOf('=')
        if (idx <= 0) continue
        const k = raw.slice(0, idx).trim()
        const v = raw.slice(idx + 1).trim()
        if (/^[a-z0-9-]+$/.test(k) && /^[A-Za-z0-9._:-]{1,64}$/.test(v)) meta[k] = v
      }

      return {
        at: at,
        cpu: cpu, cpuCores: cores, cpuBreak: cpuBreak,
        mem: {
          pct: memPct, totalKb: memTotalKb, usedKb: memUsedKb, availKb: memAvailKb,
          cachedKb: num(mem.Cached), buffersKb: num(mem.Buffers),
          swapTotalKb: swapTotalKb, swapUsedKb: swapTotalKb != null && swapFreeKb != null ? Math.max(0, swapTotalKb - swapFreeKb) : null,
        },
        disk: rootDisk,
        disks: disks,
        net: net,
        ifaces: ifaces,
        io: ioSeen ? { readBps: ioRead, writeBps: ioWrite, readIops: ioReadIops, writeIops: ioWriteIops } : null,
        load: load,
        uptime: uptime,
        nproc: nproc,
        host: {
          hostname: hostLines[0] || null,
          kernel: hostLines[1] || null,
          os: pretty != null ? pretty[1] : null,
          cpuModel: cpuModel !== '' ? cpuModel : null,
        },
        conn: conn,
        top: top,
        meta: meta,
      }
    }

    // ---------- 指标时间序列: 内存(ref) + localStorage ----------
    var SERIES_MAX = 90
    var SERIES_KEY = 'wbecs-metrics-cache:v1'
    function reducePoint(s) {
      return {
        t: s.at,
        cpu: s.cpu,
        mem: s.mem != null ? s.mem.pct : null,
        disk: s.disk != null ? s.disk.pct : null,
        rx: s.net != null ? s.net.rxBps : null,
        tx: s.net != null ? s.net.txBps : null,
        ioR: s.io != null ? s.io.readBps : null,
        ioW: s.io != null ? s.io.writeBps : null,
        load1: s.load != null ? s.load[0] : null,
        conn: s.conn != null ? s.conn.total : null,
      }
    }
    function loadSeriesCache() {
      try {
        if (typeof localStorage === 'undefined') return {}
        const raw = localStorage.getItem(SERIES_KEY)
        if (raw == null) return {}
        const j = JSON.parse(raw)
        if (j == null || typeof j !== 'object' || Array.isArray(j)) return {}
        const out = {}
        for (const id of Object.keys(j)) {
          const entry = j[id]
          if (entry == null || !Array.isArray(entry.points)) continue
          out[id] = {
            points: entry.points.filter((p) => p != null && typeof p.t === 'number').slice(-SERIES_MAX),
            latest: null, err: '', busy: false, at: 0,
          }
        }
        return out
      } catch (e) { return {} }
    }
    function saveSeriesCache(store) {
      try {
        if (typeof localStorage === 'undefined') return
        const slim = {}
        for (const id of Object.keys(store)) {
          slim[id] = { points: (store[id].points || []).slice(-SERIES_MAX) }
        }
        localStorage.setItem(SERIES_KEY, JSON.stringify(slim))
      } catch (e) { /* 配额/隐私模式下静默跳过 */ }
    }

    // ---------- SVG 曲线 ----------
    function buildPath(values, w, h, max) {
      const pts = []
      const n = values.length
      const step = n > 1 ? w / (n - 1) : 0
      const top = max > 0 ? max : 1
      for (let i = 0; i < n; i++) {
        const v = values[i]
        if (v == null || !isFinite(v)) continue
        const x = n > 1 ? i * step : w / 2
        const y = h - clamp(v / top, 0, 1) * h
        pts.push({ x: x, y: y })
      }
      if (pts.length === 0) return { line: '', area: '' }
      const line = pts.map((p, i) => (i === 0 ? 'M' : 'L') + p.x.toFixed(2) + ' ' + p.y.toFixed(2)).join(' ')
      const first = pts[0]
      const last = pts[pts.length - 1]
      const area = line + ' L' + last.x.toFixed(2) + ' ' + h + ' L' + first.x.toFixed(2) + ' ' + h + ' Z'
      return { line: line, area: area }
    }
    /** 迷你曲线(指标磁贴用): 无坐标轴, 只有走势。 */
    function Sparkline(props) {
      const points = props.points || []
      const values = points.map((p) => p[props.keyName])
      const max = props.max != null ? props.max : niceMax(Math.max.apply(null, values.filter((v) => v != null).concat([0])))
      const d = buildPath(values, 100, 30, max)
      const color = props.color || 'var(--wb-s1)'
      const id = 'wbecs-spark-' + props.keyName
      if (d.line === '') {
        return el('svg', { className: 'wbecs-tile-spark', viewBox: '0 0 100 30', preserveAspectRatio: 'none', width: '100%', height: '34' })
      }
      return el('svg', { className: 'wbecs-tile-spark', viewBox: '0 0 100 30', preserveAspectRatio: 'none', width: '100%', height: '34' },
        el('defs', null,
          el('linearGradient', { id: id, x1: '0', y1: '0', x2: '0', y2: '1' },
            el('stop', { offset: '0%', stopColor: color, stopOpacity: '0.28' }),
            el('stop', { offset: '100%', stopColor: color, stopOpacity: '0.0' }))),
        el('path', { d: d.area, fill: 'url(#' + id + ')', stroke: 'none' }),
        el('path', { d: d.line, fill: 'none', stroke: color, strokeWidth: '1.6', vectorEffect: 'non-scaling-stroke', strokeLinejoin: 'round' }))
    }
    /** 带坐标轴与悬停提示的面积曲线(监控页用)。 */
    function ChartCard(props) {
      const [hover, setHover] = React.useState(null)
      const points = props.points || []
      const series = props.series || []
      const h = props.height || 150
      const allValues = []
      for (const s of series) for (const p of points) { const v = p[s.key]; if (v != null && isFinite(v)) allValues.push(v) }
      const max = props.max != null ? props.max : niceMax(Math.max.apply(null, allValues.concat([0])))
      const fmt = props.format || function (v) { return v == null ? '--' : String(v) }
      const latest = points.length > 0 ? points[points.length - 1] : null
      const onMove = function (ev) {
        if (points.length === 0) return
        const rect = ev.currentTarget.getBoundingClientRect()
        const ratio = clamp((ev.clientX - rect.left) / (rect.width || 1), 0, 1)
        const idx = Math.round(ratio * (points.length - 1))
        setHover({ idx: idx, ratio: ratio })
      }
      const hp = hover != null ? points[hover.idx] : null
      return el('div', { className: 'wbecs-chart' },
        el('div', { className: 'wbecs-chart-head' },
          el('span', { className: 'wbecs-chart-title' }, props.title),
          el('span', { className: 'wbecs-chart-legend' },
            series.map((s) => el('span', { key: s.key },
              el('i', { className: 'wbecs-legend-dot', style: { background: s.color } }),
              s.label + ' ' + (latest != null ? fmt(latest[s.key]) : '--'))))),
        el('div', {
          className: 'wbecs-chart-body', style: { height: h + 'px' },
          onMouseMove: onMove, onMouseLeave: function () { setHover(null) },
        },
          el('div', { className: 'wbecs-chart-grid' }, el('i', null), el('i', null), el('i', null)),
          el('div', { className: 'wbecs-chart-ylabels' },
            el('span', null, fmt(max)), el('span', null, fmt(max / 2)), el('span', null, fmt(0))),
          el('svg', {
            viewBox: '0 0 100 ' + h, preserveAspectRatio: 'none',
            style: { position: 'absolute', inset: 0, width: '100%', height: '100%' },
          },
            series.map((s) => {
              const d = buildPath(points.map((p) => p[s.key]), 100, h, max)
              if (d.line === '') return null
              const gid = 'wbecs-grad-' + props.id + '-' + s.key
              return el('g', { key: s.key },
                el('defs', null,
                  el('linearGradient', { id: gid, x1: '0', y1: '0', x2: '0', y2: '1' },
                    el('stop', { offset: '0%', stopColor: s.color, stopOpacity: '0.26' }),
                    el('stop', { offset: '100%', stopColor: s.color, stopOpacity: '0.02' }))),
                el('path', { d: d.area, fill: 'url(#' + gid + ')', stroke: 'none' }),
                el('path', {
                  d: d.line, fill: 'none', stroke: s.color, strokeWidth: '1.8',
                  vectorEffect: 'non-scaling-stroke', strokeLinejoin: 'round',
                }))
            })),
          hover != null && hp != null
            ? el('div', { className: 'wbecs-chart-hover', style: { left: (hover.ratio * 100) + '%' } })
            : null,
          hover != null && hp != null
            ? el('div', {
              className: 'wbecs-chart-tip',
              style: { left: (hover.ratio > 0.62 ? hover.ratio * 100 - 4 : hover.ratio * 100 + 2) + '%', transform: hover.ratio > 0.62 ? 'translateX(-100%)' : 'none' },
            },
              el('div', { style: { color: 'var(--wb-label3)', marginBottom: 2 } }, clockOf(hp.t)),
              series.map((s) => el('div', { key: s.key },
                el('i', { className: 'wbecs-legend-dot', style: { background: s.color } }),
                s.label + ' ' + fmt(hp[s.key]))))
            : null),
        el('div', { className: 'wbecs-chart-foot' },
          el('span', null, points.length > 0 ? clockOf(points[0].t) : '--'),
          el('span', null, points.length > 0 ? points.length + ' 个采样点' : '暂无采样'),
          el('span', null, points.length > 0 ? clockOf(points[points.length - 1].t) : '--')))
    }

    // ---------- 状态缓存: 模块级 + localStorage(3 分钟 TTL) —— 面板秒开 ----------
    let lastStatus = null
    function readCachedStatus() {
      if (lastStatus !== null) return lastStatus
      try {
        if (typeof localStorage === 'undefined') return null
        const raw = localStorage.getItem('wbecs-status-cache')
        if (raw == null) return null
        const j = JSON.parse(raw)
        if (j != null && j.at != null && (Date.now() - j.at) < 180000 && j.value != null) {
          return Object.assign({}, j.value, { cached_at: j.at })
        }
      } catch (e) { /* localStorage 不可用时静默跳过 */ }
      return null
    }
    function rememberStatus(value, at) {
      lastStatus = value
      try {
        if (typeof localStorage === 'undefined') return
        localStorage.setItem('wbecs-status-cache', JSON.stringify({ at: at != null ? at : Date.now(), value }))
      } catch (e2) { /* 同上 */ }
    }

    var TABS = [
      { id: 'basic', label: '基本信息' },
      { id: 'monitor', label: '监控' },
      { id: 'exec', label: '远程命令' },
      { id: 'deploy', label: '发布与跑书' },
      { id: 'sessions', label: '会话' },
      { id: 'timeline', label: '操作时间线' },
    ]
    var STATUS_TEXT = { Running: '运行中', Stopped: '已停止', Starting: '启动中', Stopping: '停止中' }
    function statusText(status) { return STATUS_TEXT[status] != null ? STATUS_TEXT[status] : String(status || '未知') }
    function statusClass(status) {
      return status === 'Running' ? 'wbecs-badge wbecs-badge-ok'
        : (status === 'Stopped' ? 'wbecs-badge wbecs-badge-warn' : 'wbecs-badge')
    }

    // ========================================================================
    // 全局面板页面(主内容区整页; 左侧入口由 sidebar.panellist 注册)
    // ========================================================================
    function WorkbenchPanel() {
      const [status, setStatus] = React.useState(null)
      const [statusErr, setStatusErr] = React.useState('')
      const [statusBusy, setStatusBusy] = React.useState(false)
      const [region, setRegion] = React.useState('cn-shanghai')
      const [filter, setFilter] = React.useState('')
      const [search, setSearch] = React.useState('')
      const [autoRefresh, setAutoRefresh] = React.useState(false)
      const [instances, setInstances] = React.useState([])
      const [listErr, setListErr] = React.useState('')
      const [listBusy, setListBusy] = React.useState(false)
      const [selected, setSelected] = React.useState([])
      const [execTarget, setExecTarget] = React.useState('')
      const [execCmd, setExecCmd] = React.useState('df -h')
      const [execTimeout, setExecTimeout] = React.useState('30')
      const [execBusy, setExecBusy] = React.useState(false)
      const [execResult, setExecResult] = React.useState(null)
      const [confirmArm, setConfirmArm] = React.useState(false)
      const [history, setHistory] = React.useState([])
      const [diag, setDiag] = React.useState({ open: false, id: '', data: null, err: '', busy: false })
      const [detail, setDetail] = React.useState({ open: false, inst: null, log: '', logBusy: false })
      const [pb, setPb] = React.useState({ open: false, id: '', mode: 'manual', runbookName: '', runbookParams: '', preview: false, form: { local_file: '', remote_path: '', command: 'systemctl restart nginx', health_check: '', force: true, timeout: 120 }, stages: [], busy: false, error: '' })
      // Runbook(v0.6.2): 面板里列出工作区的发布跑书并支持预演/执行。
      // runbook 是**纯数据**(步骤 + 断言 + ${参数} 占位), 脚本本体留在项目仓库。
      const [rb, setRb] = React.useState({ list: [], dir: '', dirOverride: '', busy: false, err: '', target: '', params: '', active: '', preview: null, result: null, runBusy: false, error: '', validate: null, validateFor: '' })
      const [templates, setTemplates] = React.useState([{ name: '重启 nginx', local_file: '', remote_path: '', command: 'systemctl restart nginx', health_check: 'curl -fsS http://127.0.0.1/ || true' }, { name: '重启奶龙容器', local_file: '', remote_path: '', command: 'cd /root/nailonghub && docker compose -f docker-compose.prod.yml restart', health_check: 'curl -fsS http://127.0.0.1/ || true' }])
      const [templName, setTemplName] = React.useState('')
      const [sessions, setSessions] = React.useState([])
      const [sessBusy, setSessBusy] = React.useState(false)
      const [sessMsg, setSessMsg] = React.useState('')
      const [log, setLog] = React.useState([])
      // ---- 控制台形态新增状态 ----
      const [focusId, setFocusId] = React.useState('')
      const [tab, setTab] = React.useState('basic')
      const [mon, setMon] = React.useState({ on: true, interval: 15 })
      const [copied, setCopied] = React.useState('')
      const tabPanelRef = React.useRef(null)
      const seriesRef = React.useRef(null)
      if (seriesRef.current === null) seriesRef.current = loadSeriesCache()
      const samplingRef = React.useRef({})
      const [, setTick] = React.useState(0)
      function pushLog(kind, text) {
        setLog((prev) => [{ t: timestamps(Date.now()), kind, text: String(text).slice(0, 400) }].concat(prev).slice(0, 30))
      }
      async function call(op, args) {
        const res = await rpc(op, args)
        pushLog(op, JSON.stringify((args != null ? args : {})))
        return res
      }
      async function loadStatus(force) {
        setStatusErr('')
        const cached = readCachedStatus()
        if (cached !== null) setStatus(cached)
        setStatusBusy(true)
        try {
          const args = {}
          if (force === true) args.force = true
          const res = await rpc('status', args)
          rememberStatus(res)
          setStatus(res)
        } catch (e) { setStatusErr(String((e && e.message) || e)) } finally { setStatusBusy(false) }
      }
      async function loadInstances(quiet) {
        setListBusy(true)
        if (quiet !== true) setListErr('')
        try {
          const args = { region: region }
          if (filter != null && filter !== '') args.status = filter
          const res = await rpc('list', args)
          if (res != null && res.ok === false) { if (quiet !== true) setListErr(res.error || '查询失败') }
          else { setInstances((res && res.instances) || []); setListErr('') }
        } catch (e) { if (quiet !== true) setListErr(String((e && e.message) || e)) } finally { setListBusy(false) }
      }
      // ---------- 指标采样 ----------
      function touch() { setTick(function (n) { return n + 1 }) }
      function patchSeries(id, patch) {
        const store = seriesRef.current
        const cur = store[id] || { points: [], latest: null, err: '', busy: false, at: 0 }
        const next = Object.assign({}, store)
        next[id] = Object.assign({}, cur, patch)
        seriesRef.current = next
        touch()
      }
      function pushSample(id, sample) {
        const store = seriesRef.current
        const cur = store[id] || { points: [], latest: null, err: '', busy: false, at: 0 }
        const points = cur.points.concat([reducePoint(sample)]).slice(-SERIES_MAX)
        const next = Object.assign({}, store)
        next[id] = { points: points, latest: sample, err: '', busy: false, at: sample.at }
        seriesRef.current = next
        saveSeriesCache(next)
        touch()
      }
      async function sampleOnce(id) {
        if (!id) return
        if (samplingRef.current[id] === true) return
        samplingRef.current[id] = true
        patchSeries(id, { busy: true })
        try {
          const res = await rpc('exec', { instance_id: id, command: METRICS_CMD, timeout: 30, region: region })
          if (res != null && res.ok === true) {
            pushSample(id, parseMetrics(res.output, Date.now()))
          } else {
            patchSeries(id, { busy: false, err: ((res && res.error) || ('采样失败(exit ' + (res && res.exit_code) + ')')) })
          }
        } catch (e) {
          patchSeries(id, { busy: false, err: String((e && e.message) || e) })
        } finally {
          samplingRef.current[id] = false
        }
      }
      async function runExec() {
        if (!execTarget) { setExecResult({ error: '请先在实例表格中点击 [执行] 选择目标实例' }); return }
        if (isDangerousCommand(execCmd)) {
          if (confirmArm !== true) {
            setConfirmArm(true)
            setExecResult({ error: '检测到破坏性命令模式, 再次点击 [执行] 按钮以确认（Host 端仍会二次拦截; 正式流程请联系 Agent 用 ecs_exec 经审批执行）' })
            return
          }
          setConfirmArm(false)
        }
        setExecBusy(true); setExecResult(null)
        try {
          const res = await call('exec', { instance_id: execTarget, command: execCmd, timeout: Number(execTimeout) || 30 })
          setExecResult(res)
          setHistory((prev) => [execCmd].concat(prev.filter((c) => c !== execCmd)).slice(0, 20))
        } catch (e) { setExecResult({ error: String((e && e.message) || e) }) } finally { setExecBusy(false) }
      }
      async function runBatch() {
        if (selected.length === 0) { setExecResult({ error: '请先勾选要批量执行的实例' }); return }
        if (isDangerousCommand(execCmd)) {
          if (confirmArm !== true) { setConfirmArm(true); setExecResult({ error: '检测到破坏性命令模式, 再次点击按钮确认' }); return }
          setConfirmArm(false)
        }
        setExecBusy(true); setExecResult({ batch: [] })
        try {
          const results = []
          for (const id of selected) {
            try {
              const res = await rpc('exec', { instance_id: id, command: execCmd, timeout: Number(execTimeout) || 30 })
              results.push({ instance_id: id, ok: res != null && res.ok === true, error: res != null && res.ok === true ? undefined : ((res && res.error) || 'failed'), output: res != null && res.ok === true ? (res.output || '') : '' })
            } catch (e) { results.push({ instance_id: id, ok: false, error: String((e && e.message) || e) }) }
          }
          setExecResult({ batch: results })
        } finally {
          setExecBusy(false)
        }
      }
      async function runDiag(id) {
        setDiag({ open: true, id, data: null, err: '', busy: true })
        try {
          const res = await rpc('exec', { instance_id: id, command: 'hostname; uname -a; cat /etc/os-release 2>/dev/null | head -3; echo ====LOAD====; uptime; echo ====MEM====; free -m; echo ====DISK====; df -h; echo ====SERVICES====; systemctl --no-pager list-units --type=service --state=running 2>/dev/null | head -25; docker ps --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}" 2>/dev/null; echo ====PROCS====; ps aux --sort=-%mem 2>/dev/null | head -15; echo ====PORTS====; ss -tlnp 2>/dev/null | head -30', timeout: 120 })
          if (res != null && res.ok === true) setDiag({ open: true, id, data: res, err: '', busy: false })
          else setDiag({ open: true, id, data: null, err: ((res && res.error) || '诊断失败'), busy: false })
        } catch (e) { setDiag({ open: true, id, data: null, err: String((e && e.message) || e), busy: false }) }
      }
      function openDetail(inst) {
        setDetail({ open: true, inst, log: '', logBusy: false })
      }
      async function viewLog(inst) {
        setDetail((prev) => ({ ...prev, logBusy: true }))
        try {
          const res = await rpc('exec', { instance_id: inst.instance_id, command: 'journalctl -n 80 --no-pager 2>/dev/null || tail -n 80 /var/log/syslog 2>/dev/null || echo NO_LOG', timeout: 60 })
          setDetail((prev) => ({ ...prev, logBusy: false, log: (res != null && res.ok === true) ? (res.output || '(无日志输出)') : ((res && res.error) || '获取日志失败') }))
        } catch (e) { setDetail((prev) => ({ ...prev, logBusy: false, log: String((e && e.message) || e) })) }
      }
      function applyTemplate(tpl) {
        setPb((prev) => ({ ...prev, form: { ...prev.form, local_file: tpl.local_file, remote_path: tpl.remote_path, command: tpl.command, health_check: tpl.health_check } }))
      }
      function saveTemplate() {
        const name = templName.trim()
        if (name === '') return
        setTemplates((prev) => [{ name: name, ...pb.form }, ...prev.filter((t) => t.name !== name)])
        setTemplName('')
      }
      // ---------- Runbook(v0.6.2): 列出 / 预演 / 执行 ----------
      // 参数文本框是 JSON 对象文本(可留空): 用于替换 runbook 里的 ${name} 占位符。
      function parseRunbookParams(text) {
        const s = String(text == null ? '' : text).trim()
        if (s === '' || s === '{}') return { ok: true, params: undefined }
        try {
          const parsed = JSON.parse(s)
          if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
            return { ok: false, error: '参数必须是 JSON 对象, 例如 {"sha":"abc123"}' }
          }
          return { ok: true, params: parsed }
        } catch (e) {
          return { ok: false, error: '参数不是合法 JSON: ' + String((e && e.message) || e) }
        }
      }
      async function loadRunbooks() {
        setRb((prev) => ({ ...prev, busy: true, err: '' }))
        try {
          const args = rb.dirOverride.trim() !== '' ? { dir: rb.dirOverride.trim() } : {}
          const res = await call('runbook-list', args)
          if (res != null && res.ok === false) setRb((prev) => ({ ...prev, busy: false, err: res.error || '读取 runbook 失败' }))
          else setRb((prev) => ({ ...prev, busy: false, err: '', list: (res && res.runbooks) || [], dir: (res && res.dir) || '' }))
        } catch (e) {
          setRb((prev) => ({ ...prev, busy: false, err: String((e && e.message) || e) }))
        }
      }
      function runbookArgs(name, dryRun) {
        const target = (rb.target || execTarget || '').trim()
        if (target === '') return { error: '请先填写目标实例 ID(查询实例后点行内 [执行] 可带入)' }
        const p = parseRunbookParams(rb.params)
        if (p.ok !== true) return { error: p.error }
        const args = { instance_id: target, runbook: name }
        if (rb.dirOverride.trim() !== '') args.dir = rb.dirOverride.trim()
        if (region != null && region !== '') args.region = region
        if (p.params !== undefined) args.params = p.params
        if (dryRun === true) args.dry_run = true
        return { args: args, target: target }
      }
      async function runRunbook(name, dryRun) {
        const built = runbookArgs(name, dryRun)
        if (built.error !== undefined) { setRb((prev) => ({ ...prev, error: built.error })); return }
        setRb((prev) => ({ ...prev, runBusy: true, error: '', active: name, preview: dryRun === true ? null : prev.preview, result: dryRun === true ? prev.result : null }))
        try {
          const res = await call(dryRun === true ? 'runbook-plan' : 'runbook-run', built.args)
          setRb((prev) => ({
            ...prev,
            runBusy: false,
            preview: dryRun === true ? res : prev.preview,
            result: dryRun === true ? prev.result : res,
            error: (res != null && res.ok === false) ? String(res.error || '执行失败') : '',
          }))
        } catch (e) {
          setRb((prev) => ({ ...prev, runBusy: false, error: String((e && e.message) || e) }))
        }
      }
      // 静态校验(v0.6.3): 不触达实例, 把结构/参数/字段笔误/护栏矛盾一次报全
      async function validateRunbook(name) {
        setRb((prev) => ({ ...prev, runBusy: true, error: '', validate: null, validateFor: name }))
        try {
          const args = { runbook: name }
          if (rb.dirOverride.trim() !== '') args.dir = rb.dirOverride.trim()
          const p = parseRunbookParams(rb.params)
          if (p.ok === true && p.params !== undefined) args.params = p.params
          if (rb.target != null && rb.target.trim() !== '') args.instance_id = rb.target.trim()
          const res = await call('runbook-validate', args)
          setRb((prev) => ({ ...prev, runBusy: false, validate: res, validateFor: name }))
        } catch (e) {
          setRb((prev) => ({ ...prev, runBusy: false, validate: null, error: String((e && e.message) || e) }))
        }
      }
      async function runPublish() {
        // Runbook 模式(v0.6.2): 发布向导直接选一份工作区跑书执行, 走同一条
        // runbook-run 通道(与 Runbook 卡片一致)。
        if (pb.mode === 'runbook') {
          if (pb.runbookName == null || pb.runbookName === '') {
            setPb((prev) => ({ ...prev, error: '请先选择一份 runbook' }))
            return
          }
          const p = parseRunbookParams(pb.runbookParams)
          if (p.ok !== true) { setPb((prev) => ({ ...prev, error: p.error })); return }
          setPb((prev) => ({ ...prev, busy: true, stages: [], error: '', preview: false }))
          try {
            const args = { instance_id: pb.id, runbook: pb.runbookName }
            if (region != null && region !== '') args.region = region
            if (p.params !== undefined) args.params = p.params
            const res = await call('runbook-run', args)
            setPb((prev) => ({ ...prev, busy: false, stages: (res && res.stages) || [], error: (res != null && res.ok === false) ? String(res.error || '执行失败') : '' }))
          } catch (e) {
            setPb((prev) => ({ ...prev, busy: false, stages: [], error: String((e && e.message) || e) }))
          }
          return
        }
        if (isDangerousCommand(pb.form.command) || isDangerousCommand(pb.form.health_check)) {
          setPb((prev) => ({ ...prev, error: '已拦截: 重启/健康检查命令命中破坏性模式' }))
          return
        }
        setPb((prev) => ({ ...prev, busy: true, stages: [], error: '' }))
        try {
          const res = await call('deploy', Object.assign({ instance_id: pb.id }, pb.form))
          setPb((prev) => ({ ...prev, busy: false, stages: (res && res.stages) || [], error: (res != null && res.ok === false && res.error != null) ? res.error : '' }))
        } catch (e) { setPb((prev) => ({ ...prev, busy: false, error: String((e && e.message) || e) })) }
      }
      // 发布向导里的 runbook 预演: 同一份计划渲染成"步骤行"(复用阶段表格)
      async function previewRunbookInPublish() {
        if (pb.runbookName == null || pb.runbookName === '') {
          setPb((prev) => ({ ...prev, error: '请先选择一份 runbook' }))
          return
        }
        const p = parseRunbookParams(pb.runbookParams)
        if (p.ok !== true) { setPb((prev) => ({ ...prev, error: p.error })); return }
        setPb((prev) => ({ ...prev, busy: true, error: '', stages: [], preview: true }))
        try {
          const args = { instance_id: pb.id, runbook: pb.runbookName, dry_run: true }
          if (region != null && region !== '') args.region = region
          if (p.params !== undefined) args.params = p.params
          const res = await call('runbook-plan', args)
          if (res != null && res.ok === false) {
            setPb((prev) => ({ ...prev, busy: false, preview: false, error: String(res.error || '预演失败') }))
            return
          }
          const stages = ((res && res.plan) || []).map((step) => ({
            name: '[' + step.index + '] ' + step.kind + ' · ' + step.name,
            ok: true,
            output: step.command_line + (step.read_only === true ? '  [read_only]' : '') + (step.verify_sha256 === true ? '  [上传后校验 sha256]' : ''),
          }))
          setPb((prev) => ({ ...prev, busy: false, preview: true, stages: stages, error: '' }))
        } catch (e) {
          setPb((prev) => ({ ...prev, busy: false, preview: false, error: String((e && e.message) || e) }))
        }
      }
      async function loadSessions() {
        setSessBusy(true); setSessMsg('')
        try {
          const res = await rpc('session-list', {})
          setSessions(Array.isArray(res) ? res : ((res && res.sessions) || []))
        } catch (e) { setSessMsg(String((e && e.message) || e)) } finally { setSessBusy(false) }
      }
      async function closeSession(id) {
        setSessBusy(true); setSessMsg('')
        try {
          const args = {}
          if (id != null && id !== '') args.session_id = id
          const res = await rpc('session-close', args)
          setSessMsg((res && res.message) || 'ok')
          await loadSessions()
        } catch (e) { setSessMsg(String((e && e.message) || e)) } finally { setSessBusy(false) }
      }

      React.useEffect(() => { loadStatus() }, [])
      React.useEffect(() => { loadRunbooks() }, [])
      // 挂载即查一次实例(控制台形态不该空着等用户点「查询」); 失败时照常显示错误
      React.useEffect(() => { loadInstances(false) }, [])
      // 切标签页时把内容区滚到视野里(头卡与列表在上方, 不滚的话图表会被折叠线挡住)
      const tabFirstRef = React.useRef(true)
      React.useEffect(() => {
        if (tabFirstRef.current === true) { tabFirstRef.current = false; return }
        const node = tabPanelRef.current
        if (node == null || typeof node.scrollIntoView !== 'function') return
        try { node.scrollIntoView({ behavior: 'auto', block: 'start' }) } catch (e) { node.scrollIntoView() }
      }, [tab])
      React.useEffect(() => {
        if (autoRefresh !== true) return
        const timer = window.setInterval(() => { loadInstances(true) }, 30000)
        return () => window.clearInterval(timer)
      }, [autoRefresh, region, filter])
      // 实例列表变化后, 保证"聚焦实例"始终落在现有实例上
      React.useEffect(() => {
        if (instances.length === 0) return
        if (focusId !== '' && instances.some((i) => i.instance_id === focusId)) return
        setFocusId(instances[0].instance_id)
      }, [instances])
      // 指标采样循环: 只对聚焦实例, 面板卸载/切页自动停
      React.useEffect(() => {
        if (focusId === '' || mon.on !== true) return
        let cancelled = false
        let timer = null
        function loop() {
          sampleOnce(focusId).then(function () {
            if (!cancelled) timer = window.setTimeout(loop, Math.max(5, mon.interval) * 1000)
          })
        }
        loop()
        return function () {
          cancelled = true
          if (timer != null) window.clearTimeout(timer)
        }
      }, [focusId, mon.on, mon.interval, region])

      // 弹窗打开期间支持 Esc 关闭(与宿主弹窗行为一致); 弹窗本体在页面滚动容器之外(fixed 相对视口)
      const diagOpen = diag.open === true
      const detailOpen = detail.open === true
      const pbOpen = pb.open === true
      React.useEffect(() => {
        if (!diagOpen && !detailOpen && !pbOpen) return
        function onKeyDown(e) {
          if (e.key !== 'Escape') return
          if (diagOpen) setDiag({ open: false, id: '', data: null, err: '', busy: false })
          else if (detailOpen) setDetail({ open: false, inst: null, log: '', logBusy: false })
          else if (pbOpen) setPb((prev) => ({ ...prev, open: false, stages: [], error: '' }))
        }
        window.addEventListener('keydown', onKeyDown)
        return () => window.removeEventListener('keydown', onKeyDown)
      }, [diagOpen, detailOpen, pbOpen])

      const s = status || {}
      const visible = instances.filter((inst) => {
        const q = search.trim().toLowerCase()
        if (q === '') return true
        return String(inst.instance_id).toLowerCase().includes(q) || String(inst.instance_name).toLowerCase().includes(q)
      })
      const counts = { Running: 0, Stopped: 0, Starting: 0, Stopping: 0 }
      for (const inst of instances) { if (counts[inst.status] != null) counts[inst.status] += 1 }
      const focusInst = instances.find((i) => i.instance_id === focusId) || null
      const series = focusId !== '' ? (seriesRef.current[focusId] || { points: [], latest: null, err: '', busy: false, at: 0 }) : { points: [], latest: null, err: '', busy: false, at: 0 }
      const m = series.latest
      const pts = series.points

      const kv = (k, v) => el('div', { className: 'wbecs-kv' }, el('span', { className: 'k' }, k), el('span', { className: 'v' }, v))
      const metaItem = (k, v) => el('div', { className: 'wbecs-meta-item' }, el('span', { className: 'k' }, k), el('span', { className: 'v' }, v))
      const copyBtn = (text, label) => el('button', {
        className: 'wbecs-btn wbecs-btn-sm',
        title: '复制到剪贴板',
        onClick: function (e) {
          e.stopPropagation()
          copyText(text).then(function (ok) {
            setCopied(ok === true ? text : '')
            window.setTimeout(function () { setCopied('') }, 1200)
          })
        },
      }, copied === text ? '已复制' : (label || '复制'))
      const bar = (label, pct, fill) => el('div', { className: 'wbecs-flex', key: label },
        el('span', { style: { width: 96, fontSize: 12, color: 'var(--wb-label2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, title: label }, label),
        el('div', { className: 'wbecs-bar' },
          el('div', { className: 'wbecs-barFill', style: { width: Math.min(100, pct) + '%', background: pct >= 85 ? 'var(--wb-err)' : pct >= 70 ? 'var(--wb-warn)' : fill } })),
        el('span', { className: 'wbecs-mono', style: { width: 48, textAlign: 'right' } }, pct + '%'))

      // ---------- 1. 页面页头: 标题 + CLI 状态(沿用宿主入口页排版) ----------
      const statusLoading = status === null && statusErr === ''
      const statusPills = [
        el('span', { key: 'cli', className: statusLoading ? 'wbecs-badge' : (s.cli_ok === true ? 'wbecs-badge wbecs-badge-ok' : 'wbecs-badge wbecs-badge-err') },
          el('span', { className: 'wbecs-dot' }), statusLoading ? 'CLI 检测中…' : (s.cli_ok === true ? 'CLI 可用' : 'CLI 不可用')),
        s.version ? el('span', { key: 'ver', className: 'wbecs-badge wbecs-mono' }, String(s.version).slice(0, 28)) : null,
        el('span', { key: 'prof', className: 'wbecs-badge wbecs-mono' },
          statusLoading ? '凭据读取中…' : (s.config_exists === true ? ((s.profile || 'default') + ' · ' + (s.mode || '?')) : '未配置凭据')),
        (s.mode === 'AK' && s.cli_ok === true) ? el('span', { key: 'ak', className: 'wbecs-badge wbecs-badge-warn' }, '长期 AK: 建议 RamRoleArn') : null,
        el('span', { key: 'dm', className: statusLoading ? 'wbecs-badge' : (s.daemon === true ? 'wbecs-badge wbecs-badge-ok' : 'wbecs-badge wbecs-badge-warn') },
          el('span', { className: 'wbecs-dot' }), statusLoading ? 'Daemon 检测中…' : ('Daemon ' + (s.daemon === true ? '运行中' : (s.daemon === false ? '未运行' : '未知')))),
        s.cached_at != null ? el('span', { key: 'at', className: 'wbecs-badge' }, '缓存于 ' + timestamps(s.cached_at)) : null,
        el('button', { key: 'rf', className: 'wbecs-btn wbecs-btn-sm', onClick: () => loadStatus(true), disabled: statusBusy }, statusBusy ? '刷新中…' : '刷新状态'),
      ]
      const rows = []
      const modals = []
      rows.push(el('header', { key: 'page-head', className: 'wbecs-page-head' },
        el('div', null,
          el('h1', { className: 'wbecs-page-title' }, 'Workbench ECS'),
          el('p', { className: 'wbecs-page-sub' }, '云服务器 ECS · 实例、监控与运维')),
        el('div', { className: 'wbecs-page-status' },
          el('div', { className: 'wbecs-pills' }, statusPills))))
      if (statusErr !== '') {
        rows.push(el('div', { key: 'status-err', className: 'wbecs-badge wbecs-badge-err' }, statusErr))
      }

      // ---------- 2. 实例列表 ----------
      rows.push(el('div', { key: 'list', className: 'wbecs-card' },
        el('div', { className: 'wbecs-card-head' },
          el('div', { className: 'wbecs-card-title' }, '实例列表',
            el('span', { className: 'wbecs-card-sub' }, '共 ' + instances.length + ' 台 · 选中 ' + selected.length + ' 台 · 点击行查看控制台视图')),
          el('div', { className: 'wbecs-card-extra' },
            el('label', { className: 'wbecs-flex', style: { fontSize: 12, color: 'var(--wb-label2)', gap: 6 } },
              el('input', { type: 'checkbox', className: 'wbecs-check', checked: autoRefresh, onChange: (e) => setAutoRefresh(e.target.checked) }),
              '30s 自动刷新'))),
        el('div', { className: 'wbecs-row' },
          el('input', { className: 'wbecs-input', list: 'wbecs-regions', value: region, onChange: (e) => setRegion(e.target.value), placeholder: '地域, 如 cn-shanghai' }),
          el('datalist', { id: 'wbecs-regions' }, ['cn-shanghai', 'cn-hangzhou', 'cn-beijing', 'cn-shenzhen', 'cn-guangzhou', 'cn-qingdao', 'cn-zhangjiakou'].map((r) => el('option', { key: r, value: r }))),
          el('select', { className: 'wbecs-select', value: filter, onChange: (e) => setFilter(e.target.value) },
            el('option', { value: '' }, '全部状态'), ['Running', 'Stopped', 'Starting', 'Stopping'].map((st) => el('option', { key: st, value: st }, st))),
          el('input', { className: 'wbecs-input', value: search, onChange: (e) => setSearch(e.target.value), placeholder: '搜索名称/ID', style: { minWidth: 150 } }),
          el('button', { className: 'wbecs-btn wbecs-btn-primary', onClick: () => loadInstances(false), disabled: listBusy }, listBusy ? '查询中…' : '查询')),
        el('div', { className: 'wbecs-strip' },
          ['Running', 'Stopped', 'Starting', 'Stopping'].map((st) => counts[st] > 0
            ? el('span', { key: st, className: 'seg' },
              el('span', { className: 'wbecs-dot', style: { color: st === 'Running' ? 'var(--wb-ok)' : st === 'Stopped' ? 'var(--wb-warn)' : 'var(--wb-brand)' } }),
              statusText(st) + ' ' + counts[st])
            : null)),
        listErr !== '' ? el('div', { className: 'wbecs-badge wbecs-badge-err', style: { marginBottom: 8 } }, listErr) : null,
        visible.length === 0
          ? el('div', { className: 'wbecs-empty' }, listErr !== '' ? '' : '输入地域后点击查询（默认 cn-shanghai）')
          : el('div', { className: 'wbecs-table-wrap' },
            el('table', { className: 'wbecs-table' },
              el('thead', null, el('tr', null,
                el('th', { style: { width: 34 } }, el('input', {
                  type: 'checkbox', className: 'wbecs-check',
                  checked: visible.length > 0 && visible.every((v) => selected.indexOf(v.instance_id) >= 0),
                  onChange: (e) => {
                    if (e.target.checked) setSelected(Array.from(new Set(selected.concat(visible.map((v) => v.instance_id)))))
                    else setSelected(selected.filter((id) => visible.every((v) => v.instance_id !== id)))
                  },
                })),
                ['实例', '状态', '规格', '私网 IP', '公网 IP', '操作系统', '操作'].map((hd) => el('th', { key: hd }, hd)))),
              el('tbody', null, visible.map((inst) => el('tr', {
                key: inst.instance_id,
                className: inst.instance_id === focusId ? 'wbecs-row-focus' : undefined,
                onClick: function () { setFocusId(inst.instance_id) },
              },
                el('td', { onClick: function (e) { e.stopPropagation() } },
                  el('input', {
                    type: 'checkbox', className: 'wbecs-check',
                    checked: selected.indexOf(inst.instance_id) >= 0,
                    onChange: (e) => {
                      if (e.target.checked) setSelected(Array.from(new Set(selected.concat([inst.instance_id]))))
                      else setSelected(selected.filter((id) => id !== inst.instance_id))
                    },
                  })),
                el('td', null, el('div', { className: 'wbecs-cell-name' },
                  el('b', null, inst.instance_name || inst.instance_id),
                  el('span', { className: 'wbecs-mono' }, inst.instance_id))),
                el('td', null, el('span', { className: statusClass(inst.status) },
                  el('span', { className: 'wbecs-dot' }), statusText(inst.status))),
                el('td', { className: 'wbecs-mono' }, inst.instance_type || '-'),
                el('td', { className: 'wbecs-mono' }, inst.private_ip || '-'),
                el('td', { className: 'wbecs-mono' }, inst.public_ip || '-'),
                el('td', null, inst.os_type || '-'),
                el('td', { onClick: function (e) { e.stopPropagation() } },
                  el('div', { className: 'wbecs-actions' },
                    el('button', { className: 'wbecs-btn wbecs-btn-sm', onClick: () => { setExecTarget(inst.instance_id); setFocusId(inst.instance_id); setTab('exec') } }, '执行'),
                    el('button', { className: 'wbecs-btn wbecs-btn-sm', onClick: () => runDiag(inst.instance_id), disabled: diag.busy }, '诊断'),
                    el('button', { className: 'wbecs-btn wbecs-btn-sm', onClick: () => setPb((prev) => ({ ...prev, open: true, id: inst.instance_id })) }, '发布'),
                    el('button', { className: 'wbecs-btn wbecs-btn-sm', onClick: () => openDetail(inst) }, '详情')))))))),
        selected.length > 0
          ? el('div', { className: 'wbecs-row', style: { marginTop: 10, marginBottom: 0, paddingTop: 10, borderTop: '1px solid var(--wb-border1)' } },
            el('span', { className: 'wbecs-badge' }, '批量执行 ' + selected.length + ' 台'),
            el('input', { className: 'wbecs-input', value: execCmd, onChange: (e) => setExecCmd(e.target.value), placeholder: '对勾选实例执行的命令', style: { flex: 1, minWidth: 200 } }),
            el('button', { className: 'wbecs-btn wbecs-btn-primary', onClick: () => { runBatch(); setTab('exec') }, disabled: execBusy }, execBusy ? '执行中…' : '批量执行'))
          : null))

      // ---------- 3. 控制台视图: 实例头卡 + 指标磁贴 + 标签页 ----------
      if (focusInst == null) {
        rows.push(el('div', { key: 'console-empty', className: 'wbecs-card' },
          el('div', { className: 'wbecs-empty' }, '查询到实例后, 在上方列表点击任意一行即可展开该实例的控制台视图(参数 / 指标曲线 / 运维操作)。')))
      } else {
        const panelRows = []
        const netTotal = m != null && m.net != null && m.net.rxBps != null && m.net.txBps != null ? m.net.rxBps + m.net.txBps : null
        const tiles = [
          {
            key: 'cpu', label: 'CPU 使用率', color: 'var(--wb-s1)', max: 100,
            value: m != null && m.cpu != null ? fmtPct(m.cpu) : '--', unit: '%',
            sub: m != null
              ? (m.nproc != null ? m.nproc + ' vCPU' : 'vCPU --') + ' · 负载 ' + (m.load != null ? m.load[0].toFixed(2) : '--')
              : '等待采样',
          },
          {
            key: 'mem', label: '内存使用率', color: 'var(--wb-s2)', max: 100,
            value: m != null && m.mem != null && m.mem.pct != null ? fmtPct(m.mem.pct) : '--', unit: '%',
            sub: m != null && m.mem != null && m.mem.usedKb != null
              ? fmtBytes(m.mem.usedKb * 1024) + ' / ' + fmtBytes(m.mem.totalKb * 1024)
              : '等待采样',
          },
          {
            key: 'disk', label: '云盘使用率', color: 'var(--wb-s3)', max: 100,
            value: m != null && m.disk != null ? fmtPct(m.disk.pct) : '--', unit: '%',
            sub: m != null && m.disk != null
              ? fmtBytes((m.disk.usedKb || 0) * 1024) + ' / ' + fmtBytes((m.disk.totalKb || 0) * 1024) + ' · ' + m.disk.mount
              : '等待采样',
          },
          {
            key: 'net', label: '网络流量', color: 'var(--wb-s6)', max: null,
            value: netTotal != null ? fmtBps(netTotal).split(' ')[0] : '--',
            unit: netTotal != null ? fmtBps(netTotal).split(' ')[1] : 'bit/s',
            sub: m != null && m.net != null && m.net.rxBps != null
              ? '入 ' + fmtBps(m.net.rxBps) + ' · 出 ' + fmtBps(m.net.txBps) + (m.net.iface ? ' · ' + m.net.iface : '')
              : '等待采样',
          },
        ]
        const sparkKey = { cpu: 'cpu', mem: 'mem', disk: 'disk', net: null }
        const hero = el('section', { key: 'hero', className: 'wbecs-hero' },
          el('div', { className: 'wbecs-hero-head' },
            el('div', { className: 'wbecs-hero-idblock' },
              el('div', { className: 'wbecs-hero-title' },
                el('span', { className: 'name' }, focusInst.instance_name || focusInst.instance_id),
                el('span', { className: statusClass(focusInst.status) },
                  el('span', { className: 'wbecs-dot' }), statusText(focusInst.status) + ' · ' + focusInst.status)),
              el('div', { className: 'wbecs-hero-id' },
                el('span', { className: 'wbecs-mono' }, focusInst.instance_id),
                copyBtn(focusInst.instance_id),
                el('span', { className: 'wbecs-badge' }, focusInst.instance_type || '规格未知'),
                el('span', { className: 'wbecs-badge' }, (m != null && m.meta != null && m.meta['zone-id']) ? m.meta['zone-id'] : (focusInst.region_id || '地域未知')))),
            el('div', { className: 'wbecs-hero-actions' },
              el('button', { className: 'wbecs-btn wbecs-btn-primary', onClick: () => { setExecTarget(focusInst.instance_id); setTab('exec') } }, '远程命令'),
              el('button', { className: 'wbecs-btn', onClick: () => runDiag(focusInst.instance_id), disabled: diag.busy }, '一键诊断'),
              el('button', { className: 'wbecs-btn', onClick: () => setPb((prev) => ({ ...prev, open: true, id: focusInst.instance_id })) }, '受控发布'),
              el('button', { className: 'wbecs-btn', onClick: () => openDetail(focusInst) }, '实例详情'),
              el('button', { className: 'wbecs-btn', onClick: () => { openDetail(focusInst); viewLog(focusInst) }, disabled: detail.logBusy }, '查看日志'),
              // 文案恒定; 采样中只在按钮内加一个绝对定位的小圆点, 不占宽度、不影响同行按钮
              el('button', {
                className: 'wbecs-btn' + (series.busy === true ? ' wbecs-btn-sampling' : ''),
                onClick: () => sampleOnce(focusInst.instance_id), disabled: series.busy,
                title: series.busy === true ? '采样中…' : '立即采样',
                'aria-busy': series.busy === true ? 'true' : undefined,
              }, '立即采样'))),
          el('div', { className: 'wbecs-tiles' },
            tiles.map((t) => el('div', { key: t.key, className: 'wbecs-tile' },
              el('div', { className: 'wbecs-tile-label' },
                el('span', { className: 'wbecs-dot', style: { color: t.color } }), t.label),
              el('div', { className: 'wbecs-tile-value' }, t.value, el('span', { className: 'wbecs-tile-unit' }, t.unit)),
              el(Sparkline, {
                points: sparkKey[t.key] != null ? pts : pts.map((p) => ({ t: p.t, v: (p.rx || 0) + (p.tx || 0) })),
                keyName: sparkKey[t.key] != null ? sparkKey[t.key] : 'v',
                max: t.max, color: t.color,
              }),
              el('div', { className: 'wbecs-tile-sub', title: t.sub }, t.sub)))),
          el('div', { className: 'wbecs-hero-meta' },
            metaItem('私网 IP', el('span', { className: 'wbecs-mono' }, focusInst.private_ip || '-')),
            metaItem('公网 IP', el('span', { className: 'wbecs-mono' }, focusInst.public_ip || '-')),
            metaItem('操作系统', (m != null && m.host != null && m.host.os) || focusInst.os_type || '-'),
            metaItem('镜像', el('span', { className: 'wbecs-mono' }, focusInst.image_id || '-')),
            metaItem('主机名', (m != null && m.host != null && m.host.hostname) || '-'),
            metaItem('内核', (m != null && m.host != null && m.host.kernel) || '-'),
            metaItem('运行时间', m != null ? fmtUptime(m.uptime) : '--'),
            metaItem('系统负载', m != null && m.load != null ? m.load.map((x) => x.toFixed(2)).join(' / ') : '--'),
            metaItem('TCP 连接', m != null && m.conn != null ? m.conn.total + ' 个(已建立 ' + m.conn.established + ')' : '--'),
            // 采样时间固定在参数条末尾; 状态只用左侧小圆点表达, 不增减文字也不改变宽度
            metaItem('最近采样', el('span', {
              className: 'wbecs-meta-time' + (series.busy === true ? ' wbecs-meta-busy' : (series.err !== '' ? ' wbecs-meta-err' : '')),
              title: series.err !== '' ? series.err : (series.busy === true ? '采样中…' : '最近采样时间'),
            }, series.at > 0 ? clockOf(series.at) : '--:--:--'))))
        rows.push(hero)
        const onTabKeyDown = function (e, index) {
          let next = -1
          if (e.key === 'ArrowRight') next = (index + 1) % TABS.length
          else if (e.key === 'ArrowLeft') next = (index - 1 + TABS.length) % TABS.length
          else if (e.key === 'Home') next = 0
          else if (e.key === 'End') next = TABS.length - 1
          if (next < 0) return
          e.preventDefault()
          setTab(TABS[next].id)
          const parent = e.currentTarget != null ? e.currentTarget.parentNode : null
          const buttons = parent != null && typeof parent.querySelectorAll === 'function' ? parent.querySelectorAll('[role="tab"]') : []
          if (buttons[next] != null && typeof buttons[next].focus === 'function') buttons[next].focus()
        }
        rows.push(el('nav', { key: 'tabs', className: 'wbecs-tabs', role: 'tablist', 'aria-label': 'Workbench ECS 视图标签' },
          TABS.map((t, index) => el('button', {
            key: t.id, type: 'button', role: 'tab', id: 'wbecs-tab-' + t.id,
            'aria-selected': tab === t.id ? 'true' : 'false', 'aria-controls': 'wbecs-tabpanel',
            tabIndex: tab === t.id ? 0 : -1,
            className: 'wbecs-tab' + (tab === t.id ? ' wbecs-tab-active' : ''),
            onClick: function () { setTab(t.id) },
            onKeyDown: function (e) { onTabKeyDown(e, index) },
          }, t.label))))

        // ---- 标签页: 基本信息 ----
        if (tab === 'basic') {
          let tagsText = ''
          try {
            tagsText = typeof focusInst.tags === 'string'
              ? JSON.stringify(JSON.parse(focusInst.tags || '{}'))
              : JSON.stringify(focusInst.tags || {})
          } catch (e2) { tagsText = String(focusInst.tags || '') }
          const disks = m != null && Array.isArray(m.disks) ? m.disks : []
          const top = m != null && Array.isArray(m.top) ? m.top : []
          panelRows.push(el('div', { key: 'tab-basic', className: 'wbecs-card' },
            el('div', { className: 'wbecs-card-head' },
              el('div', { className: 'wbecs-card-title' }, '实例信息',
                el('span', { className: 'wbecs-card-sub' }, '控制台参数 + 实例内实测')),
              el('div', { className: 'wbecs-card-extra' },
                series.err !== '' ? el('span', { className: 'wbecs-badge wbecs-badge-err' }, series.err) : null)),
            el('div', { className: 'wbecs-kvgrid' },
              kv('实例 ID', el('span', { className: 'wbecs-mono' }, focusInst.instance_id)),
              kv('实例名称', focusInst.instance_name || '-'),
              kv('状态', el('span', { className: statusClass(focusInst.status) },
                el('span', { className: 'wbecs-dot' }), statusText(focusInst.status) + ' · ' + focusInst.status)),
              kv('规格', el('span', { className: 'wbecs-mono' }, focusInst.instance_type || '-')),
              kv('地域 / 可用区', (focusInst.region_id || '-') + ' / ' + ((m != null && m.meta != null && m.meta['zone-id']) || '-')),
              kv('镜像 ID', el('span', { className: 'wbecs-mono' }, focusInst.image_id || '-')),
              kv('操作系统', (m != null && m.host != null && m.host.os) || focusInst.os_type || '-'),
              kv('内核', el('span', { className: 'wbecs-mono' }, (m != null && m.host != null && m.host.kernel) || '-')),
              kv('主机名', el('span', { className: 'wbecs-mono' }, (m != null && m.host != null && m.host.hostname) || '-')),
              kv('CPU 型号', (m != null && m.host != null && m.host.cpuModel) || '-'),
              kv('vCPU / 内存', m != null
                ? (m.nproc != null ? m.nproc + ' 核' : '--') + ' / ' + (m.mem != null && m.mem.totalKb != null ? fmtBytes(m.mem.totalKb * 1024) : '--')
                : '--'),
              kv('Swap', m != null && m.mem != null && m.mem.swapTotalKb != null
                ? fmtBytes((m.mem.swapUsedKb || 0) * 1024) + ' / ' + fmtBytes(m.mem.swapTotalKb * 1024) : '--'),
              kv('私网 IP', el('span', { className: 'wbecs-mono' }, focusInst.private_ip || '-')),
              kv('公网 IP', el('span', { className: 'wbecs-mono' }, focusInst.public_ip || '-')),
              kv('主网卡', (m != null && m.net != null && m.net.iface) || '-'),
              kv('运行时间', m != null ? fmtUptime(m.uptime) : '--'),
              kv('系统负载(1/5/15)', m != null && m.load != null ? m.load.map((x) => x.toFixed(2)).join(' / ') : '--'),
              kv('TCP 连接', m != null && m.conn != null ? m.conn.total + ' 个 · 已建立 ' + m.conn.established : '--'),
              kv('标签', el('span', { className: 'wbecs-mono', style: { fontSize: 11 } }, tagsText || '-'))),
            disks.length > 0
              ? el('div', { style: { marginTop: 16 } },
                el('div', { className: 'wbecs-card-title', style: { marginBottom: 8 } }, '存储',
                  el('span', { className: 'wbecs-card-sub' }, '块设备容量与使用率')),
                el('div', { style: { display: 'flex', flexDirection: 'column', gap: 8 } },
                  disks.map((d) => el('div', { key: d.fs + d.mount, className: 'wbecs-flex', style: { gap: 10 } },
                    el('span', { className: 'wbecs-mono', style: { width: 96, color: 'var(--wb-label2)' } }, d.mount),
                    el('span', { className: 'wbecs-mono', style: { width: 110, color: 'var(--wb-label3)' } }, d.fs),
                    el('div', { className: 'wbecs-bar' },
                      el('div', { className: 'wbecs-barFill', style: { width: Math.min(100, d.pct) + '%', background: d.pct >= 85 ? 'var(--wb-err)' : d.pct >= 70 ? 'var(--wb-warn)' : 'var(--wb-s3)' } })),
                    el('span', { className: 'wbecs-mono', style: { width: 190, textAlign: 'right' } },
                      fmtBytes((d.usedKb || 0) * 1024) + ' / ' + fmtBytes((d.totalKb || 0) * 1024) + ' · ' + d.pct + '%')))))
              : null,
            m != null && m.ifaces != null && m.ifaces.length > 0
              ? el('div', { style: { marginTop: 16 } },
                el('div', { className: 'wbecs-card-title', style: { marginBottom: 8 } }, '网络接口',
                  el('span', { className: 'wbecs-card-sub' }, '本次采样瞬时速率与累计流量')),
                el('div', { className: 'wbecs-table-wrap' },
                  el('table', { className: 'wbecs-table' },
                    el('thead', null, el('tr', null, ['接口', '入速率', '出速率', '入包率', '出包率', '累计入', '累计出'].map((hd) => el('th', { key: hd }, hd)))),
                    el('tbody', null, m.ifaces.map((i) => el('tr', { key: i.name },
                      el('td', { className: 'wbecs-mono' }, i.name),
                      el('td', { className: 'wbecs-mono' }, fmtBps(i.rxBps)),
                      el('td', { className: 'wbecs-mono' }, fmtBps(i.txBps)),
                      el('td', { className: 'wbecs-mono' }, i.rxPps + ' pps'),
                      el('td', { className: 'wbecs-mono' }, i.txPps + ' pps'),
                      el('td', { className: 'wbecs-mono' }, fmtBytes(i.rxBytes)),
                      el('td', { className: 'wbecs-mono' }, fmtBytes(i.txBytes))))))))
              : null,
            top.length > 0
              ? el('div', { style: { marginTop: 16 } },
                el('div', { className: 'wbecs-card-title', style: { marginBottom: 8 } }, 'CPU 占用最高的进程',
                  el('span', { className: 'wbecs-card-sub' }, 'ps 快照, 瞬时值')),
                el('div', { className: 'wbecs-table-wrap' },
                  el('table', { className: 'wbecs-table' },
                    el('thead', null, el('tr', null, ['进程', '%CPU', '%MEM'].map((hd) => el('th', { key: hd }, hd)))),
                    el('tbody', null, top.map((p, i) => el('tr', { key: p.name + i },
                      el('td', { className: 'wbecs-mono' }, p.name),
                      el('td', { className: 'wbecs-mono' }, p.cpu.toFixed(1) + '%'),
                      el('td', { className: 'wbecs-mono' }, p.mem.toFixed(1) + '%')))))))
              : null))
        }

        // ---- 标签页: 监控 ----
        if (tab === 'monitor') {
          const pctFmt = function (v) { return v == null ? '--' : fmtPct(v) + '%' }
          const rateFmt = function (v) { return v == null ? '--' : fmtBps(v) }
          const byteFmt = function (v) { return v == null ? '--' : fmtBytes(v) + '/s' }
          const plainFmt = function (v) { return v == null ? '--' : (Math.round(v * 100) / 100).toString() }
          const recent = pts.slice(-12).slice().reverse()
          panelRows.push(el('div', { key: 'tab-monitor', style: { display: 'flex', flexDirection: 'column', gap: 12 } },
            el('div', { className: 'wbecs-card' },
              el('div', { className: 'wbecs-card-head', style: { marginBottom: 0 } },
                el('div', { className: 'wbecs-card-title' }, '监控',
                  el('span', { className: 'wbecs-card-sub' }, '面板按间隔下发只读采样命令, 曲线保存在本机(最多 ' + SERIES_MAX + ' 点)')),
                el('div', { className: 'wbecs-card-extra' },
                  el('label', { className: 'wbecs-flex', style: { fontSize: 12, color: 'var(--wb-label2)', gap: 6 } },
                    el('input', { type: 'checkbox', className: 'wbecs-check', checked: mon.on, onChange: (e) => setMon((prev) => ({ ...prev, on: e.target.checked })) }),
                    '自动采样'),
                  el('select', {
                    className: 'wbecs-select', value: String(mon.interval), style: { minWidth: 92 },
                    onChange: (e) => setMon((prev) => ({ ...prev, interval: Number(e.target.value) || 15 })),
                  }, [10, 15, 30, 60].map((n) => el('option', { key: n, value: String(n) }, '每 ' + n + ' 秒'))),
                  el('button', {
                    className: 'wbecs-btn wbecs-btn-sm', onClick: () => sampleOnce(focusInst.instance_id), disabled: series.busy,
                    title: series.busy === true ? '采样中…' : '立即采样',
                    'aria-busy': series.busy === true ? 'true' : undefined,
                  }, '立即采样'))),
              series.err !== '' ? el('div', { className: 'wbecs-badge wbecs-badge-err', style: { marginTop: 10 } }, series.err) : null),
            el('div', { className: 'wbecs-charts' },
              el(ChartCard, {
                id: 'cpu', title: 'CPU 使用率', points: pts, max: 100, format: pctFmt,
                series: [{ key: 'cpu', label: 'CPU', color: 'var(--wb-s1)' }],
              }),
              el(ChartCard, {
                id: 'mem', title: '内存使用率', points: pts, max: 100, format: pctFmt,
                series: [{ key: 'mem', label: '内存', color: 'var(--wb-s2)' }],
              }),
              el(ChartCard, {
                id: 'net', title: '网络流量', points: pts, format: rateFmt,
                series: [
                  { key: 'rx', label: '流入', color: 'var(--wb-s1)' },
                  { key: 'tx', label: '流出', color: 'var(--wb-s3)' },
                ],
              }),
              el(ChartCard, {
                id: 'io', title: '磁盘 IO 吞吐', points: pts, format: byteFmt,
                series: [
                  { key: 'ioR', label: '读', color: 'var(--wb-s1)' },
                  { key: 'ioW', label: '写', color: 'var(--wb-s4)' },
                ],
              }),
              el(ChartCard, {
                id: 'load', title: '系统负载(1 分钟)', points: pts, format: plainFmt,
                series: [{ key: 'load1', label: '负载', color: 'var(--wb-s5)' }],
              }),
              el(ChartCard, {
                id: 'conn', title: 'TCP 连接数', points: pts, format: plainFmt,
                series: [{ key: 'conn', label: '连接', color: 'var(--wb-s6)' }],
              })),
            el('div', { className: 'wbecs-card' },
              el('div', { className: 'wbecs-card-head' },
                el('div', { className: 'wbecs-card-title' }, '采样明细',
                  el('span', { className: 'wbecs-card-sub' }, '最近 ' + recent.length + ' 次')),
                el('div', { className: 'wbecs-card-extra' }, el('span', { className: 'wbecs-hint' }, '采样命令为只读, 每次约 1.3 秒'))),
              recent.length === 0
                ? el('div', { className: 'wbecs-empty' }, '暂无采样数据 —— 点击「立即采样」或等待自动采样。')
                : el('div', { className: 'wbecs-table-wrap' },
                  el('table', { className: 'wbecs-table' },
                    el('thead', null, el('tr', null, ['时间', 'CPU', '内存', '云盘', '流入', '流出', 'IO 读', 'IO 写', '负载', 'TCP'].map((hd) => el('th', { key: hd }, hd)))),
                    el('tbody', null, recent.map((p) => el('tr', { key: String(p.t) },
                      el('td', { className: 'wbecs-mono' }, clockOf(p.t)),
                      el('td', { className: 'wbecs-mono' }, p.cpu != null ? fmtPct(p.cpu) + '%' : '--'),
                      el('td', { className: 'wbecs-mono' }, p.mem != null ? fmtPct(p.mem) + '%' : '--'),
                      el('td', { className: 'wbecs-mono' }, p.disk != null ? fmtPct(p.disk) + '%' : '--'),
                      el('td', { className: 'wbecs-mono' }, fmtBps(p.rx)),
                      el('td', { className: 'wbecs-mono' }, fmtBps(p.tx)),
                      el('td', { className: 'wbecs-mono' }, p.ioR != null ? fmtBytes(p.ioR) + '/s' : '--'),
                      el('td', { className: 'wbecs-mono' }, p.ioW != null ? fmtBytes(p.ioW) + '/s' : '--'),
                      el('td', { className: 'wbecs-mono' }, p.load1 != null ? p.load1.toFixed(2) : '--'),
                      el('td', { className: 'wbecs-mono' }, p.conn != null ? String(p.conn) : '--')))))))))
        }

        // ---- 标签页: 远程命令 ----
        if (tab === 'exec') {
          const disks = diag.data != null ? parseDisk(diag.data.output) : []
          const mem = diag.data != null ? parseMem(diag.data.output) : null
          const batchBody = execResult != null && execResult.batch != null
            ? el('table', { className: 'wbecs-table' },
              el('thead', null, el('tr', null, ['实例', '结果', '详情'].map((hd) => el('th', { key: hd }, hd)))),
              el('tbody', null, execResult.batch.map((b) =>
                el('tr', { key: b.instance_id },
                  el('td', { className: 'wbecs-mono' }, b.instance_id),
                  el('td', null, el('span', { className: b.ok === true ? 'wbecs-badge wbecs-badge-ok' : 'wbecs-badge wbecs-badge-err' }, b.ok === true ? 'OK' : 'FAIL')),
                  el('td', { className: 'wbecs-mono' }, b.error != null ? b.error : String(b.output || '').replace(/\n/g, ' ').slice(0, 120))))))
            : null
          panelRows.push(el('div', { key: 'tab-exec', className: 'wbecs-card' },
            el('div', { className: 'wbecs-card-head' },
              el('div', { className: 'wbecs-card-title' }, '远程命令',
                diag.id !== '' && diag.data != null ? el('span', { className: 'wbecs-card-sub' }, '最近诊断: ' + diag.id) : null),
              el('div', { className: 'wbecs-card-extra' },
                el('span', { className: 'wbecs-hint' }, '破坏性命令需二次确认, Host 端仍会拦截'))),
            (diag.data != null && (disks.length > 0 || mem != null))
              ? el('div', { style: { marginBottom: 12, display: 'flex', flexDirection: 'column', gap: 6 } },
                mem != null ? bar('内存 ' + Math.round(mem.used / 1024) + '/' + Math.round(mem.total / 1024) + 'G', mem.pct, 'var(--wb-brand)') : null,
                disks.slice(0, 6).map((d) => bar(d.mount, d.pct, 'var(--wb-brand)')))
              : null,
            el('div', { className: 'wbecs-exec-form' },
              el('input', { className: 'wbecs-input', value: execTarget, onChange: (e) => setExecTarget(e.target.value), placeholder: '目标实例 ID (查询后点 [执行] 选择)' }),
              el('input', { className: 'wbecs-input', list: 'wbecs-history', value: execCmd, onChange: (e) => setExecCmd(e.target.value), placeholder: '命令, 如 df -h' }),
              el('datalist', { id: 'wbecs-history' }, history.map((c) => el('option', { key: c, value: c }))),
              el('input', { className: 'wbecs-input', value: execTimeout, onChange: (e) => setExecTimeout(e.target.value), placeholder: '超时(秒)', style: { minWidth: 84 } }),
              el('button', { className: confirmArm === true ? 'wbecs-btn wbecs-btn-confirm' : 'wbecs-btn wbecs-btn-primary', onClick: runExec, disabled: execBusy }, execBusy ? '执行中…' : (confirmArm === true ? '再次点击确认' : '执行'))),
            execResult != null
              ? el('div', { style: { marginTop: 12 } }, batchBody,
                execResult.batch == null && execResult.error != null
                  ? el('span', { className: 'wbecs-badge wbecs-badge-err' }, execResult.error)
                  : (execResult.batch == null
                    ? el('div', null,
                      el('pre', { className: 'wbecs-pre' }, String(execResult.output || '(无输出)')),
                      el('div', { style: { marginTop: 6 } }, el('span', { className: execResult.exit_code === 0 ? 'wbecs-badge wbecs-badge-ok' : 'wbecs-badge wbecs-badge-err' }, 'exit code: ' + (execResult.exit_code == null ? '?' : execResult.exit_code))),
                      execResult.stderr != null && execResult.stderr !== '' ? el('pre', { className: 'wbecs-pre', style: { marginTop: 6 } }, String(execResult.stderr)) : null)
                    : null))
              : null))
        }

        // ---- 标签页: 发布与跑书 ----
        if (tab === 'deploy') {
          const kindText = (kinds) => (kinds || []).map((k) => k.kind + '×' + k.count).join(' ')
          const rbStageRows = (stages) => (stages || []).map((sg, i) => el('div', { key: String(i), className: 'wbecs-stage' },
            el('span', {
              className: sg.skipped === true ? 'wbecs-badge'
                : (sg.ok === true ? 'wbecs-badge wbecs-badge-ok' : 'wbecs-badge wbecs-badge-err'),
            }, sg.skipped === true ? '跳过' : (sg.ok === true ? '✓' : '✗')),
            el('span', { style: { minWidth: 150 } }, (sg.index != null ? '[' + sg.index + '] ' : '') + sg.name),
            el('div', { style: { flex: 1, minWidth: 0 } },
              el('div', { className: 'wbecs-mono', style: { color: sg.error != null ? 'var(--wb-err)' : 'var(--wb-label2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } },
                sg.error != null ? String(sg.error) : String(sg.output || '').replace(/\n/g, ' ').slice(0, 160)),
              (sg.assertions != null && sg.assertions.length > 0)
                ? el('div', { className: 'wbecs-mono', style: { fontSize: 11, color: 'var(--wb-label2)' } },
                  sg.assertions.map((a) => (a.ok === true ? '✔ ' : '✘ ') + a.check + '(' + a.expected + ')').join('  '))
                : null)))
          const rbPreview = (rb.preview != null && rb.preview.ok !== false && Array.isArray(rb.preview.plan))
            ? el('div', { style: { marginTop: 10, paddingTop: 8, borderTop: '1px solid var(--wb-border1)' } },
              el('div', { style: { marginBottom: 6 } }, el('span', { className: 'wbecs-badge wbecs-badge-ok' },
                '预演 · ' + ((rb.preview.runbook && rb.preview.runbook.name) || rb.active) + ' · ' + rb.preview.total_stage + ' 步(未执行任何命令)')),
              rb.preview.plan.map((p) => el('div', { key: String(p.index), className: 'wbecs-stage' },
                el('span', { className: 'wbecs-badge' }, p.kind),
                el('span', { style: { minWidth: 150 } }, '[' + p.index + '] ' + p.name),
                el('span', { className: 'wbecs-mono', style: { color: 'var(--wb-label2)', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } },
                  p.command_line + (p.read_only === true ? '  [read_only]' : '') + (p.verify_sha256 === true ? '  [校验 sha256]' : '')))))
            : null
          const rbResult = (rb.result != null)
            ? el('div', { style: { marginTop: 10, paddingTop: 8, borderTop: '1px solid var(--wb-border1)' } },
              el('div', { style: { marginBottom: 6 } },
                el('span', { className: rb.result.ok === true ? 'wbecs-badge wbecs-badge-ok' : 'wbecs-badge wbecs-badge-err' },
                  '执行 · ' + ((rb.result.runbook && rb.result.runbook.name) || rb.active) + ' · ' +
                  String(rb.result.done_stage != null ? rb.result.done_stage : 0) + '/' + String(rb.result.total_stage != null ? rb.result.total_stage : 0) +
                  ' 步 · ' + (rb.result.ok === true ? '成功' : '失败')),
                rb.result.aborted === true ? el('span', { className: 'wbecs-badge wbecs-badge-warn', style: { marginLeft: 6 } }, '已中止: ' + String(rb.result.abort_reason || '')) : null),
              rbStageRows(rb.result.stages))
            : null
          const rbValidate = (rb.validate != null && rb.validateFor !== '')
            ? el('div', { style: { marginTop: 10, paddingTop: 8, borderTop: '1px solid var(--wb-border1)' } },
              el('div', { style: { marginBottom: 6 } },
                el('span', {
                  className: (rb.validate.ok === true ? 'wbecs-badge wbecs-badge-ok' : 'wbecs-badge wbecs-badge-err'),
                }, '校验 · ' + rb.validateFor + ' · ' + String(rb.validate.error_count != null ? rb.validate.error_count : 0) + ' 错误 / ' +
                  String(rb.validate.warn_count != null ? rb.validate.warn_count : 0) + ' 提醒'),
                rb.validate.error != null ? el('span', { className: 'wbecs-badge wbecs-badge-err', style: { marginLeft: 6 } }, String(rb.validate.error)) : null,
                el('button', { className: 'wbecs-btn wbecs-btn-sm', style: { marginLeft: 8 }, onClick: () => setRb((prev) => ({ ...prev, validate: null, validateFor: '' })) }, '收起')),
              ((rb.validate.issues || []).length === 0
                ? el('div', { className: 'wbecs-empty' }, '未发现问题。')
                : (rb.validate.issues || []).map((is, i) => el('div', { key: String(i), className: 'wbecs-stage' },
                  el('span', { className: is.level === 'error' ? 'wbecs-badge wbecs-badge-err' : 'wbecs-badge wbecs-badge-warn' },
                    is.level === 'error' ? '错误' : '提醒'),
                  el('span', { className: 'wbecs-mono', style: { flex: 1, whiteSpace: 'normal' } },
                    (is.step != null ? 'steps[' + is.step + '] ' : '') + String(is.message) +
                    (is.code != null ? '  (' + is.code + ')' : ''))))))
            : null
          const rbTable = rb.list.length === 0
            ? el('div', { className: 'wbecs-empty' }, rb.busy === true ? '正在读取 runbook…' : '未发现 runbook —— 在项目仓库的 ' + (rb.dir || '.dsh/workbench-ecs/runbooks') + '/ 下放置 <name>.json 即可')
            : el('div', { className: 'wbecs-table-wrap' },
              el('table', { className: 'wbecs-table' },
                el('thead', null, el('tr', null, ['名称', '说明', '步骤', '类型', '参数占位', '校验', '操作'].map((hd) => el('th', { key: hd }, hd)))),
                el('tbody', null, rb.list.map((item) => el('tr', { key: item.name },
                  el('td', { className: 'wbecs-mono' }, item.name),
                  el('td', null, item.valid === true
                    ? String(item.description || item.display_name || '-')
                    : el('span', { className: 'wbecs-badge wbecs-badge-err' }, String(item.error || '解析失败'))),
                  el('td', null, item.valid === true ? String(item.step_count) + ' 步' : '-'),
                  el('td', { className: 'wbecs-mono', style: { fontSize: 11 } }, item.valid === true ? kindText(item.kinds) : ''),
                  el('td', { className: 'wbecs-mono', style: { fontSize: 11 } }, item.valid === true
                    ? ((item.declared_params || []).map((k) => '${' + k + '}').join(' ') || '-') +
                      ((item.required_params || []).length > 0 ? '  (必填: ' + item.required_params.join(', ') + ')' : '')
                    : ''),
                  el('td', null, item.valid === true
                    ? (item.lint_ok === true && (item.warn_count || 0) === 0
                      ? el('span', { className: 'wbecs-badge wbecs-badge-ok' }, '通过')
                      : el('span', { className: item.lint_ok === true ? 'wbecs-badge wbecs-badge-warn' : 'wbecs-badge wbecs-badge-err' },
                        String(item.error_count || 0) + ' 错误 / ' + String(item.warn_count || 0) + ' 提醒'))
                    : ''),
                  el('td', null, el('div', { className: 'wbecs-actions' },
                    el('button', { className: 'wbecs-btn wbecs-btn-sm', onClick: () => validateRunbook(item.name), disabled: rb.runBusy }, '校验'),
                    el('button', { className: 'wbecs-btn wbecs-btn-sm', onClick: () => runRunbook(item.name, true), disabled: rb.runBusy || item.valid !== true }, '预演'),
                    el('button', { className: 'wbecs-btn wbecs-btn-sm wbecs-btn-primary', onClick: () => runRunbook(item.name, false), disabled: rb.runBusy || item.valid !== true || item.lint_ok === false }, '执行'))))))))
          panelRows.push(el('div', { key: 'tab-deploy', style: { display: 'flex', flexDirection: 'column', gap: 12 } },
            el('div', { className: 'wbecs-card' },
              el('div', { className: 'wbecs-card-head' },
                el('div', { className: 'wbecs-card-title' }, '受控发布',
                  el('span', { className: 'wbecs-card-sub' }, '上传 → 重启 → 健康检查, 或直接执行工作区跑书')),
                el('div', { className: 'wbecs-card-extra' },
                  el('button', {
                    className: 'wbecs-btn wbecs-btn-primary',
                    onClick: () => setPb((prev) => ({ ...prev, open: true, id: focusInst.instance_id })),
                  }, '打开发布向导'))),
              el('div', { className: 'wbecs-hint' },
                '发布向导支持「手动三阶段」与「Runbook」两种模式; 破坏性命令面板直接拒绝(需用 Agent 工具经审批执行)。')),
            el('div', { className: 'wbecs-card' },
              el('div', { className: 'wbecs-card-head' },
                el('div', { className: 'wbecs-card-title' }, 'Runbook(发布跑书)',
                  el('span', { className: 'wbecs-badge' }, '纯数据: 步骤 + 断言 + ${参数}')),
                el('div', { className: 'wbecs-card-extra' },
                  el('button', { className: 'wbecs-btn wbecs-btn-sm', onClick: loadRunbooks, disabled: rb.busy }, rb.busy === true ? '刷新中…' : '刷新列表'))),
              el('div', { className: 'wbecs-row' },
                el('input', {
                  className: 'wbecs-input', value: rb.dirOverride,
                  onChange: (e) => setRb((prev) => ({ ...prev, dirOverride: e.target.value })),
                  placeholder: '跑书目录(留空 = 跟随 Agent 会话): ' + (rb.dir || '.dsh/workbench-ecs/runbooks'),
                  title: '当前生效目录: ' + (rb.dir || '.dsh/workbench-ecs/runbooks'),
                  style: { flex: 1, minWidth: 240, fontSize: 11 },
                }),
                rb.dirOverride.trim() !== ''
                  ? el('button', { className: 'wbecs-btn', onClick: () => { setRb((prev) => ({ ...prev, dirOverride: '' })); setTimeout(loadRunbooks, 0) } }, '跟随会话')
                  : null,
                el('input', {
                  className: 'wbecs-input', value: rb.target, onChange: (e) => setRb((prev) => ({ ...prev, target: e.target.value })),
                  list: 'wbecs-rb-instances', placeholder: '目标实例 ID', style: { minWidth: 180 },
                }),
                el('datalist', { id: 'wbecs-rb-instances' }, instances.map((inst) => el('option', { key: inst.instance_id, value: inst.instance_id }))),
                el('input', {
                  className: 'wbecs-input', value: rb.params, onChange: (e) => setRb((prev) => ({ ...prev, params: e.target.value })),
                  placeholder: '参数 JSON(可选), 如 {"sha":"abc123"}', style: { flex: 1, minWidth: 200 },
                })),
              el('div', { className: 'wbecs-hint', style: { marginBottom: 8 } },
                '当前目录: ' + (rb.dir || '(未解析)') + (rb.dirOverride.trim() !== '' ? '(手动指定)' : '(跟随 Agent 最近一次会话的工作区)')),
              rb.err !== '' ? el('div', { className: 'wbecs-badge wbecs-badge-err', style: { marginBottom: 8 } }, rb.err) : null,
              rb.error !== '' ? el('div', { className: 'wbecs-badge wbecs-badge-err', style: { marginBottom: 8 } }, rb.error) : null,
              rbTable,
              rbValidate,
              rbPreview,
              rbResult,
              el('div', { className: 'wbecs-hint', style: { marginTop: 8 } },
                '「校验」只读且不触达实例(结构/参数/字段笔误/护栏矛盾一次报全); 「预演」只回显将要下发的命令行; 「执行」走与 Agent 侧 ecs_deploy 相同的编排引擎。破坏性命令面板直接拒绝(需用 Agent 工具经审批执行); shell 变量请写 $${NAME} 转义。'))))
        }

        // ---- 标签页: 会话 ----
        if (tab === 'sessions') {
          const sessTable = sessions.length === 0
            ? el('div', { className: 'wbecs-empty' }, '无活动会话（会话自动管理；此表用于排障与资源回收）')
            : el('div', { className: 'wbecs-table-wrap' },
              el('table', { className: 'wbecs-table' },
                el('thead', null, el('tr', null, ['会话ID', '实例', '状态', '操作'].map((hd) => el('th', { key: hd }, hd)))),
                el('tbody', null, sessions.map((ss, idx) => el('tr', { key: String((ss.session_id || ss.id || idx)) },
                  el('td', { className: 'wbecs-mono' }, ss.session_id || ss.id || '-'),
                  el('td', { className: 'wbecs-mono' }, ss.instance_id || ss.instance || '-'),
                  el('td', null, ss.status || '-'),
                  el('td', null, el('button', { className: 'wbecs-btn wbecs-btn-sm', onClick: () => closeSession(ss.session_id || ss.id), disabled: sessBusy }, '关闭')))))))
          panelRows.push(el('div', { key: 'tab-sessions', className: 'wbecs-card' },
            el('div', { className: 'wbecs-card-head' },
              el('div', { className: 'wbecs-card-title' }, 'Workbench 会话'),
              el('div', { className: 'wbecs-card-extra' },
                el('button', { className: 'wbecs-btn wbecs-btn-sm', onClick: loadSessions, disabled: sessBusy }, sessBusy ? '刷新中…' : '刷新会话'),
                sessions.length > 0 ? el('button', { className: 'wbecs-btn wbecs-btn-sm wbecs-btn-danger', onClick: () => closeSession(undefined), disabled: sessBusy }, '关闭全部') : null,
                sessMsg !== '' ? el('span', { className: 'wbecs-badge' }, sessMsg) : null)),
            sessTable))
        }

        // ---- 标签页: 操作时间线 ----
        if (tab === 'timeline') {
          panelRows.push(el('div', { key: 'tab-timeline', className: 'wbecs-card' },
            el('div', { className: 'wbecs-card-head' },
              el('div', { className: 'wbecs-card-title' }, '操作时间线',
                el('span', { className: 'wbecs-card-sub' }, '本次面板会话(指标采样不入账)'))),
            log.length === 0
              ? el('div', { className: 'wbecs-empty' }, '暂无操作')
              : el('div', null, log.map((l, i) => el('div', { key: String(i), className: 'wbecs-tl' },
                el('span', { style: { color: 'var(--wb-label3)' } }, l.t + ' '), '[' + l.kind + '] ' + l.text)))))
        }
        // 标签页内容统一包一层: 吸顶标签栏 + 切页自动滚动都依赖这个容器
        rows.push(el('div', {
          key: 'tabpanel', className: 'wbecs-tabpanel', ref: tabPanelRef,
          role: 'tabpanel', id: 'wbecs-tabpanel', 'aria-labelledby': 'wbecs-tab-' + tab, tabIndex: 0,
        }, panelRows))
      }

      // ---------- 4. 弹窗(诊断 / 详情 / 发布) ----------
      if (diag.open) {
        const disks = diag.data != null ? parseDisk(diag.data.output) : []
        const mem = diag.data != null ? parseMem(diag.data.output) : null
        modals.push(el('div', { key: 'diag-modal', className: 'wbecs-modal-back', onClick: () => setDiag({ open: false, id: '', data: null, err: '', busy: false }) },
          el('div', { className: 'wbecs-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': '一键诊断 · ' + diag.id, tabIndex: -1, onClick: (e) => e.stopPropagation() },
            el('h3', null, '一键诊断 · ' + diag.id),
            diag.busy ? el('div', { className: 'wbecs-empty' }, '诊断执行中…') : (diag.err !== '' ? el('div', { className: 'wbecs-badge wbecs-badge-err' }, diag.err) : el('div', null,
              (disks.length > 0 || mem != null) ? el('div', { style: { display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 10 } }, mem != null ? bar('内存', mem.pct, 'var(--wb-brand)') : null, disks.slice(0, 6).map((d) => bar(d.mount, d.pct, 'var(--wb-brand)'))) : null,
              el('pre', { className: 'wbecs-pre', style: { maxHeight: '45vh' } }, diag.data != null ? String(diag.data.output) : ''))),
            el('div', { className: 'wbecs-row', style: { marginTop: 10, marginBottom: 0 } }, el('button', { className: 'wbecs-btn', onClick: () => setDiag({ open: false, id: '', data: null, err: '', busy: false }) }, '关闭')))))
      }
      if (detail.open && detail.inst != null) {
        const inst = detail.inst
        let tagsText = ''
        try {
          tagsText = typeof inst.tags === 'string'
            ? JSON.stringify(JSON.parse(inst.tags || '{}'))
            : JSON.stringify(inst.tags || {})
        } catch (e2) { tagsText = String(inst.tags || '') }
        modals.push(el('div', { key: 'detail-modal', className: 'wbecs-modal-back', onClick: () => setDetail({ open: false, inst: null, log: '', logBusy: false }) },
          el('div', { className: 'wbecs-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': '实例详情 · ' + inst.instance_id, tabIndex: -1, onClick: (e) => e.stopPropagation() },
            el('h3', null, '实例详情 · ' + inst.instance_id),
            el('div', { className: 'wbecs-kvgrid', style: { marginBottom: 12, gridTemplateColumns: 'repeat(2,minmax(0,1fr))' } },
              kv('名称', inst.instance_name), kv('规格', inst.instance_type),
              kv('状态', el('span', { className: statusClass(inst.status) }, el('span', { className: 'wbecs-dot' }), statusText(inst.status) + ' · ' + inst.status)),
              kv('地域', inst.region_id),
              kv('系统', inst.os_type), kv('镜像', el('span', { className: 'wbecs-mono', style: { fontSize: 11 } }, inst.image_id)),
              kv('私网IP', el('span', { className: 'wbecs-mono' }, inst.private_ip)),
              kv('公网IP', el('span', { className: 'wbecs-mono' }, inst.public_ip)),
              kv('标签', el('span', { className: 'wbecs-mono', style: { fontSize: 11 } }, tagsText))),
            el('div', { className: 'wbecs-row' },
              el('button', { className: 'wbecs-btn', onClick: () => viewLog(inst), disabled: detail.logBusy }, detail.logBusy ? '读取中…' : '查看最近日志'),
              el('button', { className: 'wbecs-btn', onClick: () => setDetail({ open: false, inst: null, log: '', logBusy: false }) }, '关闭')),
            detail.log !== '' ? el('pre', { className: 'wbecs-pre' }, String(detail.log)) : null)))
      }
      if (pb.open) {
        const f = pb.form
        modals.push(el('div', { key: 'pb-modal', className: 'wbecs-modal-back', onClick: () => setPb((prev) => ({ ...prev, open: false, stages: [], error: '' })) },
          el('div', { className: 'wbecs-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': '受控发布 · ' + pb.id, tabIndex: -1, onClick: (e) => e.stopPropagation() },
            el('h3', null, '受控发布 · ' + pb.id),
            el('div', { className: 'wbecs-row' },
              el('span', { className: 'wbecs-badge' }, '模式'),
              el('select', {
                className: 'wbecs-select', value: pb.mode,
                onChange: (e) => setPb((prev) => ({ ...prev, mode: e.target.value, stages: [], error: '', preview: false })),
              },
                el('option', { value: 'manual' }, '手动三阶段(上传 → 重启 → 健康检查)'),
                el('option', { value: 'runbook' }, 'Runbook(选择工作区跑书)' + (rb.list.length > 0 ? ' · ' + rb.list.length + ' 份' : '')))),
            pb.mode === 'manual'
              ? el('div', { key: 'pb-manual' },
                el('div', { className: 'wbecs-row' },
                  el('span', { className: 'wbecs-badge' }, '模板'),
                  el('select', { className: 'wbecs-select', value: '', onChange: (e) => { const tpl = templates.find((t) => t.name === e.target.value); if (tpl != null) applyTemplate(tpl) } },
                    el('option', { value: '' }, '选择应用…'), templates.map((t) => el('option', { key: t.name, value: t.name }, t.name))),
                  el('input', { className: 'wbecs-input', value: templName, onChange: (e) => setTemplName(e.target.value), placeholder: '保存为模板名', style: { minWidth: 130 } }),
                  el('button', { className: 'wbecs-btn', onClick: saveTemplate }, '保存模板')),
                el('div', { className: 'wbecs-row' },
                  el('input', { className: 'wbecs-input', value: f.local_file, onChange: (e) => setPb((prev) => ({ ...prev, form: { ...prev.form, local_file: e.target.value } })), placeholder: '本机文件路径(可选, 如 E:\\app.jar)' }),
                  el('input', { className: 'wbecs-input', value: f.remote_path, onChange: (e) => setPb((prev) => ({ ...prev, form: { ...prev.form, remote_path: e.target.value } })), placeholder: '远端路径(上传时必填)' })),
                el('div', { className: 'wbecs-row' },
                  el('input', { className: 'wbecs-input', value: f.command, onChange: (e) => setPb((prev) => ({ ...prev, form: { ...prev.form, command: e.target.value } })), placeholder: '重启/生效命令', style: { flex: 2 } }),
                  el('input', { className: 'wbecs-input', value: f.health_check, onChange: (e) => setPb((prev) => ({ ...prev, form: { ...prev.form, health_check: e.target.value } })), placeholder: '健康检查(可选)', style: { flex: 2 } }),
                  el('input', { className: 'wbecs-input', value: String(f.timeout), onChange: (e) => setPb((prev) => ({ ...prev, form: { ...prev.form, timeout: Number(e.target.value) || 120 } })), placeholder: '超时(秒)', style: { minWidth: 76 } })),
                el('div', { className: 'wbecs-row' },
                  el('label', { className: 'wbecs-flex', style: { fontSize: 12, color: 'var(--wb-label2)' } }, el('input', { type: 'checkbox', className: 'wbecs-check', checked: f.force === true, onChange: (e) => setPb((prev) => ({ ...prev, form: { ...prev.form, force: e.target.checked } })) }), 'force 覆盖上传目标'),
                  el('button', { className: 'wbecs-btn wbecs-btn-primary', onClick: runPublish, disabled: pb.busy }, pb.busy ? '发布中…' : '开始发布')))
              : el('div', { key: 'pb-runbook' },
                el('div', { className: 'wbecs-row' },
                  el('span', { className: 'wbecs-badge' }, 'Runbook'),
                  el('select', {
                    className: 'wbecs-select', value: pb.runbookName,
                    onChange: (e) => setPb((prev) => ({ ...prev, runbookName: e.target.value, stages: [], error: '', preview: false })),
                  },
                    el('option', { value: '' }, rb.list.length === 0 ? '(工作区未发现 runbook)' : '选择跑书…'),
                    rb.list.filter((x) => x.valid === true).map((x) => el('option', { key: x.name, value: x.name },
                      x.name + ' · ' + x.step_count + ' 步' + (x.description != null ? ' · ' + x.description : ''))))),
                el('div', { className: 'wbecs-row' },
                  el('input', {
                    className: 'wbecs-input', value: pb.runbookParams,
                    onChange: (e) => setPb((prev) => ({ ...prev, runbookParams: e.target.value })),
                    placeholder: '参数 JSON(可选), 如 {"sha":"abc123"}', style: { flex: 2 },
                  }),
                  el('button', { className: 'wbecs-btn', onClick: previewRunbookInPublish, disabled: pb.busy }, '预演'),
                  el('button', { className: 'wbecs-btn wbecs-btn-primary', onClick: runPublish, disabled: pb.busy }, pb.busy ? '执行中…' : '开始执行')),
                el('div', { className: 'wbecs-hint' },
                  '跑书是纯数据(步骤 + 断言 + ${参数}), 文件在 ' + (rb.dir || '.dsh/workbench-ecs/runbooks') + '/; 与 Agent 侧 ecs_deploy 共用同一套编排引擎。')),
            pb.error !== '' ? el('div', { className: 'wbecs-badge wbecs-badge-err', style: { marginTop: 8 } }, pb.error) : null,
            pb.stages.length > 0 ? el('div', { style: { marginTop: 10 } },
              pb.preview === true ? el('div', { style: { marginBottom: 6 } }, el('span', { className: 'wbecs-badge wbecs-badge-ok' }, '预演(未执行任何命令)')) : null,
              pb.stages.map((sg, i) => el('div', { key: String(i), className: 'wbecs-stage' },
                el('span', { className: sg.skipped === true ? 'wbecs-badge' : (sg.ok === true ? 'wbecs-badge wbecs-badge-ok' : 'wbecs-badge wbecs-badge-err') }, sg.skipped === true ? '跳过' : (sg.ok === true ? '✓' : '✗')),
                el('span', { style: { minWidth: 90 } }, sg.name),
                el('span', { className: 'wbecs-mono', style: { color: 'var(--wb-label2)', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, sg.error != null ? sg.error : String(sg.output || '').replace(/\n/g, ' ').slice(0, 120))))) : null,
            el('div', { className: 'wbecs-row', style: { marginTop: 10, marginBottom: 0 } }, el('button', { className: 'wbecs-btn', onClick: () => setPb((prev) => ({ ...prev, open: false, stages: [], error: '' })) }, '关闭')))))
      }
      return el('div', { className: 'wbecs-panel' },
        el('div', { className: 'wbecs-page' },
          el('div', { className: 'wbecs-page-scroll' },
            el('div', { className: 'wbecs-page-inner' }, rows))),
        modals)
    }

    // ---------- 左侧栏面板图标(宿主按 16px 展开 / 18px 折叠传入 size; 继承 currentColor) ----------
    function WorkbenchPanelIcon(props) {
      var size = props != null && props.size != null ? props.size : 16
      return el('svg', {
        className: 'wbecs-nav-icon',
        width: size, height: size, viewBox: '0 0 24 24',
        fill: 'none', stroke: 'currentColor', strokeWidth: 1.7,
        strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': 'true', focusable: 'false',
      },
        el('rect', { x: 3.25, y: 4, width: 17.5, height: 7, rx: 2 }),
        el('rect', { x: 3.25, y: 13, width: 17.5, height: 7, rx: 2 }),
        el('path', { d: 'M7 7.5h.01M7 16.5h.01M11 7.5h6M11 16.5h6' }))
    }

    // ========================================================================
    // 会话面板(Session panel)分栏 (v0.14.0+): 宿主小窗里的「Workbench ECS」卡片
    // ------------------------------------------------------------------------
    // 截图里的「环境 / 上下文 / 子智能体」小窗是 DSH 内置的 Session panel;
    // dsh-context 等插件通过 conversation.session.panel.section 往里加分栏。
    // 我们按同一契约加一个分栏, 展示:
    //   * CLI 状态(复用 status RPC + 本地缓存): CLI / 版本 / Daemon / Profile;
    //   * 本插件 11 个工具及本会话调用次数、正在运行数(plugin-info RPC, 3s 轮询);
    //   * 「打开 Workbench ECS 面板」入口(切换主内容区到整页面板)。
    // 工具计数由 Host 端 lib/tool-usage.js 按 session.id 统计(纯内存, 重启归零)。
    // ========================================================================
    var SP_POLL_MS = 1000
    var SP_TOOL_PREVIEW = 3
    function WorkbenchSessionSection(props) {
      const sessionId = props != null && typeof props.sessionId === 'string' ? props.sessionId : ''
      const dismissOverlay = props != null && typeof props.dismissOverlay === 'function' ? props.dismissOverlay : null
      const openPanel = props != null && typeof props.openPanel === 'function' ? props.openPanel : null
      const [info, setInfo] = React.useState(null)
      const [infoErr, setInfoErr] = React.useState('')
      const [status, setStatus] = React.useState(function () { return readCachedStatus() })
      const [statusErr, setStatusErr] = React.useState('')
      const [statusBusy, setStatusBusy] = React.useState(false)
      const [showAll, setShowAll] = React.useState(false)
      const [reloads, setReloads] = React.useState(0)

      React.useEffect(function () {
        let cancelled = false
        function loadInfo() {
          rpc('plugin-info', sessionId !== '' ? { session_id: sessionId } : {}).then(function (res) {
            if (cancelled) return
            if (res != null && res.ok === false) setInfoErr(String(res.error || '读取失败'))
            else { setInfo(res); setInfoErr('') }
          }).catch(function (e) {
            if (!cancelled) setInfoErr(String((e && e.message) || e))
          })
        }
        function loadStatus(force) {
          setStatusBusy(true)
          rpc('status', force === true ? { force: true } : {}).then(function (res) {
            if (cancelled) return
            if (res != null && res.ok === false) setStatusErr(String(res.error || '读取失败'))
            else { rememberStatus(res); setStatus(res); setStatusErr('') }
          }).catch(function (e) {
            if (!cancelled) setStatusErr(String((e && e.message) || e))
          }).then(function () {
            if (!cancelled) setStatusBusy(false)
          })
        }
        loadInfo()
        loadStatus(reloads > 0)
        const timer = window.setInterval(loadInfo, SP_POLL_MS)
        function onVisibility() { if (typeof document !== 'undefined' && document.hidden !== true) loadInfo() }
        if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') document.addEventListener('visibilitychange', onVisibility)
        return function () {
          cancelled = true
          window.clearInterval(timer)
          if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') document.removeEventListener('visibilitychange', onVisibility)
        }
      }, [sessionId, reloads])

      const s = status || {}
      const statusLoading = status === null && statusErr === ''
      const cliBadgeClass = statusLoading ? '' : (s.cli_ok === true ? ' is-ok' : ' is-err')
      const daemonBadgeClass = s.daemon === true ? ' is-ok' : ' is-warn'
      const versionMatch = /v?\d+\.\d+(?:\.\d+)?/.exec(String(s.version || ''))
      const cliVersion = versionMatch !== null ? versionMatch[0] : ''
      // 切换会话后、新一次 plugin-info 返回前: 旧会话的计数不能闪现到新会话上
      const currentInfo = info !== null && (sessionId === '' || info.session_id === sessionId) ? info : null
      const tools = currentInfo != null && Array.isArray(currentInfo.tools) ? currentInfo.tools : []
      const ordered = tools.slice().sort(function (a, b) {
        const runningDiff = (b.running || 0) - (a.running || 0)
        if (runningDiff !== 0) return runningDiff
        return (b.calls || 0) - (a.calls || 0)
      })
      const visibleTools = showAll ? ordered : ordered.slice(0, SP_TOOL_PREVIEW)
      const totalCalls = currentInfo != null && typeof currentInfo.total_calls === 'number' ? currentInfo.total_calls : 0
      const runningTools = currentInfo != null && typeof currentInfo.running_tools === 'number' ? currentInfo.running_tools : 0
      const totalTools = currentInfo != null && typeof currentInfo.total_tools === 'number' ? currentInfo.total_tools : tools.length
      const pluginVersion = currentInfo != null && typeof currentInfo.version === 'string' ? currentInfo.version : ''
      const summaryText = currentInfo !== null
        ? (totalTools + ' 工具 · 本次加载调用 ' + totalCalls + ' 次' + (runningTools > 0 ? ' · 运行中 ' + runningTools : ''))
        : '正在读取工具用量…'
      const summaryTitle = (pluginVersion !== '' ? 'Workbench ECS v' + pluginVersion + ' · ' : '') + '调用次数统计自本插件本次加载以来、当前会话内对 ECS 工具的实际调用；重启或重载后归零'
      const rows = []
      rows.push(el('div', { key: 'badges', className: 'wbecs-sp-badges' },
        el('span', { key: 'cli', className: 'wbecs-sp-badge' + cliBadgeClass, title: s.version != null && String(s.version) !== '' ? String(s.version) : 'Workbench CLI 状态' },
          el('span', { className: 'wbecs-sp-dot' }), statusLoading ? 'CLI 检测中…' : (s.cli_ok === true ? 'CLI 可用' : 'CLI 不可用')),
        (!statusLoading && cliVersion !== '') ? el('span', { key: 'ver', className: 'wbecs-sp-badge wbecs-sp-mono', title: String(s.version) }, cliVersion) : null,
        statusLoading ? null : el('span', { key: 'dm', className: 'wbecs-sp-badge' + daemonBadgeClass },
          el('span', { className: 'wbecs-sp-dot' }), s.daemon === true ? 'Daemon 运行中' : (s.daemon === false ? 'Daemon 未运行' : 'Daemon 未知')),
        statusLoading ? null : el('span', { key: 'prof', className: 'wbecs-sp-badge' + (s.config_exists === true ? '' : ' is-warn') },
          s.config_exists === true ? ((s.profile || 'default') + (s.mode ? ' · ' + s.mode : '')) : '未配置凭据')))
      if (statusErr !== '') rows.push(el('div', { key: 'status-err', className: 'wbecs-sp-err' }, 'CLI 状态读取失败: ' + statusErr))
      rows.push(el('div', { key: 'summary', className: 'wbecs-sp-meta' },
        el('span', { title: summaryTitle }, summaryText),
        el('button', {
          type: 'button', className: 'wbecs-sp-link', disabled: statusBusy, title: '刷新 CLI 状态与工具用量',
          onClick: function () { setReloads(function (n) { return n + 1 }) },
        }, statusBusy ? '刷新中…' : '刷新')))
      if (visibleTools.length > 0) {
        rows.push(el('div', { key: 'tools', className: 'wbecs-sp-tools' },
          visibleTools.map(function (tool) {
            const calls = typeof tool.calls === 'number' ? tool.calls : 0
            const running = typeof tool.running === 'number' ? tool.running : 0
            const cls = 'wbecs-sp-tool' + (running > 0 ? ' is-running' : (calls > 0 ? ' is-used' : ' is-idle'))
            return el('div', { key: String(tool.name || ''), className: cls },
              el('span', { className: 'wbecs-sp-tool-name' }, String(tool.name || '')),
              el('span', { className: 'wbecs-sp-tool-label' }, String(tool.label || '')),
              el('span', { className: 'wbecs-sp-tool-tail' },
                running > 0 ? el('span', { key: 'dot', className: 'wbecs-sp-dot is-pulse' }) : null,
                running > 0 ? '运行中' : (calls > 0 ? calls + ' 次' : null)))
          })))
        if (ordered.length > SP_TOOL_PREVIEW) {
          rows.push(el('button', {
            type: 'button', key: 'fold', className: 'wbecs-sp-fold', 'aria-expanded': showAll ? 'true' : 'false',
            onClick: function () { setShowAll(function (v) { return !v }) },
          },
            el('span', null, showAll ? '收起工具列表' : ('显示全部 ' + ordered.length + ' 个工具')),
            el('span', { 'aria-hidden': 'true' }, showAll ? '▴' : '▾')))
        }
      }
      if (infoErr !== '') rows.push(el('div', { key: 'info-err', className: 'wbecs-sp-err' }, '工具用量读取失败: ' + infoErr))
      rows.push(el('button', {
        type: 'button', key: 'open', className: 'wbecs-sp-open', disabled: openPanel === null,
        title: openPanel === null ? '当前视图无法打开 Workbench ECS 面板' : '在主内容区打开 Workbench ECS 完整面板',
        onClick: function () {
          if (dismissOverlay !== null) {
            try { dismissOverlay() } catch (e) { /* 关闭浮层失败不影响切换主面板 */ }
          }
          if (openPanel !== null) openPanel()
        },
      }, el('span', null, '打开完整面板'), el('span', { 'aria-hidden': 'true' }, '→')))
      return el('div', { className: 'wbecs-sp' }, rows)
    }

    // ---------- 插件声明 ----------
    exports.name = 'dsh-workbench-ecs'
    exports.inject = ['slots', 'layout']

    function apply(ctx) {
      var tag = document.createElement('style')
      tag.textContent = CSS_TEXT
      document.head.appendChild(tag)
      ctx.effect(function () {
        return function () {
          if (tag.parentNode) tag.parentNode.removeChild(tag)
        }
      })
      var slots = ctx.slots
      if (!slots) return
      // 左侧栏「新会话」下方的全局面板入口 + 主内容区页面: 同一个 id,
      // 选中态/折叠提示/窄屏抽屉/图标尺寸全部由宿主侧栏(sidebar.panellist)
      // 与布局(main keyed slot)负责; order 20 排在官方「插件」(0)与
      // 「自动化任务」(10)之后, 仍在新会话下方的导航区。
      slots.inject('main', function () {
        return slots.register(
          { name: 'main', key: 'workbench-ecs' },
          WorkbenchPanel,
        )
      })
      slots.inject('sidebar.panellist', function () {
        return slots.register(
          { name: 'sidebar.panellist', id: 'workbench-ecs', order: 20, label: 'Workbench ECS' },
          WorkbenchPanelIcon,
        )
      })
      // 宿主「会话面板」分栏 (DSH 0.3+ 才有该 slot; 0.2 上声明感知的 inject 不会触发, 自动跳过)。
      // order 20: 内置「环境」固定第一, 排在 dsh-context「上下文」(10) 与子智能体等活动分栏之前。
      slots.inject('conversation.session.panel.section', function () {
        return slots.register(
          {
            name: 'conversation.session.panel.section', id: 'workbench-ecs', order: 20, label: 'Workbench ECS',
            inject: function () {
              return {
                openPanel: function () {
                  try { ctx.layout.selectPanel('workbench-ecs') } catch (e) { /* 面板未注册时保持当前视图 */ }
                },
              }
            },
          },
          WorkbenchSessionSection,
        )
      })
    }
    exports.apply = apply

    return module.exports
  },
})
