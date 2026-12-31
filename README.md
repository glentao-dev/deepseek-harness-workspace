# DeepSeek Harness Workspace (glentao-dev)

本仓库是 `glentao-dev` 名下与 **DeepSeek Harness (DSH)** 相关的统一归档与发布目录（monorepo）。
**以后所有 DSH 相关插件、组件、安装包、周边项目默认都放入本仓库对应子目录。**

## 目录约定
- `components/` — 自研 DSH 组件 / 补丁 / 插件
  - `dsh-ui-patch/` — 桌面 UI 补丁脚本 `patch_dsh_ui.py` + `main_extra.js` + 说明
  - `sidebar-hide-flatten/` — 侧边栏隐藏按键 +「更多」面板一级化方案
  - `top-skill-menu/` — 标题栏「截图 / 插件 / 影像 / 技能 / 其他」分类菜单方案
  - `dsh-plugin-screenshot/` — QQ 风格截图插件（Windows 原生 `Shot.exe`，适配 DSH 0.4.1-alpha.1；2026-12-31 起支持框选后拖控制点调整大小 / 拖动位置）
  - `dsh-cli-mcp-workbench/` — CLI / MCP 独立工作台插件（顶栏 CLI/MCP 独立菜单 + 本机 CLI 下拉 + 按 CLI 生成工作台 + 点击技能直接输入执行 + MCP 任务输入）
  - `plugin-compat-report/` — DSH 0.4.1-alpha.1 插件兼容性反馈与更新记录
  - `dsh-auto-handoff/` — 本地模型上下文达到 85% 自动总结并开启新会话续接任务的插件与补丁
  - `oh-story-workbench-compat/` — @oh-story/dsh 创作工作台在 DSH 0.4.1-alpha.1 渲染崩溃修复（pendingSubmissions → inbox）+ 可复现补丁脚本
- `projects/` — 已上传的 DSH 相关项目合并快照（保留原仓库不动）
  - `dsh-chat-detach/`
  - `dsh-cli-connector/`
  - `dsh-gongcheng-suanliang/`
  - `dsh-capability-pack/` — 本地 Git 仓库 HEAD 归档（远端已不存在）
  - `dsh-local-ai/` — 本地 Git 仓库 HEAD 归档（远端已不存在）
  - `deepseek-harness-deepin/`
  - `awesome-dsh-plugin/`
  - `rustyard-zh/` — 支持 DSH 加载的周边项目

## 一页总览
- 全部 DSH 相关组件、项目、上游反馈与本地路径的合并清单见 [`DSH-INDEX.md`](./DSH-INDEX.md)。

## 上游反馈（已提交到 deepseek-ai/deepseek-harness Discussions）
- #16977 侧边栏隐藏按键 +「更多」面板一级化
- #16978 标题栏增加 截图 / 插件 / 影像 / 技能 / 其他 分类菜单
- #16979 QQ 风格截图插件
- #16980 0.4.1-alpha.1 插件兼容性反馈
- #16982 dsh-auto-handoff：本地大模型上下文 85% 自动总结并自动开启新会话继续任务
- #16990 oh-story 创作工作台在 0.4.1-alpha.1 渲染崩溃（pendingSubmissions → inbox）的定位与修复

## 维护约定
1. 新的 DSH 组件放入 `components/<组件名>/`，附 README。
2. 新的 DSH 相关项目/插件放入 `projects/<项目名>/`。
3. 原独立仓库可继续保留，但以本仓库为默认归档与发布入口。
