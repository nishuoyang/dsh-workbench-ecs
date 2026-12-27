# Development & release

> [中文](../zh/development.md) | English · Back to [README.en.md](../../README.en.md)

## Development

```bash
npm install          # install devDependencies (@deepseek-ai/dsh-tools)
npm test             # unit regressions (no instance needed) + smoke test: module exports + 11-tool contract + body consistency
npm run test:unit    # unit regressions only: base64 / read-only guard / timeout defaults / output cleanup / sha256
npm run test:ui      # panel RPC live test (fake ctx + real CLI, includes runbook-list/validate/plan/run)
npm run test:e2e     # real-CLI end-to-end test (needs local Workbench CLI, valid credentials, a reachable instance)
npm run build:body   # generate the dynamic-mount body (same origin as lib/)
```

- Source layout: `lib/common.js` (shared) · `lib/steps-engine.js` (orchestration engine shared by tools and panel) · `lib/runbooks.js` (runbook mechanism + static checks) · `lib/snapshots.js` (release-snapshot mechanism, v0.8.0+) · `lib/regions.js` (public region list & cross-region search, v0.7.0+) · `lib/anchors.js` (project-level instance anchors, v0.7.0+) · `lib/settings-api.js` (panel RPC; filename kept for compatibility) · `lib/tool-usage.js` (per-session tool call/in-flight counters, v0.14.0+) · `lib/tools/*.js` (one module per tool) · `lib/index.js` (entry)
- Client entry (v0.13.0+): `lib/client.js` registers the **Workbench ECS** left-sidebar entry in `sidebar.panellist` and the matching full page under the `main` keyed slot; `settings.section` is no longer used. Local development requires DSH ≥ 0.2.0-rc.2. Since v0.14.0 it also registers the same-id Session-panel section in `conversation.session.panel.section` (DSH 0.3+ required) and injects `layout` to switch to the full page from that section; after editing host-side files locally, call set_plugin(enabled=true) on `include:workbench-ecs` in the plugin manager to trigger a hot reload
- Dynamic mount (temporary session): `npm run build:body`, then use the generated body as the `code.host` of `cordis_define`
- DSH 0.4 compatibility (v0.15.0): the timer service key is `std:timer` (legacy: `timer`), resolved by `timerOf` in `lib/common.js` with the host timer as the final fallback; `engines.dsh` and the peer range include `^0.4.0-rc.1`, and the devDependency on `@deepseek-ai/dsh-tools` uses the 0.4 kernel to re-check tool definitions offline
- CI: [GitHub Actions](../../.github/workflows/ci.yml) — push/PR run tests, `v*` tags publish to npm automatically (needs `NPM_TOKEN` secret)
- Type declarations: [`lib/types/index.d.ts`](../../lib/types/index.d.ts)
- One-shot setup script: [`scripts/workbench-setup.ps1`](../../scripts/workbench-setup.ps1)
