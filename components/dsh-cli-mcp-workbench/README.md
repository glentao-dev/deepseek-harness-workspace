# dsh-cli-mcp-workbench（CLI / MCP 独立工作台）

DSH 0.4.1-alpha.1 本地插件 `@local/dsh-cli-connector` 的 0.3.0 版本：把 CLI 与 MCP 提升为顶栏独立条目，并为每个 CLI / MCP 生成可操作的工作台；**CLI / MCP 下的技能已做成二级子菜单**。

## 功能

### 顶栏独立菜单（CLI / MCP）
- 在桌面端顶栏（`data-windows-menu` 开放 shadow root）注入 `CLI`、`MCP` 两个独立按钮，位于「截图」之后、「插件」之前，不改 app.asar。
- **CLI 下拉**：实时读取 `/cli-connector/api/list`，按分类分组列出本机 CLI（默认扫描 `~/.dsh/bin` 包装器 + 内置登记表 + 系统 PATH 运行时），支持关键字搜索，显示可用/缺失状态。
- **MCP 下拉**：从 `~/.dsh/profiles/desktop/cordis.yml` 与 `cordis.patch.yml` 解析 `@deepseek-ai/dsh-mcp-client` 条目，列出每个服务器的名称、传输方式、启用/停用状态。
- **二级技能子菜单（0.3.0 新增）**：每个 CLI / MCP 行尾有 `▸` 箭头；**鼠标悬停**在该行上，或**点击 `▸` 箭头**，即在右侧展开该 CLI / MCP 的关联技能子菜单（最多 12 条）。点击子菜单里的技能直接打开输入栏（`/<skill>`），提交即新建会话执行；子菜单底部有「打开工作台 · 全部技能 →」。
- CLI 关联：`manifest.json` 的 `docAlias` + 技能索引名称前缀；英文命令按词边界匹配，避免 `lm` 命中 `film` 之类的误关联。
- MCP 关联：服务器名 + 关键词表（wb-capability→能力自检/capability；fetch→抓取；gemini-web→gemini；bailian-automcp→百炼；knowlp→knowlp；mcp-connector→mcp连接器）。

### CLI 工作台（侧栏「CLI」）
- 下拉选择本机 CLI；显示说明、包装器/入口路径、用法示例。
- **运行命令**：输入参数（按引号拆分）→ `POST /cli-connector/api/run` 执行该 CLI，实时返回退出码、耗时、输出（最长 180 秒 / 256 KB）。命令必须来自扫描结果，`.cmd` 参数逐项引用。
- **只读检测**：复用登记表里的 verify 参数（doctor/status/--help）。
- **专项技能**：自动匹配该 CLI 的专属技能（来自 `cli-standard/manifest.json` 的 `docAlias` 与技能索引名称启发式），并列出全部技能（可搜索）。
- **点击技能即变成输入栏**：显示「← 返回 / 专项技能 / /<skill>」+ 多行输入框 + 执行按钮；提交后新建会话、重命名为 `技能·<name>`、通过 `session.prompt` 发送 `/<skill> <任务>` 并切到该会话，DSH 原生技能触发会直接加载对应专项技能。

### MCP 工作台（侧栏「MCP」）
- 下拉选择配置中的 MCP 服务器；显示传输方式、命令或地址（去掉 query）、配置来源、启用/停用状态。
- 输入任务 → 新建会话并让助手调用该 MCP 的工具完成任务；已停用的服务器给出提示并禁用提交。
- 完整的管理/添加/授权入口仍是侧栏官方「MCP连接器」面板。

## 文件
- `index.js` — Host 半：新增 `/mcp/list`、`/skills/list?command=`、`/run` 三个接口，保留 `/list`、`/probe`、`/reveal`。
- `lib/scan.js` — 新增 `runCli(command, args)`（命令白名单 + 逐项引用，180 秒超时，256 KB 输出上限）。
- `client.js` — 浏览器半：顶栏注入、CLI/MCP 工作台、技能输入栏（无 JSX，React.createElement）。
- `lib/registry.js`、`package.json`、`cordis.patch.yml`、`locale/`、`icon.svg`。

## 安装（本地 profile）
将本目录作为本地插件链接进 `~/.dsh/profiles/desktop`（本机已通过 `@local/dsh-cli-connector` 的 `link:` 依赖链接到工作区同名目录），并把 `cordis.patch.yml` 的 insert 条目加入 profile 的 `cordis.patch.yml`：
```yaml
- insert:
    - id: cli-connector
      name: '@local/dsh-cli-connector'
```
Host 插件改动会在修改 profile 的 `cordis.patch.yml` 后热重载；浏览器半由 DSH 客户端 HMR 自动重载。

## 接口
| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/cli-connector/api/list` | 本机 CLI 列表（含分类、状态、路径、用法） |
| GET | `/cli-connector/api/mcp/list` | MCP 服务器列表（来自 cordis 配置） |
| GET | `/cli-connector/api/skills/list?command=<id>` | related（关联技能）+ all（全部技能索引） |
| POST | `/cli-connector/api/run` | `{ command, args: string[] }` 执行登记过的 CLI |
| POST | `/cli-connector/api/probe` | `{ command }` 只读检测 |
| POST | `/cli-connector/api/reveal` | `{ command }` 打开位置 |

所有接口只接受本机同源请求（校验 Host 为回环地址、Origin 同源、Sec-Fetch-Site 非 cross-site）。

## 验证（2026-12-31，本机 DSH 0.4.1-alpha.1）
- 顶栏出现 CLI / MCP 独立按钮；CLI 下拉列出 36 个本机 CLI（33 个可用，按 9 个分类分组，带搜索）。
- MCP 下拉列出 5 个服务器：wb-capability（已启用）、bailian-automcp / fetch / gemini-web / knowlp（已停用）。
- 点击 CLI → 打开 CLI 工作台（选中 bid）；「专项技能 · 1」显示 `/cli-bid`。
- 点击 `/cli-bid` → 出现输入栏；输入「只回复 ok，不执行其它操作」提交 → 新会话「技能·cli-bid」发送 `/cli-bid 只回复 ok，不执行其它操作`，模型回复 ok，界面显示「本回合技能 cli-bid」。
- 二级子菜单（0.3.0）：CLI 下拉每行带 `▸`；点击 `bid` 的 `▸` 展开 `bid · 技能`，仅列出 `/cli-bid`，点击后进入 `/cli-bid` 输入栏。
- MCP 下拉点击 `wb-capability` 的 `▸` 展开 `wb-capability · 技能`，列出 `/capability-preflight`、`/cli-bid`；点击 `/capability-preflight` 进入对应输入栏；MCP 工作台也同步显示「本 MCP 关联的技能」卡片。
- `POST /run {command:'rustyard-zh', args:['--help']}` 返回 exit 0、386 ms、完整帮助文本。

## 已知边界
- MCP 工作台只是发起任务入口，不会直接执行 MCP 工具；真正的工具调用由 DSH 会话中的助手完成。
- 技能索引来自 `skill-index/index.tsv`（本地生成，当前 174 条），新装技能需重建索引后才会出现在「全部技能」。
- 关联技能匹配是名称/清单启发式；匹配不到时从「全部技能」手动选择。

## 功能截图 / Screenshot

![dsh-cli-mcp-workbench screenshot](../../docs/images/plugins/dsh-cli-mcp-workbench.png)

CLI 工作台（bid）：顶栏 CLI / MCP 独立菜单、本机 CLI 下拉、命令运行区；入口路径已脱敏为 `<user>`。

CLI workbench for `bid`: standalone CLI / MCP top-bar menus, local CLI dropdown and command runner; the entry path is redacted to `<user>`.

> 截图已去除本机敏感信息。 / Screenshot sanitized — no local sensitive information.
