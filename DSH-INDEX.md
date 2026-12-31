# DeepSeek Harness 相关仓库合并索引（DSH-INDEX）

> 生成/更新：2026-12-31。把 `glentao-dev` 名下与 DeepSeek Harness (DSH) 相关的组件、周边项目与上游反馈合并到本文件（统一仓库 glentao-dev/deepseek-harness-workspace）。

## 统一仓库
- https://github.com/glentao-dev/deepseek-harness-workspace
- 本地目录：`C:\Users\taole\Documents\deepseek-harness\github\deepseek-harness-workspace`

## 组件（components/）
| 目录 | 说明 | 最近状态（2026-12-31） |
|---|---|---|
| `dsh-cli-mcp-workbench/` | `@local/dsh-cli-connector` 0.3.0：CLI / MCP 独立工作台（技能二级子菜单） | 顶栏 CLI/MCP 独立菜单、CLI 下拉列出 36 个本机 CLI、按 CLI 生成工作台（运行命令/技能）、**每个 CLI/MCP 行带 `▸` 二级技能子菜单（悬停或点击展开）→ 点击技能变输入栏 `/<skill>` 直接执行**、MCP 工作台含关联技能与任务入口；已在本机 DSH 0.4.1-alpha.1 实测 |
| `dsh-plugin-screenshot/` | QQ 风格截图插件（.NET WinForms `Shot.exe`） | 修复：框选后 8 个控制点可拖动调整大小、选区内部可拖动移动、工具条跟随；已重新编译并部署 `%LOCALAPPDATA%\dsh-shot\bin\Shot.exe` |
| `dsh-ui-patch/` | 桌面 UI 补丁脚本 `patch_dsh_ui.py` + `main_extra.js`：侧栏折叠 / 顶栏菜单 / 原生截图菜单与热键 | 既有 |
| `sidebar-hide-flatten/` | 侧边栏隐藏按键 +「更多」面板一级化 | 既有 |
| `top-skill-menu/` | 标题栏 截图/插件/影像/技能/其他 分类菜单 | 既有（CLI / MCP 现由 dsh-cli-mcp-workbench 顶栏注入提供） |
| `plugin-compat-report/` | DSH 0.4.1-alpha.1 插件兼容性反馈 | 既有 |
| `dsh-auto-handoff/` | 上下文 85% 自动总结并新会话续接 | 既有 |
| `oh-story-workbench-compat/` | `@oh-story/dsh` 在 0.4.1-alpha.1 渲染崩溃修复 | 既有 |

## 合并的项目（projects/，原独立仓库保留）
| 目录 | 来源仓库 | 说明 |
|---|---|---|
| `dsh-cli-connector/` | glentao-dev/dsh-cli-connector | 旧版 CLI 连接器快照；新版工作台见 components/dsh-cli-mcp-workbench |
| `dsh-chat-detach/` | glentao-dev/dsh-chat-detach | 对话拖出独立窗口 |
| `dsh-gongcheng-suanliang/` | glentao-dev/dsh-gongcheng-suanliang | 工程算量 |
| `dsh-capability-pack/` | glentao-dev/dsh-capability-pack | 能力包归档（远端已不存在） |
| `dsh-local-ai/` | glentao-dev/dsh-local-ai | 本地模型接入归档（远端已不存在） |
| `deepseek-harness-deepin/` | glentao-dev/deepseek-harness-deepin | 深度适配 |
| `awesome-dsh-plugin/` | glentao-dev/awesome-dsh-plugin | 插件精选 |
| `rustyard-zh/` | glentao-dev/rustyard-zh | Rust 应用商店中文版（可被 DSH 调用） |
| `moheng-pdf/` | glentao-dev/moheng-pdf | 墨衡 PDF 相关（若仓库内已有对应目录则以此为准） |

## 上游反馈（deepseek-ai/deepseek-harness Discussions）
| 编号 | 主题 |
|---|---|
| #16977 | 侧边栏隐藏按键 +「更多」面板一级化 |
| #16978 | 标题栏增加截图/插件/影像/技能/其他分类菜单（后续更新：CLI/MCP 独立工作台） |
| #16979 | QQ 风格截图插件（后续更新：选区可调整大小/移动） |
| #16980 | 0.4.1-alpha.1 插件兼容性反馈 |
| #16982 | dsh-auto-handoff：85% 自动总结 + 新会话续接 |
| #16990 | oh-story 创作工作台渲染崩溃修复 |

## 维护约定
1. 新的 DSH 组件放 `components/<组件名>/`，附 README。
2. 新的 DSH 周边项目快照放 `projects/<项目名>/`，原独立仓库保留。
3. 本统一仓库是 DSH 相关资产默认归档与发布入口；顶部 README 与本索引同步更新。
