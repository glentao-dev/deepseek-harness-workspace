#!/usr/bin/env python3
"""End-to-end validation for all configured PolyServe models on the live server."""
import json, sys, time, urllib.request, urllib.error
from pathlib import Path
sys.stdout.reconfigure(encoding='utf-8', errors='replace')

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8090"
OUT = Path(sys.argv[2] if len(sys.argv) > 2 else r"E:\PolyServe\benchmarks\final-validation.json")

def call(path, obj=None, timeout=900):
    data = None if obj is None else json.dumps(obj, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(BASE + path, data=data, headers={"Content-Type": "application/json"},
                                 method="POST" if obj is not None else "GET")
    t0 = time.time()
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            raw = r.read().decode("utf-8", "replace"); return r.status, json.loads(raw), time.time() - t0
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", "replace")
        try: body = json.loads(raw)
        except Exception: body = {"raw": raw[:500]}
        return e.code, body, time.time() - t0

PIC = {
    "qwen4-35b-a3b-compact": {"messages": [{"role": "user", "content": "只回答数字：17加25等于多少？"}], "max_tokens": 160, "reasoning_effort": "none"},
    "inkling-2-mini-sq-10": {"messages": [{"role": "user", "content": "只回答数字：17加25等于多少？"}], "max_tokens": 160, "reasoning_effort": "none"},
    "zhenyi-mingli-27b": {"messages": [{"role": "user", "content": "乾造，四柱为甲子 甲戌 戊寅 庚申。请用一句话说明日主特点。"}], "max_tokens": 300, "temperature": 0.2},
    "daoti-v53": {"messages": [{"role": "user", "content": "乾卦，事业如何？"}], "max_tokens": 64},
}
st, models, dt = call("/v1/models", timeout=30)
ids = [m["id"] for m in models.get("data", [])]
print("models:", ids, flush=True)
results = []
for mid in ids:
    call("/admin/unload", {"force": True}, timeout=60)
    t0 = time.time(); st, load, load_s = call("/admin/load", {"model": mid}, timeout=900)
    body = dict(PIC.get(mid, {"messages": [{"role": "user", "content": "只回答数字：17加25等于多少？"}], "max_tokens": 160}))
    body["model"] = mid
    st2, res, wall = call("/v1/chat/completions", body, timeout=900)
    reply = ""
    if isinstance(res, dict) and res.get("choices"):
        reply = res["choices"][0].get("message", {}).get("content") or ""
    row = {"model": mid, "load_http": st, "load_s": round(load_s, 2), "loaded": bool(isinstance(load, dict) and load.get("ok")),
           "chat_http": st2, "chat_s": round(wall, 2), "reply_head": reply[:260], "usage": res.get("usage") if isinstance(res, dict) else None,
           "timings": res.get("timings") if isinstance(res, dict) else None,
           "error": (res.get("error") if isinstance(res, dict) else None) if st2 != 200 else None}
    results.append(row); print(json.dumps(row, ensure_ascii=False), flush=True)
call("/admin/unload", {"force": True}, timeout=60)
OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_text(json.dumps({"base": BASE, "time": time.strftime("%Y-%m-%d %H:%M:%S"), "results": results}, ensure_ascii=False, indent=2), encoding="utf-8")
print("saved", OUT)