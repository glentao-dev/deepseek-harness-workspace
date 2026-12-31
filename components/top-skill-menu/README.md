### 需求
在 Windows 桌面端原生标题栏菜单「应用 / 编辑」右侧增加技能栏快捷菜单：**截图、插件、影像、技能、其他**，把左侧栏二级面板按类别收进顶部菜单，点击菜单项直接切换面板。

### 本机实现（供参考）
- 组件代码：https://gist.github.com/glentao-dev/ca89529cdefb4c5a311649ea8d1db89d （`patch_dsh_ui.py` + `main_extra.js`）
- `lib/preload-app.cjs` 的 `installCaptionMenu`：在 `buttons` 数组追加 `screenshot / plugins / media / skills / other` 五个按钮，并更新中英文字标。
- `lib/main.js` 的 `windowsMenu` IPC：允许上述菜单名，新增 `dshBuildTopMenu(name, window)` 构造原生菜单；`dshShotRun` 调起 QQ 风格截图。
- 分类：插件→插件、插件市场、CLI 连接器；影像→OpenDirector、影铸工作台、HyperFrames、Remotion；技能/其他动态读取侧栏面板。
- 菜单点击通过 `document.querySelector('[data-dsh-panel-id="..."]').click()` 跳转。

### 期望
希望宿主考虑把常用面板入口提升到标题栏，或开放一组客户端可注册的 `windows.titlebar.menu` 槽位，让插件无需修改 `app.asar` 即可添加菜单。

## 功能截图 / Screenshot

![top-skill-menu screenshot](../../docs/images/plugins/top-skill-menu.png)

顶栏分类快捷菜单局部：截图 / 插件 / 影像 / 技能 / 其他（以及后续加入的 CLI / MCP）。

Local crop of top-bar category menus: Screenshot / Plugins / Media / Skills / Others (plus CLI / MCP added later).

> 截图已去除本机敏感信息。 / Screenshot sanitized — no local sensitive information.
