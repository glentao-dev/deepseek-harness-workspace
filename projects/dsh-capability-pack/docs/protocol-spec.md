# DSH MCP Host — Protocol Specification

MCP 2024-11-05 spec 摘要 + DSH 扩展约定。本规范指导 `dsh-mcp-host` 的实现与客户端对接。

## 1. 概览

Model Context Protocol (MCP) 是 LLM agent 与外部服务之间的标准化接口：agent 通过 **resources** / **prompts** / **tools** 访问上下文，服务端暴露为 MCP server。传输层支持：

- **stdio**（本地进程，首选）
- **streamable HTTP** (Server-Sent Events, SSE)
- **REST HTTP**
- **WebSocket**

DSH 主机实现 **stdio**；HTTP/WSS 仍在规划中。

## 2. JSON-RPC 2.0

MCP 使用 JSON-RPC 2.0 over 选定传输层。消息结构：

```json
{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}
{"jsonrpc":"2.0","id":2,"method":"notifications/initialized"}
{"jsonrpc":"2.0","id":3,"method":"tools/list"}
{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"list_directory","arguments":{"path":"."}}}
```

**错误码约定**（MCP spec）：

| code | 含义 |
|---|---|
| -32700 | Parse error |
| -32600 | Invalid Request |
| -32601 | Method not found |
| -32603 | Internal error |
| -32000 ~ -32099 | Server error（DSH 用于“路径超出 root"等）|

响应：

```json
{"jsonrpc":"2.0","result":{"tools":[...]}, "id":1}
{"jsonrpc":"2.0","error":{"code":-32601,"message":"Method not found"},"id":1}
```

**通知**（notification）无 `id`，不返回响应。

## 3. 初始化流程

1. client → server: `initialize`（可选 params：`protocolVersion`、`capabilities`、`clientInfo`）
2. server → client: `initialize.result` `{ name, version, capabilities { tools?, resources?, prompts? }, instructions? }`
3. client → server: `notifications/initialized`

DSH 主机实现：

```json
{"name":"dsh-filesystem","version":"0.1.0","capabilities":{"tools":{},"resources":{}}}
```

## 4. Tools

### 4.1 tools/list

返回工具列表：

```json
{"tools":[
  {"name":"list_directory",
   "description":"List files and directories in a path.",
   "inputSchema":{"type":"object","properties":{"path":{"type":"string"}}, "required":["path"]}}
]}
```

**Naming & descriptions**（MCP spec）：工具名小写、无空格/连字符；描述清晰说明用途与输入。DSH 约定：描述用中文（面向国内用户），同时保留英文字段。

### 4.2 tools/call

调用工具，传入 `{ name, arguments }`。服务器按名称路由逻辑（FS server → `list_directory` / `read_file` / `write_file` / `search_files`）。

**输入校验**：在 `_call_tool` 中检查 `arguments` 是否包含 required 字段；超出 root 的路径返回 `-32603`。

## 5. Resources

资源用于“只读数据”（文件内容、API 响应片段、配置片段）。DSH 主机将根目录下的所有文件注册为 `file://` URI 资源。

### 5.1 resources/list

```json
{"resources":[
  {"uri":"file:///C:/.../dsh-mcp-host/README.md",
   "name":"README.md",
   "mimeType":"text/markdown"}
]}
```

**URI scheme**：`file://` + 绝对路径；客户端解析为本地文件。

### 5.2 resources/read

```json
{"contents":[
  {"uri":"file:///C:/.../README.md",
   "mimeType":"text/markdown",
   "text":"..."}
]}
```

二进制文件返回 `-32603`（“File is binary/not UTF-8"）。

## 6. _meta.ui.resourceUri（UI widget）

MCP spec 2024-11-05 引入 `_meta.ui.resourceUri`：资源 URI 若指向 UI 组件（如表格、图表），服务端应在 `resources/read` 的 `_meta` 字段附加 UI schema。DSH 当前未实现；预留扩展点。

示例（规划中）：

```json
{"uri":"dsh://chart/temperature?since=2024-01-01",
 "mimeType":"application/vnd.mcp.ui+html",
 "_meta":{"uiWidgetType":"line-chart","schema":{...}}}
```

## 7. 传输层：stdio（已实现）

DSH 主机通过 **stdin** 读取一行 JSON-RPC，**stdout** 写入响应。循环 `while True` 处理消息。

**边界情况**：

- 空行 / EOF → 退出
- JSON parse error → `-32700`
- 未知 method → `-32601`
- 路径超出 root → `-32603`（含“outside root"）

## 8. DSH 扩展约定

| 约定 | 说明 |
|---|---|
| **root 沙箱** | 所有服务器必须限定在 `--root` / 配置 `root` 内；超出路径拒绝 |
| **大小限制** | web_fetch_server 尊重 `MAX_SIZE_BYTES` env var |
| **编码** | 文本文件 UTF-8；二进制/不可读文件返回错误而非猜测编码 |
| **发现端口** | discovery port（默认 3000）用于客户端列出可用服务器（HTTP/SSE 传输时） |
| **命名** | 工具名小写、kebab-case；描述优先中文，其次英文 |

## 9. 与 WorkBuddy spec 的对比

WorkBuddy MCP spec 强调：

- **CIMD / OAuth**：从云端导入 MCP 服务器，OAuth 认证
- **Artifact System**：MCP 服务器作为插件 artifact 打包
- **Account-backed Agent Execution**：账户绑定的本地执行

DSH 偏离点（离线优先）：

- ❌ 无云端导入/OAuth；改用 `command`/`args`/`env` 本地进程启动
- ❌ 无 artifact system；MCP 服务器作为独立交付物（workspace 内文件）
- ✅ 保留 local execution（ops_bash/pwsh/subagent/workflow）

## 10. 待实现功能

- HTTP SSE / REST / WebSocket 传输层
- `prompts/list` + `prompts/get`
- `_meta.ui.resourceUri` UI widget 支持
- discovery server（port 3000）的完整协议（SSE stream）
- 批量工具调用（tools/call 仍为单条；WorkBuddy 有 parallel call）

## 11. 参考

- MCP spec 2024-11-05: https://modelcontextprotocol.io/
- DSH parent repo: `C:/Users/taole/Documents/deepseek-harness/default-workspace`
- WorkBuddy architecture doc（用户提供的）

---

*Last updated: 2026-10-24 (session)*
