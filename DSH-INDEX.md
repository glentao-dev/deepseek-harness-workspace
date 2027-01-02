# DeepSeek Harness 相关仓库合并索引（DSH-INDEX）

> 生成/更新：2027-01-01。把 `glentao-dev` 名下与 DeepSeek Harness (DSH) 相关的组件、周边项目与上游反馈合并到本文件（统一仓库 glentao-dev/deepseek-harness-workspace）。

## 统一仓库
- https://github.com/glentao-dev/deepseek-harness-workspace
- 设计说明：[DESIGN.md](./DESIGN.md) · [English](./DESIGN.en.md)
- 插件功能截图（已脱敏，中英双语，每个插件一张）：[docs/SCREENSHOTS.md](./docs/SCREENSHOTS.md)
- 本地目录：`%USERPROFILE%\Documents\deepseek-harness\github\deepseek-harness-workspace`

## 组件（components/）
| 目录 | 说明 | 最近状态（2026-12-31） |
|---|---|---|
| `dsh-cli-mcp-workbench/` | `@local/dsh-cli-connector` 0.3.0：CLI / MCP 独立工作台（技能二级子菜单） | 顶栏 CLI/MCP 独立菜单、CLI 下拉列出 36 个本机 CLI、按 CLI 生成工作台（运行命令/技能）、**每个 CLI/MCP 行带 `▸` 二级技能子菜单（悬停或点击展开）→ 点击技能变输入栏 `/<skill>` 直接执行**、MCP 工作台含关联技能与任务入口；已在本机 DSH 0.4.1-alpha.1 实测 |
| `dsh-workbuddy-bridge/` | `dsh-workbuddy-bridge` 0.2.0：**一个统一 MCP 连接**汇集 wb-capability / fetch / knowlp / gemini-web（26 个后端工具 + hub_status），并按内容路由 WorkBuddy 专家、技能与连接器（腾讯文档 / ima / 百度网盘）；推理由当前 DSH 模型完成 | 统一连接 `workbuddy` 已激活；旧 4 个 MCP 连接已删除；`knowlp-rag` 已补齐并可检索；21 项测试全过（5 离线 + 6 Hub + 10 联调），DSH 0.4.1-alpha.1 运行时实测 |
| `dsh-workbuddy-experts/` | `dsh-workbuddy-experts` 0.1.0：独立插件，把已安装 WorkBuddy 专家/技能注册为 DSH 原生技能（`wb-expert-*` / `wb-skill-*`），并提供会话级专家人格启用、切换、退出、持久化与恢复 | 64 个技能 + 2 个专家原生注册；`workbuddy_expert` 工具与 `/workbuddy-expert` 命令已激活；4 项离线测试全过，DSH 0.4.1-alpha.1 运行时实测（原生 skill 加载、人格挂载与退出） |
| `dsh-plugin-screenshot/` | QQ 风格截图插件（.NET WinForms `Shot.exe`） | 2027-01-01：修复 DSH 0.4.1-alpha.2 的 output schema 与守护进程 stdio；移除 MouseWand 全局鼠标钩子（不再一点即截）；拖拽框选/标注/8 控制点缩放/移动；提供 `/api/dsh-plugin-screenshot/capture` 与 `/last` 路由供页头调用 |
| `dsh-ui-capture/` | 会话页头「截图 / 录屏」统一入口（`@local/dsh-ui-capture`） | 2027-01-01：单个截图入口调用本机 QQ 风格 `Shot.exe` 框选/标注并自动插入输入框；ffmpeg 全屏 H.264 MP4 录屏，计时/停止浮条，停止后自动插入；移除输入框重复相机按钮；录屏目录可由 `recordingsDir` 配置 |
| `dsh-ui-patch/` | 桌面 UI 补丁脚本 `patch_dsh_ui.py` + `main_extra.js`：侧栏折叠 / 顶栏菜单 / 原生截图菜单与热键 | 既有 |
| `sidebar-hide-flatten/` | 侧边栏隐藏按键 +「更多」面板一级化 | 既有 |
| `top-skill-menu/` | 标题栏 截图/插件/影像/技能/其他 分类菜单 | 既有（CLI / MCP 现由 dsh-cli-mcp-workbench 顶栏注入提供） |
| `plugin-compat-report/` | DSH 0.4.1-alpha.1 插件兼容性反馈 | 既有 |
| `dsh-auto-handoff/` | 上下文 85% 自动总结并新会话续接 | 既有 |
| `oh-story-workbench-compat/` | `@oh-story/dsh` 在 0.4.1-alpha.1 渲染崩溃修复 | 既有 |
| `dsh-vision-router/` | dsh-vision-router 3.8.2-dsh041.1：兼容 DSH 0.4.1-alpha.2 的本地分叉；`autoWrapProviders=true` 全量自动识图包装 | 2027-01-02：engines.dsh 放宽至 `<0.5.0-0`、补齐 schemastery 依赖；DSH 0.4.1-alpha.2 实测 active；识图后端 OmniEdu-Pro-9B（仅本机、reasoning none）；本地 6 模型全部可见 |
| `comfyui-video-link/` | ComfyUI 视频模型链接：OpenAI 兼容网关 + vmodel CLI + DSH「视频模型」分组（10 个可直调入口 + 27 个配套组件，覆盖 36 个模型文件） | 2027-01-02：`comfy_gateway.py` @ 127.0.0.1:8098（stream/非 stream，直调 gen/h3/music）；`vmodel list/show/run/start/stop/status`；分组排在本机模型之后；SD1.5 实测 7.3s 出图，DSH RPC 目录验证通过 |

## 合并的项目（projects/，旧独立仓库已归档）
| 目录 | 来源仓库 | 说明 |
|---|---|---|
| `polyserve/` | glentao-dev/polyserve | 本地多模型加载器（OpenAI 兼容 / Strata 引擎复用 / DSH 本地模型后端），2026-12-31 合入，HEAD 3664db2 |
| `dsh-bridge/` | glentao-dev/dsh-bridge | 微信 / QQ / OneBot v11 / webhook → DSH 本地 Agent（PolyServe）桥接，2026-12-31 合入，HEAD cc2bb58 |
| `dsh-cli-connector/` | glentao-dev/dsh-cli-connector | 旧版 CLI 连接器快照；新版工作台见 components/dsh-cli-mcp-workbench |
| `dsh-chat-detach/` | glentao-dev/dsh-chat-detach | 对话拖出独立窗口 |
| `dsh-gongcheng-suanliang/` | glentao-dev/dsh-gongcheng-suanliang | 工程算量 |
| `dsh-capability-pack/` | glentao-dev/dsh-capability-pack | 能力包归档（远端已不存在） |
| `dsh-local-ai/` | glentao-dev/dsh-local-ai | 本地模型接入归档（远端已不存在） |
| `deepseek-harness-deepin/` | glentao-dev/deepseek-harness-deepin | 深度适配 |
| `awesome-dsh-plugin/` | glentao-dev/awesome-dsh-plugin | 插件精选 |
| `rustyard-zh/` | glentao-dev/rustyard-zh | Rust 应用商店中文版（可被 DSH 调用） |

### 非 DSH 专属、保留独立仓库
| 仓库 | 说明 |
|---|---|
| glentao-dev/moheng-pdf | 墨衡 PDF 6.4.0 文档与 CAD 工作台（独立产品，不并入 DSH 统一仓库） |

### 整合后的仓库状态（2026-12-31）
- 统一入口：`glentao-dev/deepseek-harness-workspace`（本仓库）。
- 已合并并归档的独立仓库：`polyserve`、`dsh-bridge`、`dsh-chat-detach`、`dsh-cli-connector`、`dsh-gongcheng-suanliang`、`deepseek-harness-deepin`、`rustyard-zh`（fork 的 `awesome-dsh-plugin` 保留为上游社区列表的副本，不算自研项目）。
- 已不存在的旧仓库（仅本地快照）：`dsh-capability-pack`、`dsh-local-ai`。
- 保留独立：`moheng-pdf`。

## 上游反馈（deepseek-ai/deepseek-harness Discussions）
| 编号 | 主题 |
|---|---|
| #16977 | 侧边栏隐藏按键 +「更多」面板一级化 |
| #16978 | 标题栏增加截图/插件/影像/技能/其他分类菜单（后续更新：CLI/MCP 独立工作台；2027-01-01 页头统一截图/录屏入口） |
| #16979 | QQ 风格截图插件（后续更新：选区可调整大小/移动；2027-01-01 修复鼠标钩子“一点即截”，新增页头截图/录屏与 ffmpeg 录屏） |
| #16980 | 0.4.1-alpha.1 插件兼容性反馈 |
| #16982 | dsh-auto-handoff：85% 自动总结 + 新会话续接 |
| #16990 | oh-story 创作工作台渲染崩溃修复 |

## 维护约定
1. 新的 DSH 组件放 `components/<组件名>/`，附 README。
2. 新的 DSH 周边项目放 `projects/<项目名>/`，不再新建独立仓库。
3. 本统一仓库是 DSH 相关资产唯一默认开发、归档与发布入口；顶部 README 与本索引同步更新。
4. 旧独立仓库归档只读，仅保留历史追溯。
