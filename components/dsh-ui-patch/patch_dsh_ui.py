#!/usr/bin/env python3
"""Patch DSH 44.11.5 desktop UI: sidebar hide/all panels + top skill menus + QQ screenshot."""
from __future__ import annotations
import argparse, json, re, shutil, struct, subprocess, sys, time
from pathlib import Path

BASE = Path(r"E:\DeepSeek Harness\resources")
ASAR = BASE / "app.asar"
WORK = Path(__file__).resolve().parent
EXTRA = WORK / "main_extra.js"
NODE = Path(r"C:\Program Files\nodejs\node.exe")
T_MAIN = "lib/main.js"
T_PRELOAD = "lib/preload-app.cjs"
T_SIDEBAR = "dsh/node_modules/@deepseek-ai/dsh-client-ui-sidebar/lib/client.js"
TARGETS = [T_MAIN, T_PRELOAD, T_SIDEBAR]

def read_asar(path):
    fh = open(path, "rb")
    head = fh.read(16)
    _, header_size, _, json_len = struct.unpack("<IIII", head)
    raw = fh.read(header_size - 8)
    header = json.loads(raw[:json_len].decode("utf-8"))
    return fh, header, 8 + header_size, json_len

def entry_of(header, rel):
    node = header
    parts = rel.split("/")
    for part in parts[:-1]:
        node = node["files"][part]
    return node["files"][parts[-1]]

def read_entry(fh, header, data_start, rel):
    meta = entry_of(header, rel)
    fh.seek(data_start + int(meta["offset"]))
    return fh.read(int(meta["size"]))

def replace_once(src, old, new):
    n = src.count(old)
    if n != 1:
        raise SystemExit(f"anchor count {n} (expected 1): {old[:90]!r}")
    return src.replace(old, new, 1)
def patch_main(src, extra):
    if "DSH custom UI: top skill menus" in src:
        raise SystemExit("main.js already patched")
    src = replace_once(src, "WebContentsView, app, clipboard, dialog, ipcMain,", "WebContentsView, app, clipboard, dialog, globalShortcut, ipcMain,")
    src = replace_once(src,
        "ipcMain.handle(DESKTOP_IPC.windowsMenu, (event, name, x, y) => {",
        "ipcMain.handle(DESKTOP_IPC.windowsMenu, async (event, name, x, y) => {")
    old_cond = 'if (name !== "application" && name !== "edit" && !(name === "terminal" && process.platform === "linux") || typeof x !== "number"'
    new_cond = 'if (!["application", "edit", "terminal", "screenshot", "plugins", "media", "skills", "other"].includes(name) || typeof x !== "number"'
    src = replace_once(src, old_cond, new_cond)
    pat = re.compile(r'if \(name === "application"\) items = applicationItems\(\);\s*else if \(name === "terminal"\) items = \[')
    repl = 'if (name === "screenshot" || name === "plugins" || name === "media" || name === "skills" || name === "other") { items = await dshBuildTopMenu(name, window); }\n                else if (name === "application") items = applicationItems();\n                else if (name === "terminal") items = ['
    src, n = pat.subn(lambda m: repl, src, count=1)
    if n != 1:
        raise SystemExit(f"main items anchor count {n}")
    if not src.endswith("\n"):
        src += "\n"
    return src + "\n" + extra + "\n"
def patch_preload(src):
    if 'createButton("screenshot", 2)' in src:
        raise SystemExit("preload already patched")
    src = replace_once(src,
        'const buttons = [createButton("application", 0), createButton("edit", 1)];',
        'const buttons = [createButton("application", 0), createButton("edit", 1), createButton("screenshot", 2), createButton("plugins", 3), createButton("media", 4), createButton("skills", 5), createButton("other", 6)];')
    src = replace_once(src,
        'const next = buttons[index === 0 ? 1 : 0];',
        'const next = buttons[(index + (event.key === "ArrowLeft" ? buttons.length - 1 : 1)) % buttons.length];')
    anchor = 'buttons[1].textContent = messages.edit;'
    lines = [
        anchor,
        '                const extraLabels = document.documentElement.lang.toLowerCase().startsWith("en") ? ["Screenshot", "Plugins", "Media", "Skills", "Others"] : ["截图", "插件", "影像", "技能", "其他"];',
        '                for (let extraIndex = 0; extraIndex < extraLabels.length; extraIndex++) {',
        '                        buttons[extraIndex + 2].textContent = extraLabels[extraIndex];',
        '                        buttons[extraIndex + 2].setAttribute("aria-label", extraLabels[extraIndex]);',
        '                }',
    ]
    src = replace_once(src, anchor, chr(10).join(lines))
    return src
def patch_sidebar(src):
    if "wtg9ga_panelFold" in src:
        raise SystemExit("sidebar already patched")
    src = replace_once(src,
        '"aria-label":label,"aria-describedby":trailing,"aria-current":active?`page`:void 0',
        '"aria-label":label,"data-dsh-panel-id":id,"aria-describedby":trailing,"aria-current":active?`page`:void 0')
    state_anchor = 'const hasEntryActions=useEntryActions(registered=>registered);'
    state_extra = state_anchor + chr(10) + 'const [panelsFolded,setPanelsFolded]=(0,react.useState)(()=>{try{return window.localStorage.getItem("dsh.sidebar.panelsFoldedV2")==="1"}catch{return false}});' + chr(10) + '(0,react.useEffect)(()=>{try{window.localStorage.setItem("dsh.sidebar.panelsFoldedV2",panelsFolded?"1":"0")}catch{}},[panelsFolded]);'
    src = replace_once(src, state_anchor, state_extra)
    pat = re.compile(r'\(0,react_jsx_runtime\.jsxs\)\(`nav`,.*?renderSlot\}\)\]\}\)', re.S)
    m = pat.search(src)
    if m is None or "PanelMoreMenu" not in m.group(0):
        raise SystemExit("sidebar nav anchor not found")
    return src[:m.start()] + "__NEW_NAV__" + src[m.end():]
NEW_NAV = '''(0,react_jsx_runtime.jsxs)(`nav`,{className:SidebarRoot_module_css_default.panelList,"aria-label":t(`panels.label`),"data-panel-fold":panelsFolded?`closed`:`open`,children:[(0,react_jsx_runtime.jsx)(`button`,{type:`button`,className:`wtg9ga_panelFold`,"data-dsh-panel-fold":`true`,"aria-expanded":!panelsFolded,"aria-label":panelsFolded?`展开功能`:`隐藏功能`,title:panelsFolded?`展开功能`:`隐藏功能`,onClick:()=>{setPanelsFolded(value=>!value)},children:[(0,react_jsx_runtime.jsx)(`span`,{className:`wtg9ga_panelFoldLabel`,children:panelsFolded?`展开功能`:`隐藏功能`}),(0,react_jsx_runtime.jsx)(`span`,{className:`wtg9ga_panelFoldChevron`,children:panelsFolded?`▸`:`▾`})]}),panels.map(({id,label})=>(0,react_jsx_runtime.jsx)(PanelRow,{id,label,wide,unpinLabel:t(`panels.unpin`,{name:label}),unpinTooltip:t(`panels.unpinTooltip`),canUnpin:false,setPinned,usePanelInfo,selectPanel,trackEntryClick,renderFactorySlot},id))]})'''
FOLD_CSS = ".wtg9ga_panelFold{box-sizing:border-box;min-height:26px;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;text-align:left;cursor:pointer;background:0 0;border:none;align-items:center;gap:6px;margin:0 2px 4px;padding:3px 8px;line-height:20px;display:flex;border-radius:var(--dsw-radius-md)}.wtg9ga_panelFold:hover{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-interactive-bg-hover)}.wtg9ga_panelFoldLabel{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600;letter-spacing:.02em}.wtg9ga_panelFoldChevron{flex:none;display:inline-flex;align-items:center}.wtg9ga_panelList[data-panel-fold=closed] > :not(.wtg9ga_panelFold){display:none!important}"
def patch_sidebar_css(src):
    src = replace_once(src, "__NEW_NAV__", NEW_NAV)
    tail = "animation:none}}`}}})});"
    src = replace_once(src, tail, "animation:none}}" + FOLD_CSS + "`}}})});")
    return src
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--restore", action="store_true")
    args = ap.parse_args()
    backups = sorted(WORK.glob("app.asar.bak-*"))
    if args.restore:
        if not backups:
            raise SystemExit("no backup found")
        shutil.copy2(backups[-1], ASAR)
        print("restored", backups[-1])
        return
    fh, header, data_start, json_len = read_asar(ASAR)
    filesize = ASAR.stat().st_size
    originals = {rel: read_entry(fh, header, data_start, rel) for rel in TARGETS}
    extra = EXTRA.read_text(encoding="utf-8")
    patched = {
        T_MAIN: patch_main(originals[T_MAIN].decode("utf-8"), extra).encode("utf-8"),
        T_PRELOAD: patch_preload(originals[T_PRELOAD].decode("utf-8")).encode("utf-8"),
        T_SIDEBAR: patch_sidebar_css(patch_sidebar(originals[T_SIDEBAR].decode("utf-8"))).encode("utf-8"),
    }
    outdir = WORK / "preview"
    outdir.mkdir(exist_ok=True)
    names = {T_MAIN: "main.mjs", T_PRELOAD: "preload-app.cjs", T_SIDEBAR: "sidebar-client.cjs"}
    for rel, data in patched.items():
        p = outdir / names[rel]
        p.write_bytes(data)
        print(f"{names[rel]}: {len(originals[rel])} -> {len(data)} bytes")
    for rel in TARGETS:
        p = outdir / names[rel]
        r = subprocess.run([str(NODE), "--check", str(p)], capture_output=True, text=True)
        print("node --check", names[rel], "ok" if r.returncode == 0 else r.stderr)
        if r.returncode != 0:
            raise SystemExit("syntax check failed")
    new_header = json.loads(json.dumps(header))
    offset = filesize - data_start
    for rel in TARGETS:
        meta = entry_of(new_header, rel)
        data = patched[rel]
        meta["offset"] = str(offset)
        meta["size"] = len(data)
        meta.pop("integrity", None)
        offset += len(data)
    raw = None
    for ensure in (True, False):
        cand = json.dumps(new_header, separators=(",", ":"), ensure_ascii=ensure).encode("utf-8")
        if len(cand) <= json_len:
            raw = cand + b" " * (json_len - len(cand))
            break
    if raw is None:
        raise SystemExit("new header is larger than original json_len; cannot patch in place")
    print("header bytes", len(raw), "padding", json_len - len(raw.rstrip(b" ")))
    if not args.apply:
        print("dry run only; pass --apply to write", ASAR)
        return
    backup = WORK / ("app.asar.bak-" + time.strftime("%Y%m%d-%H%M%S"))
    shutil.copy2(ASAR, backup)
    print("backup:", backup)
    with open(ASAR, "r+b") as out:
        out.seek(16)
        out.write(raw)
        out.seek(0, 2)
        for rel in TARGETS:
            out.write(patched[rel])
    fh2, header2, data_start2, _ = read_asar(ASAR)
    for rel in TARGETS:
        got = read_entry(fh2, header2, data_start2, rel)
        if got != patched[rel]:
            raise SystemExit("verify failed: " + rel)
    print("verified: all patched entries read back identical")

if __name__ == "__main__":
    main()
