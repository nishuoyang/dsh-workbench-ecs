# Usage guide: the left-sidebar Workbench ECS panel, how it works, instance anchors, recipes

> [中文](../zh/usage-guide.md) | English · Back to [README.en.md](../../README.en.md)

## The left-sidebar Workbench ECS panel

Since v0.13.0 the entry lives in the left sidebar's navigation area under *New session* (alongside *Plugins* and *Automations*, `order: 20`). Clicking it opens a full page in the main area — no settings dialog, no change to the current Session. How the sidebar collapses (an icon rail or title-bar controls), tooltips and the narrow-screen drawer all follow the host's own behavior.

| Area | Capabilities |
|---|---|
| CLI status | CLI availability / version / credential profile / daemon; **20s host cache + instant local render** (panel opens immediately, refreshes silently in the background; [Refresh] forces a re-check) |
| ECS instances | region / status filters, name-or-ID search, status distribution strip, checkboxes for batch actions, **30s auto-refresh** |
| Row actions | [Run] pick target / [Diagnose] one-shot health check (disk · memory gauges) / [Deploy] guarded publish wizard / [Details] metadata + recent logs |
| Instance hero card (v0.11.0+) | Name / ID / status plus six actions: *Remote command · Diagnose · Deploy · Details · Logs · Sample now*; CPU / memory / disk / network metric tiles with SVG sparklines; last-sample time at the end of the metadata strip |
| Monitoring (v0.11.0+) | Auto-sampling toggle (10/15/30/60s) + manual *Sample now*; a read-only command collects CPU / memory / disk / network / load / TCP connections / top processes, curves kept in local `localStorage` |
| Remote command | command history (datalist), two-click confirmation for destructive patterns (host still rejects); batch execution with per-instance result table |
| Guarded deploy | upload local file (OSS relay, ≤1GB) + restart/apply command + health check, 3-stage progress; save/reuse templates; **mode switchable to "Runbook"** (run a workspace runbook, with preview) (v0.6.2+) |
| Runbook (release runbook) | scans `<workspace>/.dsh/workbench-ecs/runbooks/*.json` and lists name / description / step count / kinds / declared params plus the **static check verdict** (a broken file is flagged invalid without hiding the others); per row: **Validate** (read-only, item-by-item error/warn with step positions) / **Preview** (zero side effects) / **Execute**; results render per step, including `skipped` markers and per-assertion ✔/✘ (v0.6.2+, checks in v0.6.3+, **parameter contracts and replay advice in v0.8.0+** — the panel and the pre-execution check share one implementation) |
| Workbench sessions | session list / close one / close all (troubleshooting & resource reclamation) |
| Operation timeline | every panel action is logged for the current session |

The panel talks to the **local** Workbench CLI through a same-origin route (`/dsh-workbench-ecs/rpc`, registered by `lib/index.js`) — no LLM/Agent in the loop, so the destructive-command guard is **deny-first** (for approval-gated execution use the Agent's `ecs_exec` tool instead). The panel's RPC follows the same rule as the tools: a remote-command timeout settles as **`exit_code 124` + `timed_out: true`** (v0.7.0+), so a killed command is never rendered as a success. The UI auto-adapts to light/dark themes.

## The Session-panel pop-up: the Workbench ECS section (v0.14.0+)

The **Session panel** is a built-in DSH 0.3+ pop-up opened from the conversation header; the built-in *Environment* section, dsh-context's *Context*, subagents and background jobs all register into it (through `conversation.session.panel.section` and `sessionPanelActivities`). This plugin contributes a **Workbench ECS** section (`order: 20`) on the same contract, placed after *Context* and before live activity sections such as Subagents:

| Block | What it shows |
|---|---|
| Status badges | CLI availability / version / Daemon / profile, read from the existing `status` RPC (20s host cache + instant local cache; **Refresh** forces a fresh CLI check) |
| Tool usage | `11 tools · N calls since load` (plus `· M running` when any tool is in flight); each row shows the tool name, a short Chinese label, and either its call count in this Session or *Running*. Running/used tools sort first; three tools are previewed and all 11 can be expanded/collapsed |
| Open panel | *Open full panel →* switches the main area to the full console page (and dismisses the overlay when the panel is floating) |

- Data comes from the `plugin-info` RPC: the host's `lib/tool-usage.js` wraps each tool's `execute` and counts calls and in-flight runs per `session.id`. The section polls it every second while visible; the RPC reads memory only, starts no CLI and writes no session log.
- Counts cover the current host process lifetime for this Session (the UI labels this *since load*): restarting DSH or reloading the plugin resets them; up to 200 recent Sessions are kept.
- **The Session-panel slot exists only on DSH 0.3+**. On DSH 0.2 this section is skipped automatically while the sidebar entry and full-page panel keep working.

## How it works

This package is a DSH **static two-half plugin**, composed into a DSH profile as a **bundle layer**. It works on **both hosts** — the browser surface (`dsh web`) and the desktop app (`dsh-desktop-host`) on DSH 0.2 / 0.3 / 0.4 (minimum 0.2.0-rc.2 since v0.13.0; DSH 0.4 supported since v0.15.0) — because the desktop host serves the same web surface and filters client halves with the same `dsh.client.platform === "web"` rule:

| Half | File | Responsibility |
|---|---|---|
| Host half (Node) | `lib/index.js` | Registers the 11 model tools with `tools`, and same-origin routes `/dsh-workbench-ecs/health` & `/dsh-workbench-ecs/rpc` with `webServer`; the panel RPC runs the local CLI through `subprocess` (shared `lib/common.js` / `lib/settings-api.js` / `lib/steps-engine.js`; runbook mechanism in `lib/runbooks.js`, cross-region search in `lib/regions.js`, instance anchors in `lib/anchors.js`, release snapshots in `lib/snapshots.js` (v0.8.0+)); since v0.14.0 `lib/tool-usage.js` counts calls and in-flight runs per Session at the tool execute wrapper and serves them to the Session-panel section through the `plugin-info` RPC |
| Browser half | `lib/client.js` | Single-file client bundle (`window.__ModuleLoader__` factory form): registers the "Workbench ECS" sidebar entry (icon + label) in `sidebar.panellist` and the matching full page under the `main` keyed slot (v0.13.0+), plus the same-id Session-panel section in `conversation.session.panel.section` (v0.14.0+, DSH 0.3+); talks to the host over the same-origin RPC route and uses the injected `layout` service to switch to the full page |
| Composition | `cordis.patch.yml` | `dsh.bundle` patch: inserts the plugin row into the profile composition — active when either host boots that profile, and picked up automatically by `dsh plugin --profile <web\|desktop> add` |
| Compatibility guard | `test/compat.mjs` | Asserts `engines.dsh` (preferred since DSH 0.2.1-alpha.3) and the `peerDependencies` range cover every runtime this package is verified against (`0.2.x` + `0.3.0-rc.1/rc.2` + `0.4.0-rc.1`; minimum 0.2.0-rc.2 since v0.13.0, because DSH 0.1.1-rc.2 has no sidebar global-panel API), because an uncovered runtime makes the host **silently skip the whole bundle**; then re-checks all 11 tool definitions with the real `@deepseek-ai/dsh-tools` kernel (v0.9.0+, DSH 0.3 from v0.12.0, DSH 0.4 from v0.15.0; the v0.14.0 Session-panel section additionally needs DSH 0.3+) |

Zero build on both ends: `lib/client.js` is a hand-written single-file bundle, no bundler required; the same `lib/` sources can also be mounted as a temporary dynamic body (`npm run build:body`).

Since DSH 0.4 the Cordis timer service key is `std:timer` (`ctx.timer` was removed); this package reads `std:timer` first, still accepts the legacy `timer`, and falls back to the host timer when neither is available (v0.15.0).

## Project-level instance anchors: `instances.json` (v0.7.0+)

An instance's `instance_id` / `region` used to live only in the session transcript — the next session had to guess the region all over again. v0.7.0 defines a **project-level file**, following the same principle as runbooks: **the plugin defines the format, the project fills in the content**.

```jsonc
{
  "//1": "keys starting with // or _ are treated as comments (the usual JSON comment convention)",
  "prod":    { "instance_id": "i-uf66ct2o35p7fjcd0sru", "region": "cn-shanghai", "repo": "/root/app" },
  "staging": { "instance_id": "i-bp1xxxxxxxxxxxxxxxxx", "region": "cn-hangzhou", "repo": "/root/app-staging" }
}
```

A template ships with the package at [`templates/instances.json`](../../templates/instances.json) (copy it into a project alongside `templates/runbooks/`):

```bash
cp node_modules/dsh-workbench-ecs/templates/instances.json  .dsh/workbench-ecs/
```

**Effect one — every tool accepts an anchor name**: **every tool that takes `instance_id` / `instance_ids`** (`ecs_exec` / `ecs_upload` / `ecs_download` / `ecs_diagnose` / `ecs_deploy` / `ecs_log`, plus `ecs_runbook`'s `instance_id`, …) accepts an anchor name directly:

```text
ecs_exec { instance_id: "prod", command: "df -h" }        # same as i-uf66ct2o35p7fjcd0sru @ cn-shanghai
ecs_exec { instance_ids: ["prod", "staging"], command: "uptime" }
```

The plugin resolves it to the real `instance_id` at the **tool-registration boundary** and fills in the anchor's `region` when `region` was not given explicitly — so **every tool stays unchanged** and no parameter tables gained a field.

**Effect two — anchor fields become implicit runbook parameters**: fields other than `instance_id` / `region` (e.g. `repo` / `note`) are injected into a runbook as **implicit parameters**, so `${repo}` need not be passed every time. The precedence is unchanged:

```text
implicit (anchor fields / ${instance_id} / ${region}) < runbook params defaults < caller-supplied runbook_params
```

**Backward compatibility and failure posture**:

| Case | Behaviour |
|---|---|
| File absent | **Exactly as before** (an anchor-looking name goes to the CLI verbatim and fails there; nothing extra is blocked) |
| File corrupt (invalid JSON / top level not an object) | Degrades to "**pass the value through**"; tool calls are never blocked |
| Anchor name misspelled | Fails and **lists the available anchors** (far more useful than the CLI's "instance not found") |
| `fs` service not mounted | Same degradation, value passed through |

`ecs_find` lists the workspace anchors at the end of its result (which anchors exist, and where each one points), so one call answers both "where is the machine" and "has this project recorded it".

## Typical usage (production fix loop)

```text
# 1. Find instances (when the region is unknown, start with ecs_find — no guessing)
ecs_find { keyword: "nailong" }
ecs_list { region: "cn-shanghai", status: "Running" }

# 2. One-shot diagnostics
ecs_diagnose { instance_id: "i-uf66ct2o35p7fjcd0sru" }

# 3. Inspect logs
ecs_exec { instance_id: "i-uf66ct2o35p7fjcd0sru", command: "cd /var/log/nginx && tail -n 100 error.log" }

# 3b. Use script for anything with nested quotes (zero escaping, incl. in-container checks)
ecs_exec {
  instance_id: "i-uf66ct2o35p7fjcd0sru",
  script: "docker exec nailong-server node -e \"fetch('http://127.0.0.1/health').then(r=>console.log(r.status))\""
}

# 4. Guarded deployment after fixing the code (upload + sha256 verify + restart + health check)
ecs_deploy {
  instance_id: "i-uf66ct2o35p7fjcd0sru",
  local_file: "./app.jar", remote_path: "/opt/app/app.jar",
  command: "docker compose -f /opt/app/docker-compose.yml restart app",
  health_check: "curl -fsS http://127.0.0.1:3000/health || true"
}

# 4b. Leave a snapshot before and after the release (rollback point), then diff it
ecs_snapshot { action: "create", instance_id: "i-uf66ct2o35p7fjcd0sru", name: "pre-abc1234", profile: "web" }
#   ... run the release ...
ecs_snapshot { action: "diff",   name: "pre-abc1234" }

# 5. Long task in the background
ecs_exec { instance_id: "i-uf66ct2o35p7fjcd0sru", command: "npm run build", run_in_background: true }
```
