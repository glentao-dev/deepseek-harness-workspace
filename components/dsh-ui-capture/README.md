# dsh-ui-capture

会话页头部的统一截图 / 录屏入口（由 `@local/dsh-ui-capture` 提供）。

## 功能

- 页头按钮「截图 / 录屏」：点击展开菜单，只有 **一个截图入口** 和一个「录视频」入口。
- 截图复用本机 `dsh-plugin-screenshot` 的 `Shot.exe` QQ 式浮层：拖拽框选、标注工具、Enter 确认、Esc/右键取消；确认后自动插入输入框并复制到剪贴板。
- 录视频调用本机 ffmpeg（gdigrab）录制全屏 H.264 MP4；录制时页头按钮与右下角浮条显示计时，可随时停止；停止后 MP4 自动插入输入框，源文件保存在配置的 `recordingsDir`。
- 保留窗口文件拖放功能；原先输入框工具栏的重复相机按钮已移除。

## 依赖

- `dsh-plugin-screenshot` 插件（提供 Shot.exe 与本机截图路由）
- 本机 ffmpeg（含 gdigrab 与 libx264）；可用配置项 `recordingsDir` 指定录像目录，或环境变量 `DSH_FFMPEG` 指定 ffmpeg 路径

## 路由

- `POST /api/dsh-plugin-screenshot/capture?mode=region`（由截图插件提供）
- `GET /api/dsh-plugin-screenshot/last`（由截图插件提供）
- `POST /api/dsh-ui-capture/record/start` / `stop`
- `GET /api/dsh-ui-capture/record/status` / `file`
- `GET /api/dsh-ui-capture/health`

## 更新记录

- **2027-01-01**：移除输入框工具栏的重复相机按钮；在页头注册单一「截图 / 录屏」入口（菜单只有截图与录视频）；截图调用本机 QQ 风格 `Shot.exe`，录屏使用 ffmpeg 全屏 H.264 MP4（录制时页头计时 + 右下角停止浮条，停止后自动插入输入框）；录屏输出目录支持 `recordingsDir` 配置；合成界面示意图见 `docs/images/plugins/dsh-ui-capture.png`。
