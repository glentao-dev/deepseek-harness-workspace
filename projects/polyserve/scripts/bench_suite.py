#!/usr/bin/env python3
"""Standardized short/long-context benchmark for PolyServe (OpenAI compatible, streaming)."""
import argparse, http.client, json, statistics, time, urllib.parse
from pathlib import Path

FILLER = "甲子年丙寅月庚午日，命主问事业与财运，命理推演需要综合四柱、十神、旺衰与大运流年，条理清楚地给出依据。"
QUESTION = "以上材料读完后，只回答数字：17加25等于多少？"

def build_messages(target_chars, turns=1):
    if turns <= 1:
        return [{"role": "user", "content": FILLER * max(1, target_chars // len(FILLER)) + "\n" + QUESTION}]
    chunk = target_chars // turns
    text = FILLER * max(1, chunk // len(FILLER))
    msgs = []
    for i in range(turns - 1):
        msgs.append({"role": "user", "content": f"第{i+1}轮背景材料：\n" + text})
        msgs.append({"role": "assistant", "content": "已记录。"})
    msgs.append({"role": "user", "content": "综合以上全部材料，只回答数字：17加25等于多少？"})
    return msgs

def stream_call(host, port, model, messages, max_tokens, timeout, extra=None):
    body = {"model": model, "messages": messages, "max_tokens": max_tokens, "temperature": 0.0, "stream": True,
            "stream_options": {"include_usage": True}}
    if extra: body.update(extra)
    raw = json.dumps(body, ensure_ascii=False).encode("utf-8")
    t0 = time.time(); first = None; text = []; reasoning = []; usage = None; timings = None
    conn = http.client.HTTPConnection(host, port, timeout=timeout)
    conn.request("POST", "/v1/chat/completions", raw, {"Content-Type": "application/json"})
    r = conn.getresponse()
    if r.status != 200:
        err = r.read().decode("utf-8", "replace"); conn.close()
        return {"error": "HTTP %d: %s" % (r.status, err[:800]), "wall_s": round(time.time() - t0, 2)}
    buf = b""
    while True:
        ch = r.read1(8192) if hasattr(r, "read1") else r.read(8192)
        if not ch: break
        buf += ch
        while b"\n" in buf:
            line, buf = buf.split(b"\n", 1); line = line.strip()
            if not line.startswith(b"data:"): continue
            data = line[5:].strip()
            if data == b"[DONE]": continue
            try: obj = json.loads(data.decode("utf-8", "replace"))
            except Exception: continue
            if obj.get("usage"): usage = obj["usage"]
            if obj.get("timings"): timings = obj["timings"]
            for c in obj.get("choices") or []:
                d = c.get("delta") or {}
                if d.get("content"): text.append(d["content"])
                if d.get("reasoning_content"): reasoning.append(d["reasoning_content"])
                if first is None and (d.get("content") or d.get("reasoning_content")):
                    first = time.time() - t0
    conn.close(); wall = time.time() - t0
    ct = (usage or {}).get("completion_tokens")
    pt = (usage or {}).get("prompt_tokens")
    decode_window = max(0.001, wall - (first or 0))
    return {"wall_s": round(wall, 3), "ttft_s": round(first, 3) if first is not None else None,
            "prompt_tokens": pt, "completion_tokens": ct,
            "decode_tok_s": round(ct / decode_window, 2) if ct and first is not None else None,
            "prefill_tok_s_est": round(pt / first, 1) if pt and first else None,
            "reply": ("".join(text))[-120:], "reasoning_chars": len("".join(reasoning)), "usage": usage, "timings": timings}

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base-url", default="http://127.0.0.1:8090")
    ap.add_argument("--model", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--scenarios", default="short,long8k,long32k,multi8k")
    ap.add_argument("--max-tokens", type=int, default=64)
    ap.add_argument("--timeout", type=float, default=1800)
    ap.add_argument("--extra", default="{}")
    ap.add_argument("--label", default="baseline")
    a = ap.parse_args()
    u = urllib.parse.urlparse(a.base_url); host = u.hostname; port = u.port or 80
    extra = json.loads(a.extra)
    defs = {"short": (80, 1), "long4k": (2600, 1), "long8k": (5200, 1), "long16k": (10500, 1),
            "long32k": (21000, 1), "long64k": (42000, 1), "multi8k": (5200, 6), "multi16k": (10500, 8)}
    results = []
    for name in [s for s in a.scenarios.split(",") if s]:
        chars, turns = defs[name]
        msgs = build_messages(chars, turns)
        print(f"[bench] {a.model} / {name}: chars={sum(len(m['content']) for m in msgs)} messages={len(msgs)}", flush=True)
        row = stream_call(host, port, a.model, msgs, a.max_tokens, a.timeout, extra)
        row.update({"scenario": name, "chars": sum(len(m["content"]) for m in msgs), "messages": len(msgs), "label": a.label, "extra": extra})
        results.append(row)
        print(json.dumps({k: row.get(k) for k in ("scenario", "wall_s", "ttft_s", "prompt_tokens", "completion_tokens", "decode_tok_s", "prefill_tok_s_est", "reply", "error")}, ensure_ascii=False), flush=True)
    out = {"model": a.model, "label": a.label, "base_url": a.base_url, "time": time.strftime("%Y-%m-%d %H:%M:%S"), "results": results}
    Path(a.out).parent.mkdir(parents=True, exist_ok=True)
    Path(a.out).write_text(json.dumps(out, ensure_ascii=False, indent=2), encoding="utf-8")
    print("[bench] saved", a.out)

if __name__ == "__main__":
    main()
