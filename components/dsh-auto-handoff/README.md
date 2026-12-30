# dsh-auto-handoff

DeepSeek Harness 客户端插件：当上下文占用达到模型窗口的 85% 时，DSH 内置 compaction-basic 会自动总结当前对话；本插件监听 `compaction/end` 事件后，自动创建并打开一个新会话，把压缩摘要 + 最近一次用户请求写入新会话并自动发送，继续原任务。

## 配套设置
1. DSH 内置 `compaction-basic` 阈值需设置为 0.85（已在本机 app.asar 中重设为 0.85 / headroomTokens 0，并在 profile cordis.patch.yml 中覆盖 `compaction-basic` 配置）。
2. profile cordis.patch.yml 中禁用 `bili-native`，避免 billion-context 关闭 DSH 原生自动压缩。

## 行为
- 轮询当前会话事件窗口中的 `compaction/end`（无 error）。
- 取同一 `compactionId` 的 `compaction/summary` 文本作为压缩总结。
- 在当前工作区创建新会话，标题 `[自动续接] ...`，通过 `session.prompt` 自动发送续作提示，并调用 `uiWorkspace.openSession` 切换对话框。
