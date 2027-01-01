# dsh-auto-handoff

DeepSeek Harness 客户端插件：当上下文占用达到模型窗口的 85% 时，DSH 内置 compaction-basic 会自动总结当前对话；本插件监听 `compaction/end` 事件后，自动创建并打开一个新会话，把压缩摘要 + 最近一次用户请求写入新会话并自动发送，继续原任务。

## 配套设置
1. DSH 内置 `compaction-basic` 阈值需设置为 0.85（已在本机 app.asar 中重设为 0.85 / headroomTokens 0，并在 profile cordis.patch.yml 中覆盖 `compaction-basic` 配置）。
2. profile cordis.patch.yml 中禁用 `bili-native`，避免 billion-context 关闭 DSH 原生自动压缩。

## 行为
- 轮询当前会话事件窗口中的 `compaction/end`（无 error）。
- 取同一 `compactionId` 的 `compaction/summary` 文本作为压缩总结。
- 在当前工作区创建新会话，标题 `[自动续接] ...`，通过 `session.prompt` 自动发送续作提示，并调用 `uiWorkspace.openSession` 切换对话框。

## 2026-12-30 端到端闭环记录（DSH 0.4.1-alpha.1，Web GUI / 真实 Chromium）

真实触发一次 `/compact` 后逐项核对：

1. 会话出现「已压缩 9 条历史记录（约 13259 tokens）」→ 宿主写出 `compaction/start…summary…end`；
2. 插件检测到 `compaction/end`（无 error），取同一 `compactionId` 的 `compaction/summary`；
3. 新会话被创建并重命名为 `[自动续接] <原标题>`（实测：`[自动续接] 闭环`）；
4. 续接提示（`[自动续接] 上一段会话的上下文已达到模型窗口的 85%…` + `## 上一段会话的压缩总结` + `## 最近一次用户请求`）出现在新会话；
5. 新会话里的模型完成了续接回合（界面显示「已完成，用时 1 秒」）；
6. 页面自动切到新会话（composer 的 `data-composer-session` 与 `document.title` 都变成新会话）。

### 本轮修掉的两个问题

1. **`uiWorkspace` 未注入 → 创建会话成功但界面不切换**
   旧代码 `inject: ["slots", "sessions"]` 里没有 `uiWorkspace`，cordis 抛
   `Error: cannot get property "uiWorkspace" without inject`，被外层 catch 记成 `handoff failed`；
   新会话其实已创建、提示也已发送，只是界面没切过去。修复：
   - `inject` 增加 `"uiWorkspace"`；
   - 新增 `openContinuation()`：先用 `ctx.get("uiWorkspace").openSession(id)`（返回 `nav`），
     失败再退回点击侧边栏 `[role=treeitem][data-row-key="session:<id>"]`（返回 `sidebar`）。
2. **多客户端重复创建续接会话**
   同一压缩事件会被多个已连接客户端（桌面窗口 / 浏览器标签）各处理一次，之前会各建一个 `[自动续接]` 会话。
   修复：创建前先 `findContinuation()` 在 `ctx.sessions.list` 里查同标题、同 cwd、120 秒内更新过的会话，
   命中就直接打开（日志 `reusing continuation session`）。

### 观察

- 插件改动无需重启宿主：客户端 bundle 的 `rev` 随文件内容变化（`67cfd0ff2406` → `4010c8a17f1c` → `3db73d2b5523`），刷新页面即生效。
- 日志前缀：`[dsh-auto-handoff] continuation session ready <id> nav|sidebar` / `reusing continuation session` / `handoff failed`。

## 功能截图 / Screenshot

![dsh-auto-handoff screenshot](../../docs/images/plugins/dsh-auto-handoff.png)

上下文用量约 85% 时自动压缩总结并新建会话续接任务（**功能示意图**，非真实界面截图）。

Summarizes context at roughly 85% usage and continues in a new session (**feature illustration**, not a real UI capture).

> 截图已去除本机敏感信息。 / Screenshot sanitized — no local sensitive information.

## 2027-01-01 本地模型任务改为手动续接
- 本地 provider（strata-local*、polyserve、expert-local、lmstudio*、local-ai、ollama）的会话达到 token 上限后不再自动新建会话、不再自动发送续作提示；任务停在当前会话，由用户手动汇总后另起新任务。
- 路由判断：优先取事件窗口里最近的 `request/context.provider`，其次 `request/header.config.provider`、`assistant/message.source.provider`（`latestRoute`）。
- 配套配置：`E:\PolyServe\config\models.json` 的 `zhenyi-mingli-27b-dsh.context_guard.enabled=false`，关闭 PolyServe 侧 80% 自动摘要续跑；DSH `compaction-basic.auto=false` 保持关闭。
- 生效方式：PolyServe 已重启（/admin/guard 计数保持 0）；DSH 侧重载客户端插件后新代码生效。
