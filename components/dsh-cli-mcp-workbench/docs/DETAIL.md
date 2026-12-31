# CLI 连接器

把本机的命令行入口（`%USERPROFILE%\.dsh\bin` 下的 `.cmd` / `.bat` / `.exe` / 无扩展名包装器）收进 DSH 侧栏，形式和 MCP 连接器并列：

- 侧栏「CLI 连接器」入口，打开主区面板；
- 按用途分组列出命令，显示包装器路径、实际转发的目标脚本、目标是否存在；
- 「检测」执行登记表里的只读命令（`doctor` / `status` / `--version` / `--help`），回显退出码与输出；
- 「复制命令」把推荐用法写入剪贴板；「打开位置」在资源管理器中定位包装器。

## 分区

| 分区 | 命令 |
|---|---|
| 模型与推理 | `lm` |
| 文档与办公 | `pdf`、`office-kit` |
| 编辑与出版 | `bj`、`tpl`、`novel` |
| 工程与标书 | `bid` |
| 数据与网盘 | `stock`、`bdy` |
| 规范与技能 | `spec`、`skill` |
| 研发与工具 | `soft`、`craft`、`rea`、`cli` |
| Python 环境 | `python`、`uv`、`uvx`、`uvw` |
| 系统运行时 | `dsh`、`node` |

`~/.dsh/bin` 里出现但未登记的新包装器也会列出（标记「未登记」），不会静默隐藏。

## 聚合入口 `cli`

`cli` 是全部 CLI 的元入口，也是 [CLI-STANDARD v1.0](../../../../Documents/deepseek-harness/default-workspace/cli-standard/CLI-STANDARD.md) 的执行器：

| 命令 | 作用 |
|---|---|
| `cli list` | 名称 / 版本 / 类型 / 分类一览 |
| `cli which <name>` | 包装器、真实入口、健康命令、对应技能 |
| `cli doctor` | 并发跑每个 CLI 的 `verify`（只读，失败非 0） |
| `cli audit` | 按规范打分：版本 / 帮助 / 健康 / 退出码 / JSON / 文档 |
| `cli version` | 元入口自身版本 |

## 扩展与覆盖

写 `%USERPROFILE%\.dsh\cli-connector.json`：

```json
{
  "hidden": ["node"],
  "commands": {
    "mycli": {
      "title": "我的工具",
      "description": "一句话说明",
      "category": "dev",
      "entry": "C:\\path\\to\\mycli.py",
      "usage": "mycli --help",
      "verify": ["--help"]
    }
  }
}
```

`verify` 是「检测」按钮执行的参数，应该只读、快速、无副作用。

## 边界

- 只读：不写任何配置文件，不修改 CLI，不安装依赖。
- 检测参数只能来自插件登记表；前端不能提交任意命令行。
- 面板调用 `~/cli-connector/api/*` 三个同源接口，Host 侧只接受回环 Host 的同源请求。
- 记录的是「入口是否存在」，不代表业务数据可用；实际结果以命令输出为准。
