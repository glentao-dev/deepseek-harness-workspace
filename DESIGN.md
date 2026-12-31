# DeepSeek Harness 统一工作台 · 设计说明

简体中文 | [English](./DESIGN.en.md)

> 版本：v1.0（2026-12-31）  
> 适用环境：Windows 10/11 · DeepSeek Harness 0.4.1-alpha.1（Desktop 44.11.5）  
> 代码仓库：<https://github.com/glentao-dev/deepseek-harness-workspace>  
> 截图说明：本文所有截图均**已去除本机敏感信息**（用户名以 `<user>` 代替，侧栏个人会话、账号昵称/头像与余额区域已裁除，或采用合成背景/示意图并明确标注）。每个插件对应一张截图的**中英双语图库**见 [`docs/SCREENSHOTS.md`](./docs/SCREENSHOTS.md)。

---

## 1. 设计背景与目标

### 1.1 背景

DeepSeek Harness（DSH）的 CLI、MCP 与技能此前分散在多个入口：

- CLI 连接器、MCP 连接器、技能管理等各自是侧栏里的独立面板，需要先打开对应面板再找功能；
- 顶栏只有「截图 / 插件 / 影像 / 技能 / 其他」等分类，CLI 与 MCP 被折叠在「插件」菜单里；
- 从菜单找到一个技能后，还要再切到输入框、手动输入 `/技能名`；
- 截图插件的选区控制点只有绘制没有命中逻辑，初始框选没有实时预览，拖拽存在卡顿；
- GitHub 上 DSH 相关仓库分散在 7 个独立仓库中，入口不统一。

### 1.2 设计目标

| 编号 | 目标 | 验收表现 |
|---|---|---|
| G1 | CLI / MCP 提升为顶栏独立条目 | 顶栏出现独立的 `CLI`、`MCP` 按钮，不依赖「插件」菜单 |
| G2 | CLI 下拉列出本机 CLI | 按分类分组、可搜索，显示可用/缺失状态 |
| G3 | 点开 CLI / MCP 生成对应工作台 | 每个 CLI / MCP 都有独立主区面板，而不是一张通用列表 |
| G4 | 技能做成二级子菜单，点技能即输入 | CLI / MCP 行尾 `▸` → 技能子菜单 → 点击变成 `/<skill>` 输入栏 → 提交直接执行 |
| G5 | 截图选区和拖拽顺滑可控 | 初始拖拽实时预览；选区可拖动 8 个控制点缩放、可移动；不卡顿、不丢工具条 |
| G6 | 所有 DSH 相关更新收敛到一个仓库 | `glentao-dev/deepseek-harness-workspace` 为唯一入口，旧仓库归档私有 |

### 1.3 设计原则

1. **优先插件化**：CLI / MCP 工作台以本地插件（`@local/dsh-cli-connector`）实现，通过 DSH 官方 `slots`、`sessions`、`uiWorkspace`、`layout` 能力接入，不修改 `app.asar`。
2. **Host / Client 分层**：文件系统扫描、CLI 执行、配置解析放在 Host（Node），界面与交互放在 Client（浏览器 React 工厂），只通过本机同源 HTTP JSON 通信。
3. **最少惊讶**：点击 CLI / MCP 行本身仍打开工作台；行尾 `▸` 专用于二级技能子菜单（悬停或点击均可展开）。
4. **安全边界内建**：只接受本机同源请求；CLI 执行必须命中登记表；参数不拼 shell 字符串；限制超时与输出大小。
5. **能力复用**：技能执行不另造执行引擎，直接调用 DSH 原生会话接口并发送 `/<skill> <任务>`，与 composer 中手输 `/skill` 等价。
6. **快照收敛**：GitHub 统一仓库按 `components/`（自研组件）与 `projects/`（周边项目快照）组织，README / DSH-INDEX 为唯一索引。

---

## 2. 总体架构

### 2.1 统一仓库结构

```text
glentao-dev/deepseek-harness-workspace/
├── README.md                      # 入口与维护约定
├── DSH-INDEX.md                   # DSH 组件 / 项目 / 上游反馈索引
├── DESIGN.md                      # 本设计说明
├── docs/images/                   # 功能截图
├── components/                    # 自研 DSH 组件
│   ├── dsh-cli-mcp-workbench/     # CLI / MCP 独立工作台 + 二级技能子菜单（0.3.0）
│   ├── dsh-plugin-screenshot/     # 原生截图插件（Shot.exe + 源码）
│   ├── dsh-ui-patch/              # 顶栏菜单 / 侧栏折叠 / 截图热键补丁
│   ├── sidebar-hide-flatten/
│   ├── top-skill-menu/
│   ├── plugin-compat-report/
│   ├── dsh-auto-handoff/
│   └── oh-story-workbench-compat/
└── projects/                      # DSH 周边项目合并快照
    ├── polyserve/                 # 本地多模型加载器 / DSH 本地模型后端
    ├── dsh-bridge/                # 微信/QQ/OneBot v11/webhook → DSH 桥接
    ├── dsh-chat-detach/
    ├── dsh-cli-connector/         # 旧版 CLI 连接器快照
    ├── dsh-gongcheng-suanliang/
    ├── deepseek-harness-deepin/
    ├── rustyard-zh/
    ├── awesome-dsh-plugin/
    ├── dsh-capability-pack/       # 本地归档
    └── dsh-local-ai/              # 本地归档
```

### 2.2 运行时架构

```mermaid
flowchart LR
  subgraph Electron[Electron 桌面外壳]
    TB[顶栏 data-windows-menu<br/>开放 shadow root]
    M[主进程 main_extra.js<br/>原生菜单 / 截图热键]
    SHOT[Shot.exe<br/>原生截图遮罩]
  end
  subgraph DSH[DSH Host 进程]
    API[cli-connector API<br/>/list /mcp/list /skills/list /run /probe /reveal]
    SESS[sessions / uiWorkspace / layout]
  end
  subgraph Client[DSH Web 渲染进程]
    P[client.js 插件<br/>CLI/MCP 顶栏注入 + 下拉 + 工作台]
    SR[SkillRunner 输入栏]
  end
  TB --> P
  P -->|同源 fetch| API
  P --> SR
  SR -->|create / retain / prompt| SESS
  M --> SHOT
  P -.->|selectPanel| SESS
```

### 2.3 模块职责

| 模块 | 位置 | 职责 |
|---|---|---|
| Host API | `dsh-cli-connector/index.js` | 暴露本机只读/执行接口；解析 MCP 配置与技能索引；请求校验 |
| CLI 扫描与执行 | `dsh-cli-connector/lib/scan.js`、`lib/registry.js` | 扫描 `~/.dsh/bin`、内置登记表、系统 PATH；`probeCli` 只读检测；`runCli` 白名单执行 |
| Client UI | `dsh-cli-connector/client.js` | 顶栏注入、下拉菜单、二级技能子菜单、CLI/MCP 工作台、SkillRunner、样式 |
| 截图外壳 | `Program.cs` | 命令行参数、全屏/窗口/交互截图、热键守护、保存与调试日志 |
| 截图遮罩 | `ShotOverlay.cs` | 冻结帧绘制、框选、8 控制点缩放、移动、标注工具条、合成输出 |
| 桌面补丁 | `main_extra.js` | 原生顶栏菜单、截图启动与热键、Toast 提示 |
| 统一仓库 | 根目录 `README.md` / `DSH-INDEX.md` | 单仓库政策、资产索引、上游反馈记录 |

---

## 3. 功能设计与截图

### 3.1 顶栏 CLI / MCP 独立条目

**交互设计**

- 顶栏顺序：`应用 | 编辑 | 截图 | CLI | MCP | 插件 | 影像 | 技能 | 其他`。
- 插件在 `client.js` 中定时检查 `[data-windows-menu]` 的开放 shadow root，将 `CLI`、`MCP` 两个按钮插入到「截图」之后；按钮沿用宿主原生样式。
- 两个按钮的下拉框由插件自绘（`position: fixed` 浮层），带搜索框、分组与状态点；支持点击外部关闭、Esc 关闭、滚动时关闭二级子菜单。
- 侧栏同时保留 **CLI**、**MCP** 两个独立面板入口，顶栏与侧栏指向同一面板（`cli-connector` / `mcp-workbench`）。

![侧栏 CLI / MCP 入口](docs/images/sidebar-entries.png)
*图 1　侧栏新增 CLI、MCP 两个独立入口（仅保留菜单列，已裁去个人会话与账户区）*

**CLI 下拉**

- 数据源：`GET /cli-connector/api/list`；扫描 `~/.dsh/bin` 包装器 + 内置 `BUILTIN` + 系统 `SYSTEM` 运行时 + 用户 `~/.dsh/cli-connector.json` 覆盖。
- 分类：模型与推理、文档与办公、编辑与出版、工程与标书、数据与网盘、规范与技能、视频与媒体、研发与工具、Python 环境、系统运行时。
- 每行显示：状态点、命令名（等宽）、简介、可用/缺失、可点击的 `▸` 技能箭头。
- 搜索：按名称、标题、说明过滤。

**MCP 下拉**

- 数据源：Host 解析 `~/.dsh/profiles/desktop/cordis.yml` 与 `cordis.patch.yml` 中 `@deepseek-ai/dsh-mcp-client` 条目（含顶层 `disabled` 覆盖），返回 `serverName`、`transport`、`command`、`url`（地址去掉 query）、启用状态。
- 每行同样带 `▸` 技能箭头；已停用的服务器仍可查看详情与关联技能，但任务输入区禁用提交并给出提示。

### 3.2 CLI 工作台

打开方式：顶栏 CLI 下拉点击某 CLI（或输入其名称行）；侧栏「CLI」。

![CLI 工作台](docs/images/cli-workbench.png)
*图 2　CLI 工作台（以 `bid` 为例）：CLI 下拉选择、状态、入口/示例、命令运行区与只读检测*

**布局**

1. 顶部标题栏：`CLI 工作台` + 本机可用数量 + 刷新按钮（重新扫描）。
2. 选择行：下拉框按分类分组列出全部本机 CLI；右侧状态标签（可用/缺失）与「打开位置」按钮。
3. 页签：`运行命令` / `专项技能 · N`。
4. 运行命令页：
   - 信息卡片：`id · title`、说明、包装器/入口路径、示例用法；
   - 命令行：固定命令前缀 + 参数输入框（支持单/双引号与反斜杠转义，自动拆分为 argv）+「执行」按钮；
   - 「只读检测」按钮：调用登记表里的 `verify` 参数（doctor / status / --help）；
   - 输出区：退出码、耗时、是否截断、stdout+stderr 合并输出。
5. 专项技能页：
   - 「本 CLI 关联的技能」：来自 `cli-standard/manifest.json` 的 `docAlias` 与技能索引名称前缀 / 词边界匹配；
   - 「全部技能 · N」：技能索引去重后的全部技能，可按名称或说明搜索。

**执行接口**

- `POST /cli-connector/api/run`：`{ command: string, args: string[] }`。
- 限制：command 必须在 `scanClis()` 结果中；args 最多 64 项且不得含换行/NUL；执行超时 180 秒；输出超过 256 KB 截断；Windows `.cmd/.bat` 包装器逐项加双引号并转义 `%`、`"`，不把整串参数裸拼进命令行。

### 3.3 MCP 工作台

![MCP 工作台关联技能](docs/images/mcp-workbench-skills.png)
*图 3　MCP 工作台（`wb-capability`）：服务器信息 + 本 MCP 关联的技能卡片*

**布局**

1. 选择行：MCP 下拉（名称 · transport · 启用/停用）+ 状态标签。
2. 服务器信息卡：名称、传输方式、命令或地址（去掉 query）、配置来源（`cordis.patch.yml`）。
3. 「本 MCP 关联的技能」卡片：按服务器名与关键词表匹配技能索引，最多 12 条；点击技能直接进入 SkillRunner。
4. 「交给这个 MCP 执行」卡片：多行任务输入框 +「交给 MCP 执行」按钮。

**执行方式**

点击执行后通过 DSH 会话接口新建会话，并发送提示词：

> 请使用 MCP 服务器「`<name>`」提供的工具完成下面的任务。只依据真实调用结果作答，不要编造。
> 
> 任务：`<用户输入>`

MCP 工作台只负责发起任务与展示上下文，真正的 MCP 工具调用由 DSH 会话中的助手完成（完整的管理/添加/授权入口仍为侧栏官方「MCP连接器」）。已停用的服务器禁止提交并显示原因。

### 3.4 二级技能子菜单（本次核心交互）

**层级关系**

```text
顶栏 CLI
  └── 本机 CLI 列表（搜索 / 分组）
        └── CLI 行（点击打开 CLI 工作台）
              └── ▸ 二级技能子菜单（悬停或点击展开）
                    ├── /<skill-1>   ……  -> 点击进入输入栏
                    ├── /<skill-2>
                    └── 打开工作台 · 全部技能 →

顶栏 MCP
  └── MCP 服务器列表
        └── MCP 行（点击打开 MCP 工作台）
              └── ▸ 二级技能子菜单
                    ├── /capability-preflight
                    ├── /cli-bid
                    └── 打开工作台 · 全部技能 →
```

**交互细节**

- 鼠标悬停（90ms 延迟）在 CLI / MCP 行上自动打开右侧子菜单；鼠标离开主列表或子菜单时 260ms 后关闭，移入子菜单则取消关闭。
- 也可点击行尾 `▸` 箭头（可访问性 `role=button`）切换子菜单：再次点击收起。
- 子菜单位置：`left = row.right + 4`；若超出视口则翻到行左侧；`top` 与行对齐并限制在视口内。
- 子菜单内容：标题（`<id> · 技能`）、提示「选择技能 → 输入栏直接执行」、技能列表（`/<name>` + 最多两行说明）、底部「打开工作台 · 全部技能 →」。
- 没有匹配到关联技能时显示「暂无关联到该 CLI/MCP 的技能」，仍给出工作台入口。

![CLI 二级技能子菜单](docs/images/cli-skill-submenu.png)
*图 4　CLI `bid` 的二级技能子菜单（仅 `/cli-bid`）*

![MCP 二级技能子菜单](docs/images/mcp-skill-submenu.png)
*图 5　MCP `wb-capability` 的二级技能子菜单（`/capability-preflight`、`/cli-bid`）*

**技能关联算法**

| 类型 | 主要依据 | 说明 |
|---|---|---|
| CLI | `cli-standard/manifest.json` 的 `docAlias` | 精确命中得分 100，如 `bid → cli-bid`、`tpl → edit-template-cli` |
| CLI | 技能名与命令同名或以 `命令-` / `命令_` 开头 | 如 `stock → stock-research` 等 6 个、`pdf → pdf-kit` 等 |
| CLI | 技能说明按词边界命中命令名 | `lm` 只命中 `cli-lm-router`，不再命中 `film` 类误关联 |
| MCP | 服务器全名 + 关键词表 | `wb-capability`: capability / 能力自检；`fetch`: fetch / 抓取；`gemini-web`: gemini；`bailian-automcp`: 百炼 / 阿里云；`knowlp`: knowlp；`mcp-connector`: mcp连接器 |
| MCP | ASCII token 词边界匹配 | 避免短 token（如 `rag`）命中 `storage` 这类子串；中文按子串匹配 |

**点击技能 → 输入栏 → 直接执行**

1. 点击子菜单技能后写入共享状态 `{ kind: 'cli'|'mcp', id, skill: { name, description, origin, target } }`。
2. 选择对应主面板（`cli-connector` 或 `mcp-workbench`），面板检测到 `skill.origin` 与本面板一致即切换为 **SkillRunner 输入栏**：
   - 顶部：`← 返回`、`专项技能` 标签、`/<skill>` 标题；
   - 中部：技能摘要 + 多行任务输入框（自动聚焦，`Ctrl+Enter` 提交）；
   - 底部：「执行专项技能」按钮（空输入禁用，执行中显示「执行中…」）。
3. 提交后调用 DSH 原生会话接口：

```text
sessions.create({})
  → sessions.retain(id, { source: 'cliWorkbench', facets: { conversation: true }, connection: true })
  → await ref.ready
  → session.rename('技能·<skill>')
  → session.prompt([{ type: 'text', text: '/<skill> <任务>' }], 'queue')
  → uiWorkspace.openSession(id) → layout.selectPanel(null)
```

4. DSH 原生技能触发识别 `/<skill>` 前缀并加载对应技能；返回后按 `← 返回` 回到 CLI / MCP 工作台。

![CLI 技能输入栏](docs/images/skill-input-bar.png)
*图 6　点击 `/cli-bid` 后的 SkillRunner 输入栏*

![技能执行结果](docs/images/skill-executed.png)
*图 7　提交后新会话「技能·cli-bid」执行 `/cli-bid 只回复 ok，不执行其它操作`，助手回复 ok 并显示「本回合技能 cli-bid」*

![MCP 技能输入栏](docs/images/mcp-skill-input-bar.png)
*图 8　从 MCP `wb-capability` 技能子菜单点击 `/capability-preflight` 后的输入栏*

---

## 4. 截图插件设计

### 4.1 组件构成

- `Shot.exe`：.NET Framework 4.x WinForms 单文件（无第三方依赖），由 `scripts/build-native.ps1` 调用系统 `csc.exe` 编译。
- 入口模式：
  - `--shot region|full|window --out <png> [--clip] [--no-ui]`：一次性截图；
  - `--hotkey`：热键守护（可按 DSH 配置启动）；
  - 交互模式：`OverlayForm` 展示全屏冻结帧，完成框选与标注后复制/保存。
- 输出：`%LOCALAPPDATA%\dsh-shot\shots`，`last.txt` 记录最近输出路径；调试日志 `shot.log`。
- 部署：DSH 主进程 `dshShotEnsureExe()` 从 profile 或工作区复制到 `%LOCALAPPDATA%\dsh-shot\bin\Shot.exe` 后启动；热键 `Ctrl+Alt+A`、顶栏「截图」菜单、输入框「截图到输入框」三处共用。

### 4.2 选区状态机

```text
IDLE ──左键按下──▶ DRAG_NEW ──移动──▶ 实时预览框（亮区 + 蓝色边框 + 尺寸）
                        │ 松开
                        ▼
                  SELECTED（显示 8 控制点 + 工具条）
      ┌───────────────┼────────────────┬────────────────┐
      │ 拖控制点       │ 选区内拖动      │ 工具/标注       │
      ▼               ▼                ▼
   RESIZING         MOVING         ANNOTATING
      └──────松开──────┴────────────────┘
                        ▼
              SELECTED（松手后工具条重新定位）
                        │ Enter / Ctrl+C / Ctrl+S / 按钮
                        ▼
                 COMPOSE → 剪贴板 / PNG / 关闭
```

### 4.3 关键修复与流畅性优化（2026-12-31）

| 问题现象 | 根因 | 修复设计 |
|---|---|---|
| 拖动调整大小时选区和按钮瞬间消失 | 控制点有一半绘制在选区边界外；旧 `OnMouseDown` 先判断「点在选区外 → 取消选择」，再命中控制点 | 调整顺序：先 `HitHandle`（8 个控制点 ±8px），命中则进入 RESIZING；之后才判断外部点击取消选择 |
| 初始框选没有拖拽界面 | 拖拽期间 `_selected` 仍为 false，`OnPaint` 整屏画暗色遮罩、不画边框 | `OnPaint` 用 `showSel = _selected \|\| (_dragging && area)`：拖拽中实时绘制亮区、蓝色边框与尺寸标签；松手才显示控制点与工具条 |
| 拖动卡顿、不刷新 | 每次 `OnMouseMove` 只 `Invalidate()`，连续鼠标消息使 WM_PAINT 饥饿，且每帧重复移动工具条造成闪烁 | 15ms `Timer` 合并重绘（约 60fps），`PaintNow()` 用 `Invalidate()+Update()` 立即刷新；拖拽期间工具条固定、松手 `PlaceToolbar()` 重定位；启用 `Capture=true` 鼠标捕获 |
| 缩放时指针反馈不明确 | 拖拽分支跳过光标设置 | 命中控制点即设置 `Cursors.SizeNWSE/SizeNESW/SizeNS/SizeWE`；选区内 `Tool.None` 时 `SizeAll` |
| 最小选区/边界 | — | 最小 8px；坐标钳制在客户区内；控制点拖动不翻转方向 |

### 4.4 输出合成

- `Compose(phys, logical)`：按虚拟屏坐标裁剪 `_shot`，按逻辑→物理比例重采样；
- 标注（矩形/椭圆/箭头/画笔/高亮/文字）按选区缩放平移后叠加；
- `TryClipboard` 最多重试 6 次；`TrySave` 写 PNG，失败写 `.error.txt`。
- 快捷键：`Ctrl+C` 复制并关闭、`Ctrl+S` 复制并保存、`Enter` 复制保存并关闭、`Esc`/右键取消、`Ctrl+Z` 撤销标注、`Ctrl+A` 全屏选区。

---

## 5. 接口与数据设计

### 5.1 Host API（前缀 `/cli-connector/api`）

| 方法 | 路径 | 请求 | 返回 |
|---|---|---|---|
| GET | `/list` | — | `{ ok, binDir, configFile, scannedAt, platform, categories[], items[] }`；item 含 `id,title,description,category,status,wrapper,entry,usage,source,registered` |
| GET | `/mcp/list` | — | `{ ok, servers[] }`；server 含 `id,name,transport,command,url,disabled,source` |
| GET | `/skills/list` | `?command=<id>` 或 `?mcp=<name>` | `{ ok, command, mcp, related[], total, all[] }` |
| POST | `/run` | `{ command, args: string[] }` | `{ ok, result: { ok, code, timedOut, truncated, ms, command, args, output, item } }` |
| POST | `/probe` | `{ command }` | `{ ok, result }`（只读 verify） |
| POST | `/reveal` | `{ command }` | 打开包装器所在位置 |

### 5.2 安全与健壮性

- **同源校验**：Host 检查 `Host` 为回环地址（localhost / 127.0.0.1 / ::1 / *.localhost），`Origin` 同源，`Sec-Fetch-Site` 非 `cross-site`。
- **命令白名单**：`run` / `probe` / `reveal` 的 command 必须存在于扫描结果；不接受任意可执行路径。
- **参数约束**：最多 64 个参数，禁止 CR/LF/NUL；shell 包装器参数逐项加引号；非 Windows 直接 argv 传递。
- **资源上限**：执行超时 180 秒、输出 256 KB（probe 20 秒 / 20 KB）；`run` 在 Windows 超时后 `taskkill /T /F` 终止进程树。
- **配置解析**：不执行配置内容，只做文本块解析；URL 返回给前端前去掉 query，避免泄露携带的 token。
- **MCP 启用状态**：同时读取 `cordis.yml` 与 `cordis.patch.yml` 的顶层 `disabled` 覆盖；停用服务器禁止从工作台发起任务。

### 5.3 共享状态与持久化（Client）

- 模块级 store：`{ cli, mcp, skill, listeners }`，`setStore` 通知订阅组件重渲染。
- 持久化：`localStorage['dsh.workbench.cli']` / `['dsh.workbench.mcp']` 记住上次选择；`skill` 不持久化。
- 技能对象带 `origin: 'cli' | 'mcp'` 与 `target`，确保 CLI 与 MCP 两个工作台互不串用 SkillRunner。
- 菜单状态：`dropdown`（主下拉）、`submenu`（二级技能子菜单）为独立浮层；`onDocDown` 点击外部关闭；滚动关闭子菜单。

---

## 6. 部署与使用

### 6.1 插件安装（本机 profile）

统一仓库 `components/dsh-cli-mcp-workbench/` 即完整插件源码（`index.js` / `client.js` / `lib/` / `package.json` / `cordis.patch.yml`）。本地以 `link:` 链接到 `~/.dsh/profiles/desktop/node_modules/@local/dsh-cli-connector`，并在 profile 的 `cordis.patch.yml` 中加入：

```yaml
- insert:
    - id: cli-connector
      name: '@local/dsh-cli-connector'
```

修改 Host 后保存 profile 配置触发热重载；修改 Client 后在 DSH 窗口刷新页面（或在开发者工具 Console 执行 `location.reload()`）加载新客户端模块。

### 6.2 截图插件

```powershell
# 重新编译（仅修改 native/*.cs 后需要）
powershell -ExecutionPolicy Bypass -File components/dsh-plugin-screenshot/scripts/build-native.ps1 -Force
# 部署到运行位置（覆盖前保留 .bak 备份）
Copy-Item components/dsh-plugin-screenshot/bin/Shot.exe "$env:LOCALAPPDATA\dsh-shot\bin\Shot.exe" -Force
```

默认热键 `Ctrl+Alt+A`；也可通过顶栏「截图」原生菜单选择区域/整屏/当前窗口。

### 6.3 使用动线

1. 点击顶栏 **CLI** → 下拉选择某个 CLI（如 `bid`）→ 打开 CLI 工作台；
2. 或悬停 / 点击行尾 `▸` → 二级技能子菜单 → 点击 `/cli-bid` → 直接在输入栏输入任务 →「执行专项技能」；
3. 点击顶栏 **MCP** → 选择 `wb-capability` → 查看关联技能与服务器信息 → 输入任务「交给 MCP 执行」或从 `▸` 子菜单选技能；
4. 截图：`Ctrl+Alt+A` → 拖动框选（实时预览）→ 拖 8 个控制点调整大小 / 选区内拖动移动 → 标注 → `Enter` 复制保存 / `Ctrl+C` 复制 / `Esc` 取消。

---

## 7. 验证与验收记录

| 验收项 | 方法 | 结果 |
|---|---|---|
| 顶栏独立菜单 | 桌面窗口目视 + 截图 | 出现 CLI / MCP 两按钮（位于截图之后、插件之前） |
| 本机 CLI 下拉 | `GET /list` + UI | 36 个 CLI，33 个可用，按 10 个分类分组，搜索可用 |
| MCP 下拉 | `GET /mcp/list` + UI | 5 个服务器：`wb-capability` 已启用；`bailian-automcp`、`fetch`、`gemini-web`、`knowlp` 已停用 |
| CLI 命令执行 | `POST /run {command:'rustyard-zh', args:['--help']}` | exit 0，386 ms，返回完整帮助文本 |
| CLI 工作台 | 点击 CLI 下拉 `bid` | 显示可用状态、说明、入口、示例、命令区与「专项技能 · 1」 |
| CLI 二级子菜单 | 点击 `bid` 的 `▸` | 子菜单显示 `bid · 技能` 与 `/cli-bid`；底部「打开工作台 · 全部技能 →」 |
| 技能输入栏 | 点击子菜单 `/cli-bid` | 切换为 SkillRunner：`专项技能 /cli-bid` + 多行输入框 + 执行按钮 |
| 技能直接执行 | 输入「只回复 ok，不执行其它操作」并提交 | 新建会话「技能·cli-bid」；助手回复 ok；会话显示「本回合技能 cli-bid」 |
| MCP 二级子菜单 | 点击 `wb-capability` 的 `▸` | 显示 `/capability-preflight`、`/cli-bid` |
| MCP 技能输入栏 | 点击 `/capability-preflight` | 打开同款输入栏；返回后 MCP 工作台显示「本 MCP 关联的技能」 |
| `lm` 关联修复 | `GET /skills/list?command=lm` | 仅返回 `cli-lm-router`（修复 `film` 子串误命中） |
| 截图 overlay 逻辑 | `.tmp/OverlayTest.exe`（反射调用真实 `OverlayForm` 方法） | **21 项全部通过**：初始拖拽预览像素（内亮外暗）、外半侧控制点命中不取消选择、缩放增量、拖动期间工具条固定、松手重定位、选区内移动、外部点击取消选择 |
| 截图器部署 | 文件哈希比对 | 源产物与 `%LOCALAPPDATA%\dsh-shot\bin\Shot.exe` 哈希一致（`988499ED…`） |

> 说明：截图 overlay 的真实鼠标端到端回放受系统输入授权限制未自动执行；核心交互已通过直接调用 `OverlayForm` 的真实事件方法与 `OnPaint` 离屏渲染验证。

---

## 8. GitHub 仓库整合与维护约定

### 8.1 统一入口

- 唯一 DSH 仓库：<https://github.com/glentao-dev/deepseek-harness-workspace>
- 本地仓库：`C:\Users\taole\Documents\deepseek-harness\github\deepseek-harness-workspace`
- 合并提交：`20b9a075`（合入 `polyserve`、`dsh-bridge` 快照并更新单仓库政策）

### 8.2 仓库处理结果（2026-12-31）

| 仓库 | 处理 | 说明 |
|---|---|---|
| deepseek-harness-workspace | **保留（唯一统一入口）** | 全部 DSH 组件与周边项目快照 |
| polyserve、dsh-bridge、dsh-chat-detach、dsh-cli-connector、dsh-gongcheng-suanliang、deepseek-harness-deepin、rustyard-zh | **归档并设为私有** | 只读保留历史；内容已并入统一仓库 `projects/` |
| moheng-pdf | 保留公开 | 非 DSH 专属的独立产品（PDF/CAD 工作台），不并入 |
| awesome-dsh-plugin（fork） | 保留公开 | 上游社区 Awesome 列表的 fork，不计入自研项目 |

### 8.3 以后规则（写入 `AGENTS.md` §十与 README）

1. 所有 DeepSeek Harness 相关软件更新（插件、截图器、CLI/MCP 工作台、桥接、本地模型后端、技能包、安装包、文档）**只提交到统一仓库**，不再新建独立仓库。
2. 新组件 / 补丁 / 插件放入 `components/<组件名>/` 并附 README；周边项目放入 `projects/<项目名>/` 并在 `DSH-INDEX.md` 登记。
3. 旧独立仓库归档只读，仅作历史追溯；代码与文档以统一仓库为准。
4. 每次更新在回复中给出统一仓库的 commit hash，并同步 README / DSH-INDEX。

---

## 9. 已知边界与后续规划

| 项目 | 当前边界 / 待办 |
|---|---|
| 技能关联 | 采用清单 + 名称 + 关键词启发式；MCP 服务器若没有明显关键词（如 `bailian-automcp`、`knowlp`）会返回空列表，可在 `MCP_SKILL_HINTS` 中继续补充，或接入 MCP prompts 元数据 |
| 技能索引 | 「全部技能」来自 `skill-index/index.tsv`（原 174 行，按名称去重后 164 条）；新装技能需重建索引 |
| MCP 工作台 | 仅负责发起任务，不直接调用工具；工具实际调用与鉴权由 DSH 会话与官方「MCP连接器」负责 |
| 截图 | 高 DPI 多屏、超高分辨率下的进一步性能优化（局部重绘）与 OCR/贴图等进阶标注功能可继续迭代 |
| 自动化 | 可增加一个在 `node --test` 下运行的 Host API 单测套件与 GUI 冒烟脚本，减少每次手测 |
| 仓库 | 目前为 monorepo + 手工发布，可后续补 GitHub Actions 自动校验语法、单元测试与产物哈希 |

---

## 附录 A　截图索引

| 图号 | 文件 | 说明 |
|---|---|---|
| 图 1 | `docs/images/sidebar-entries.png` | 侧栏 CLI / MCP 入口（菜单列裁剪，已脱敏） |
| 图 2 | `docs/images/cli-workbench.png` | CLI 工作台（bid） |
| 图 3 | `docs/images/mcp-workbench-skills.png` | MCP 工作台关联技能 |
| 图 4 | `docs/images/cli-skill-submenu.png` | CLI 二级技能子菜单 |
| 图 5 | `docs/images/mcp-skill-submenu.png` | MCP 二级技能子菜单 |
| 图 6 | `docs/images/skill-input-bar.png` | CLI 技能输入栏 |
| 图 7 | `docs/images/skill-executed.png` | 技能直接执行结果 |
| 图 8 | `docs/images/mcp-skill-input-bar.png` | MCP 技能输入栏 |

> 另见 [`docs/SCREENSHOTS.md`](./docs/SCREENSHOTS.md)：每个插件一张已脱敏功能截图的中英双语图库（8 个组件）。

## 附录 B　文件清单（核心）

| 文件 | 说明 |
|---|---|
| `components/dsh-cli-mcp-workbench/client.js` | 顶栏注入、下拉、二级技能菜单、CLI/MCP 面板、SkillRunner（约 48 KB） |
| `components/dsh-cli-mcp-workbench/index.js` | Host API、MCP 配置解析、技能索引与关联 |
| `components/dsh-cli-mcp-workbench/lib/scan.js` | CLI 扫描 / probe / runCli |
| `components/dsh-cli-mcp-workbench/lib/registry.js` | 内置 CLI 登记表 |
| `components/dsh-plugin-screenshot/native/ShotOverlay.cs` | 截图遮罩与选区状态机（约 39 KB） |
| `components/dsh-plugin-screenshot/native/Program.cs` | 截图命令行入口与热键守护 |
| `components/dsh-plugin-screenshot/bin/Shot.exe` | 编译产物（35.5 KB） |
| `DSH-INDEX.md` | 全部 DSH 资产合并索引 |
