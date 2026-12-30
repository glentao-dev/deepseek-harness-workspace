// ===== DSH custom UI: top skill menus + QQ-style screenshot =================
const DSH_PANEL_GROUPS = {
  plugins: [
    { id: "plugins", label: "插件" },
    { id: "dsh-market", label: "插件市场" },
    { id: "cli-connector", label: "CLI 连接器" },
  ],
  media: [
    { id: "opendirector", label: "OpenDirector" },
    { id: "dsh-cineforge", label: "影铸工作台" },
    { id: "dsh-hyperframes.workbench", label: "HyperFrames" },
    { id: "dsh-remotion.workbench", label: "Remotion" },
  ],
};
const DSH_FIXED_PANEL_IDS = new Set([
  "plugins", "dsh-market", "cli-connector", "opendirector", "dsh-cineforge", "dsh-hyperframes.workbench", "dsh-remotion.workbench",
]);

function dshPad2(n) { return n < 10 ? "0" + n : String(n); }
function dshStampNow() {
  const d = new Date();
  return d.getFullYear() + dshPad2(d.getMonth() + 1) + dshPad2(d.getDate()) + "-" + dshPad2(d.getHours()) + dshPad2(d.getMinutes()) + dshPad2(d.getSeconds());
}
async function dshSelectSidebarPanel(win, id) {
  if (!win || win.isDestroyed()) return;
  try {
    const selector = "[data-dsh-panel-id=" + JSON.stringify(String(id)) + "]";
    const js = "(()=>{try{const el=document.querySelector(" + JSON.stringify(selector) + ");if(el){el.click();return true;}return false;}catch(e){return false;}})()";
    await win.webContents.executeJavaScript(js, true);
  } catch (error) {
    console.warn("dsh top menu: select panel failed", id, error);
  }
}

async function dshReadSidebarPanels(win) {
  if (!win || win.isDestroyed()) return [];
  try {
    const raw = await win.webContents.executeJavaScript(
      "JSON.stringify(Array.from(document.querySelectorAll(\"[data-dsh-panel-id]\")).map(function(el){return {id:el.getAttribute(\"data-dsh-panel-id\"),label:el.getAttribute(\"aria-label\")||(el.textContent||\"\").trim()};}))",
      true
    );
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list.filter(function(item) { return item && item.id; }) : [];
  } catch (error) {
    return [];
  }
}
async function dshBuildTopMenu(name, win) {
  const items = [];
  const add = (label, handler) => items.push({ label, click: handler });
  if (name === "screenshot") {
    add("区域截图（框选 + 标注）", () => { void dshShotRun(win, "region"); });
    add("整屏截图", () => { void dshShotRun(win, "full"); });
    add("截取当前窗口", () => { void dshShotRun(win, "window"); });
    items.push({ type: "separator" });
    add("打开截图文件夹", () => { try { const dir = dshShotDir(); mkdirSync(join(dir, "shots"), { recursive: true }); void shell.openPath(join(dir, "shots")); } catch {} });
    items.push({ type: "separator" });
    items.push({ label: "框选后可标注：矩形 / 椭圆 / 箭头 / 画笔 / 高亮 / 文字", enabled: false });
    items.push({ label: "Enter 确认并复制 · Ctrl+S 保存 · Esc 取消", enabled: false });
    return items;
  }
  if (name === "plugins" || name === "media") {
    for (const entry of DSH_PANEL_GROUPS[name]) add(entry.label, () => { void dshSelectSidebarPanel(win, entry.id); });
    return items;
  }
  const panels = await dshReadSidebarPanels(win);
  if (name === "skills") {
    const picked = panels.filter(p => /skill|mnemon|memory|guizang|记忆|技能|归藏/i.test((p.id || "") + " " + (p.label || "")));
    const excluded = new Set([...DSH_FIXED_PANEL_IDS, "windows-mcp-control"]);
    const list = picked.filter(p => !excluded.has(p.id));
    for (const p of list) add(p.label || p.id, () => { void dshSelectSidebarPanel(win, p.id); });
  } else if (name === "other") {
    const fixed = new Set([...DSH_FIXED_PANEL_IDS]);
    const rest = panels.filter(p => !fixed.has(p.id));
    for (const p of rest) add(p.label || p.id, () => { void dshSelectSidebarPanel(win, p.id); });
  }
  if (!items.length) items.push({ label: "（暂无可用功能）", enabled: false });
  return items;
}
// ---------- QQ-style screenshot through the local Shot.exe helper ----------
let __dshShotBusy = false;
function dshShotDir() {
  const local = process.env.LOCALAPPDATA || join(homedir(), "AppData", "Local");
  return join(local, "dsh-shot");
}
function dshShotEnsureExe() {
  const dir = dshShotDir();
  const bin = join(dir, "bin");
  const runExe = join(bin, "Shot.exe");
  mkdirSync(bin, { recursive: true });
  if (existsSync(runExe)) return runExe;
  const home = process.env.USERPROFILE || homedir();
  const candidates = [
    join(home, ".dsh", "profiles", "desktop", "node_modules", "dsh-plugin-screenshot", "bin", "Shot.exe"),
    join(home, "Documents", "deepseek-harness", "default-workspace", "local-plugins", "dsh-plugin-screenshot", "bin", "Shot.exe"),
    join(app.getAppPath(), "dsh", "node_modules", "dsh-plugin-screenshot", "bin", "Shot.exe"),
  ];
  for (const source of candidates) {
    if (!existsSync(source)) continue;
    try { writeFileSync(runExe, readFileSync(source)); return runExe; } catch (error) { console.warn("dsh-shot: copy failed", source, error); }
  }
  return null;
}
function dshShotToast(win, text) {
  const target = win && !win.isDestroyed() ? win : mainWindow;
  if (!target || target.isDestroyed()) return;
  const script = "(()=>{try{let t=document.getElementById(\"dsh-shot-toast\");if(t)t.remove();t=document.createElement(\"div\");t.id=\"dsh-shot-toast\";t.textContent=" + JSON.stringify(String(text)) + ";t.style.cssText=\"position:fixed;left:50%;bottom:120px;transform:translateX(-50%);z-index:2147483647;padding:10px 18px;border-radius:10px;background:rgba(32,36,43,.94);color:#fff;font:14px/1.5 system-ui,'Microsoft YaHei',sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.3);pointer-events:none;max-width:70vw;overflow:hidden;text-overflow:ellipsis;white-space:nowrap\";document.body.appendChild(t);setTimeout(()=>{try{t.remove()}catch(e){}},3200);}catch(e){}})()";
  try { void target.webContents.executeJavaScript(script, true).catch(() => {}); } catch {}
}
async function dshShotRun(win, mode) {
  if (__dshShotBusy) { dshShotToast(win, "已有截图正在进行中…"); return; }
  const exe = dshShotEnsureExe();
  if (!exe) { dshShotToast(win, "未找到截图组件 Shot.exe"); return; }
  const dir = dshShotDir();
  const shots = join(dir, "shots");
  mkdirSync(shots, { recursive: true });
  const prefix = mode === "full" ? "screen" : mode === "window" ? "window" : "shot";
  const out = join(shots, prefix + "-" + dshStampNow() + ".png");
  const args = ["--shot", mode, "--clip", "--out", out];
  if (mode === "full") args.push("--no-ui");
  __dshShotBusy = true;
  try {
    const child = spawn(exe, args, { cwd: dir, windowsHide: true, stdio: "ignore" });
    child.once("error", (error) => { __dshShotBusy = false; dshShotToast(win, "截图失败：" + (error && error.message ? error.message : error)); });
    child.once("close", (code) => {
      __dshShotBusy = false;
      if (code === 0) {
        try { writeFileSync(join(dir, "last.txt"), out, "utf8"); } catch {}
        dshShotToast(win, mode === "full" || mode === "window" ? "截图已复制到剪贴板" : "截图已完成并复制到剪贴板，可在输入框按 Ctrl+V 粘贴");
      } else if (code === 2) {
        // user cancelled
      } else if (code === 3) {
        dshShotToast(win, "没有可截取的窗口");
      } else {
        dshShotToast(win, "截图失败（退出码 " + code + "）");
      }
    });
  } catch (error) {
    __dshShotBusy = false;
    dshShotToast(win, "截图失败：" + (error && error.message ? error.message : error));
  }
}
try {
  app.whenReady().then(() => {
    try {
      globalShortcut.register("CommandOrControl+Alt+A", () => {
        if (mainWindow && !mainWindow.isDestroyed()) void dshShotRun(mainWindow, "region");
      });
    } catch (error) { console.warn("dsh-shot: hotkey register failed", error); }
  });
} catch (error) {}
