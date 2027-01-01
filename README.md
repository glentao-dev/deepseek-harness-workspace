# DeepSeek Harness Workspace (glentao-dev)

简体中文 | [English](./README.en.md)

本仓库是 `glentao-dev` 名下与 **DeepSeek Harness (DSH)** 相关的统一归档与发布目录（monorepo）。
**以后所有 DSH 相关插件、组件、安装包、周边项目默认都放入本仓库对应子目录。**

## 目录约定
- `components/` — 自研 DSH 组件 / 补丁 / 插件
  - `dsh-ui-patch/` — 桌面 UI 补丁脚本 `patch_dsh_ui.py` + `main_extra.js` + 说明
  - `sidebar-hide-flatten/` — 侧边栏隐藏按键 +「更多」面板一级化方案
  - `top-skill-menu/` — 标题栏「截图 / 插件 / 影像 / 技能 / 其他」分类菜单方案
  - `dsh-plugin-screenshot/` — QQ 风格截图插件（Windows 原生 `Shot.exe`，适配 DSH 0.4.1-alpha.2；修复输出 schema 与热键守护 stdio，移除会“一点鼠标就截图”的全局鼠标钩子；支持拖拽框选、标注、8 控制点缩放/移动/实时预览，并提供页头截图 HTTP 路由）
  - `dsh-ui-capture/` — 会话页头「截图 / 录屏」统一入口（`@local/dsh-ui-capture`）：单个截图入口调用本机 QQ 风格 `Shot.exe` 框选/标注并自动插入输入框；ffmpeg 全屏录屏（H.264 MP4）带计时/停止并自动插入；已移除输入框重复相机按钮
  - `dsh-cli-mcp-workbench/` — CLI / MCP 独立工作台插件（顶栏 CLI/MCP 独立菜单 + 本机 CLI 下拉 + 按 CLI 生成工作台 + 二级技能子菜单 + 点击技能直接输入执行 + MCP 任务输入）
  - `plugin-compat-report/` — DSH 0.4.1-alpha.1 插件兼容性反馈与更新记录
  - `dsh-auto-handoff/` — 上下文达到 85% 自动总结并开启新会话续接任务的插件与补丁
  - `oh-story-workbench-compat/` — @oh-story/dsh 创作工作台在 DSH 0.4.1-alpha.1 渲染崩溃修复（pendingSubmissions → inbox）+ 可复现补丁脚本
- `projects/` — DSH 相关项目的合并快照（2026-12-31 已完成全量整合，旧独立仓库归档并设为私有，不再单独维护）
  - `polyserve/` — 本地多模型加载器 / DSH 本地模型后端
  - `dsh-bridge/` — 微信 / QQ / OneBot v11 / webhook → DSH 本地 Agent 的桥接
  - `dsh-chat-detach/`、`dsh-cli-connector/`、`dsh-gongcheng-suanliang/`、`deepseek-harness-deepin/`、`awesome-dsh-plugin/`、`rustyard-zh/`
  - `dsh-capability-pack/`、`dsh-local-ai/` — 本地 Git 仓库 HEAD 归档（远端已不存在）
- `docs/` — 截图与文档
  - `docs/images/plugins/` — 每个插件一张已脱敏功能截图
  - `docs/SCREENSHOTS.md` — 插件功能截图说明（中英双语）

## 插件功能截图（已脱敏 · 每个插件一张）

> 截图已去除本机敏感信息：不含用户名、个人目录、账号昵称/头像、模型余额、个人工作区或会话列表等。  
> 无独立运行界面的组件使用**明确标注的示意图**；截图插件使用真实 `ShotOverlay.cs` 在合成背景上的界面演示。  
> 详细双语图注见 [`docs/SCREENSHOTS.md`](./docs/SCREENSHOTS.md)。

| 插件 / Plugin | 功能截图 / Screenshot | 说明 / Description |
|---|---|---|
| **dsh-cli-mcp-workbench** | <img src="./docs/images/plugins/dsh-cli-mcp-workbench.png" width="380" alt="CLI / MCP Workbench"> | 顶栏 CLI / MCP 独立菜单、本机 CLI 下拉、按 CLI 生成工作台（截图路径已脱敏为 `<user>`）。<br>Standalone CLI/MCP menus, local CLI dropdown and per-CLI workbench (path redacted). |
| **dsh-plugin-screenshot** | <img src="./docs/images/plugins/dsh-plugin-screenshot.png" width="380" alt="Screenshot Overlay"> | 框选、8 控制点缩放、移动与标注工具条；真实 Overlay 代码的合成背景界面演示。<br>Region select, 8 resize handles, move and annotation toolbar; real overlay code on a synthetic background. |
| **dsh-ui-capture** | <img src="./docs/images/plugins/dsh-ui-capture.png" width="380" alt="Header Capture Menu"> | 会话页头「截图 / 录屏」统一入口：拖拽框选与标注，或全屏录屏；结果自动插入输入框（合成界面示意图）。<br>Single header capture menu: QQ-style region screenshot or full-screen recording, results inserted into the draft (synthetic UI illustration). |
| **dsh-ui-patch** | <img src="./docs/images/plugins/dsh-ui-patch.png" width="380" alt="Desktop UI Patch"> | 原生顶栏分类菜单与截图入口（顶栏局部）。<br>Native top-bar category menus and screenshot entry (crop). |
| **sidebar-hide-flatten** | <img src="./docs/images/plugins/sidebar-hide-flatten.png" width="180" alt="Sidebar Collapse"> | 侧栏隐藏/展开按钮与面板一级化列表（仅菜单列）。<br>Sidebar hide/show toggle and flattened panel list (menu column only). |
| **top-skill-menu** | <img src="./docs/images/plugins/top-skill-menu.png" width="380" alt="Top-bar Category Menus"> | 顶栏分类快捷菜单：截图 / 插件 / 影像 / 技能 / 其他（以及 CLI / MCP）。<br>Top-bar category shortcuts (plus CLI / MCP added later). |
| **plugin-compat-report** | <img src="./docs/images/plugins/plugin-compat-report.png" width="380" alt="Plugin Compatibility Report"> | DSH 0.4.1-alpha.1 插件兼容性反馈（文档示意图）。<br>Plugin compatibility findings for DSH 0.4.1-alpha.1 (documentation illustration). |
| **dsh-auto-handoff** | <img src="./docs/images/plugins/dsh-auto-handoff.png" width="380" alt="Auto Handoff"> | 85% 上下文自动总结并新会话续接任务（功能示意图）。<br>Auto-summarize at ~85% context and continue in a new session (feature illustration). |
| **oh-story-workbench-compat** | <img src="./docs/images/plugins/oh-story-workbench-compat.png" width="380" alt="oh-story Compatibility Fix"> | 修复前后对比：`pendingSubmissions` → `inbox`（修复示意图）。<br>Before/after: `pendingSubmissions` → `inbox` (fix illustration). |

## 文档
- 设计说明（中文）：[`DESIGN.md`](./DESIGN.md) · [English](./DESIGN.en.md)
- 插件功能截图（中英双语）：[`docs/SCREENSHOTS.md`](./docs/SCREENSHOTS.md)
- DSH 资产合并索引：[`DSH-INDEX.md`](./DSH-INDEX.md)

## 上游反馈（deepseek-ai/deepseek-harness Discussions）
- #16977 侧边栏隐藏按键 +「更多」面板一级化
- #16978 标题栏增加 截图 / 插件 / 影像 / 技能 / 其他 分类菜单（2027-01-01 更新：页头统一截图/录屏入口）
- #16979 QQ 风格截图插件（2027-01-01 更新：修复鼠标钩子“一点即截”，新增页头截图/录屏与 ffmpeg 录屏）
- #16980 0.4.1-alpha.1 插件兼容性反馈
- #16982 dsh-auto-handoff：上下文 85% 自动总结 + 新会话续接
- #16990 oh-story 创作工作台 0.4.1-alpha.1 渲染崩溃定位与修复

## 维护约定（2026-12-31 起生效）
1. **所有 DeepSeek Harness 相关软件更新（插件、截图器、CLI/MCP 工作台、桥接、本地模型后端、安装包、技能包、文档）只在本仓库更新与发布**，不再新建独立仓库。
2. 新组件 / 补丁放入 `components/<组件名>/`，附 README（含已脱敏截图）。
3. DSH 周边项目放入 `projects/<项目名>/`，并在 `DSH-INDEX.md` 登记。
4. 旧独立仓库已合并到本仓库并归档，只读保留历史；代码与文档以本仓库为准。
5. 独立产品（非 DSH 专属）如 `moheng-pdf` 保留独立仓库。
