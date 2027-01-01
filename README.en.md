# DeepSeek Harness Workspace (glentao-dev)

[简体中文](./README.md) | English

This repository is the unified archive and release monorepo for **DeepSeek Harness (DSH)** software under `glentao-dev`.
**All future DSH-related plugins, components, installers and satellite projects go into the corresponding subdirectories of this repository.**

## Repository layout
- `components/` — in-house DSH components / patches / plugins
  - `dsh-ui-patch/` — desktop UI patches (`patch_dsh_ui.py` + `main_extra.js`)
  - `sidebar-hide-flatten/` — sidebar hide toggle + flattened panel list
  - `top-skill-menu/` — top-bar category menus (Screenshot / Plugins / Media / Skills / Others)
  - `dsh-plugin-screenshot/` — native QQ-style screenshot tool for Windows (`Shot.exe`), updated for DSH 0.4.1-alpha.2: output-schema and daemon-stdio fixes, removal of the global mouse hook that triggered screenshots on every click, region drag/annotation, resize handles, moving and live preview, plus HTTP routes for the header capture menu
  - `dsh-ui-capture/` — single header Screenshot / Record menu (`@local/dsh-ui-capture`): QQ-style region screenshot via the local `Shot.exe`, or full-screen H.264 MP4 recording via ffmpeg, auto-inserted into the draft; the duplicate composer camera button is removed
  - `dsh-cli-mcp-workbench/` — standalone CLI / MCP workbench (top-bar menus, local CLI dropdown, per-CLI workbench, nested skill submenus, one-click skill input runner, MCP task launcher)
  - `plugin-compat-report/` — DSH 0.4.1-alpha.1 plugin compatibility findings
  - `dsh-auto-handoff/` — auto-summarize at ~85% context and continue in a new session
  - `oh-story-workbench-compat/` — fix render crash of @oh-story/dsh on DSH 0.4.1-alpha.1 (`pendingSubmissions` → `inbox`) + reproducible patch script
- `projects/` — merged snapshots of DSH satellite projects (fully consolidated on 2026-12-31; old standalone repos are archived and private)
  - `polyserve/` — local multi-model loader / DSH local model backend
  - `dsh-bridge/` — WeChat / QQ / OneBot v11 / webhook bridge to a local DSH agent
  - `dsh-chat-detach/`, `dsh-cli-connector/`, `dsh-gongcheng-suanliang/`, `deepseek-harness-deepin/`, `awesome-dsh-plugin/`, `rustyard-zh/`
  - `dsh-capability-pack/`, `dsh-local-ai/` — archived local Git HEAD snapshots (remote repos no longer exist)
- `docs/` — screenshots and documentation
  - `docs/images/plugins/` — one sanitized feature screenshot per plugin
  - `docs/SCREENSHOTS.md` — bilingual feature screenshot gallery

## Plugin Feature Screenshots (Sanitized · one per plugin)

> All screenshots are sanitized: no usernames, personal directories, account names/avatars, model balances, personal workspaces or session lists.  
> Components without a standalone UI use **clearly labeled illustrations**; the screenshot plugin uses the real `ShotOverlay.cs` rendered over a synthetic background.  
> See the bilingual gallery at [`docs/SCREENSHOTS.md`](./docs/SCREENSHOTS.md).

| Plugin | Screenshot | Description |
|---|---|---|
| **dsh-cli-mcp-workbench** | <img src="./docs/images/plugins/dsh-cli-mcp-workbench.png" width="380" alt="CLI / MCP Workbench"> | Standalone CLI / MCP top-bar menus, local CLI dropdown and per-CLI workbench (path redacted to `<user>`). |
| **dsh-plugin-screenshot** | <img src="./docs/images/plugins/dsh-plugin-screenshot.png" width="380" alt="Screenshot Overlay"> | Region selection, 8 resize handles, moving and annotation toolbar; real overlay code over a synthetic background. |
| **dsh-ui-capture** | <img src="./docs/images/plugins/dsh-ui-capture.png" width="380" alt="Header Capture Menu"> | Single header Screenshot / Record menu: QQ-style region screenshot or full-screen recording, results inserted into the draft (synthetic UI illustration). |
| **dsh-ui-patch** | <img src="./docs/images/plugins/dsh-ui-patch.png" width="380" alt="Desktop UI Patch"> | Native top-bar category menus and screenshot entry (local crop). |
| **sidebar-hide-flatten** | <img src="./docs/images/plugins/sidebar-hide-flatten.png" width="180" alt="Sidebar Collapse"> | Sidebar hide/show toggle and flattened panel list (menu column only). |
| **top-skill-menu** | <img src="./docs/images/plugins/top-skill-menu.png" width="380" alt="Top-bar Category Menus"> | Top-bar category shortcuts (plus CLI / MCP added later). |
| **plugin-compat-report** | <img src="./docs/images/plugins/plugin-compat-report.png" width="380" alt="Plugin Compatibility Report"> | Plugin compatibility findings for DSH 0.4.1-alpha.1 (documentation illustration). |
| **dsh-auto-handoff** | <img src="./docs/images/plugins/dsh-auto-handoff.png" width="380" alt="Auto Handoff"> | Auto-summarize at ~85% context and continue in a new session (feature illustration). |
| **oh-story-workbench-compat** | <img src="./docs/images/plugins/oh-story-workbench-compat.png" width="380" alt="oh-story Compatibility Fix"> | Before/after: `pendingSubmissions` → `inbox` (fix illustration). |

## Documentation
- Design specification: [`DESIGN.md`](./DESIGN.md) (Chinese) · [`DESIGN.en.md`](./DESIGN.en.md) (English)
- Plugin screenshots (bilingual): [`docs/SCREENSHOTS.md`](./docs/SCREENSHOTS.md)
- DSH asset index: [`DSH-INDEX.md`](./DSH-INDEX.md)

## Upstream discussions (deepseek-ai/deepseek-harness)
- #16977 sidebar hide toggle + flattened panel list
- #16978 top-bar category menus (2027-01-01 update: unified header screenshot/recording entry)
- #16979 QQ-style screenshot plugin (2027-01-01 update: fixed click-hijack mouse hook; added header screenshot/recording and ffmpeg recording)
- #16980 plugin compatibility findings on 0.4.1-alpha.1
- #16982 dsh-auto-handoff: auto-summary at 85% context + new-session continuation
- #16990 oh-story workbench render crash on 0.4.1-alpha.1: diagnosis and fix

## Maintenance policy (effective 2026-12-31)
1. **All DSH-related updates (plugins, screenshot tool, CLI/MCP workbench, bridges, local model backend, installers, skill packs, docs) are developed and released only in this repository.** No new standalone DSH repositories.
2. New components / patches go to `components/<name>/` with a README (including sanitized screenshots).
3. Satellite projects go to `projects/<name>/` and are registered in `DSH-INDEX.md`.
4. Old standalone repos are merged into this repository and archived (read-only) for history; this repository is the source of truth.
5. Non-DSH standalone products such as `moheng-pdf` keep their own repositories.
