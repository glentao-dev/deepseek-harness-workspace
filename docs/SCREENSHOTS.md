# 插件功能截图（已脱敏） · Plugin Feature Screenshots (Sanitized)

简体中文 | [English](#english)

---

## 简体中文

> 所有图片均已去除本机敏感信息：不含用户名、个人目录、账号昵称/头像、模型余额、个人工作区或会话列表等。  
> 真实 UI 截图已裁剪到功能区域并用 `<user>` 替换本机路径；无法直接截图或涉及本机界面的组件采用**明确标注的示意图/合成背景演示**，不冒充真实界面。

### 1. dsh-cli-mcp-workbench —— CLI / MCP 独立工作台

![dsh-cli-mcp-workbench 功能截图](images/plugins/dsh-cli-mcp-workbench.png)

顶栏独立 CLI / MCP 菜单、本机 CLI 下拉、按 CLI 生成工作台；截图显示 `bid` CLI 工作台的运行命令区（入口路径已脱敏为 `<user>`）。

### 2. dsh-plugin-screenshot —— QQ 风格截图遮罩

![dsh-plugin-screenshot 功能截图](images/plugins/dsh-plugin-screenshot.png)

框选、8 控制点缩放、移动、标注工具条与调色板。**界面演示**：由真实 `ShotOverlay.cs` 代码绘制在合成背景上，背景是虚构的演示数据，不含本机屏幕内容。

### 3. dsh-ui-patch —— 桌面 UI 补丁

![dsh-ui-patch 功能截图](images/plugins/dsh-ui-patch.png)

由 `main_extra.js` / `patch_dsh_ui.py` 提供的原生顶栏分类菜单与截图入口（顶栏局部截图：应用 / 编辑 / 截图 / CLI / MCP / 插件 / 影像 / 技能 / 其他）。

### 4. sidebar-hide-flatten —— 侧栏折叠与面板一级化

![sidebar-hide-flatten 功能截图](images/plugins/sidebar-hide-flatten.png)

侧栏「隐藏功能 / 展开功能」折叠按钮，「更多」面板一级化列表（含 CLI、MCP 等入口）；仅保留菜单列，已裁去个人会话与账户区域。

### 5. top-skill-menu —— 顶栏分类菜单

![top-skill-menu 功能截图](images/plugins/top-skill-menu.png)

顶栏分类快捷菜单局部：截图 / 插件 / 影像 / 技能 / 其他（以及后续加入的 CLI / MCP）。

### 6. plugin-compat-report —— 插件兼容性反馈

![plugin-compat-report 功能截图](images/plugins/plugin-compat-report.png)

DSH 0.4.1-alpha.1 插件兼容性反馈与更新记录。本组件为文档型归档，无独立运行界面，配图为**文档示意图**（合成卡片，不含本机信息）。

### 7. dsh-auto-handoff —— 上下文自动续接

![dsh-auto-handoff 功能截图](images/plugins/dsh-auto-handoff.png)

上下文用量达到约 85% 时自动压缩总结，并新建会话继续原任务。配图为**功能流程图**（非真实界面截图）。

### 8. oh-story-workbench-compat —— oh-story 工作台兼容修复

![oh-story-workbench-compat 功能截图](images/plugins/oh-story-workbench-compat.png)

修复 `@oh-story/dsh` 在 DSH 0.4.1-alpha.1 的渲染崩溃（`pendingSubmissions` → `inbox` 兼容）。配图为**修复前后示意图**（非真实界面截图）。

### 9. dsh-ui-capture —— 页头截图 / 录屏统一入口

![dsh-ui-capture 功能截图](images/plugins/dsh-ui-capture.png)

会话页头「截图 / 录屏」统一入口：单个截图项调用本机 QQ 风格 `Shot.exe` 拖拽框选/标注，录视频项调用 ffmpeg 录制全屏 H.264 MP4；结果自动插入输入框。配图为**合成界面示意图**（非真实桌面截图，不含本机数据）。

---

## English

> All images are sanitized: no usernames, personal directories, account names/avatars, model balances, personal workspaces, or session lists are included.  
> Real UI captures are cropped to the feature area and personal paths are replaced with `<user>`. Components without a capturable standalone UI use **clearly labeled illustrations or synthetic-background demos**, never presented as real desktop captures.

### 1. dsh-cli-mcp-workbench — CLI / MCP Workbench

![dsh-cli-mcp-workbench screenshot](images/plugins/dsh-cli-mcp-workbench.png)

Standalone CLI and MCP top-bar menus, a local CLI dropdown, and a per-CLI workbench. The screenshot shows the `bid` CLI workbench run panel (the entry path is redacted to `<user>`).

### 2. dsh-plugin-screenshot — QQ-style Screenshot Overlay

![dsh-plugin-screenshot screenshot](images/plugins/dsh-plugin-screenshot.png)

Region selection, 8 resize handles, moving, annotation toolbar and color palette. **UI demo**: rendered by the real `ShotOverlay.cs` code over a synthetic background with fictional demo data; no local screen content is included.

### 3. dsh-ui-patch — Desktop UI Patch

![dsh-ui-patch screenshot](images/plugins/dsh-ui-patch.png)

Native top-bar category menus and screenshot entries provided by `main_extra.js` / `patch_dsh_ui.py` (local crop: Applications / Edit / Screenshot / CLI / MCP / Plugins / Media / Skills / Others).

### 4. sidebar-hide-flatten — Sidebar Collapse & Flat Panel List

![sidebar-hide-flatten screenshot](images/plugins/sidebar-hide-flatten.png)

Sidebar "Hide features / Show features" toggle and a flattened panel list (including CLI and MCP). Only the menu column is shown; personal sessions and the account area are cropped out.

### 5. top-skill-menu — Top-bar Category Menus

![top-skill-menu screenshot](images/plugins/top-skill-menu.png)

Local crop of the category shortcuts in the top bar: Screenshot / Plugins / Media / Skills / Others (plus CLI / MCP added later).

### 6. plugin-compat-report — Plugin Compatibility Report

![plugin-compat-report screenshot](images/plugins/plugin-compat-report.png)

Compatibility findings and updates for DSH 0.4.1-alpha.1 plugins. This component is a documentation archive without a standalone runtime UI; the image is a **documentation illustration** (synthetic card, no local data).

### 7. dsh-auto-handoff — Automatic Context Handoff

![dsh-auto-handoff screenshot](images/plugins/dsh-auto-handoff.png)

Automatically summarizes context at roughly 85% usage and opens a new session to continue the task. The image is a **feature flow illustration** (not a real UI capture).

### 8. oh-story-workbench-compat — oh-story Workbench Compatibility Fix

![oh-story-workbench-compat screenshot](images/plugins/oh-story-workbench-compat.png)

Fixes the `@oh-story/dsh` render crash on DSH 0.4.1-alpha.1 (`pendingSubmissions` → `inbox`). The image is a **before/after fix illustration** (not a real UI capture).

### 9. dsh-ui-capture — Unified Header Screenshot / Recording Entry

![dsh-ui-capture screenshot](images/plugins/dsh-ui-capture.png)

Single header Screenshot / Record menu: one screenshot item invokes the local QQ-style `Shot.exe` region selection/annotation; the record-video item captures the full screen with ffmpeg to H.264 MP4; results are inserted into the draft. The image is a **synthetic UI illustration** (not a real desktop capture, no local data).