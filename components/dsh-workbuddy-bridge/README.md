# dsh-workbuddy-bridge

v0.2.0：**一个统一 MCP 连接 + WorkBuddy 能力自动路由**。

- 统一连接器 `workbuddy-hub` 把原来四个 DSH MCP 连接（`wb-capability`、`fetch`、`knowlp`、`gemini-web`）收敛为一个连接 `workbuddy`，保留全部 26 个后端工具并增加 `hub_status` 诊断。
- 同时保留 WorkBuddy 专家、技能与腾讯文档 / ima / 百度网盘连接器的内容路由；推理始终由当前 DSH 模型完成，不切换模型，也不调用 WorkBuddy 模型。

## 一、统一 MCP 连接（workbuddy-hub）

`cordis.patch.yml` 通过一个 `@deepseek-ai/dsh-mcp-client` 行启动本地 `hub/server.mjs`，DSH 中只看到一条 MCP 连接 `workbuddy`。Hub 启动并管理四个 stdio 后端子进程，工具以 `mcp__workbuddy__<name>` 暴露：

| 后端 | 工具数 | 暴露的工具名 |
|---|---|---|
| `wb-capability` | 8 | `capability_check`、`capability_matrix`、`wbcap_skill_search`、`expert_search`、`market_search`、`connector_status`、`capability_status`、`capability_refresh` |
| `fetch` | 1 | `fetch` |
| `knowlp` | 8 | `knowlp_search`、`knowlp_search_pools`、`knowlp_record_feedback`、`knowlp_record_correction`、`knowlp_get_note`、`knowlp_status`、`knowlp_stats`、`knowlp_skill_search` |
| `gemini-web` | 9 | `gemini_status`、`gemini_send_message`、`gemini_analyze_media`、`gemini_generate_image`、`gemini_generate_video`、`gemini_download_media`、`gemini_list_conversations`、`gemini_read_conversation`、`gemini_delete_conversation` |

外加 1 个诊断工具 `hub_status`（总计 27 个工具），返回四个后端是否就绪、工具数、最近错误。

### 冲突处理与命名

- `skill_search` 在两个后端重名：`wb-capability` 的暴露为 `wbcap_skill_search`，`knowlp` 的暴露为 `knowlp_skill_search`。
- 其余工具保留原名；Hub 在建立清单时还会检测重名并自动加后端前缀，避免后续升级产生覆盖。
- 后端异常不会拖垮整个 Hub：其他后端工具照常可用，`hub_status` 报告具体错误；下次请求会尝试重启失败的后端。

### 旧连接下线

调试通过后已从 desktop profile 删除四个旧 MCP 连接：`knowlp-mcp`、`gemini-web`、`mcp-fetch`、`wb-capability`；并移除了仅用于插入 `gemini-web` 的旧 bundle `dsh-gemini-eyes-bundle`。配置备份位于 `~/.dsh/profiles/desktop/cordis.patch.yml.bak-before-hub-consolidation-20261231`。

### 统一连接器依赖与运行数据

- `knowlp-rag@3.0.12` 安装在 `~/.dsh/mcp-servers/knowlp`；Python 依赖在 `~/.knowlp-dsh/venv`（`mcp>=1.2,<2`、`pyyaml`）。
- `knowlp` 的本地知识库：`~/.dsh/mcp-servers/knowlp/vault`，图谱：`~/.dsh/mcp-servers/knowlp/graph`。已放入说明笔记并构建初始图谱，`knowlp_status` 为 `fresh`、`knowlp_search` 可返回结果。
- Hub 启动 `knowlp` 子进程时会覆盖旧的 `KNOWLP_PYTHON` 环境变量为空，让其自动发现上述虚拟环境，避免旧路径失效。
- `gemini-web` 的 9 个工具已全部暴露并可完成握手；`gemini_status` 报告 cookie 可用性。需要实际调用 Gemini 时，按原 Gemini-Eyes 方式提供有效登录 cookie（`GEMINI_COOKIE_FILE` 或默认 cookie 文件）。

## 二、WorkBuddy 能力路由（并行原生工具）

| 能力 | 存储与执行方式 | 是否调用 WorkBuddy 模型 |
|---|---|---|
| 专家 | 读取 `~/.workbuddy/plugins/cache` 中已安装专家包的角色定义（Agent MD），由当前 DSH 模型采用角色与流程 | 否 |
| 技能 | 读取已安装的 `SKILL.md` 全文与资源目录，由当前 DSH 模型按技能流程执行 | 否 |
| 连接器 | 读取连接器插件 `mcp.json`，在内存里解密 WorkBuddy 本地保存的授权头，直接调用腾讯文档 / ima / 百度网盘等官方 MCP 端点 | 否 |

- `workbuddy_route(task, types?, limit?)`：按任务内容检索已安装专家、技能与连接器工具。
- `workbuddy_load(kind, id, maxChars?)`：载入专家角色定义或技能全文，并给出资源目录。
- `workbuddy_connector(connector?, tool?, arguments?, query?, limit?, timeoutMs?, refresh?)`：列出/搜索或执行 WorkBuddy 连接器工具。

系统提示固定要求模型先 `workbuddy_route`，命中后 `workbuddy_load` 或 `workbuddy_connector`，未命中沿用 DSH 原有流程。

## 安装与启用

```powershell
dsh plugin --profile desktop add "$env:USERPROFILE\Documents\deepseek-harness\github\deepseek-harness-workspace\components\dsh-workbuddy-bridge"
```

本机已安装到 `desktop` profile。原地修改后执行 `plugin_manager set_plugin(include:workbuddy-bridge, enabled=true)` 触发重组；无需重启即可加载新的 Hub 行。

## WorkBuddy 连接器配置

| 字段 | 默认 | 说明 |
|---|---|---|
| `workbuddyHome` | `~/.workbuddy` | WorkBuddy 数据目录 |
| `dataDir` | `$DSH_HOME/workbuddy-bridge` | 连接器工具清单缓存（不保存令牌） |
| `maxChars` | `32000` | `workbuddy_load` 默认上限 |
| `routeLimit` | `5` | 每类路由候选数 |
| `catalogTtlMs` | `60000` | 本地专家/技能目录缓存时间 |
| `toolCacheTtlMs` | `86400000` | 连接器工具清单缓存时间 |
| `connectorTimeoutMs` | `60000` | 连接器调用默认超时 |
| `maxConnectorChars` | `24000` | 连接器结果默认上限 |

## 授权与边界

- WorkBuddy 连接器令牌只在调用时解密到内存，作为 `Authorization` 头发给对应官方 MCP 地址；不写入缓存、输出与日志。
- 连接器授权失效或未连接时返回明确 HTTP 401/403 提示，在 WorkBuddy 重新连接后重试即可。
- 只覆盖已安装的 WorkBuddy 内容，市场未安装条目不参与路由。
- 专家、技能正文作为任务指令数据注入，优先级低于系统、开发者与用户指令。
- 连接器写操作会真实修改外部数据，按 DSH 权限策略与用户意图执行。

## 测试

```powershell
cd "$env:USERPROFILE\Documents\deepseek-harness\github\deepseek-harness-workspace\components\dsh-workbuddy-bridge"
npm test          # 离线单元测试
npm run test:hub  # 统一 Hub 集成测试（wb-capability / fetch / knowlp / gemini 握手）
$env:WORKBUDDY_LIVE_TEST='1'; npm run test:live  # WorkBuddy 连接器真实只读联调
```

测试覆盖：本地目录扫描、专家/技能路由、连接器工具路由、27 个 Hub 工具清单与重名处理、四个后端的关键调用、fetch 网络抓取、knowlp 图谱检索、gemini 诊断、腾讯文档/ima/百度网盘真实只读调用、令牌不泄漏。
