# dsh-workbench-ecs

> v0.15.0 · MIT License

[![CI](https://github.com/nishuoyang/dsh-workbench-ecs/actions/workflows/ci.yml/badge.svg)](https://github.com/nishuoyang/dsh-workbench-ecs/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/dsh-workbench-ecs?label=npm&color=cb3837)](https://www.npmjs.com/package/dsh-workbench-ecs)
[![npm downloads](https://img.shields.io/npm/dm/dsh-workbench-ecs?label=downloads)](https://www.npmjs.com/package/dsh-workbench-ecs)
[![GitHub release](https://img.shields.io/github/v/release/nishuoyang/dsh-workbench-ecs?label=release)](https://github.com/nishuoyang/dsh-workbench-ecs/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)
[![Listed on dsh-plugin.org](https://dsh-plugin.org/badges/listed.svg)](https://dsh-plugin.org/plugins/nishuoyang/dsh-workbench-ecs)
[![Awesome DSH Plugin](https://awesome-dsh-plugin.com/badge.svg)](https://awesome-dsh-plugin.com)

[中文](README.md) | English

> A [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (Cordis) plugin that lets the Agent control remote Alibaba Cloud ECS instances through the local Workbench CLI.

It drives the official Alibaba Cloud [Workbench CLI](https://help.aliyun.com/en/ecs/user-guide/use-workbench-cli-to-manage-ecs-instances) locally and ships **11 agent-native tools** (`ecs_find` / `ecs_list` / `ecs_exec` / `ecs_log` / `ecs_upload` / `ecs_download` / `ecs_diagnose` / `ecs_deploy` / `ecs_runbook` / `ecs_snapshot` / `ecs_session`), covering the full *find → list → diagnose → execute → upload → restart → verify → snapshot check* loop, plus a cloud-console panel pinned in the left sidebar and a **Workbench ECS** section inside the host Session panel pop-up. Instances are reached through the Workbench backend channel, so **no public IP is needed**; destructive commands go through the Harness approval guard and are rejected unless explicitly allowed (fail closed).

## Features

> Only the highlights here; the **complete list** is in [Complete feature list](docs/en/features.md), and parameter-level details are in the [tools reference](docs/en/tools.md).

- **Runs on both surfaces** (v0.9.0+): the browser surface (`dsh web`) and the DeepSeek Harness desktop app (`dsh-desktop-host`) — one package, one `lib/client.js`; the sidebar panel entry and all 11 tools appear on both. `engines.dsh` and the peer range cover DSH 0.2 / 0.3 / 0.4 (including 0.2.0-rc.2, 0.3.0-rc.1+ and 0.4.0-rc.1+; minimum 0.2 since v0.13.0; the Session-panel section needs DSH 0.3+); v0.15.0 follows DSH 0.4 by reading the timer service from `std:timer` (with a legacy `timer` fallback), and `test/compat.mjs` locks the version gate in as a regression check
- **No public IP required**: tools run the local `workbench` command and reach instances through the Alibaba Cloud Workbench backend; `upload` / `download` relay through OSS
- **Zero-escaping script delivery** (v0.4.0+): `ecs_exec { script }` base64-delivers the body to a remote file and executes it, never through a shell quoting layer — nested quotes, Chinese text, `$`, backticks and heredocs all work untouched; bodies over 16KB are chunked and byte-verified
- **Guarded deployment** (v0.6.0+): `ecs_deploy { steps }` expresses "upload → run → assert → read log" as one call; `assert` states exactly which check failed, what was expected and what happened; `dry_run` previews, `from_step` resumes
- **Release snapshots** (v0.8.0+): `ecs_snapshot` makes "rollback point before + difference check after" a first-class tool — read-only collection written to `.dsh/workbench-ecs/snapshots/<name>.json` in the workspace, diffable / committable / greppable
- **Failures you can attribute** (v0.7.0+): remote timeouts settle to `exit_code: 124` (the CLI's JSON claims 0); guard rejections are explained in four distinct cases (no approval service / `never` policy / user rejected / no responder); upload failures say the problem is the "machine → OSS" hop, not the target instance
- **Long tasks and pseudo-sessions** (v0.5.0+): `detach` starts a remote `nohup` job and returns `job_id` / `log_path` immediately without holding the instance; `session_id` carries `cd`/`export` across calls
- **Left-sidebar cloud-console panel (moved to the sidebar in v0.13.0)**: click **Workbench ECS** under *New session* in the left sidebar to open a full page in the main area (alongside *Plugins* and *Automations*; the old settings-dialog tab is gone) without disturbing the current Session; collapsed presentation, tooltips and the narrow-screen drawer all follow the host sidebar's own behavior. Instance hero card plus CPU / memory / disk / network metric tiles with sparkline curves; tabs for *Basic info · Monitoring · Remote command · Deploy & runbooks · Sessions · Timeline*. CLI status, instance browser, one-click diagnostics with disk & memory gauges and the guarded deploy wizard are all kept — auto-adapts to light/dark
- **Session-panel section (v0.14.0+, requires DSH 0.3+)**: open the host Session panel pop-up from the conversation header (the one holding Environment, dsh-context's Context and Subagents) and its **Workbench ECS** section shows CLI / version / daemon / profile status, all 11 tools with **per-session call counts and running state** (refreshed about every second, three tools previewed, expandable to all), plus an *Open full panel* action. Call counts are tracked in host memory per Session since the current plugin load and reset when DSH restarts or the plugin reloads

## Panel preview

![Workbench ECS sidebar panel (cloud-console layout)](docs/images/workbench-panel.png)

> The v0.13.0 sidebar entry and full-page layout: open it under *New session*, and the main area shows the instance hero card + CPU / memory / disk / network metric tiles + metadata strip. On wide layouts all six action buttons stay on one right-aligned row; sampling state is shown by a small dot so nothing shifts around. (The illustrative screenshot uses the dark theme; the workspace/session list in the sidebar is redacted.)

## Session panel preview

![Workbench ECS section in the host Session panel](docs/images/session-panel.png)

> The v0.14.0 Session-panel section: it appears in the same pop-up as the built-in Environment section and dsh-context's Context. Here `ecs_list` has been called once in this Session, so it sorts to the top of the tool list with its count; the other tools follow in registration order. Expanding shows all 11 tools. (Captured on DSH 0.3.0-rc.2, dark theme.)

## Quick start

Three steps, about five minutes. Full instructions (all five credential modes, least-privilege RAM policy, multiple profiles, the Windows PATH trap) are in **[Installation & credentials](docs/en/getting-started.md)**.

### 1. Install Workbench CLI and configure credentials

```bash
# Linux / macOS
curl -fsSL https://workbench-cli.oss-cn-hangzhou.aliyuncs.com/install.sh | bash
# Windows (PowerShell)
irm https://workbench-cli.oss-cn-hangzhou.aliyuncs.com/install.ps1 | iex

workbench version      # self-check: prints version / commit / build date
workbench config       # prompts for AccessKey ID / Secret, writes ~/.workbench/config.json (0600)
```

> **Official docs**: Alibaba Cloud — [Install and configure Workbench CLI credentials](https://help.aliyun.com/en/ecs/user-guide/install-and-configure-workbench-cli-credentials) (installation, least-privilege RAM policy, every credential mode, upgrade and uninstall).
> In production prefer a RAM role (`RamRoleArn`) over a long-lived AccessKey; [`scripts/workbench-setup.ps1`](./scripts/workbench-setup.ps1) in this repo writes the config, fixes permissions and handles multiple profiles in one go.

### 2. Install the plugin

```bash
# browser surface
dsh plugin --profile web add dsh-workbench-ecs

# desktop app (a separate profile — the two are not interchangeable)
dsh plugin --profile desktop add dsh-workbench-ecs
```

Restart the host afterwards (the desktop app reads its profile only at process start).

### 3. Verify

```bash
# the desktop host uses 19387, `dsh web` uses 3080 — use whichever you run
curl -s http://127.0.0.1:19387/dsh-workbench-ecs/health
# => {"ok":true,"plugin":"dsh-workbench-ecs","version":"0.15.0"}
```

Then ask the agent to call:

```text
ecs_list { region: "cn-shanghai" }
ecs_exec { instance_id: "i-xxx", command: "df -h" }
```

## Tools at a glance

| Tool | What it does | Since |
|---|---|---|
| `ecs_find` | Cross-region instance search (name / ID / private & public IP / type / tag); searches all 22 public regions in parallel by default | v0.7.0+ |
| `ecs_list` | List instances in one region with status / tag / type / name filters and pagination | — |
| `ecs_exec` | Remote command execution: zero-escaping `script`, `instance_ids` batches, concurrency, `detach` long tasks, `session_id` pseudo-sessions, `read_only` guard | v0.5.0+ |
| `ecs_log` | Read any remote file by byte cursor (read-only) | v0.5.0+ |
| `ecs_upload` | Upload a file or a whole directory (`local_dir` → tar + sha256 verify + remote extract), with retries on transient failures | — |
| `ecs_download` | Download a file from an instance | — |
| `ecs_diagnose` | One-shot read-only diagnostics (host / disk / memory / ports / containers), read-only guard on by default | — |
| `ecs_deploy` | Guarded deployment and multi-step orchestration: `steps` / `assert` / `dry_run` / `from_step` / `runbook` | v0.6.0+ |
| `ecs_runbook` | Read-only inventory and static checks for workspace runbooks (`validate` / `plan`) | v0.6.3+ |
| `ecs_snapshot` | Release snapshots: `create` / `list` / `diff` / `against` | v0.8.0+ |
| `ecs_session` | Pseudo-session management (list / reset) | v0.5.0+ |


### What the commands look like

11 tools, 13 primary usage shapes: what you hand the Agent on the left, the exact command the plugin hands to the `workbench` CLI in the middle, and the interesting result fields on the right.

![Command reference: 11 tools, 13 primary usages](https://raw.githubusercontent.com/nishuoyang/dsh-workbench-ecs/main/docs/images/tool-commands.png)

A "502 triage -> deploy dry-run" session looks like this (read-only guard, script delivery, byte-cursor log follow, `dry_run` preview, zero-remote runbook check):

![Session flow: from triage to deploy preview](https://raw.githubusercontent.com/nishuoyang/dsh-workbench-ecs/main/docs/images/session-flow.png)

> Both images are rendered from HTML in this repo (`docs/internal/assets/*.html`); the commands come from the code paths that actually build the argv. Random instance IDs and temp filenames are elided.

## Documentation

| Doc | Contents |
|---|---|
| [Complete feature list](docs/en/features.md) | All 33 feature notes verbatim, with the version and reasoning behind each |
| [Installation & credentials](docs/en/getting-started.md) | Workbench CLI install, all five credential modes, least-privilege RAM policy, multiple profiles, manual install, local development |
| [Usage guide](docs/en/usage-guide.md) | Left-sidebar Workbench ECS panel, Session-panel pop-up and tool usage, how it works, project-level instance anchors (`instances.json`), production fix loop |
| [Tools reference](docs/en/tools.md) | Every tool's parameters and results, built-in runbook templates, snapshots and diffs |
| [Safety & troubleshooting](docs/en/safety-and-troubleshooting.md) | Approval guard, read-only guard, exit-code semantics, common issues |
| [Development & release](docs/en/development.md) | Local debugging, test matrix, release flow and the traps hit along the way |

## Safety

- **Destructive commands fail closed**: `rm -rf`, `shutdown`, `reboot`, `mkfs`, `dd`, `iptables -F/-X` and friends go through the Harness approval service; anything without `allowed-once` is rejected — the plugin never guesses that you meant it
- **Read-only guard**: `read_only: true` rejects redirects, `rm`/`mv`/`chmod`, `docker`/`systemctl` mutations before they reach a shell; on by default for `ecs_diagnose`
- **Credentials stay local**: the plugin neither reads nor forwards `~/.workbench/config.json` — it only invokes the local `workbench` command; grant the RAM user the [official least-privilege policy](https://help.aliyun.com/en/ecs/user-guide/install-and-configure-workbench-cli-credentials)

## Requirements

| Item | Requirement |
|---|---|
| Node.js | ≥ 20 (DSH 0.3 / 0.4 itself requires `^24.22.3 \|\| >=26.13.1`) |
| DSH host | ≥ `0.2.0-rc.2` (since v0.13.0; `0.4.0-rc.1+` supported; the Session-panel section needs `0.3.0-rc.1+`; stay on v0.12.0 for 0.1.x) |
| Host surface | `dsh web` or the DeepSeek Harness desktop app — install the plugin into **each** profile separately |
| Workbench CLI | On the **same machine** as the plugin, with credentials configured |
| Target instance | Linux only (Workbench CLI connects over SSH; Windows instances are unsupported) with the Cloud Assistant agent running |
| Network | The local machine reaches `*.aliyuncs.com` and the Workbench backend WebSocket; upload/download also need the instance to reach its regional OSS internal endpoint |

## License

[MIT](./LICENSE) © 2026 [nishuoyang](https://github.com/nishuoyang)
