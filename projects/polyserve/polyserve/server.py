"""OpenAI-compatible HTTP front for PolyServe."""
from __future__ import annotations
import http.client, json, os, subprocess, sys, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from . import __version__
from .config import load_config, rel
from .manager import ModelManager, ManagerError
from .hardware import memory

GUA_NAMES = None

def _err(message, code='polyserve_error', etype='invalid_request_error'):
    return {'error': {'message': message, 'type': etype, 'code': code}}

def _find_gua(text):
    chars = '乾兑离震巽坎艮坤'
    for name in ('乾','兑','离','震','巽','坎','艮','坤'):
        if name + '卦' in text or name + '宫' in text:
            return name
    return '乾'

def _daoti_predict(manager, model_id, gua, method, question):
    cfg = manager.cfg['models'][model_id]
    py = str(rel(cfg.get('python', 'models/daoti/.venv-daoti/Scripts/python.exe')))
    worker = str(rel(cfg.get('worker', 'tools/daoti_worker.py')))
    repo = str(rel(cfg.get('repo', 'models/daoti')))
    cmd = [py, worker, '--repo', repo, '--weights', str(rel(cfg.get('weights', 'models/daoti/weights/yijing_v53_daoti.pt'))),
           '--gua', gua, '--method', method, '--question', question]
    p = subprocess.run(cmd, capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=180,
                       creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0), env=dict(os.environ, PYTHONIOENCODING='utf-8'))
    for line in reversed(p.stdout.splitlines()):
        if line.startswith('POLYSERVE_JSON:'):
            return json.loads(line[len('POLYSERVE_JSON:'):])
    raise RuntimeError('DaoTi worker failed: ' + (p.stderr or p.stdout)[-800:])

def make_handler(manager):
    class Handler(BaseHTTPRequestHandler):
        protocol_version = 'HTTP/1.1'
        server_version = 'PolyServe/' + __version__
        def log_message(self, fmt, *args):
            sys.stderr.write('[http] ' + (fmt % args) + '\n'); sys.stderr.flush()
        def _json(self, status, obj, extra=None):
            data = json.dumps(obj, ensure_ascii=False).encode('utf-8')
            self.send_response(status)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.send_header('Content-Length', str(len(data)))
            self.send_header('Access-Control-Allow-Origin', '*')
            if extra:
                for k, v in extra.items(): self.send_header(k, v)
            self.end_headers()
            try: self.wfile.write(data)
            except Exception: pass
        def _read_json(self):
            try: n = int(self.headers.get('Content-Length', '0'))
            except ValueError: n = 0
            if n <= 0: return {}
            if n > 128 * 1024 * 1024: raise ValueError('request body too large')
            raw = self.rfile.read(n)
            try: return json.loads(raw.decode('utf-8-sig'))
            except Exception: raise ValueError('invalid JSON body')
        def do_OPTIONS(self):
            self.send_response(204)
            self.send_header('Access-Control-Allow-Origin', '*')
            self.send_header('Access-Control-Allow-Headers', 'Content-Type, Authorization')
            self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
            self.send_header('Content-Length', '0'); self.end_headers()
        def do_GET(self):
            path = self.path.split('?', 1)[0]
            if path in ('/health', '/healthz'):
                return self._json(200, {'status': 'ok', 'service': 'polyserve', 'version': __version__, 'memory': memory(),
                                        'manager': manager.status(), 'server_time': time.time()})
            if path == '/v1/models':
                data = []
                for mid, m in manager.cfg['models'].items():
                    b = manager.backends[mid]
                    data.append({'id': mid, 'object': 'model', 'created': 0, 'owned_by': 'polyserve',
                                 'context_length': m['context_length'], 'max_context_length': m['context_length'],
                                 'state': 'loaded' if manager.current == mid else 'unloaded', 'backend': b.kind,
                                 'kind': m.get('kind', 'llm'), 'description': m.get('description', ''),
                                 'alias': m.get('alias')})
                return self._json(200, {'object': 'list', 'data': data})
            if path == '/admin/status':
                return self._json(200, {'service': 'polyserve', 'version': __version__, 'memory': memory(),
                                        'config': manager.cfg['_config_path'], 'manager': manager.status()})
            if path == '/':
                return self._json(200, {'service': 'polyserve', 'version': __version__, 'docs': 'GET /v1/models, POST /v1/chat/completions, GET /healthz'})
            return self._json(404, _err('not found', 'not_found'))
        def do_POST(self):
            path = self.path.split('?', 1)[0]
            try: body = self._read_json()
            except Exception as e:
                return self._json(400, _err(str(e)))
            if path == '/admin/unload':
                model = body.get('model'); done = manager.unload(model, force=bool(body.get('force', True)))
                return self._json(200, {'ok': True, 'unloaded': done, 'current': manager.current})
            if path == '/admin/load':
                model = body.get('model')
                try:
                    mid, b = manager.acquire(model); manager.release(mid)
                    return self._json(200, {'ok': True, 'model': mid, 'loaded': True})
                except ManagerError as e:
                    return self._json(503, _err(str(e), 'backend_start_failed', 'server_error'))
            if path in ('/v1/chat/completions', '/v1/completions', '/v1/embeddings'):
                return self._handle_inference(path, body)
            if path == '/daoti/predict':
                model = body.get('model') or 'daoti-v53'
                if manager.resolve_id(model) is None: return self._json(404, _err(f'unknown model: {model}', 'model_not_found'))
                try:
                    out = _daoti_predict(manager, manager.resolve_id(model), body.get('gua', '乾'), body.get('method', 'traditional'), body.get('question', ''))
                    return self._json(200, out)
                except Exception as e:
                    return self._json(500, _err(str(e), 'daoti_error', 'server_error'))
            return self._json(404, _err('not found', 'not_found'))
        def _handle_inference(self, path, body):
            model = body.get('model') or next(iter(manager.cfg['models']))
            mid = manager.resolve_id(model)
            if mid is None: return self._json(404, _err(f'unknown model: {model}', 'model_not_found'))
            mcfg = manager.cfg['models'][mid]
            if manager.backends[mid].kind == 'daoti-symbolic':
                if path != '/v1/chat/completions': return self._json(400, _err('DaoTi supports only chat completions (symbolic)'))
                return self._daoti_chat(mid, mcfg, body)
            try:
                mid2, backend = manager.acquire(model)
            except ManagerError as e:
                return self._json(503, _err(str(e), 'backend_start_failed', 'server_error'))
            try:
                stream = bool(body.get('stream'))
                self._proxy(backend.port, path, body, stream)
            finally:
                manager.release(mid2)
        def _proxy(self, port, path, body, stream):
            raw = json.dumps(body, ensure_ascii=False).encode('utf-8')
            headers = {'Content-Type': 'application/json', 'Accept': 'text/event-stream' if stream else 'application/json', 'Connection': 'close'}
            timeout = manager.server['request_timeout_s']
            conn = http.client.HTTPConnection('127.0.0.1', int(port), timeout=timeout)
            try:
                conn.request('POST', path, raw, headers)
                resp = conn.getresponse()
                if stream and resp.status == 200:
                    self.send_response(200)
                    self.send_header('Content-Type', resp.getheader('Content-Type') or 'text/event-stream; charset=utf-8')
                    self.send_header('Cache-Control', 'no-cache')
                    self.send_header('Access-Control-Allow-Origin', '*')
                    self.send_header('Connection', 'close')
                    self.end_headers(); self.close_connection = True
                    while True:
                        try: chunk = resp.read1(4096) if hasattr(resp, 'read1') else resp.read(4096)
                        except Exception: break
                        if not chunk: break
                        try: self.wfile.write(chunk); self.wfile.flush()
                        except Exception: break
                else:
                    data = resp.read()
                    self.send_response(resp.status)
                    self.send_header('Content-Type', resp.getheader('Content-Type') or 'application/json; charset=utf-8')
                    self.send_header('Content-Length', str(len(data)))
                    self.send_header('Access-Control-Allow-Origin', '*')
                    self.end_headers()
                    try: self.wfile.write(data)
                    except Exception: pass
            except Exception as e:
                try: self._json(502, _err(f'backend proxy error: {e}', 'bad_gateway', 'server_error'))
                except Exception: pass
            finally:
                try: conn.close()
                except Exception: pass
        def _daoti_chat(self, mid, mcfg, body):
            msgs = body.get('messages') or []
            user_text = ' '.join(str(m.get('content', '')) for m in msgs if m.get('role') == 'user') or str(body.get('prompt', ''))
            gua = _find_gua(user_text)
            method = body.get('method') or 'traditional'
            try:
                out = _daoti_predict(manager, mid, gua, method, user_text[-200:])
            except Exception as e:
                return self._json(500, _err(str(e), 'daoti_error', 'server_error'))
            text = out.get('summary') or json.dumps(out, ensure_ascii=False)
            text = ('[DaoTi V53 卦象符号推理，非文本生成；卦=%s，方法=%s]\n' % (gua, method)) + text
            now = int(time.time()); cid = 'chatcmpl-polyserve-daoti'
            if body.get('stream'):
                self.send_response(200)
                self.send_header('Content-Type', 'text/event-stream; charset=utf-8')
                self.send_header('Cache-Control', 'no-cache'); self.send_header('Connection', 'close'); self.end_headers()
                self.close_connection = True
                def send(obj):
                    self.wfile.write(('data: ' + json.dumps(obj, ensure_ascii=False) + '\n\n').encode('utf-8')); self.wfile.flush()
                send({'id': cid, 'object': 'chat.completion.chunk', 'created': now, 'model': mid, 'choices': [{'index': 0, 'delta': {'role': 'assistant', 'content': text}, 'finish_reason': None}]})
                send({'id': cid, 'object': 'chat.completion.chunk', 'created': now, 'model': mid, 'choices': [{'index': 0, 'delta': {}, 'finish_reason': 'stop'}]})
                self.wfile.write(b'data: [DONE]\n\n'); self.wfile.flush()
                return
            return self._json(200, {'id': cid, 'object': 'chat.completion', 'created': now, 'model': mid,
                                     'choices': [{'index': 0, 'message': {'role': 'assistant', 'content': text}, 'finish_reason': 'stop'}],
                                     'usage': {'prompt_tokens': 0, 'completion_tokens': 0, 'total_tokens': 0}, 'daoti': out})
    return Handler

def run_server(cfg, host=None, port=None):
    host = host or cfg['server']['host']; port = int(port or cfg['server']['port'])
    manager = ModelManager(cfg)
    class Server(ThreadingHTTPServer):
        daemon_threads = True; allow_reuse_address = True
    httpd = Server((host, port), make_handler(manager))
    print(f'[polyserve] {__version__} listening on http://{host}:{port} (config {cfg["_config_path"]})', flush=True)
    try:
        httpd.serve_forever(poll_interval=0.5)
    except KeyboardInterrupt:
        pass
    finally:
        httpd.server_close(); manager.shutdown()
