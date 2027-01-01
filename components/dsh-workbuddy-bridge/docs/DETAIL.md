# WorkBuddy 能力桥接与统一连接器

v0.2.0 包含两层能力：

1. **统一 MCP 连接 `workbuddy`**：一个连接汇集 `wb-capability`、`fetch`、`knowlp`、`gemini-web` 四个旧后端的 26 个工具，另有 `hub_status` 诊断。DSH 侧工具名为 `mcp__workbuddy__<name>`。
2. **WorkBuddy 能力路由**：`workbuddy_route` / `workbuddy_load` / `workbuddy_connector` 按内容调用 WorkBuddy 已安装专家、技能与腾讯文档 / ima / 百度网盘连接器。

## 统一连接器怎么用

```text
诊断：mcp__workbuddy__hub_status({})
能力自检：mcp__workbuddy__capability_check({task: 用户任务, workspace: 'default-workspace'})
网页抓取：mcp__workbuddy__fetch({url: 'https://example.com'})
本地笔记检索：mcp__workbuddy__knowlp_search({query: 'unified connector', limit: 3})
Gemini 诊断：mcp__workbuddy__gemini_status({})
```

## 命名与冲突处理

- 重名的 `skill_search` 拆为 `wbcap_skill_search` 和 `knowlp_skill_search`。
- 其余工具保留原名；发现新重名时 Hub 自动加后端前缀。
- 一个后端启动失败时其余后端保持可用，`hub_status` 显示每个后端的 `ok / toolCount / error`。

## 旧连接迁移

旧的 `knowlp-mcp`、`gemini-web`、`mcp-fetch`、`wb-capability` 已从 profile 删除，旧 `dsh-gemini-eyes-bundle` 已从 bundle 列表移除。Hub 使用同一批后端可执行文件，但由单个 MCP 客户端进程管理。

## 依赖状态

- `knowlp-rag@3.0.12`：`~/.dsh/mcp-servers/knowlp`，venv 为 `~/.knowlp-dsh/venv`；本地 vault/graph 在 `~/.dsh/mcp-servers/knowlp/{vault,graph}`。
- `fetch`：`~/.dsh/mcp-servers/fetch` 的 Python venv。
- `wb-capability`：`~/Documents/deepseek-harness/建筑工程工作区/wb-capability`。
- `gemini-web`：`~/Documents/deepseek-harness/default-workspace/Gemini-Eyes`，工具可握手；实际使用需有效 Google 登录 cookie。

## 边界

- Hub 和桥接插件本身不调用任何 LLM；推理始终由当前 DSH 模型执行。
- WorkBuddy 连接器令牌仅在内存中使用，不落盘、不回显。
- 只索引本机已安装的 WorkBuddy 内容。
