# DeepSeek Harness Unified Workbench · Design Specification

[简体中文](./DESIGN.md) | English

> Version: v1.0 (2026-12-31)  
> Environment: Windows 10/11 · DeepSeek Harness 0.4.1-alpha.1 (Desktop 44.11.5)  
> Repository: <https://github.com/glentao-dev/deepseek-harness-workspace>  
> Screenshot note: all screenshots in this document are **sanitized** — usernames are replaced with `<user>`, personal session lists, account names/avatars and balance areas are cropped out, or clearly labeled illustrations / synthetic-background demos are used. See the bilingual gallery [`docs/SCREENSHOTS.md`](./docs/SCREENSHOTS.md) for one sanitized screenshot per plugin.

---

## 1. Background and Goals

DeepSeek Harness (DSH) previously scattered CLI, MCP and skill entry points:
- CLI Connector, MCP Connector and the skills manager were separate sidebar panels;
- the top bar only had Screenshot / Plugins / Media / Skills / Others, with CLI and MCP buried under Plugins;
- finding a skill in a menu still required switching to the composer and typing `/skill-name` manually;
- the screenshot tool only drew resize handles without hit-testing them, gave no live preview during the initial drag, and lagged while dragging;
- DSH-related code was spread across 7 standalone GitHub repositories.

### Goals (G1–G6)
| ID | Goal | Acceptance |
|---|---|---|
| G1 | Standalone CLI / MCP top-bar entries | Independent `CLI` and `MCP` buttons in the top bar |
| G2 | CLI dropdown lists local CLIs | Grouped by category, searchable, ready/missing status |
| G3 | Opening a CLI / MCP generates its own workbench | Dedicated main-area panel per CLI / MCP, not one generic list |
| G4 | Skills become second-level menu items, click → input bar → run | `▸` on each row → skill submenu → SkillRunner `/<skill>` → submit executes directly |
| G5 | Screenshot selection is smooth and controllable | Live drag preview; 8 handles resize; region moves; no lag or disappearing toolbar |
| G6 | One repository for all DSH-related updates | `glentao-dev/deepseek-harness-workspace` is the only entry; old repos archived & private |

### Design principles
1. **Plugin-first**: CLI / MCP workbench is a local plugin (`@local/dsh-cli-connector`) using DSH `slots`, `sessions`, `uiWorkspace`, `layout`; `app.asar` is not modified.
2. **Host / Client split**: filesystem scanning, CLI execution and config parsing live in the Host (Node); UI lives in the Client (browser React factory); JSON over same-origin local HTTP only.
3. **Least surprise**: clicking a CLI / MCP row still opens its workbench; the trailing `▸` is dedicated to the second-level skill submenu (hover or click).
4. **Built-in boundaries**: loopback same-origin requests only; CLI commands must come from the registry; arguments are quoted individually; timeouts and output caps.
5. **Reuse native capabilities**: skills execute through DSH session APIs with `/<skill> <task>`, equivalent to typing `/skill` in the composer.
6. **Converged repository**: monorepo with `components/` (in-house) and `projects/` (satellite snapshots); README / DSH-INDEX are the single index.

---

## 2. Architecture

### Repository layout
```text
glentao-dev/deepseek-harness-workspace/
├── README.md / README.en.md        # bilingual entry & maintenance policy
├── DESIGN.md / DESIGN.en.md        # bilingual design specification
├── DSH-INDEX.md                    # components / projects / upstream index
├── docs/SCREENSHOTS.md             # bilingual sanitized plugin screenshot gallery
├── docs/images/                    # sanitized feature screenshots
├── components/
│   ├── dsh-cli-mcp-workbench/      # standalone CLI / MCP workbench + nested skill submenus (0.3.0)
│   ├── dsh-plugin-screenshot/      # native screenshot tool (Shot.exe + source)
│   ├── dsh-ui-patch/               # top-bar menus / sidebar fold / screenshot hotkey patches
│   ├── sidebar-hide-flatten/
│   ├── top-skill-menu/
│   ├── plugin-compat-report/
│   ├── dsh-auto-handoff/
│   └── oh-story-workbench-compat/
└── projects/                       # satellite project snapshots
    ├── polyserve/                  # local multi-model loader / DSH local backend
    ├── dsh-bridge/                 # WeChat/QQ/OneBot v11/webhook → DSH bridge
    ├── dsh-chat-detach/
    ├── dsh-cli-connector/          # legacy CLI connector snapshot
    ├── dsh-gongcheng-suanliang/
    ├── deepseek-harness-deepin/
    ├── rustyard-zh/
    ├── awesome-dsh-plugin/
    ├── dsh-capability-pack/        # local archive
    └── dsh-local-ai/               # local archive
```

### Runtime architecture
```mermaid
flowchart LR
  subgraph Electron[Electron desktop shell]
    TB[Top bar data-windows-menu<br/>open shadow root]
    M[Main process main_extra.js<br/>native menus / screenshot hotkey]
    SHOT[Shot.exe<br/>native screenshot overlay]
  end
  subgraph DSH[DSH Host process]
    API[cli-connector API<br/>/list /mcp/list /skills/list /run /probe /reveal]
    SESS[sessions / uiWorkspace / layout]
  end
  subgraph Client[DSH web renderer]
    P[client.js plugin<br/>CLI/MCP top-bar injection + dropdowns + workbenches]
    SR[SkillRunner input bar]
  end
  TB --> P
  P -->|same-origin fetch| API
  P --> SR
  SR -->|create / retain / prompt| SESS
  M --> SHOT
  P -.->|selectPanel| SESS
```

### Module responsibilities
| Module | Location | Responsibility |
|---|---|---|
| Host API | `dsh-cli-connector/index.js` | Read-only/execution endpoints, MCP config parsing, skill index and association, request validation |
| CLI scan / run | `dsh-cli-connector/lib/scan.js`, `lib/registry.js` | Scan `~/.dsh/bin`, built-ins, system PATH; `probeCli`; whitelisted `runCli` |
| Client UI | `dsh-cli-connector/client.js` | Top-bar injection, dropdowns, nested skill submenus, CLI/MCP panels, SkillRunner, styles |
| Screenshot shell | `Program.cs` | CLI options, region/full/window/interactive capture, hotkey daemon, saving and debug logs |
| Screenshot overlay | `ShotOverlay.cs` | Frozen-frame painting, region selection, 8-handle resize, move, annotation toolbar, composition |
| Desktop patches | `main_extra.js` | Native top-bar menu, screenshot launcher, hotkey, toast |
| Monorepo docs | `README*`, `DESIGN*`, `DSH-INDEX.md` | Single-repo policy, design spec, asset index |

---

## 3. Feature Design and Screenshots

### 3.1 Standalone CLI / MCP top-bar entries
- Top bar order: `Applications | Edit | Screenshot | CLI | MCP | Plugins | Media | Skills | Others`.
- `client.js` polls `[data-windows-menu]`'s open shadow root and inserts `CLI`, `MCP` after Screenshot using host-native styles.
- Dropdowns are plugin-drawn fixed overlays with search, group headers and status dots; clicking outside or Esc closes; scrolling closes the submenu.
- Sidebar also has independent **CLI** and **MCP** panels (keys `cli-connector` / `mcp-workbench`).

![Sidebar CLI / MCP entries](docs/images/sidebar-entries.png)
*Fig. 1 — Sidebar CLI and MCP entries (menu column only; personal sessions and account area cropped)*

**CLI dropdown**: `GET /cli-connector/api/list`; sources `~/.dsh/bin` wrappers + built-in `BUILTIN` + system `SYSTEM` + `~/.dsh/cli-connector.json` overrides; 10 categories; shows status dot, command, summary, ready/missing and clickable `▸`; search by name/title/description.

**MCP dropdown**: Host parses `@deepseek-ai/dsh-mcp-client` entries in `~/.dsh/profiles/desktop/cordis.yml` and `cordis.patch.yml` (including top-level `disabled` overrides) and returns `serverName`, `transport`, `command`, URL without query and enabled state; each row also has `▸`.

### 3.2 CLI workbench
![CLI workbench](docs/images/cli-workbench.png)
*Fig. 2 — CLI workbench (`bid`): selector, status, entry/example, command runner and read-only probe (path redacted to `<user>`)*
1. Header: `CLI 工作台`, count of available local CLIs, refresh.
2. Selector grouped by category; status chip (可用/缺失); Open location.
3. Tabs: Run command / Related skills · N.
4. Run: info card (description, wrapper/entry path, usage example); command prefix + argument input (quotes/backslash aware) + Execute; read-only probe using registry `verify`; output with exit code, duration, truncation, merged stdout/stderr.
5. Skills: related skills from manifest `docAlias` + name prefix / boundary matching; all deduplicated skills searchable by name or description.

`POST /cli-connector/api/run` accepts `{ command, args: string[] }`; command must exist in `scanClis()`; ≤64 args, no CR/LF/NUL; 180 s timeout, 256 KB output cap; Windows `.cmd/.bat` arguments quoted individually with `%` and `"` escaped.

### 3.3 MCP workbench
![MCP workbench related skills](docs/images/mcp-workbench-skills.png)
*Fig. 3 — MCP workbench (`wb-capability`): server information and related-skills card*
- Selector lists MCP servers; info card shows name, transport, command/URL (query stripped), config source.
- Related skills card (max 12) from server name + keyword table; clicking a skill opens SkillRunner.
- Task card: textarea + Execute; submits a prompt asking the assistant to use the MCP server `<name>` and answer only from real tool results; disabled servers cannot be submitted.
- The official sidebar MCP Connector remains the management/authorization entry; this workbench only launches tasks.

### 3.4 Nested skill submenus
```text
Top bar CLI
  └── Local CLI list (search / categories)
        └── CLI row (click → CLI workbench)
              └── ▸ second-level skill submenu (hover or click)
                    ├── /<skill-1>  → click → input bar → run
                    ├── /<skill-2>
                    └── Open workbench · all skills →
```
- Hover (90 ms delay) on a row opens the submenu at `row.right + 4` (flips left if it overflows); 260 ms grace when leaving; moving into the submenu cancels closing.
- The `▸` arrow (`role=button`) also toggles the submenu by click; scroll closes it.
- Submenu: header `<id> · 技能`, hint, skill rows (`/<name>` + up to two description lines), footer open-workbench link; empty state keeps the workbench entry.

![CLI skill submenu](docs/images/cli-skill-submenu.png)
*Fig. 4 — CLI `bid` second-level skill submenu (only `/cli-bid`)*
![MCP skill submenu](docs/images/mcp-skill-submenu.png)
*Fig. 5 — MCP `wb-capability` second-level skill submenu (`/capability-preflight`, `/cli-bid`)*

**Association rules**
| Type | Basis | Notes |
|---|---|---|
| CLI | manifest `docAlias` | exact match score 100 (`bid → cli-bid`, `tpl → edit-template-cli`) |
| CLI | name equals command, starts with `command-` / `command_` | e.g. `stock → stock-*`, `pdf → pdf-kit` |
| CLI | description word-boundary hit | `lm` only hits `cli-lm-router`, not `film` |
| MCP | full server name + keyword table | `wb-capability`: capability / 能力自检; `fetch`: fetch / 抓取; `gemini-web`: gemini; `bailian-automcp`: 百炼 / 阿里云; `knowlp`: knowlp; `mcp-connector`: mcp连接器 |
| MCP | ASCII token boundary matching | avoids short tokens like `rag` hitting `storage`; Chinese uses substring |

**Click skill → input bar → direct execution**
1. Clicking a submenu skill stores `{ kind, id, skill: { name, description, origin, target } }`.
2. The matching workbench (`cli-connector` / `mcp-workbench`) switches to **SkillRunner**: Back button, `专项技能` chip, `/<skill>` title, skill summary, autofocused textarea (`Ctrl+Enter` submits), Execute button.
3. Submit calls the native session API: `sessions.create({})` → `retain` → `await ref.ready` → `rename('技能·<skill>')` → `session.prompt([{ type:'text', text:'/<skill> <task>' }], 'queue')` → `uiWorkspace.openSession(id)` → `layout.selectPanel(null)`.
4. DSH's native skill trigger recognizes `/<skill>` and loads the skill; after completion, Back returns to the CLI / MCP workbench.

![CLI skill input bar](docs/images/skill-input-bar.png)
*Fig. 6 — SkillRunner after clicking `/cli-bid`*
![Skill execution result](docs/images/skill-executed.png)
*Fig. 7 — New session “技能·cli-bid” executes `/cli-bid 只回复 ok，不执行其它操作`; assistant replies ok and shows “本回合技能 cli-bid”*
![MCP skill input bar](docs/images/mcp-skill-input-bar.png)
*Fig. 8 — SkillRunner after clicking `/capability-preflight` from the MCP submenu*

---

## 4. Screenshot Plugin Design

### Components
- `Shot.exe`: .NET Framework 4.x WinForms single exe (no third-party deps), built by `scripts/build-native.ps1` with system `csc.exe`.
- Modes: `--shot region|full|window --out <png> [--clip] [--no-ui]` one-shot; `--hotkey` daemon; interactive `OverlayForm`.
- Output: `%LOCALAPPDATA%\dsh-shot\shots`, `last.txt`, debug log `shot.log`.
- Deployment: DSH main process copies `Shot.exe` to `%LOCALAPPDATA%\dsh-shot\bin\Shot.exe` and launches it from `Ctrl+Alt+A`, the top-bar Screenshot menu, or the composer screenshot button.

### Selection state machine
```text
IDLE ──left down──▶ DRAG_NEW ──move──▶ live preview (bright area + blue border + size)
                        │ up
                        ▼
                  SELECTED (8 handles + toolbar)
      ┌───────────────┼────────────────┬────────────────┐
      │ drag handle   │ drag inside    │ tool / annotate│
      ▼               ▼                ▼
   RESIZING         MOVING         ANNOTATING
      └──────release──┴────────────────┘
                        ▼
              SELECTED (toolbar repositioned on release)
                        │ Enter / Ctrl+C / Ctrl+S / button
                        ▼
                 COMPOSE → clipboard / PNG / close
```

### Fixes and smoothness optimizations (2026-12-31)
| Symptom | Root cause | Fix |
|---|---|---|
| Selection and toolbar vanish instantly when resizing | Half of each handle lies outside the selection; `OnMouseDown` checked “outside → deselect” before hit-testing handles | Hit-test 8 handles (±8 px) first; only then treat a click outside as deselect |
| No rectangle preview during initial drag | `_selected` stayed false during drag, so `OnPaint` painted a full dark mask with no border | `showSel = _selected \|\| (_dragging && area)` draws bright hole, blue border and size label while dragging; handles/toolbar appear on release |
| Laggy dragging / stale repaint | Each `OnMouseMove` only called `Invalidate()`; continuous mouse messages starved WM_PAINT; toolbar moved every frame causing flicker | 15 ms `Timer` coalesces repaint (~60 fps) and `PaintNow()` uses `Invalidate()+Update()`; toolbar stays fixed during drag and repositions only on release; mouse `Capture=true`; color palette also repositions with the toolbar |
| Unclear cursor | Drag branches skipped cursor update | Set `SizeNWSE/SizeNESW/SizeNS/SizeWE` on handles, `SizeAll` inside selection with `Tool.None` |
| Min size / bounds | — | Min 8 px; coordinates clamped to client area; drag direction never flips |

### Composition and shortcuts
- `Compose(phys, logical)` crops the frozen frame and applies logical→physical scaling; annotations are drawn scaled/translated into the selection; clipboard retries 6 times; PNG save failures write `.error.txt`.
- `Ctrl+C` copy & close, `Ctrl+S` copy & save, `Enter` copy/save & close, `Esc`/right click cancel, `Ctrl+Z` undo annotation, `Ctrl+A` full-screen selection.

---

## 5. Interfaces and Data

### Host API (`/cli-connector/api`)
| Method | Path | Request | Response |
|---|---|---|---|
| GET | `/list` | — | `{ ok, binDir, configFile, scannedAt, platform, categories[], items[] }` |
| GET | `/mcp/list` | — | `{ ok, servers[] }` (`id,name,transport,command,url,disabled,source`) |
| GET | `/skills/list` | `?command=<id>` or `?mcp=<name>` | `{ ok, command, mcp, related[], total, all[] }` |
| POST | `/run` | `{ command, args: string[] }` | `{ ok, result: { ok, code, timedOut, truncated, ms, command, args, output, item } }` |
| POST | `/probe` | `{ command }` | `{ ok, result }` (read-only verify) |
| POST | `/reveal` | `{ command }` | reveal wrapper in file manager |

### Security and robustness
- **Same-origin check**: Host must be loopback (localhost / 127.0.0.1 / ::1 / *.localhost), Origin same host, `Sec-Fetch-Site` not `cross-site`.
- **Whitelist**: `run`/`probe`/`reveal` commands must exist in scan results; no arbitrary executable paths.
- **Arguments**: ≤64 items, no CR/LF/NUL; shell wrapper args quoted individually; direct argv otherwise.
- **Limits**: 180 s timeout, 256 KB output (probe 20 s / 20 KB); Windows timeout kills the process tree with `taskkill /T /F`.
- **Config parsing**: text-block parsing only, never executes config; MCP URLs returned without query to avoid leaking tokens.
- **MCP state**: merges `cordis.yml` and `cordis.patch.yml` top-level `disabled` overrides; disabled servers cannot launch tasks.

### Client shared state
- Module store `{ cli, mcp, skill, listeners }`; `setStore` notifies subscribers.
- Persisted: `localStorage['dsh.workbench.cli']` / `['dsh.workbench.mcp']`; `skill` is not persisted.
- Skill object carries `origin: 'cli' | 'mcp'` and `target` so the two workbenches never render each other's runner.
- Overlay menus: `dropdown` + `submenu`; outside click / Esc closes; scroll closes submenu.

---

## 6. Deployment and Usage

### Plugin install (local profile)
`components/dsh-cli-mcp-workbench/` is the complete plugin source. Link it into `~/.dsh/profiles/desktop/node_modules/@local/dsh-cli-connector` with `link:`, and add to the profile `cordis.patch.yml`:
```yaml
- insert:
    - id: cli-connector
      name: '@local/dsh-cli-connector'
```
Host changes hot-reload by saving profile config; Client changes need a renderer refresh (or `location.reload()` in DevTools console).

### Screenshot tool
```powershell
powershell -ExecutionPolicy Bypass -File components/dsh-plugin-screenshot/scripts/build-native.ps1 -Force
Copy-Item components/dsh-plugin-screenshot/bin/Shot.exe "$env:LOCALAPPDATA\dsh-shot\bin\Shot.exe" -Force
```
Default hotkey `Ctrl+Alt+A`; region/full/window also via the native Screenshot top-bar menu.

### User flow
1. Top bar **CLI** → select e.g. `bid` → CLI workbench; hover or click `▸` → skill submenu → click `/cli-bid` → type task in the input bar → Execute skill.
2. Top bar **MCP** → select `wb-capability` → inspect related skills / server info → launch task or choose a skill from `▸`.
3. Screenshot `Ctrl+Alt+A` → drag (live preview) → drag 8 handles / move inside → annotate → `Enter` copy+save / `Ctrl+C` / `Esc`.

---

## 7. Verification and Acceptance
| Check | Method | Result |
|---|---|---|
| Standalone top-bar menus | desktop UI + screenshot | CLI / MCP buttons after Screenshot |
| Local CLI dropdown | `GET /list` + UI | 36 CLIs, 33 ready, 10 categories, search works |
| MCP dropdown | `GET /mcp/list` + UI | 5 servers: `wb-capability` enabled; `bailian-automcp`, `fetch`, `gemini-web`, `knowlp` disabled |
| CLI execution | `POST /run {command:'rustyard-zh', args:['--help']}` | exit 0, 386 ms, full help text |
| CLI workbench | click `bid` | status, description, entry, example, command runner, “专项技能 · 1” |
| CLI second-level submenu | click `bid ▸` | `bid · 技能` with `/cli-bid`; footer workbench link |
| Skill input bar | click `/cli-bid` | SkillRunner with `专项技能 /cli-bid`, textarea, Execute |
| Skill execution | submit “只回复 ok，不执行其它操作” | new session “技能·cli-bid”, assistant replies ok, shows “本回合技能 cli-bid” |
| MCP second-level submenu | click `wb-capability ▸` | `/capability-preflight`, `/cli-bid` |
| MCP skill input bar | click `/capability-preflight` | SkillRunner opens; Back shows related-skills card |
| `lm` association fix | `GET /skills/list?command=lm` | only `cli-lm-router` (no `film` false positive) |
| Screenshot overlay logic | reflection unit tests calling real `OverlayForm` methods | **21/21 passed**: live preview pixels, outer-half handle hit, resize deltas, fixed toolbar during drag, reposition on release, move inside selection, click outside deselects |
| Screenshot deployment | hash comparison | source artifact equals `%LOCALAPPDATA%\dsh-shot\bin\Shot.exe` |

---

## 8. GitHub Consolidation and Maintenance
- Single DSH repository: <https://github.com/glentao-dev/deepseek-harness-workspace>
- Merge commit `20b9a075` added `polyserve` and `dsh-bridge` snapshots and the single-repo policy.
| Repository | Status | Note |
|---|---|---|
| deepseek-harness-workspace | **kept — only entry** | all DSH components and satellite snapshots |
| polyserve, dsh-bridge, dsh-chat-detach, dsh-cli-connector, dsh-gongcheng-suanliang, deepseek-harness-deepin, rustyard-zh | **archived + private** | read-only history; snapshots in `projects/` |
| moheng-pdf | kept public | standalone non-DSH product (PDF/CAD workbench) |
| awesome-dsh-plugin (fork) | kept public | fork of upstream community Awesome list |

Rules (also in `AGENTS.md` §10 and README):
1. All DSH-related software updates are committed only to this monorepo; no new standalone DSH repos.
2. New components/patches go to `components/<name>/` with README + bilingual sanitized screenshot; satellite projects go to `projects/<name>/` and are registered in `DSH-INDEX.md`.
3. Old standalone repos are archived read-only; this repository is the source of truth.
4. Every update reports the monorepo commit hash and keeps README / DSH-INDEX in sync.

---

## 9. Known Boundaries and Roadmap
| Area | Boundary / Next step |
|---|---|
| Skill association | manifest + name + keyword heuristics; MCP servers without obvious keywords (e.g. `bailian-automcp`, `knowlp`) return empty; can extend `MCP_SKILL_HINTS` or consume MCP prompts metadata |
| Skill index | `skill-index/index.tsv` (174 rows → 164 unique names); rebuild index after installing new skills |
| MCP workbench | launches tasks only; real tool calls and auth belong to DSH sessions and official MCP Connector |
| Screenshot | further optimizations for multi-monitor/high-DPI local repaint and extra annotation/OCR features |
| Automation | add `node --test` Host API tests and GUI smoke scripts in CI |
| Repository | manual release now; GitHub Actions can later validate syntax, tests and artifact hashes |

---

## Appendix A — Screenshot Index
| Fig. | File | Description |
|---|---|---|
| 1 | `docs/images/sidebar-entries.png` | Sidebar CLI / MCP entries (menu column crop, sanitized) |
| 2 | `docs/images/cli-workbench.png` | CLI workbench (`bid`, path redacted) |
| 3 | `docs/images/mcp-workbench-skills.png` | MCP workbench related skills |
| 4 | `docs/images/cli-skill-submenu.png` | CLI second-level skill submenu |
| 5 | `docs/images/mcp-skill-submenu.png` | MCP second-level skill submenu |
| 6 | `docs/images/skill-input-bar.png` | CLI skill input bar |
| 7 | `docs/images/skill-executed.png` | Skill execution result |
| 8 | `docs/images/mcp-skill-input-bar.png` | MCP skill input bar |

> See also [`docs/SCREENSHOTS.md`](./docs/SCREENSHOTS.md): bilingual gallery with one sanitized screenshot per plugin (8 components).

## Appendix B — Core Files
| File | Description |
|---|---|
| `components/dsh-cli-mcp-workbench/client.js` | Top-bar injection, dropdowns, nested skill menus, CLI/MCP panels, SkillRunner |
| `components/dsh-cli-mcp-workbench/index.js` | Host API, MCP config parser, skill index and association |
| `components/dsh-cli-mcp-workbench/lib/scan.js` | CLI scan / probe / runCli |
| `components/dsh-cli-mcp-workbench/lib/registry.js` | Built-in CLI registry |
| `components/dsh-plugin-screenshot/native/ShotOverlay.cs` | Overlay and selection state machine |
| `components/dsh-plugin-screenshot/native/Program.cs` | CLI entry and hotkey daemon |
| `components/dsh-plugin-screenshot/bin/Shot.exe` | Compiled helper |
| `docs/SCREENSHOTS.md` | Bilingual sanitized plugin screenshot gallery |
| `DSH-INDEX.md` | Merged DSH asset index |
