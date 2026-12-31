"""Backend process management for PolyServe."""
from __future__ import annotations
import json, os, signal, socket, subprocess, time, urllib.error, urllib.request
from pathlib import Path
from .config import rel

class BackendError(RuntimeError):
    pass

def port_open(port):
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(0.5)
        return s.connect_ex(('127.0.0.1', int(port))) == 0

def http_json(url, timeout=3.0):
    req = urllib.request.Request(url, headers={'User-Agent': 'PolyServe/0.1'})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode('utf-8', 'replace'))

def kill_tree(pid):
    try:
        subprocess.run(['taskkill', '/PID', str(int(pid)), '/T', '/F'], capture_output=True, timeout=30)
    except Exception:
        try: os.kill(pid, signal.SIGTERM)
        except Exception: pass

def tail(path, n=25, max_chars=4000):
    try:
        lines = Path(path).read_text(encoding='utf-8', errors='replace').splitlines()[-n:]
        return '\n'.join(lines)[-max_chars:]
    except Exception:
        return ''

class Backend:
    kind = 'generic'
    def __init__(self, model_id, cfg, server_cfg):
        self.model_id = model_id; self.cfg = cfg; self.server_cfg = server_cfg
        self.port = int(cfg.get('port', 0) or 0)
        self.log_path = Path(server_cfg['log_dir']) / (model_id.replace('/', '_') + '.log')
        self.proc = None; self._log = None; self.last_error = ''

    def command(self): raise NotImplementedError
    def env(self):
        env = dict(os.environ)
        for k, v in (self.cfg.get('env') or {}).items(): env[str(k)] = str(v).replace('${ROOT}', str(rel('.')))
        return env

    def cwd(self):
        c = self.cfg.get('cwd')
        return str(rel(c)) if c else str(rel('.'))

    def endpoint(self): return f'http://127.0.0.1:{self.port}'

    def is_alive(self): return self.proc is not None and self.proc.poll() is None

    def probe(self):
        if not self.port: return True
        if not port_open(self.port): return False
        for path in ('/health', '/v1/models'):
            try:
                data = http_json(self.endpoint() + path, timeout=2.5)
                if path == '/health':
                    if isinstance(data, dict) and data.get('status') in ('ok', 'ready', 'no slot available'): return True
                elif isinstance(data, dict) and 'data' in data: return True
            except urllib.error.HTTPError as e:
                if e.code in (404, 405): continue
            except Exception: pass
        return False

    def start(self):
        if self.is_alive() and self.probe(): return
        self.log_path.parent.mkdir(parents=True, exist_ok=True)
        self._log = open(self.log_path, 'ab', buffering=0)
        self._log.write(('\n===== PolyServe start %s =====\n' % time.strftime('%Y-%m-%d %H:%M:%S')).encode())
        cmd = self.command()
        self._log.write(('CMD: ' + subprocess.list2cmdline(cmd) + '\n').encode('utf-8', 'replace'))
        flags = getattr(subprocess, 'CREATE_NO_WINDOW', 0)
        try:
            self.proc = subprocess.Popen(cmd, cwd=self.cwd(), env=self.env(), stdout=self._log, stderr=subprocess.STDOUT, creationflags=flags)
        except Exception as e:
            raise BackendError(f'failed to spawn backend: {e}')

    def wait_ready(self, timeout=240):
        t0 = time.time(); last = 0
        while time.time() - t0 < timeout:
            if self.proc is not None and self.proc.poll() is not None:
                raise BackendError(f'backend exited with code {self.proc.returncode}: ' + tail(self.log_path, 12, 1200))
            if self.probe():
                self.last_error = ''; return True
            if time.time() - last > 10:
                print(f'[polyserve] waiting for {self.model_id} (pid={getattr(self.proc,"pid","-")}) ...', flush=True); last = time.time()
            time.sleep(0.5)
        raise BackendError(f'backend did not become ready in {timeout}s: ' + tail(self.log_path, 12, 1200))

    def stop(self):
        if self.is_alive():
            kill_tree(self.proc.pid)
            try: self.proc.wait(timeout=20)
            except Exception: pass
        self.proc = None
        if self._log:
            try: self._log.close()
            except Exception: pass
            self._log = None

    def status(self):
        return {'id': self.model_id, 'kind': self.kind, 'alive': self.is_alive(), 'ready': self.probe() if self.is_alive() else False,
                'port': self.port, 'log': str(self.log_path), 'error': self.last_error}

class LlamaBackend(Backend):
    kind = 'llama.cpp'
    def command(self):
        exe = str(rel(self.cfg.get('exe', 'runtime/llama.cpp/llama-server.exe')))
        cmd = [exe, '--host', '127.0.0.1', '--port', str(self.port), '--alias', self.model_id, '-m', str(rel(self.cfg['model']))]
        args = self.cfg.get('args') or []
        cmd += [str(a).replace('${PORT}', str(self.port)).replace('${ROOT}', str(rel('.'))) for a in args]
        return cmd

class StrataBackend(Backend):
    kind = 'strata-engine'
    def start(self):
        args = [str(a) for a in (self.cfg.get('args') or [])]
        if '--ready-file' in args:
            try:
                i = args.index('--ready-file'); p = Path(args[i + 1].replace('${ROOT}', str(rel('.'))))
                if p.exists(): p.unlink()
            except Exception: pass
        return super().start()
    def command(self):
        exe = str(rel(self.cfg['exe']))
        cmd = [exe] + [str(a).replace('${ROOT}', str(rel('.'))).replace('${PORT}', str(self.port)) for a in (self.cfg.get('args') or [])]
        return cmd
    def probe(self):
        # Strata engines normally come up on 8080 and expose /health; probe may be slower (model load).
        return super().probe()

class DaotiBackend(Backend):
    kind = 'daoti-symbolic'
    def command(self): return []
    def probe(self):
        py = rel(self.cfg.get('python', 'models/daoti/.venv-daoti/Scripts/python.exe'))
        w = rel(self.cfg.get('weights', 'models/daoti/weights/yijing_v53_daoti.pt'))
        return Path(py).exists() and Path(w).exists()
    def start(self):
        if not self.probe(): raise BackendError('DaoTi venv or weights missing')
    def stop(self): pass
    def is_alive(self): return self.probe()
    def status(self):
        return {'id': self.model_id, 'kind': self.kind, 'alive': True, 'ready': self.probe(), 'port': None, 'kind_detail': 'symbolic (not an autoregressive chat LLM)'}

def make_backend(model_id, cfg, server_cfg):
    t = cfg.get('backend', 'llama')
    if t in ('llama', 'llama.cpp', 'llamacpp'): return LlamaBackend(model_id, cfg, server_cfg)
    if t in ('strata', 'strata-engine'): return StrataBackend(model_id, cfg, server_cfg)
    if t == 'daoti': return DaotiBackend(model_id, cfg, server_cfg)
    if t == 'external':
        b = Backend(model_id, cfg, server_cfg); b.port = int(cfg['port']); b.kind = 'external-openai'; return b
    raise BackendError(f'unknown backend type {t!r} for {model_id}')
