#!/usr/bin/env python3
"""DSH-Bridge: remote WeChat/QQ/webhook -> DeepSeek Harness headless agent -> reply."""
import argparse, json, os, re, secrets, shutil, subprocess, sys, threading, time, urllib.request, urllib.error, urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

BASE = Path(__file__).resolve().parent
CFG_PATH = BASE / 'config.json'
LOG_DIR = BASE / 'logs'
SESS_PATH = BASE / 'sessions.json'
OVERLAY_DIR = BASE / 'overlays'
VERSION = '0.2.0'
DEFAULT_MODELS = {
    'qwen': {'provider': 'polyserve', 'model': 'qwen4-35b-a3b-compact', 'label': 'Qwen4-35B-A3B Compact (256K, default)'},
    'inkling': {'provider': 'polyserve', 'model': 'inkling-2-mini-sq-10', 'label': 'Inkling-2-Mini SQ-10 (131K, accepts images)'},
    'zhenyi': {'provider': 'polyserve', 'model': 'zhenyi-mingli-27b-dsh', 'label': 'ZHENYI 27B (32K)'},
}
AGENT_LOCK = threading.Lock()
WAITING = 0
WAIT_LOCK = threading.Lock()
SESS_LOCK = threading.Lock()

def default_config():
    return {
        'host': '127.0.0.1', 'port': 8787, 'token': secrets.token_urlsafe(24),
        'workspace': str(Path.home() / 'Documents' / 'deepseek-harness' / 'default-workspace'),
        'dsh_profile': 'headless', 'permission_mode': 'workspace-write', 'approval_policy': 'never',
        'polyserve_api_key': 'local', 'timeout_s': 900, 'max_message_chars': 8000,
        'models': dict(DEFAULT_MODELS), 'default_model': 'qwen',
        'onebot': {'api_base': 'http://127.0.0.1:3000', 'access_token': '', 'group_prefix': '/dsh', 'private_no_prefix': True, 'allow_private': True, 'allow_groups': [], 'allowed_users': []},
        'wechat': {'mode': 'webhook', 'token': secrets.token_urlsafe(24)},
        'log': True,
    }

def load_cfg():
    if not CFG_PATH.exists():
        BASE.mkdir(parents=True, exist_ok=True); LOG_DIR.mkdir(exist_ok=True)
        CFG_PATH.write_text(json.dumps(default_config(), ensure_ascii=False, indent=2), encoding='utf-8')
    cfg = json.loads(CFG_PATH.read_text(encoding='utf-8-sig'))
    cfg.setdefault('token', secrets.token_urlsafe(24))
    if not isinstance(cfg.get('wechat'), dict): cfg['wechat'] = {}
    cfg['wechat'].setdefault('token', cfg['token'])
    if not isinstance(cfg.get('models'), dict) or not cfg['models']:
        cfg['models'] = dict(DEFAULT_MODELS)
    if cfg.get('default_model') not in cfg['models']:
        cfg['default_model'] = 'qwen' if 'qwen' in cfg['models'] else next(iter(cfg['models']))
    return cfg

def log_line(cfg, msg):
    if not cfg.get('log', True): return
    try:
        LOG_DIR.mkdir(exist_ok=True)
        with SESS_LOCK, open(LOG_DIR / 'bridge.log', 'a', encoding='utf-8') as f:
            f.write(time.strftime('%Y-%m-%d %H:%M:%S ') + str(msg)[:2000] + '\n')
    except Exception: pass

def load_sessions():
    try: return json.loads(SESS_PATH.read_text(encoding='utf-8'))
    except Exception: return {}

def get_session(key):
    with SESS_LOCK:
        return (load_sessions().get(key) or {}).get('session_id')

def get_chat(key):
    with SESS_LOCK:
        return dict(load_sessions().get(key) or {})

def get_chat_model(cfg, key):
    alias = get_chat(key).get('model')
    return alias if alias in (cfg.get('models') or {}) else cfg.get('default_model')

def set_session(key, sid, platform='', model=None):
    if not sid: return
    with SESS_LOCK:
        d = load_sessions(); old = dict(d.get(key) or {})
        entry = {'session_id': sid, 'platform': platform or old.get('platform', ''), 'updated': time.time()}
        model = model or old.get('model')
        if model: entry['model'] = model
        d[key] = entry
        SESS_PATH.write_text(json.dumps(d, ensure_ascii=False, indent=1), encoding='utf-8')

def set_chat_model(key, alias, platform=''):
    with SESS_LOCK:
        d = load_sessions(); old = dict(d.get(key) or {})
        d[key] = {'platform': platform or old.get('platform', ''), 'model': alias, 'updated': time.time()}
        SESS_PATH.write_text(json.dumps(d, ensure_ascii=False, indent=1), encoding='utf-8')

def reset_chat(key):
    with SESS_LOCK:
        d = load_sessions(); old = dict(d.get(key) or {})
        if not old: return
        old.pop('session_id', None); old['updated'] = time.time(); d[key] = old
        SESS_PATH.write_text(json.dumps(d, ensure_ascii=False, indent=1), encoding='utf-8')

def model_patch(cfg, alias):
    m = (cfg.get('models') or {}).get(alias)
    if not m: return None
    provider = str(m.get('provider') or 'polyserve'); model = str(m.get('model') or '')
    if not re.match(r'^[A-Za-z0-9_.:/-]+$', provider) or not re.match(r'^[A-Za-z0-9_.:/-]+$', model):
        raise ValueError('invalid model id')
    safe = re.sub(r'[^A-Za-z0-9_-]', '_', alias)
    OVERLAY_DIR.mkdir(parents=True, exist_ok=True)
    p = OVERLAY_DIR / ('model-%s.yml' % safe)
    p.write_text('- id: agent-default-model\n  config:\n    provider: %s\n    model: %s\n' % (provider, model), encoding='utf-8')
    return str(p)

def run_dsh(cfg, text, session_id=None, model_alias=None):
    exe = Path(r'E:\deepseek harness\DeepSeek Harness.exe')
    js = r'E:\deepseek harness\resources\app.asar\dsh\node_modules\@deepseek-ai\dsh-desktop-host\lib\cli.js'
    if exe.exists():
        cmd = [str(exe), '--expose-internals', js]
    else:
        dsh_cmd = shutil.which('dsh') or str(Path.home() / 'AppData' / 'Roaming' / 'npm' / 'dsh.cmd')
        cmd = ['cmd.exe', '/c', dsh_cmd]
    cmd += ['--profile', str(cfg['dsh_profile'])]
    patch = model_patch(cfg, model_alias) if model_alias else None
    if patch: cmd += ['--patch', patch]
    cmd += ['--json', '--approval-policy', str(cfg['approval_policy']),
            '--permission-mode', str(cfg['permission_mode'])]
    if session_id: cmd += ['--session-id', session_id]
    cmd += ['-']
    env = dict(os.environ); env['ELECTRON_RUN_AS_NODE'] = '1'
    env['POLYSERVE_API_KEY'] = str(cfg.get('polyserve_api_key') or 'local')
    env['PYTHONIOENCODING'] = 'utf-8'
    flags = getattr(subprocess, 'CREATE_NO_WINDOW', 0)
    t0 = time.time()
    try:
        p = subprocess.run(cmd, input=text, capture_output=True, text=True, encoding='utf-8', errors='replace',
                           cwd=str(cfg['workspace']), env=env, timeout=int(cfg.get('timeout_s', 900)), creationflags=flags)
    except subprocess.TimeoutExpired:
        return {'ok': False, 'reply': '', 'session_id': session_id, 'elapsed_s': round(time.time()-t0, 2), 'error': 'timeout'}
    sid = session_id; final = None; texts = []; errs = []
    for line in p.stdout.splitlines():
        line = line.strip()
        if not line.startswith('{'): continue
        try: ev = json.loads(line)
        except Exception: continue
        t = ev.get('type')
        if t == 'session' and ev.get('sessionId'): sid = ev['sessionId']
        elif t == 'text' and ev.get('text'): texts.append(str(ev['text']))
        elif t == 'final':
            if ev.get('sessionId'): sid = ev['sessionId']
            final = str(ev.get('text') or '')
        elif t in ('error', 'turn_failed', 'failed') or ev.get('error'):
            errs.append(str(ev)[:300])
    reply = final if final is not None else ''.join(texts).strip()
    ok = (p.returncode == 0 and final is not None)
    err = None
    if not ok:
        err = '; '.join(errs[-2:]) or (p.stderr or '')[-500:] or ('exit %s' % p.returncode)
    return {'ok': ok, 'reply': reply.strip(), 'session_id': sid, 'elapsed_s': round(time.time()-t0, 2), 'error': err}

def run_for_chat(cfg, chat_key, text, platform=''):
    global WAITING
    cmd_res = chat_command(cfg, chat_key, text, platform)
    if cmd_res is not None: return cmd_res
    with WAIT_LOCK: WAITING += 1
    try:
        with AGENT_LOCK:
            state = get_chat(chat_key); sid = state.get('session_id')
            model_alias = get_chat_model(cfg, chat_key)
            res = run_dsh(cfg, text, sid, model_alias)
            if not res.get('ok') and res.get('error') and ('session' in res['error'].lower()) and sid:
                res = run_dsh(cfg, text, None, model_alias)
            if res.get('session_id'): set_session(chat_key, res['session_id'], platform, model_alias)
            res['model'] = model_alias
            log_line(cfg, 'chat=%s ok=%s elapsed=%ss sid=%s err=%s' % (chat_key, res.get('ok'), res.get('elapsed_s'), res.get('session_id'), (res.get('error') or '')[:160]))
            return res
    finally:
        with WAIT_LOCK: WAITING = max(0, WAITING - 1)

def print_file(cfg, file_path, copies=1, dry_run=False):
    script = BASE / 'tools' / 'print-doc.ps1'
    if not script.exists(): return {'ok': False, 'reply': '', 'error': 'print helper missing: %s' % script}
    cmd = ['powershell.exe', '-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
           '-File', str(script), '-Path', file_path, '-Copies', str(copies)]
    if dry_run: cmd.append('-DryRun')
    try:
        p = subprocess.run(cmd, capture_output=True, text=True, encoding='utf-8', errors='replace',
                           timeout=180, creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
        out = (p.stdout or '').strip(); err = (p.stderr or '').strip()
        if p.returncode == 0:
            return {'ok': True, 'reply': out or ('sent to printer: ' + file_path), 'elapsed_s': 0}
        return {'ok': False, 'reply': '', 'error': (err or out or ('print exit %s' % p.returncode))[-500:]}
    except Exception as e:
        return {'ok': False, 'reply': '', 'error': str(e)[:300]}

def chat_command(cfg, key, text, platform=''):
    t = text.strip()
    if not t.startswith('/'): return None
    cmd, _, arg = t.partition(' '); cmd = cmd.lower(); arg = arg.strip()
    models = cfg.get('models') or {}; current = get_chat_model(cfg, key)
    if cmd == '/models':
        lines = ['%s %s - %s' % ('*' if a == current else ' ', a, (m.get('label') or m.get('model'))) for a, m in models.items()]
        return {'ok': True, 'reply': 'Models (current: %s):\n%s\nUse: /model <alias>' % (current, '\n'.join(lines)), 'model': current, 'elapsed_s': 0, 'command': 'models'}
    if cmd == '/model':
        if not arg:
            m = models.get(current) or {}
            return {'ok': True, 'reply': 'Current model: %s (%s). Use /model <alias> to switch; /models lists all.' % (current, m.get('model')), 'model': current, 'elapsed_s': 0, 'command': 'model'}
        found = None
        for a, m in models.items():
            if arg.lower() == a.lower() or arg == m.get('model'): found = a; break
        if not found:
            return {'ok': False, 'reply': 'Unknown model: %s. Use /models to list.' % arg, 'model': current, 'elapsed_s': 0, 'error': 'unknown model', 'command': 'model'}
        set_chat_model(key, found, platform)
        m = models[found]
        return {'ok': True, 'reply': 'Model switched to %s (%s). New session started; send the next message to use it.' % (found, m.get('model')), 'model': found, 'session_id': None, 'elapsed_s': 0, 'command': 'model'}
    if cmd == '/reset':
        reset_chat(key)
        return {'ok': True, 'reply': 'Session reset. Model stays %s.' % current, 'model': current, 'elapsed_s': 0, 'command': 'reset'}
    if cmd == '/status':
        st = get_chat(key)
        return {'ok': True, 'reply': 'model=%s session=%s platform=%s' % (current, st.get('session_id') or '(new)', st.get('platform') or platform), 'model': current, 'session_id': st.get('session_id'), 'elapsed_s': 0, 'command': 'status'}
    if cmd == '/help':
        return {'ok': True, 'reply': '/models  /model <alias>  /status  /reset  /print <local file path> [copies]  /help', 'model': current, 'elapsed_s': 0, 'command': 'help'}
    if cmd == '/print':
        raw = arg; copies = 1; dry_run = False
        if raw.startswith('--dry-run '):
            dry_run = True; raw = raw[len('--dry-run '):].strip()
        m = re.match(r'^(.+?)\s+(\d+)$', raw)
        if m and Path(m.group(1).strip().strip('"')).exists():
            raw = m.group(1).strip(); copies = max(1, min(20, int(m.group(2))))
        fp = raw.strip().strip('"')
        if not fp:
            return {'ok': False, 'reply': 'Usage: /print <local file path> [copies]', 'error': 'missing path', 'elapsed_s': 0, 'command': 'print'}
        res = print_file(cfg, fp, copies, dry_run); res['command'] = 'print'; res.setdefault('model', current)
        log_line(cfg, 'print chat=%s path=%s ok=%s err=%s' % (key, fp, res.get('ok'), (res.get('error') or '')[:160]))
        return res
    return None

def select_model_from_body(cfg, key, body, platform=''):
    name = str((body or {}).get('model') or '').strip()
    if not name: return None
    models = cfg.get('models') or {}
    for a, m in models.items():
        if name.lower() == a.lower() or name == m.get('model'):
            if get_chat_model(cfg, key) != a:
                set_chat_model(key, a, platform)
            return a
    return None

def send_onebot(cfg, mt, uid, gid, text):
    ob = cfg.get('onebot') or {}; base = str(ob.get('api_base') or '').rstrip('/')
    if not base: return
    action = 'send_group_msg' if mt == 'group' else 'send_private_msg'
    tok = ob.get('access_token') or ''
    chunks = [text[i:i+1800] for i in range(0, len(text), 1800)] or ['']
    for ch in chunks:
        payload = {'group_id': int(gid), 'message': ch} if mt == 'group' else {'user_id': int(uid), 'message': ch}
        hdr = {'Content-Type': 'application/json'}
        if tok: hdr['Authorization'] = 'Bearer ' + tok
        req = urllib.request.Request(base + '/' + action, data=json.dumps(payload, ensure_ascii=False).encode('utf-8'), headers=hdr, method='POST')
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                log_line(cfg, 'onebot %s -> HTTP %s' % (action, r.status))
        except Exception as e:
            log_line(cfg, 'onebot %s failed: %s' % (action, str(e)[:200]))

def onebot_text(ev):
    m = ev.get('message')
    if isinstance(m, list):
        parts = []
        for seg in m:
            if isinstance(seg, dict) and seg.get('type') == 'text': parts.append(str((seg.get('data') or {}).get('text') or ''))
        return ''.join(parts)
    return str(ev.get('raw_message') or m or '')

def process_onebot(cfg, ev):
    try:
        if ev.get('post_type') != 'message': return
        mt = ev.get('message_type'); uid = ev.get('user_id'); gid = ev.get('group_id'); self_id = ev.get('self_id')
        if self_id and uid == self_id: return
        text = onebot_text(ev).strip(); ob = cfg.get('onebot') or {}
        allowed = ob.get('allowed_users') or []
        if allowed and int(uid) not in [int(x) for x in allowed]: return
        if mt == 'group':
            ag = ob.get('allow_groups') or []
            if ag and int(gid) not in [int(x) for x in ag]: return
            prefix = str(ob.get('group_prefix') or '')
            if prefix:
                if not text.lower().startswith(prefix.lower()): return
                text = text[len(prefix):].strip()
            key = 'qq:group:%s:%s' % (gid, uid)
        elif mt == 'private':
            if not ob.get('allow_private', True): return
            key = 'qq:private:%s' % uid
        else: return
        if not text: return
        res = run_for_chat(cfg, key, text[:int(cfg.get('max_message_chars', 8000))], 'qq')
        if res.get('reply'): send_onebot(cfg, mt, uid, gid, res['reply'])
    except Exception as e:
        log_line(cfg, 'onebot handler error: %r' % (e,))

def make_handler(cfg):
    class Handler(BaseHTTPRequestHandler):
        protocol_version = 'HTTP/1.1'
        server_version = 'DSH-Bridge/' + VERSION
        def log_message(self, fmt, *args):
            try: sys.stderr.write('[dsh-bridge] ' + (fmt % args) + '\n')
            except Exception: pass
        def _json(self, status, obj):
            data = json.dumps(obj, ensure_ascii=False).encode('utf-8')
            self.send_response(status); self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.send_header('Content-Length', str(len(data))); self.end_headers()
            try: self.wfile.write(data)
            except Exception: pass
        def _check_token(self, body, query, which='main'):
            want = (cfg.get('wechat', {}).get('token') if which == 'wechat' else cfg.get('token'))
            got = self.headers.get('X-Bridge-Token') or (query.get('token', [None])[0] if query else None) or (body.get('token') if isinstance(body, dict) else None)
            if not got and which == 'wechat' and isinstance(body, dict): got = body.get('access_token')
            return bool(got) and secrets.compare_digest(str(got), str(want))
        def _read_json(self):
            n = int(self.headers.get('Content-Length') or 0)
            if n <= 0: return {}
            if n > 256 * 1024: raise ValueError('body too large')
            raw = self.rfile.read(n)
            try: return json.loads(raw.decode('utf-8-sig'))
            except Exception: raise ValueError('invalid json')
        def do_GET(self):
            u = urllib.parse.urlparse(self.path); path = u.path
            if path in ('/', '/health'):
                with WAIT_LOCK: w = WAITING
                return self._json(200, {'ok': True, 'service': 'dsh-bridge', 'version': VERSION, 'busy': AGENT_LOCK.locked(), 'waiting': w,
                                        'platforms': ['generic', 'wechat-webhook', 'onebot-v11'], 'profile': cfg.get('dsh_profile'),
                                        'default_model': cfg.get('default_model'), 'models': list((cfg.get('models') or {}).keys())})
            return self._json(404, {'ok': False, 'error': 'not found'})
        def do_POST(self):
            u = urllib.parse.urlparse(self.path); path = u.path; q = urllib.parse.parse_qs(u.query)
            try: body = self._read_json()
            except Exception as e: return self._json(400, {'ok': False, 'error': str(e)})
            if path == '/webhook/onebot':
                if not self._check_token(body, q): return self._json(401, {'ok': False, 'error': 'unauthorized'})
                threading.Thread(target=process_onebot, args=(cfg, body), daemon=True).start()
                return self._json(200, {'ok': True, 'accepted': True})
            if path == '/webhook/wechat':
                if not self._check_token(body, q, 'wechat'): return self._json(401, {'ok': False, 'error': 'unauthorized'})
                text = body.get('content') or body.get('Content') or body.get('text') or body.get('msg') or ''
                user = body.get('from_user') or body.get('FromUserName') or body.get('from') or body.get('wxid') or body.get('user_id') or 'unknown'
                room = body.get('room_id') or body.get('group_id') or body.get('chat_id') or ''
                mt = str(body.get('type') or body.get('msg_type') or 'text').lower()
                if mt not in ('text', '1', 'chat', 'message'): return self._json(200, {'ok': True, 'ignored': True})
                if not str(text).strip(): return self._json(400, {'ok': False, 'error': 'empty text'})
                key = 'wechat:%s:%s' % (room or 'private', user)
                select_model_from_body(cfg, key, body, 'wechat')
                res = run_for_chat(cfg, key, str(text)[:int(cfg.get('max_message_chars', 8000))], 'wechat')
                return self._json(200 if res.get('ok') else 502, {'ok': res.get('ok'), 'reply': res.get('reply'), 'session_id': res.get('session_id'), 'model': res.get('model'), 'elapsed_s': res.get('elapsed_s'), 'error': res.get('error')})
            if path in ('/api/message', '/webhook/generic'):
                if not self._check_token(body, q): return self._json(401, {'ok': False, 'error': 'unauthorized'})
                text = str(body.get('text') or body.get('message') or '').strip()
                if not text: return self._json(400, {'ok': False, 'error': 'empty text'})
                platform = str(body.get('platform') or 'generic'); chat_id = str(body.get('chat_id') or body.get('user_id') or 'cli'); user = str(body.get('user_id') or '')
                key = '%s:%s:%s' % (platform, chat_id, user) if user and user != chat_id else '%s:%s' % (platform, chat_id)
                select_model_from_body(cfg, key, body, platform)
                res = run_for_chat(cfg, key, text[:int(cfg.get('max_message_chars', 8000))], platform)
                return self._json(200 if res.get('ok') else 502, {'ok': res.get('ok'), 'reply': res.get('reply'), 'session_id': res.get('session_id'), 'model': res.get('model'), 'elapsed_s': res.get('elapsed_s'), 'error': res.get('error')})
            return self._json(404, {'ok': False, 'error': 'not found'})
    return Handler

def cmd_serve(a):
    cfg = load_cfg(); host = a.host or cfg['host']; port = int(a.port or cfg['port'])
    httpd = ThreadingHTTPServer((host, port), make_handler(cfg)); httpd.daemon_threads = True
    print('[dsh-bridge] %s listening on http://%s:%s (profile=%s)' % (VERSION, host, port, cfg.get('dsh_profile')), flush=True)
    try: httpd.serve_forever(poll_interval=0.5)
    except KeyboardInterrupt: pass
    finally: httpd.server_close()

def cmd_send(a):
    cfg = load_cfg(); url = 'http://%s:%s/api/message' % (cfg['host'], cfg['port'])
    payload = {'platform': a.platform, 'chat_id': a.chat_id, 'user_id': a.user_id or '', 'text': a.text}
    if getattr(a, 'model', None): payload['model'] = a.model
    req = urllib.request.Request(url, data=json.dumps(payload, ensure_ascii=False).encode('utf-8'), headers={'Content-Type': 'application/json', 'X-Bridge-Token': cfg['token']}, method='POST')
    try:
        with urllib.request.urlopen(req, timeout=float(a.timeout)) as r:
            data = json.loads(r.read().decode('utf-8', 'replace'))
            if a.json: print(json.dumps(data, ensure_ascii=False, indent=2))
            else: print(data.get('reply') or ('ERROR: ' + str(data.get('error'))))
            sys.exit(0 if data.get('ok') else 1)
    except urllib.error.HTTPError as e:
        raw = e.read().decode('utf-8', 'replace')
        print('HTTP %s %s' % (e.code, raw[:800])); sys.exit(1)
    except Exception as e:
        print('bridge error:', e); sys.exit(1)

def cmd_status(a):
    cfg = load_cfg()
    try:
        with urllib.request.urlopen('http://%s:%s/health' % (cfg['host'], cfg['port']), timeout=5) as r:
            print(r.read().decode('utf-8', 'replace'))
    except Exception as e:
        print(json.dumps({'ok': False, 'error': str(e)}, ensure_ascii=False)); sys.exit(1)

def main():
    ap = argparse.ArgumentParser(prog='dsh-bridge', description='Remote WeChat/QQ -> DeepSeek Harness bridge')
    ap.add_argument('--version', action='version', version='DSH-Bridge ' + VERSION)
    sub = ap.add_subparsers(dest='cmd', required=True)
    p = sub.add_parser('serve'); p.add_argument('--host'); p.add_argument('--port', type=int); p.set_defaults(fn=cmd_serve)
    p = sub.add_parser('send'); p.add_argument('text'); p.add_argument('--platform', default='cli'); p.add_argument('--chat-id', default='local'); p.add_argument('--user-id', default=''); p.add_argument('--model', default=''); p.add_argument('--json', action='store_true'); p.add_argument('--timeout', type=float, default=1200); p.set_defaults(fn=cmd_send)
    p = sub.add_parser('status'); p.set_defaults(fn=cmd_status)
    sub.add_parser('token').set_defaults(fn=lambda a: print(json.dumps({'bridge_token': load_cfg()['token'], 'wechat_token': load_cfg()['wechat'].get('token')}, ensure_ascii=False)))
    sub.add_parser('config-path').set_defaults(fn=lambda a: print(str(CFG_PATH)))
    a = ap.parse_args(); a.fn(a)

if __name__ == '__main__':
    main()
