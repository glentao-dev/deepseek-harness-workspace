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
- `projects/` — DSH 相关项目的合并快照（2026-12-31 已完成全量整合，旧独立仓库归档并设为私有，不再单独维护）
  - `polyserve/` — 本地多模型加载器 / DSH 本地模型后端（2026-12-31 新增）
  - `dsh-bridge/` — 微信 / QQ / OneBot v11 / webhook → DSH 本地 Agent 的桥接（2026-12-31 新增）
  - `dsh-chat-detach/`
  - `dsh-cli-connector/`
  - `dsh-gongcheng-suanliang/`
  - `dsh-capability-pack/` — 本地 Git 仓库 HEAD 归档（远端已不存在）
  - `dsh-local-ai/` — 本地 Git 仓库 HEAD 归档（远端已不存在）
  - `deepseek-harness-deepin/`
  - `awesome-dsh-plugin/`
  - `rustyard-zh/` — 支持 DSH 加载的周边项目

## 文档
- 设计说明（含功能截图）：[`DESIGN.md`](./DESIGN.md)
- 全部 DSH 相关组件、项目、上游反馈与本地路径的合并清单见 [`DSH-INDEX.md`](./DSH-INDEX.md)。

## 上游反馈（已提交到 deepseek-ai/deepseek-harness Discussions）
- #16977 侧边栏隐藏按键 +「更多」面板一级化
- #16978 标题栏增加 截图 / 插件 / 影像 / 技能 / 其他 分类菜单
- #16979 QQ 风格截图插件
- #16980 0.4.1-alpha.1 插件兼容性反馈
- #16982 dsh-auto-handoff：本地大模型上下文 85% 自动总结并自动开启新会话继续任务
- #16990 oh-story 创作工作台在 0.4.1-alpha.1 渲染崩溃（pendingSubmissions → inbox）的定位与修复

## 维护约定（2026-12-31 起生效）
1. **所有 DeepSeek Harness 相关软件更新（插件、截图器、CLI/MCP 工作台、桥接、本地模型后端、安装包、技能包、文档）只在本仓库更新与发布**，不再新建独立仓库。
2. 新的 DSH 组件 / 补丁放入 `components/<组件名>/`，附 README。
3. 新的 DSH 周边项目放入 `projects/<项目名>/`，并在 `DSH-INDEX.md` 登记来源与状态。
4. 旧独立仓库已合并到本仓库并归档，只读保留历史；代码与文档以本仓库为准。
5. 独立产品（非 DSH 专属）如 `moheng-pdf` 保留独立仓库，不并入本仓库。
