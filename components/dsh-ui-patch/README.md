# DeepSeek Harness 本地定制组件（提交给 DSH 发布者）

适配版本：DSH Desktop 44.11.5（dsh 0.4.1-alpha.1 / 0.4.1-alpha.2 均已验证）

> 升级提醒：DSH 升级会替换 `resources/app.asar` 并清掉本补丁；升级后重新运行 `python patch_dsh_ui.py --apply`（先跑不带参数的 dry run 校验锚点），然后重启 DSH Desktop 即可恢复「隐藏功能 / 展开功能」按键与顶栏分类菜单。

## 1. 侧边栏隐藏按键 + 「更多」一级化
- 位置：`patch_dsh_ui.py` 的 `patch_sidebar` / `patch_sidebar_css`
- 效果：左侧功能列表顶部增加「隐藏功能 / 展开功能」按钮（localStorage 记忆）；取消固定/未固定过滤与「更多」二级菜单，所有 `sidebar.panellist` 面板直接一级展示；每行暴露 `data-dsh-panel-id`。

## 2. 顶部技能菜单栏
- 位置：`patch_dsh_ui.py` + `main_extra.js`
- 效果：在原生标题栏菜单「应用 / 编辑」右侧新增「截图 / 插件 / 影像 / 技能 / 其他」；点击菜单项直接切换到对应侧栏面板。
- 分类：插件→插件、插件市场、CLI 连接器；影像→OpenDirector、影铸工作台、HyperFrames、Remotion；技能/其他动态读取侧栏面板。

## 3. QQ 风格截图插件
- 位置：`screenshot-plugin/`
- 效果：全局热键 `Ctrl+Alt+A`、全屏遮罩框选、矩形/椭圆/箭头/画笔/高亮/文字标注、撤销、复制到剪贴板、Ctrl+S 保存 PNG、Esc/右键取消；落盘 `%LOCALAPPDATA%\dsh-shot\shots`。
- 同时导出模型工具 `screenshot` / `screenshot_save` / `screenshot_daemon`；Windows 原生 Shot.exe（.NET Framework，无第三方依赖），源码见 `native/`。

## 4. 插件兼容适配记录
- 0.4.1-alpha.1 下通过 `dsh plugin add` 更新：@copylee/dsh-office 1.3.0、@michengai/dsh-skills-manager 1.5.29、dsh-codex-subscription 3.7.0、dsh-connect-workbuddy 5.43.10、dsh-context 0.101.2、dsh-hyperframes 0.15.5、dsh-mcp-connector 0.2.136、dsh-remotion 0.15.0、dsh-tool-discovery 0.8.6、dshmarket 1.89.1、dsh-mnemon 1.0.9、dsh-vision-router 3.8.2。
- 其余插件当前 npm 最新版仍声明 `engines.dsh < 0.4.1-0`，暂用 `dsh plugin allow-version` 精确版本放行；建议上游放宽到 `>=0.4.1-alpha.1 <0.5.0-0` 或发布兼容版。

## 功能截图 / Screenshot

![dsh-ui-patch screenshot](../../docs/images/plugins/dsh-ui-patch.png)

原生顶栏分类菜单与截图入口（顶栏局部截图）。

Native top-bar category menus and screenshot entry (local crop).

> 截图已去除本机敏感信息。 / Screenshot sanitized — no local sensitive information.
