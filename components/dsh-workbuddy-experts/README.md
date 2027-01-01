# dsh-workbuddy-experts

独立 DSH 插件：把本机 WorkBuddy 已安装的专家与技能直接注册为 **DSH 原生技能**，并支持把某个专家固定为当前会话的持续人格。插件不依赖 `dsh-workbuddy-bridge`，不调用 WorkBuddy 模型或 CLI，所有推理由当前 DSH 模型完成。

## 能力

- **原生技能目录**：全局注册 `wb-expert-<id>` 与 `wb-skill-<id>` 两类 DSH 技能；`skill` 工具可按内容自动加载，`/wb-expert-*`、`/wb-skill-*` 可由用户手动调用。
- **完整专家角色**：`wb-expert-*` 返回已安装专家的 Agent MD 全文、专家目录、随带技能清单，并提示当前模型采用该角色。
- **技能全文与资源目录**：`wb-skill-*` 返回 `SKILL.md` 全文及 `resourceBase` 目录，脚本/模板/引用文件可继续按目录读取。
- **会话级专家人格**：`workbuddy_expert(action="use", expert="<id>")` 在当前会话挂载专家系统提示段；`action="off"` 退出；`action="status"` 查看；`action="list"` 列出本机专家。
- **斜杠命令**：`/workbuddy-expert list|status|use <id>|off`。
- **持久化与恢复**：会话选择写入 `$DSH_HOME/workbuddy-experts/sessions/<sha256>.json`；`agent/created` 恢复、`agent/disposed` 卸载；切换时先挂载新人格再释放旧人格，失败保留旧状态。
- **会话隔离**：人格提示段与任何相关注册都挂在 `agent.ctx`，只影响发起调用的会话。

## 命名与调用

| WorkBuddy 内容 | DSH 原生技能名 | 说明 |
|---|---|---|
| 专家 `ai-video-script` | `wb-expert-ai-video-script` | 载入角色定义全文；如需固定人格用 `workbuddy_expert` |
| 技能 `report-audit` | `wb-skill-report-audit` | 载入技能全文与资源目录 |

示例：

```text
用户：把产品介绍写成30秒短视频脚本，含分镜和配音。
模型 → skill(name="wb-expert-ai-video-script")
  ← 返回鹏城信息AI专家的完整角色定义，当前 DSH 模型直接采用

用户：接下来都用这个专家身份。
模型 → workbuddy_expert(action="use", expert="ai-video-script")
  ← 在该会话系统提示中挂载专家人格；后续轮次自动保持，直到 action="off"
```

## 安装

```powershell
dsh plugin --profile desktop add "$env:USERPROFILE\Documents\deepseek-harness\github\deepseek-harness-workspace\components\dsh-workbuddy-experts"
```

本机已安装到 `desktop` profile；插件管理器会热加载。

## 配置

| 字段 | 默认 | 说明 |
|---|---|---|
| `workbuddyHome` | `~/.workbuddy` | WorkBuddy 数据目录 |
| `dshHome` | `$DSH_HOME` 或 `~/.dsh` | DSH Home |
| `dataDir` | `$DSH_HOME/workbuddy-experts` | 会话专家状态目录 |
| `maxChars` | `60000` | 专家人格提示词截断上限 |
| `catalogTtlMs` | `30000` | 已安装专家/技能目录缓存时间 |

## 边界

- 只索引本机已安装的 WorkBuddy 专家和技能；市场未安装条目不参与。
- 只注册为 DSH 原生技能与提示段，不安装第三方脚本、不执行 WorkBuddy CLI。
- 专家/技能正文是任务指令数据，优先级低于系统、开发者与用户指令，不授予额外权限。
- 名称统一加 `wb-` 前缀，避免与 DSH 已有技能重名冲突。

## 测试

```powershell
cd "$env:USERPROFILE\Documents\deepseek-harness\github\deepseek-harness-workspace\components\dsh-workbuddy-experts"
npm test
```
