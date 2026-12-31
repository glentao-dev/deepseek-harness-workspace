### 现象
升级到 DSH 0.4.1-alpha.1（Desktop 44.11.5）后，执行 `dsh plugin update --latest` / `dsh plugin add` 时，以下插件即使已是最新版本，仍因 `engines.dsh` / peer 依赖上限 `<0.4.1-0` 被判定不兼容，安装被整体拒绝或启动被 deny：
- `dsh-vision-router@3.8.2`：`>=0.2.1-rc.5 <0.3.1-0 || >=0.4.0-alpha.1 <0.4.1-0`
- `dsh-mnemon@1.0.10`：`... || 0.4.0-alpha.1 || 0.4.0-rc.1 || 0.4.0-rc.2`
- `@oh-story/dsh@0.2.1`：`... || >=0.4.0-alpha.1 <0.4.1-0`
- `dsh-short-drama@0.4.0`：`>=0.3.0-rc.2 <0.4.0`
- 另有本机兼容包：`avoid-ai-writing-cn@1.0.17`、`dsh-api-dashboard@1.7.2`、`dsh-connect-minimaxcode@0.16.0`、`dsh-find-plugins@0.3.1`、`dsh-guizang-design@0.1.4`、`dsh-pdf-toolbox@2.2.0`、`dsh-purge@3.0.1`、`dsh-visual-plugin@0.4.1`。

### 本机临时处理
- 已更新有新版且可兼容的插件：`@copylee/dsh-office 1.3.0`、`@michengai/dsh-skills-manager 1.5.29`、`dsh-codex-subscription 3.7.0`、`dsh-connect-workbuddy 5.43.10`、`dsh-context 0.101.2`、`dsh-hyperframes 0.15.5`、`dsh-mcp-connector 0.2.136`、`dsh-remotion 0.15.0`、`dsh-tool-discovery 0.8.6`、`dshmarket 1.89.1`。
- 对其余插件使用 `dsh plugin allow-version <pkg@ver> --dsh-version 0.4.1-alpha.1 --accept-risk`。

### 建议
1. 发布 0.4.1-alpha.1 时同步给出插件 `engines.dsh` 推荐范围（如 `>=0.4.1-alpha.1 <0.5.0-0`）。
2. 考虑把 alpha 补丁版本的兼容判定放宽或提供「兼容模式」，避免用户每次升级都需手工逐项放行。

## 功能截图 / Screenshot

![plugin-compat-report screenshot](../../docs/images/plugins/plugin-compat-report.png)

DSH 0.4.1-alpha.1 插件兼容性反馈与更新记录。本组件为文档型归档，配图为**文档示意图**。

Plugin compatibility findings and updates for DSH 0.4.1-alpha.1. This is a documentation archive; the image is a **documentation illustration**.

> 截图已去除本机敏感信息。 / Screenshot sanitized — no local sensitive information.
