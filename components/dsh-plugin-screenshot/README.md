### dsh-plugin-screenshot（QQ 风格截图）
分享一个 Windows 桌面端可用的 QQ 风格截图插件，已适配 DSH 0.4.1-alpha.1（Desktop 44.11.5）。

- 源码（secret gist，可直接查看/下载）：https://gist.github.com/glentao-dev/7084e22835eceab5af6535360266b233
- 包含：`lib/index.js`、`lib/shot.js`、`package.json`、`cordis.patch.yml`、`native/Program.cs`、`native/ShotOverlay.cs`、`scripts/build-native.ps1`

### 功能
- 全局热键 `Ctrl+Alt+A`（可配置）或模型工具 `screenshot` 调起全屏框选遮罩；
- 框选后可**拖动 8 个控制点调整选区大小**、**按住选区内部拖动位置**（2026-12-31 修复：此前控制点只有绘制没有命中测试，截图后无法调整大小），标注工具条随选区移动；
- 支持矩形 / 椭圆 / 箭头 / 画笔 / 高亮 / 文字标注、撤销；
- 复制到剪贴板、`Ctrl+S` 保存 PNG、`Esc`/右键取消；
- 截图落盘 `%LOCALAPPDATA%\dsh-shot\shots`，并写入 `last.txt`；
- 导出工具：`screenshot`（region/full/window）、`screenshot_save`（复制到工作区）、`screenshot_daemon`（管理热键守护）；
- Windows 原生 `.NET Framework` WinForms 实现，无第三方依赖；插件宿主侧不依赖私有 `@deepseek-ai/*` 包。

### 使用方式
将源码放入插件目录，运行 `scripts/build-native.ps1` 生成 `bin/Shot.exe`，再在 DSH profile 中通过 `link:` 引入并加入 bundles（`cordis.patch.yml` 已包含热键守护配置）。
