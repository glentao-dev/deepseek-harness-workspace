# 工具面审计（desktop profile，2026-10-24）

> 复现：`node tools/audit-tools.mjs [--json]`
> 数的是**可能注册**的工具（按 `defineTool({name:…})` / `register({name:…,parameters:…})` 字面量扫描）。
> 动态拼接名字的包会被低估——例如 `dsh-ops` 的 `ops_*` 实际有 5 个工具，审计里显示 0。

## 一、谁在占工具列表

| 来源 | 工具数 | 说明 |
|---|---:|---|
| `dsh-univer-office` | 14 | `univer_*` 全家桶：import/export/inspect/screenshot/lint… |
| `dsh-office-tools` | 8 | `word_*` / `excel_*` / `ppt_*` 的 create/read/update |
| `dsh-file-convert` | 7 | 图片/PDF/音视频/数据格式转换 + 依赖安装 |
| `dsh-long-office` | 4 | `md2docx` / `md2xlsx` / `md2pptx` / `office_read` |
| `dsh-capability-pack` | 2 | `capability` / `mcp`（本次新增） |
| `dsh-find-plugin` | 1 | `find_dsh_plugin` |
| `dshmarket` / `dsh-context` / `dsh-cost-meter` / `dsh-connect-workbuddy` / `dsh-pdf-extractor` / `dsh-ops` | 0（审计低估） | 服务型或动态命名 |
| **DSH 自带**（tool-fs / web / skill / subagent / jobs / schedule / terminal…） | 50 | 按组合加载，不是全开 |
| **合计** | **第三方 36 + 自带 50** | capability-pack 只占其中 2 个 |

跨来源重名只有两组，且都是**持久/一次性两种实现**，不是冲突：
`bash`（`dsh-tool-bash` + `dsh-tool-bash-persistent`）、`pwsh`（同理）。

## 二、功能重叠

| 能力 | 提供方 | 判断 |
|---|---|---|
| Office 文档**编辑/预览** | `dsh-univer-office`（14） | 唯一能“在界面里改”的；保留 |
| Office 文档**程序化生成/读取** | `dsh-office-tools`（8） | 直接、无导入步骤；保留 |
| Markdown → Office | `dsh-long-office` 的 `md2*` | 与 `office-tools` 的 create、`office-kit` 技能的 pandoc 转换三重重叠 |
| Office → 文本 | `dsh-long-office.office_read` | 与 `dsh-file-convert.convert_file`、`office-kit text` 重叠 |
| 格式转换全家桶 | `dsh-file-convert`（7） | 图片/PDF/音视频唯一选择；保留 |
| PDF 抽取 | `dsh-pdf-extractor`（0 工具） | 若无技能/服务贡献，可停用（需自行确认） |
| MCP | 本包 `mcp`（懒加载） vs 自带 `dsh-mcp-client`（激活即连） | 按需场景用本包；`rea` 那类固定大服务器仍可用自带客户端，已在 home patch 默认停用 |
| 插件发现 | `find_dsh_plugin` vs `capability action=search` vs `skill-index` | 三者对象不同（插件 / 技能+连接器 / 技能文本索引），不重复 |

## 三、可执行的整合（按收益排序）

**① 停用 `dsh-long-office`，省 4 个工具 schema**

它的三种能力都有人接：`md2*` → `office-tools` 的 `word_create/excel_create/ppt_create` 或 `office-kit` 技能的 pandoc；`office_read` → `dsh-file-convert` 的 `inspect_file`/`convert_file` 或 `office-kit text`。

```yaml
# 追加到 ~/.dsh/profiles/desktop/cordis.patch.yml
- id: dsh-long-office
  disabled: true
```

恢复：删掉这两行（或把 `disabled` 改 `false`）后重启。建议先备份：`cp cordis.patch.yml cordis.patch.yml.bak`。

**② 用 capability-pack 的 `mcp` 替代“常驻型 MCP 客户端”**

```yaml
# 原来每条都长这样，激活即连、schema 全量注入
- id: mcp-xxx
  name: '@deepseek-ai/dsh-mcp-client'
  config: { serverName: xxx, transport: stdio, command: ... }
```
改成把服务器写进 `~/.dsh/state/capability-pack/mcp-servers.json`，用的时候 `mcp action=tools/call`。
保留 `dsh-mcp-client` 行的场景：服务器工具少（<10）、且几乎每轮都要用。

**③ `bash`/`pwsh` 重名：确认只启用一种实现**

持久会话版（`-persistent`）与一次性版同名，组合里通常只应选一个；两个都开会导致同一功能两套 schema。

## 四、本次已做的整合

- 三套 Python MCP 原型 + 聚合器 → 一个零依赖 `servers/dsh-fs-mcp.mjs`（4 工具，路径锁根目录）；
- 能力中心工具从 8 个（约 1600 token）合并成 2 个 action 式工具（约 600 token）；
- 两行**真实坏配置**（`dsh-vision-router`、`@michengai/dsh-agency-agents` 未安装）已由 doctor 隔离。
