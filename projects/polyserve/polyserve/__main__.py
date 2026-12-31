"""PolyServe CLI: serve | start | stop | status | models | doctor | chat | bench | unload | daoti."""
from __future__ import annotations
import argparse, http.client, json, os, subprocess, sys, time, urllib.request, urllib.error
from pathlib import Path

from . import __version__
from .config import load_config, rel, ROOT
from .hardware import memory, gpus, size_gib
from .backends import make_backend, kill_tree, tail

def _url(cfg, path):
    return 'http://%s:%s%s' % (cfg['server']['host'], cfg['server']['port'], path)

def _get(url, timeout=5):
    with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'PolyServe-cli'}), timeout=timeout) as r:
        return json.loads(r.read().decode('utf-8', 'replace'))

def _post(url, obj, timeout=600):
    data = json.dumps(obj, ensure_ascii=False).encode('utf-8')
    req = urllib.request.Request(url, data=data, headers={'Content-Type': 'application/json'}, method='POST')
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, json.loads(r.read().decode('utf-8', 'replace'))
    except urllib.error.HTTPError as e:
        raw = e.read().decode('utf-8', 'replace')
        try: return e.code, json.loads(raw)
        except Exception: return e.code, {'error': {'message': raw}}

def _server_ok(cfg, timeout=3):
    try:
        _get(_url(cfg, '/healthz'), timeout=timeout); return True
    except Exception: return False

def _wait_server(cfg, timeout=25):
    t0 = time.time()
    while time.time() - t0 < timeout:
        if _server_ok(cfg, 1.5): return True
        time.sleep(0.4)
    return False

def cmd_serve(a):
    from .server import run_server
    cfg = load_config(a.config)
    if a.host: cfg['server']['host'] = a.host
    if a.port: cfg['server']['port'] = a.port
    run_server(cfg)

def cmd_start(a):
    cfg = load_config(a.config)
    if _server_ok(cfg):
        print('[polyserve] already running at', _url(cfg, '')); return 0
    log_dir = Path(cfg['server']['log_dir']); log_dir.mkdir(parents=True, exist_ok=True)
    out = open(log_dir / 'server.out', 'ab', buffering=0)
    env = dict(os.environ); env['PYTHONPATH'] = str(ROOT) + os.pathsep + env.get('PYTHONPATH', '')
    cmd = [sys.executable, '-m', 'polyserve', 'serve'] + (['--config', a.config] if a.config else []) + (['--port', str(a.port)] if a.port else [])
    flags = getattr(subprocess, 'CREATE_NO_WINDOW', 0) | getattr(subprocess, 'CREATE_NEW_PROCESS_GROUP', 0)
    p = subprocess.Popen(cmd, cwd=str(ROOT), env=env, stdout=out, stderr=subprocess.STDOUT, creationflags=flags, close_fds=True)
    (log_dir / 'polyserve.pid').write_text(str(p.pid), encoding='utf-8')
    if _wait_server(cfg):
        print('[polyserve] started pid=%d -> %s' % (p.pid, _url(cfg, '/v1/models'))); return 0
    print('[polyserve] server did not answer; see', log_dir / 'server.out'); return 1

def cmd_stop(a):
    cfg = load_config(a.config)
    try: _post(_url(cfg, '/admin/unload'), {}, timeout=20)
    except Exception: pass
    pidf = Path(cfg['server']['log_dir']) / 'polyserve.pid'
    if pidf.exists():
        try:
            pid = int(pidf.read_text().strip()); kill_tree(pid); pidf.unlink()
            print('[polyserve] stopped pid', pid); return 0
        except Exception as e:
            print('[polyserve] stop failed:', e); return 1
    print('[polyserve] no pid file'); return 1

def cmd_status(a):
    cfg = load_config(a.config)
    try:
        s = _get(_url(cfg, '/healthz'))
        print(json.dumps(s, ensure_ascii=False, indent=2)); return 0
    except Exception as e:
        print('[polyserve] not running:', e); return 1

def cmd_models(a):
    cfg = load_config(a.config)
    print('%-28s %-16s %-10s %-12s %s' % ('MODEL', 'BACKEND', 'CTX', 'STATE', 'DESCRIPTION'))
    cur = None; states = {}
    try:
        st = _get(_url(cfg, '/admin/status')); cur = st['manager'].get('current'); states = st['manager'].get('models', {})
    except Exception: pass
    for mid, m in cfg['models'].items():
        b = make_backend(mid, m, cfg['server'])
        state = 'loaded' if cur == mid else ('ready' if b.kind == 'daoti-symbolic' and b.probe() else ('available' if b.probe() and b.kind != 'daoti-symbolic' else 'cold'))
        print('%-28s %-16s %-10s %-12s %s' % (mid, b.kind, m['context_length'], state, m.get('description', '')[:60]))
    return 0

def cmd_doctor(a):
    cfg = load_config(a.config); ok = True
    print('PolyServe', __version__, '|', ROOT); print('config:', cfg['_config_path'])
    print('memory:', memory())
    ls = rel('runtime/llama.cpp/llama-server.exe')
    print('llama-server:', ls.exists(), '|', ls)
    for gpu in gpus(ls): print('  gpu:', gpu)
    for mid, m in cfg['models'].items():
        b = make_backend(mid, m, cfg['server'])
        detail = ''
        if b.kind == 'llama.cpp':
            good = rel(m['model']).exists() and rel(m.get('exe', 'runtime/llama.cpp/llama-server.exe')).exists()
            detail = 'model %.2f GiB' % size_gib(rel(m['model']))
        elif b.kind == 'strata-engine':
            good = rel(m['exe']).exists() and all(rel(a).exists() for a in m.get('args', []) if a.startswith('${ROOT}') or str(a).startswith('E:'))
            detail = 'engine exe=%s' % rel(m['exe']).exists()
        elif b.kind == 'daoti-symbolic':
            good = b.probe(); detail = 'venv/weights'
        else:
            good = b.probe()
            detail = ''
        print(('OK   ' if good else 'MISS ') + '%-28s %-16s %s' % (mid, b.kind, detail))
        ok = ok and good
    return 0 if ok else 1

def cmd_chat(a):
    cfg = load_config(a.config)
    body = {'model': a.model or next(iter(cfg['models'])), 'messages': [{'role': 'user', 'content': a.prompt}],
            'max_tokens': a.max_tokens, 'temperature': a.temperature, 'stream': bool(a.stream)}
    if a.stream:
        conn = http.client.HTTPConnection(cfg['server']['host'], int(cfg['server']['port']), timeout=cfg['server']['request_timeout_s'])
        conn.request('POST', '/v1/chat/completions', json.dumps(body, ensure_ascii=False).encode('utf-8'), {'Content-Type': 'application/json'})
        r = conn.getresponse()
        if r.status != 200:
            print(r.status, r.read().decode('utf-8', 'replace')); return 1
        buf = b''; out = []
        while True:
            ch = r.read1(2048) if hasattr(r, 'read1') else r.read(2048)
            if not ch: break
            buf += ch
            while b'\n' in buf:
                line, buf = buf.split(b'\n', 1); line = line.strip()
                if not line.startswith(b'data:'): continue
                data = line[5:].strip()
                if data == b'[DONE]': continue
                try: obj = json.loads(data.decode('utf-8', 'replace'))
                except Exception: continue
                delta = obj['choices'][0].get('delta', {}).get('content')
                if delta: out.append(delta); sys.stdout.write(delta); sys.stdout.flush()
        print(); return 0
    st, res = _post(_url(cfg, '/v1/chat/completions'), body)
    if st != 200:
        print('HTTP', st, json.dumps(res, ensure_ascii=False)[:1500]); return 1
    print(res['choices'][0]['message']['content']); return 0

def _stream_call(cfg, body, timeout=1800):
    t0 = time.time(); first = None; text = []
    conn = http.client.HTTPConnection(cfg['server']['host'], int(cfg['server']['port']), timeout=timeout)
    conn.request('POST', '/v1/chat/completions', json.dumps(body, ensure_ascii=False).encode('utf-8'), {'Content-Type': 'application/json'})
    r = conn.getresponse()
    if r.status != 200:
        raw = r.read().decode('utf-8', 'replace'); conn.close(); raise RuntimeError('HTTP %d: %s' % (r.status, raw[:1000]))
    buf = b''; usage = None
    while True:
        ch = r.read1(4096) if hasattr(r, 'read1') else r.read(4096)
        if not ch: break
        buf += ch
        while b'\n' in buf:
            line, buf = buf.split(b'\n', 1); line = line.strip()
            if not line.startswith(b'data:'): continue
            data = line[5:].strip()
            if data == b'[DONE]': continue
            try: obj = json.loads(data.decode('utf-8', 'replace'))
            except Exception: continue
            c = obj.get('choices') or []
            if c:
                d = c[0].get('delta', {}).get('content')
                if d:
                    if first is None: first = time.time() - t0
                    text.append(d)
            if obj.get('usage'): usage = obj['usage']
    conn.close()
    return ''.join(text), first, time.time() - t0, usage

def cmd_bench(a):
    cfg = load_config(a.config)
    mid = a.model or next(iter(cfg['models']))
    prompt = a.prompt or '请用中文详细说明本地大模型加载器需要哪些稳定性保障措施，分点作答。'
    results = []
    for i in range(a.rounds):
        body = {'model': mid, 'messages': [{'role': 'user', 'content': prompt}], 'max_tokens': a.max_tokens, 'temperature': a.temperature, 'stream': True, 'stream_options': {'include_usage': True}}
        t0 = time.time()
        try:
            text, ttft, wall, usage = _stream_call(cfg, body, timeout=cfg['server']['request_timeout_s'])
        except Exception as e:
            print('[bench] error:', e); return 1
        ct = (usage or {}).get('completion_tokens') or max(1, len(text) // 2)
        decode = max(0.001, wall - (ttft or 0))
        row = {'round': i + 1, 'model': mid, 'wall_s': round(wall, 3), 'ttft_s': round(ttft, 3) if ttft is not None else None,
               'completion_tokens': ct, 'decode_tok_s': round(ct / decode, 2) if ttft is not None else None,
               'chars': len(text), 'usage': usage}
        results.append(row); print(json.dumps(row, ensure_ascii=False), flush=True)
    outdir = ROOT / 'benchmarks'; outdir.mkdir(exist_ok=True)
    stamp = time.strftime('%Y%m%d-%H%M%S')
    path = outdir / ('bench-%s-%s.json' % (mid.replace('/', '_'), stamp))
    path.write_text(json.dumps({'model': mid, 'config': cfg['models'][mid], 'prompt_chars': len(prompt), 'results': results}, ensure_ascii=False, indent=2), encoding='utf-8')
    print('[bench] saved', path); return 0

def cmd_unload(a):
    cfg = load_config(a.config); st, res = _post(_url(cfg, '/admin/unload'), {'model': a.model})
    print(json.dumps(res, ensure_ascii=False, indent=2)); return 0 if st == 200 else 1

def cmd_load(a):
    cfg = load_config(a.config); st, res = _post(_url(cfg, '/admin/load'), {'model': a.model}, timeout=cfg['server']['start_timeout_s'] + 30)
    print(json.dumps(res, ensure_ascii=False, indent=2)); return 0 if st == 200 else 1

def cmd_daoti(a):
    cfg = load_config(a.config); m = cfg['models'].get('daoti-v53') or next((v for v in cfg['models'].values() if v.get('backend') == 'daoti'), None)
    if not m: print('no daoti model configured'); return 1
    py = str(rel(m.get('python', 'models/daoti/.venv-daoti/Scripts/python.exe'))); repo = rel(m.get('repo', 'models/daoti'))
    cmd = [py, str(rel(a.script)) if a.script else str(repo / ('app/app.py' if a.app else 'scripts/demo_real_text.py'))]
    env = dict(os.environ); env['PYTHONIOENCODING'] = 'utf-8'
    return subprocess.call(cmd, cwd=str(repo), env=env)

def main(argv=None):
    ap = argparse.ArgumentParser(prog='polyserve', description='PolyServe - one loader for many local models')
    ap.add_argument('--version', action='version', version='PolyServe ' + __version__)
    ap.add_argument('--config', default=None)
    sub = ap.add_subparsers(dest='cmd', required=True)
    p = sub.add_parser('serve'); p.add_argument('--config', default=None); p.add_argument('--host'); p.add_argument('--port', type=int); p.set_defaults(fn=cmd_serve)
    p = sub.add_parser('start'); p.add_argument('--config', default=None); p.add_argument('--port', type=int); p.set_defaults(fn=cmd_start)
    p = sub.add_parser('stop'); p.add_argument('--config', default=None); p.set_defaults(fn=cmd_stop)
    p = sub.add_parser('status'); p.add_argument('--config', default=None); p.set_defaults(fn=cmd_status)
    p = sub.add_parser('models'); p.add_argument('--config', default=None); p.set_defaults(fn=cmd_models)
    p = sub.add_parser('doctor'); p.add_argument('--config', default=None); p.set_defaults(fn=cmd_doctor)
    p = sub.add_parser('chat'); p.add_argument('--config', default=None); p.add_argument('prompt'); p.add_argument('--model'); p.add_argument('--max-tokens', type=int, default=512); p.add_argument('--temperature', type=float, default=0.6); p.add_argument('--stream', action='store_true'); p.add_argument('--save'); p.set_defaults(fn=cmd_chat)
    p = sub.add_parser('bench'); p.add_argument('--config', default=None); p.add_argument('--model'); p.add_argument('--rounds', type=int, default=2); p.add_argument('--max-tokens', type=int, default=128); p.add_argument('--temperature', type=float, default=0.2); p.add_argument('--prompt'); p.set_defaults(fn=cmd_bench)
    p = sub.add_parser('unload'); p.add_argument('--config', default=None); p.add_argument('model', nargs='?'); p.set_defaults(fn=cmd_unload)
    p = sub.add_parser('load'); p.add_argument('--config', default=None); p.add_argument('model'); p.set_defaults(fn=cmd_load)
    p = sub.add_parser('daoti'); p.add_argument('--config', default=None); p.add_argument('--app', action='store_true'); p.add_argument('--script'); p.set_defaults(fn=cmd_daoti)
    a = ap.parse_args(argv)
    sys.exit(a.fn(a))

if __name__ == '__main__':
    main()
