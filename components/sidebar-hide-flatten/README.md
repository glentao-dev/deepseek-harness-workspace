### 需求
在 DSH Desktop 44.11.5 左侧栏中：
1. 给功能面板列表增加一个显式的「隐藏功能 / 展开功能」按钮，可一键收纳面板列表（状态持久化到 localStorage）。
2. 取消固定/未固定过滤与「更多」二级菜单，让所有 `sidebar.panellist` 面板直接作为一级条目列出，避免再次点开二级菜单。

### 本机实现（供参考）
- 组件代码：https://gist.github.com/glentao-dev/ca89529cdefb4c5a311649ea8d1db89d （`patch_dsh_ui.py` 的 `patch_sidebar` / `patch_sidebar_css`）
- 在 `dsh-client-ui-sidebar/lib/client.js` 的 `SidebarRoot` 中增加 `panelsFolded` 状态与按钮，`nav` 增加 `data-panel-fold`。
- 将 `panels.filter(...unpinned...)` 改为 `panels.map(...)`，移除 `PanelMoreMenu` 渲染，并给每个 `PanelRow` 增加 `data-dsh-panel-id` 以便顶部菜单跳转。
- 已在 DSH Desktop 44.11.5（Windows）本机验证通过 `node --check` 并实际运行。

### 期望
希望宿主原生支持该折叠按钮，并考虑让「更多」中的面板默认一级展示，或提供「固定全部/平铺全部」的设置项。

## 功能截图 / Screenshot

![sidebar-hide-flatten screenshot](../../docs/images/plugins/sidebar-hide-flatten.png)

侧栏「隐藏功能 / 展开功能」折叠按钮与面板一级化列表（仅保留菜单列，已裁去个人会话与账户区）。

Sidebar hide/show toggle and flattened panel list (menu column only; personal sessions and account area excluded).

> 截图已去除本机敏感信息。 / Screenshot sanitized — no local sensitive information.
