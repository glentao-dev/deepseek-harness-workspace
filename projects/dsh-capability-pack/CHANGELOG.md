# 变更记录

## 1.3.0 — 2026-10-24

修复（这是「面板能开、数据全 404」的根因）：

- 改用 `ctx.inject(['webServer'], …)` 等待 Web 服务，不再依赖未声明的 `ctx.get('webServer')`。
- `webServer.register({ kind: 'exact', path, handler })` 补上必填的 `kind`。
- 新增 `~/.dsh/state/capability-pack/routes.json` 存证：记录路由是否挂载成功及原因。
- `verify-live.mjs` 增加 `[3.5] 路由注册` 检查。

新增：

- `tools/import-workbuddy.mjs`：从本机 WorkBuddy 缓存导入专家目录与技能清单。
- `tools/validate-tools.mjs`：按 DSH schema 编译器规则预检工具定义（object 必须显式
  `additionalProperties`，字段白名单），避免“激活失败 → 整块插件起不来”。
- 工作台六页签：首页 / 专家 / 技能 / 连接器 / 定时 / 资料。

## 1.2.0

- 修复工具 schema：`output.schema` 与 `parameters.arguments` 补 `additionalProperties`。
- 专家页接入 WorkBuddy 目录（448 位 / 15 分类），技能页标记 `WB` 来源。

## 1.1.0

- 工作台形态改版（首页 + 专家 + 技能 + 连接器 + 定时 + 资料）。
- 新增 `/capability-pack/files`、`/file` 只读浏览路由。

## 1.0.0

- 首个版本：技能索引与按需装载、懒加载 MCP 桥、启动守卫、安装/卸载/打包 CLI。
