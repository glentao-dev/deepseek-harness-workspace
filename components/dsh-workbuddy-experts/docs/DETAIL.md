# WorkBuddy 专家与技能（独立插件）

这个插件完整复刻 `workbuddy_load` 的两类调用目标，但实现为独立的 DSH 原生能力，而不是桥接工具的文本返回：

1. 已安装 WorkBuddy 专家 → `wb-expert-<id>` 原生技能 + 可选会话人格；
2. 已安装 WorkBuddy 技能 → `wb-skill-<id>` 原生技能。

## 两种使用深度

| 需求 | 调用 | 行为 |
|---|---|---|
| 一次性按专家角色完成任务 | DSH `skill` 工具加载 `wb-expert-<id>` | 返回完整角色定义，当前模型立即采用，不影响后续轮次 |
| 让专家身份持续整个会话 | `workbuddy_expert(action="use", expert="<id>")` 或 `/workbuddy-expert use <id>` | 在 `agent.ctx` 挂载系统提示段与随带技能清单，切轮后保持，直到 `off` |
| 按技能流程执行 | DSH `skill` 工具加载 `wb-skill-<id>` | 返回技能全文与资源目录 |
| 查看/切换/退出 | `workbuddy_expert` 的 `list/status/use/off` | 仅作用于发起会话，状态持久化并可恢复 |

## 会话状态

状态文件：`$DSH_HOME/workbuddy-experts/sessions/<sha256(sessionId)>.json`。
结构：`{schemaVersion, sessionId, revision, expert:{id,name,root,profession,version}, updatedAt}`。
插件启动时对现存 Agent 调用 `reconcile()` 恢复人格；已销毁会话的状态保留，下一次 `agent/created` 时恢复。

## 与 `workbuddy_load` 的区别

- `workbuddy_load` 是一次性工具返回，需模型主动调用；本插件把同一内容注册进 DSH 原生技能目录，DSH 的 skill 路由与 `/` 技能入口可直接发现。
- 本插件额外提供真正的会话级人格挂载、切换回滚、跨轮保持、断线恢复与退出。
- 本插件不依赖桥接插件或统一 Hub，可单独安装启用。
