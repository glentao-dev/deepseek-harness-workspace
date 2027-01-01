# DSH-Bridge

远程微信 / QQ / 任意程序 → **DeepSeek Harness** 本地 Agent 的桥接服务（Python 标准库，无第三方依赖）。

- 位置：`E:\DSH-Bridge\`，服务默认监听 `http://127.0.0.1:8787`
- CLI：`dsh-bridge serve | status | send | token | config-path`
- 配置：`E:\DSH-Bridge\config.json`（首次运行自动生成随机 token）
- 开机自启：`HKCU\...\Run` → `DSH-Remote-Bridge` → `bin\dsh-bridge-autostart.vbs`
- 会话状态：`sessions.json`（按平台 + 会话 ID 保存 DSH sessionId，支持多轮续聊）

## 工作方式

```
微信 / QQ / 任意客户端
   │ HTTP POST（token 鉴权）
   ▼
DSH-Bridge :8787
   │ 串行调用：ELECTRON_RUN_AS_NODE=1 DeepSeek Harness.exe ... cli.js --profile headless --json
   ▼
DSH headless agent（本地 PolyServe 模型，workspace-write，approval=never）
   │ 可调用 pwsh / 读写文件 / 运行 CLI
   ▼
最终回答 → 返回调用方 / 通过 OneBot API 发回 QQ
```

DSH headless profile 已配置 PolyServe 本地模型（`http://127.0.0.1:8090/v1`）：默认 `qwen4-35b-a3b-compact`，可选 `inkling-2-mini-sq-10`、`zhenyi-mingli-27b-dsh`（32K）。

## 已实测

- `dsh-bridge send --json '只回答数字：3*7等于几？'` → `21`（session-eadf…，19.9s，含首轮）
- 同一 chat 继续：`把刚才的结果再加 1` → `22`（同一 session，2.3s）→ 会话记忆有效
- `/webhook/wechat`：返回 `7`（200）
- `/webhook/onebot` 私聊：模拟 OneBot 私聊事件 → 收到 `send_private_msg`，内容 `10`
- `/webhook/onebot` 群聊：`/dsh 只回答数字：2+2` → `send_group_msg` 内容 `4`
- 群聊无 `/dsh` 前缀：忽略，无外发
- `/webhook/generic`：返回 `20`
- 错误 token → 401
- 结果文件：`logs/bridge-test.json`；测试脚本：`tools/test_bridge.py`
- 0.2.0 模型切换：`/model inkling` 后提问 `2+2` → `4`（21.1s，模型 inkling-2-mini-sq-10）；默认 qwen 路径 `3*7` → `21`（48.6s，冷加载）
- 0.2.0 打印预演：`/print --dry-run <本地文件>` → 返回系统默认打印机信息（名称因机器而异），未出纸

## 模型切换（0.2.0）

`config.json` 中新增 `models`（别名 → provider/model/label）与 `default_model`，当前三个：

| 别名 | PolyServe 模型 | 说明 |
|---|---|---|
| `qwen`（默认） | `qwen4-35b-a3b-compact` | 256K，通用 |
| `inkling` | `inkling-2-mini-sq-10` | 131K，支持图片输入 |
| `zhenyi` | `zhenyi-mingli-27b-dsh` | 32K，命理 |

聊天内命令（微信 / QQ / 通用 API 通用）：

- `/models`：列出模型与当前选择
- `/model <别名>`：切换模型；会清空当前 DSH session，从下一条消息起用新模型
- `/status`：查看当前模型与会话 ID
- `/reset`：只重置会话，模型不变
- `/help`：命令列表

实现：每次调用 DSH headless 时，桥生成 `overlays/model-<别名>.yml` 并通过 `--patch` 覆盖 `agent-default-model`（DSH CLI 本身没有 `--model` 参数）。调用方也可在 `/api/message` body 里传 `"model":"inkling"`，或 `dsh-bridge send ... --model inkling`。

## 打印命令（0.2.0）

桥接内置本地打印命令，直接调用 `tools/print-doc.ps1`（不经过模型）：

- `/print <本机文件路径> [份数]`：用默认打印机打印；支持 txt/md/csv/log、pdf、doc/docx、xls/xlsx、ppt/pptx、png/jpg/jpeg/bmp
- `/print --dry-run <本机文件路径>`：只校验文件、打印机状态与类型，不出纸

打印使用系统当前默认打印机（型号与网络地址因机器而异，本仓库不记录）。PDF/Office 走文件的 `Print` 谓词（Foxit PDF Editor / Word / Excel），文本走 `Out-Printer`，图片走 `mspaint /pt`。打印前请确认路径在本机可见；微信适配器收到的文件需先保存到本机再把路径发给 `/print`。

## API

所有 POST 需带 token：请求头 `X-Bridge-Token: <bridge token>`，或 `?token=<token>`（webhook 也可放 body.token）。微信 webhook 使用 `config.wechat.token`。运行 `dsh-bridge token` 查看 token。

- `GET /health`：`{ok,service,version,busy,waiting,platforms,profile}`
- `POST /api/message`（通用/命令行）
  ```json
  {"platform":"myapp","chat_id":"user1","text":"帮我整理桌面文件","user_id":""}
  ```
  返回 `{"ok":true,"reply":"...","session_id":"session-...","elapsed_s":2.3}`
- `POST /webhook/generic`：与 `/api/message` 相同
- `POST /webhook/wechat`（通用微信网关 webhook；同步返回回复）
  ```json
  {"from_user":"wxid_xxx","content":"帮我查一下今天的日程","type":"text","room_id":"可选群ID"}
  ```
- `POST /webhook/onebot`（OneBot v11 HTTP 上报；立即 200，后台运行并调用 OneBot HTTP API 回发）
  - 私聊：任意文本；群聊：必须以 `/dsh` 开头（可在 `config.onebot.group_prefix` 修改）
  - 支持 `message_type=private|group`、`user_id`、`group_id`、`message`/`raw_message`、`self_id`
  - 白名单：`config.onebot.allowed_users`、`allow_groups`、`allow_private`
  - 回发 API：`config.onebot.api_base`（默认 `http://127.0.0.1:3000`）/`send_private_msg`、`/send_group_msg`；可选 `access_token`（Bearer）

## 连接 QQ（OneBot v11：NapCatQQ / LLOneBot 等）

1. 安装并登录 NapCatQQ / LLOneBot（OneBot v11 实现），开启 HTTP API 服务（默认 3000）与 HTTP 上报。
2. 在 `E:\DSH-Bridge\config.json` 中配置：
   ```json
   "onebot": {"api_base":"http://127.0.0.1:3000","access_token":"<OneBot API token 或空>","group_prefix":"/dsh","allow_private":true,"allow_groups":[],"allowed_users":[]}
   ```
3. OneBot 的 HTTP 上报地址设为：`http://127.0.0.1:8787/webhook/onebot?token=<bridge token>`
4. 私聊机器人直接发消息；群聊使用 `/dsh 任务内容`（避免响应所有群消息）。

## 连接微信

微信没有统一官方机器人接口，桥提供了通用 webhook，任何能 HTTP 回调的微信机器人框架都可接入（Wechaty / 企业微信应用回调 / chatgpt-on-wechat 自定义通道 / WeChatFerry 适配器等）：

- 接收：把适配器收到的文本消息 POST 到 `http://127.0.0.1:8787/webhook/wechat`
  请求体：`{"from_user":"wxid_xxx","content":"问题","type":"text","room_id":"群ID可选","token":"<wechat token>"}`
- 适配器读取返回的 `reply` 发送给用户。
- `wechat.token` 默认等于 bridge token（可单独改 `config.wechat.token`）。
- 非文本消息（图片/语音等）当前返回 ignored，不进入 DSH。

**推荐落地方式（按可用性排序）**：

1. **企业微信自建应用 / 微信客服（官方接口，推荐）**：手机微信里用户给「微信客服」发消息 → 腾讯回调到公网 HTTPS 地址 → 内网桥接（cloudflared/frp 隧道或路由器端口转发）→ `dsh-bridge`。需要企业微信管理员提供 `corpId`、`agentId`、`secret`、回调 `Token/EncodingAESKey`；微信客服还需要客服账号 ID。当前桥只提供通用 webhook，企业微信回调适配器（XML 解密/验签/主动发消息）需另接。
2. **公众号测试号 / 服务号**：测试号即可验证被动回复，但 DSH 首答常需 20–50 秒，超过微信 5 秒被动回复窗口，需要「先回执、后用客服消息接口补发」，服务号需认证。
3. **个人微信 hook（WeChatFerry / Wechaty 等）**：需本机登录微信 PC 客户端、版本匹配，且有账号限制风险；本机目前只装了企业微信 `WXWork`，未装个人微信。

路由器本身不运行微信，只负责把手机/腾讯云的请求送到运行桥接的这台电脑：有公网 IPv4 时做端口转发 + HTTPS 反向代理；没有公网 IP 时用 cloudflared/frp 隧道。不要把 `8787` 直接裸奔到公网，保留 token 并只放行企业微信/微信服务器来源。

**说明**：本机未安装/登录微信或 QQ 客户端，因此真实微信/QQ 账号的收发需用户自行安装对应 OneBot/微信网关并登录后按上面配置；桥本身已用模拟 OneBot 与 webhook 事件做过端到端测试（见上）。

## 安全与限制

- 默认只监听 `127.0.0.1`；如需手机/另一台电脑远程访问，把 `host` 改成局域网 IP 或 `0.0.0.0`（或在前面加反向代理/隧道），并必须保留 token。不要把 8787 直接暴露公网。
- 为免确认，DSH headless 以 `--approval-policy never --permission-mode workspace-write` 运行：远程消息可以让 DSH 读写工作区文件并执行 pwsh 命令；请仅给可信联系人/群开放，并通过 `allowed_users/allow_groups` 限权。
- 单请求串行（`AGENT_LOCK`），避免多个 DSH 进程争用 16GB 显存；模型首次加载可能让首个请求耗时 15–40 s。
- 远程会话写入独立的 DSH headless session，与桌面 GUI 当前会话相互独立；相同 chat 续聊复用同一 session。
- `timeout_s` 默认 900 s；回复超过 1800 字在 OneBot 中自动分条发送。
