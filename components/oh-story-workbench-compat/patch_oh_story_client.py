#!/usr/bin/env python3
"""Re-apply the @oh-story/dsh workbench render fix after a plugin update.

Symptom : the 创作工作台 panel renders the error boundary "创作工作台 渲染遇到问题"
          with "Cannot read properties of undefined (reading filter)".
Cause   : the client bundle reads snapshot.pendingSubmissions, which DSH
          0.4.1-alpha.1 moved to snapshot.inbox (queue / admitting / steering).
Fix     : rebuild the pending-requestId set from inbox rows, falling back to
          the legacy pendingSubmissions array when a host still provides it.
Usage   : python patch_oh_story_client.py            (dry run, reports files)
          python patch_oh_story_client.py --apply    (patch + node --check)
          python patch_oh_story_client.py --apply --path <client.js>
"""
import argparse
import shutil
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
OLD = (HERE / "anchors" / "old.txt").read_text(encoding="utf-8")
NEW = (HERE / "anchors" / "new.txt").read_text(encoding="utf-8")


def read_text(path):
    with path.open("r", encoding="utf-8", newline="") as handle:
        return handle.read()


def write_text(path, text):
    with path.open("w", encoding="utf-8", newline="") as handle:
        handle.write(text)


def find_targets():
    home = Path.home()
    roots = [home / ".dsh" / "profiles", home / ".dsh" / "plugins"]
    found = []
    for root in roots:
        if not root.is_dir():
            continue
        for path in root.glob("**/node_modules/@oh-story/dsh/lib/client.js"):
            if path.is_file() and path not in found:
                found.append(path)
    return sorted(found)


def node_check(path):
    node = shutil.which("node")
    if not node:
        return "node not found (skipped syntax check)"
    done = subprocess.run([node, "--check", str(path)], capture_output=True, text=True)
    if done.returncode == 0:
        return "node --check OK"
    return "node --check FAILED: " + (done.stderr.strip() or done.stdout.strip())


def patch(path, apply):
    text = read_text(path)
    if OLD not in text:
        if NEW in text:
            print("[already] " + str(path))
            return True
        print("[no-anchor] " + str(path) + " (plugin version changed? refresh anchors/)")
        return False
    if not apply:
        print("[patchable] " + str(path))
        return True
    backup = path.with_name(path.name + ".bak-dsh-compat-" + time.strftime("%Y%m%d-%H%M%S"))
    shutil.copy2(str(path), str(backup))
    write_text(path, text.replace(OLD, NEW, 1))
    print("[patched] " + str(path))
    print("          backup: " + str(backup))
    print("          " + node_check(path))
    return True


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--path", default="")
    args = parser.parse_args()
    targets = [Path(args.path)] if args.path else find_targets()
    if not targets:
        print("no @oh-story/dsh client.js found")
        return 1
    ok = True
    for target in targets:
        ok = patch(target, args.apply) and ok
    if not args.apply:
        print("dry run only; add --apply to write")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
