#!/usr/bin/env python3
from __future__ import annotations
import argparse, json, shutil, subprocess, sys, time
from pathlib import Path
WORK = Path(__file__).resolve().parent
sys.path.insert(0, str(WORK))
from patch_dsh_ui import read_asar, entry_of, read_entry, replace_once, ASAR, NODE
TARGET = "dsh/node_modules/@deepseek-ai/dsh-compaction-basic/lib/index.js"
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    args = ap.parse_args()
    fh, header, data_start, json_len = read_asar(ASAR)
    filesize = ASAR.stat().st_size
    orig = read_entry(fh, header, data_start, TARGET).decode("utf-8")
    if "DEFAULT_THRESHOLD_RATIO = .85;" in orig:
        print("already patched")
        return
    patched = replace_once(orig, "const DEFAULT_THRESHOLD_RATIO = .9;", "const DEFAULT_THRESHOLD_RATIO = .85;")
    patched = replace_once(patched, "const DEFAULT_HEADROOM_TOKENS = 32768;", "const DEFAULT_HEADROOM_TOKENS = 0;")
    out = WORK / "preview" / "compaction-basic.mjs"
    out.parent.mkdir(exist_ok=True)
    out.write_text(patched, encoding="utf-8")
    r = subprocess.run([str(NODE), "--check", str(out)], capture_output=True, text=True)
    print("node --check", "ok" if r.returncode == 0 else r.stderr)
    if r.returncode != 0:
        raise SystemExit("syntax check failed")
    new_header = json.loads(json.dumps(header))
    meta = entry_of(new_header, TARGET)
    data = patched.encode("utf-8")
    meta["offset"] = str(filesize - data_start)
    meta["size"] = len(data)
    meta.pop("integrity", None)
    raw = None
    for ensure in (True, False):
        cand = json.dumps(new_header, separators=(",", ":"), ensure_ascii=ensure).encode("utf-8")
        if len(cand) <= json_len:
            raw = cand + b" " * (json_len - len(cand))
            break
    if raw is None:
        raise SystemExit("header too large")
    print("compaction-basic:", len(orig.encode()), "->", len(data), "bytes; header pad", json_len - len(raw.rstrip(b" ")))
    if not args.apply:
        print("dry run only")
        return
    backup = WORK / ("app.asar.bak-compaction-" + time.strftime("%Y%m%d-%H%M%S"))
    shutil.copy2(ASAR, backup)
    print("backup:", backup)
    with open(ASAR, "r+b") as out_fh:
        out_fh.seek(16)
        out_fh.write(raw)
        out_fh.seek(0, 2)
        out_fh.write(data)
    fh2, h2, ds2, _ = read_asar(ASAR)
    got = read_entry(fh2, h2, ds2, TARGET)
    if got != data:
        raise SystemExit("verify failed")
    print("verified")
if __name__ == "__main__":
    main()
