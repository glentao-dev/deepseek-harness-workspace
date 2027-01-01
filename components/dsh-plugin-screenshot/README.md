### dsh-plugin-screenshot（QQ 风格截图）
分享一个 Windows 桌面端可用的 QQ 风格截图插件，已适配 DSH 0.4.1-alpha.1（Desktop 44.11.5）。

- 源码（secret gist，可直接查看/下载）：https://gist.github.com/glentao-dev/7084e22835eceab5af6535360266b233
- 包含：`lib/index.js`、`lib/shot.js`、`package.json`、`cordis.patch.yml`、`native/Program.cs`、`native/ShotOverlay.cs`、`scripts/build-native.ps1`

### 功能
- 全局热键 `Ctrl+Alt+A`（可配置）或模型工具 `screenshot` 调起全屏框选遮罩；
- 框选后可**拖动 8 个控制点调整选区大小**、**按住选区内部拖动位置**；松手后工具条跟随选区重新定位（2027-01-01 边框拖拽增强：整条边框都是可拖拽热区，而不只是 8 个控制点——
  - 鼠标移到边框上的任意位置（含四边中点与 8 个控制点之间的整段），指针变为对应方向的缩放光标（上/下边 ↕、左/右边 ↔、四角 ⤡/⤢）；
  - 悬停或拖拽时边框命中段加粗高亮，作为可见的“可拖动”标记；
  - 左键按住边框任意位置即可拖动调整大小：四边沿法线方向缩放，四角沿对角线缩放，拖动期间鼠标捕获、选区与工具条不消失；
  - 命中测试顺序为“边框/角部热区 → 选区内移动 → 选区外取消”，边框外侧的窄带（±6px）同样生效。）；
- 2026-12-31 二次修复：
  - 控制点有一半在选区边界外，旧代码先判断“点在选区外就取消选择”，拖外半侧控制点时选区与工具条会瞬间消失 → 现先做控制点命中测试、再判断取消选择；
  - 初始拖拽框选期间旧代码仍画整屏暗色遮罩，看不到选择框 → 现拖拽中实时显示亮区、蓝色边框与尺寸标签；
  - 鼠标拖动时旧代码只 `Invalidate()`，WM_PAINT 容易被连续鼠标消息饿死导致卡顿/不刷新 → 现用 15ms 定时器合并重绘（约 60fps）并 `Update()` 立即刷新；拖拽期间工具条保持原位不抖动，松手后再重定位；
  - 拖动期间启用鼠标捕获 `Capture=true`，松手释放；）；
- 支持矩形 / 椭圆 / 箭头 / 画笔 / 高亮 / 文字标注、撤销；
- 复制到剪贴板、`Ctrl+S` 保存 PNG、`Esc`/右键取消；
- 截图落盘 `%LOCALAPPDATA%\dsh-shot\shots`，并写入 `last.txt`；
- 导出工具：`screenshot`（region/full/window）、`screenshot_save`（复制到工作区）、`screenshot_daemon`（管理热键守护）；
- Windows 原生 `.NET Framework` WinForms 实现，无第三方依赖；插件宿主侧不依赖私有 `@deepseek-ai/*` 包。

### 使用方式
将源码放入插件目录，运行 `scripts/build-native.ps1` 生成 `bin/Shot.exe`，再在 DSH profile 中通过 `link:` 引入并加入 bundles（`cordis.patch.yml` 已包含热键守护配置）。

## 功能截图 / Screenshot

![dsh-plugin-screenshot screenshot](../../docs/images/plugins/dsh-plugin-screenshot.png)

截图遮罩：选区、8 个缩放控制点、标注工具条与调色板。**界面演示**：由真实 `ShotOverlay.cs` 代码绘制在合成背景上，不含本机屏幕内容。

Screenshot overlay: selection, 8 resize handles, annotation toolbar and color palette. **UI demo** rendered by the real `ShotOverlay.cs` code over a synthetic background; no local screen content.

> 截图已去除本机敏感信息。 / Screenshot sanitized — no local sensitive information.

## 更新记录

- **2027-01-01**：修复 DSH 0.4.1-alpha.2 的三个截图工具 output JSON Schema（改为顶层 `required`）与热键守护进程 `stdio` 文件描述符；移除 `MouseWand` 全局低级鼠标钩子与重复托盘双击绑定并重编 `Shot.exe`，普通鼠标点击不再触发截图，仅 `Ctrl+Alt+A` 热键、工具或页头菜单触发；新增 `/api/dsh-plugin-screenshot/capture?mode=region` 与 `/api/dsh-plugin-screenshot/last` 路由，供 `dsh-ui-capture` 页头的单一截图入口调用（QQ 式拖拽框选、标注、Enter 确认、Esc/右键取消、自动复制并插入输入框）。
