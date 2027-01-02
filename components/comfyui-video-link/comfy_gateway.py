# -*- coding: utf-8 -*-
"""comfy_gateway.py — ComfyUI 视频模型 OpenAI 兼容网关（127.0.0.1:8098）。

DSH「视频模型」分组里的模型经此网关直调本机 ComfyUI：
  GET  /health                 网关状态 + ComfyUI 是否在线
  GET  /v1/models              全部模型（10 个可直调入口 + 27 个配套组件）
  POST /v1/chat/completions    OpenAI Chat Completions（stream=false/true）
      最后一条用户消息 = 提示词；图生视频可在文字里写本机图片完整路径，或附图（data URL）。
      可直调模型 → gen.py / h3.py / music.py（--json）→ 返回生成文件路径与打开链接。
      配套组件     → 返回「不可单独生成」的说明（不报 500）。
启动：python comfy_gateway.py            （或 --serve）
"""
import base64
import json
import os
import re
import subprocess
import sys
import threading
import time
import urllib.parse
import urllib.request
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))
from comfy_catalog import link_models  # noqa: E402

HOST = os.environ.get('COMFY_GATEWAY_HOST', '127.0.0.1')
PORT = int(os.environ.get('COMFY_GATEWAY_PORT', '8098'))
ROOT = HERE
VENV_PY = str(ROOT / 'ComfyUI' / '.venv-rocm101' / 'python.exe')
OUT_DIR = ROOT / 'output' / 'gateway'
COMFY = os.environ.get('COMFY_URL', 'http://127.0.0.1:8188').rstrip('/')
GEN_TIMEOUT = int(os.environ.get('COMFY_GATEWAY_TIMEOUT', '2400'))
COMFY_BOOT_TIMEOUT = int(os.environ.get('COMFY_BOOT_TIMEOUT', '300'))
GEN_LOCK = threading.Lock()

IMAGE_RUNNERS = {'z-image-turbo': 'zimage', 'flux1-dev': 'flux', 'flux1-dev-turbo': 'flux', 'sdxl': 'sdxl', 'sd15': 'sd15'}
VIDEO_RUNNERS = {'wan22-ti2v': 'wan', 'ltx25': 'ltx', 'hunyuan15-i2v': 'hunyuan'}
CALLABLE_HINT = '可直调模型：z-image-turbo / flux1-dev / flux1-dev-turbo / sdxl / sd15 / wan22-ti2v / ltx25 / hunyuan15-i2v / minimax-h3 / ace-step'

_cache = {'t': 0.0, 'models': None}


def all_models(force=False):
    if force or _cache['models'] is None or time.time() - _cache['t'] > 60:
        _cache['models'] = link_models()
        _cache['t'] = time.time()
    return _cache['models']


def find_model(mid):
    for m in all_models():
        if m['id'] == mid:
            return m
    return None


def comfy_alive(timeout=2.0):
    try:
        with urllib.request.urlopen(COMFY + '/system_stats', timeout=timeout) as r:
            return r.status == 200
    except Exception:
        return False


def ensure_comfy():
    if comfy_alive():
        return True
    if os.name == 'nt':
        base = 0x00000008 | 0x00000200
        def _spawn(extra):
            subprocess.Popen(['cmd', '/c', 'start-ai.cmd'], cwd=str(ROOT), stdin=subprocess.DEVNULL,
                             stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, creationflags=base | extra)
        try:
            _spawn(0x01000000)
        except OSError:
            _spawn(0)
    else:
        subprocess.Popen(['sh', 'start-ai.sh'], cwd=str(ROOT), stdin=subprocess.DEVNULL,
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    t0 = time.time()
    while time.time() - t0 < COMFY_BOOT_TIMEOUT:
        time.sleep(2)
        if comfy_alive():
            return True
    return False


_IMG_EXT = r'(?:png|jpe?g|webp|bmp)'
_WIN_IMG_RE = re.compile(r'''([A-Za-z]:[\\/][^"'“”<>\r\n|]+?\.(?:png|jpe?g|webp|bmp))(?=[\s"'“”<>,;，。；]|$)''', re.I)
_QUOTED_IMG_RE = re.compile(r'''["'“”]([^"'“”\r\n]+?\.(?:png|jpe?g|webp|bmp))["'“”]''', re.I)


def extract_user(messages):
    prompt = ''
    images = []
    for msg in reversed(messages or []):
        if not isinstance(msg, dict) or msg.get('role') != 'user':
            continue
        c = msg.get('content')
        if isinstance(c, str):
            prompt = c
        elif isinstance(c, list):
            texts = []
            for part in c:
                if isinstance(part, str):
                    texts.append(part)
                elif isinstance(part, dict):
                    t = part.get('type')
                    if t in ('text', 'input_text'):
                        texts.append(str(part.get('text') or part.get('content') or ''))
                    elif t in ('image_url', 'input_image', 'image'):
                        u = part.get('image_url')
                        if isinstance(u, dict):
                            u = u.get('url')
                        if not u:
                            u = part.get('url') or part.get('image')
                        if isinstance(u, str):
                            images.append(u)
            prompt = '\n'.join(texts)
        break
    return prompt.strip(), images


def materialize_image(ref):
    if not isinstance(ref, str):
        return None
    ref = ref.strip()
    if ref.startswith('data:'):
        m = re.match(r'data:image/([a-zA-Z0-9]+);base64,(.*)', ref, re.S)
        if not m:
            return None
        ext = 'jpg' if m.group(1).lower() in ('jpeg', 'jpg') else m.group(1).lower()
        try:
            data = base64.b64decode(m.group(2))
        except Exception:
            return None
        OUT_DIR.mkdir(parents=True, exist_ok=True)
        p = OUT_DIR / ('input_' + time.strftime('%Y%m%d_%H%M%S') + '_' + uuid.uuid4().hex[:6] + '.' + ext)
        p.write_bytes(data)
        return str(p)
    if ref.startswith('file://'):
        p = urllib.parse.unquote(urllib.parse.urlparse(ref).path)
        if re.match(r'^/[A-Za-z]:', p):
            p = p[1:]
        return p if os.path.isfile(p) else None
    return ref if os.path.isfile(ref) else None


def images_from_prompt(text):
    found = []
    for m in _QUOTED_IMG_RE.finditer(text):
        p = m.group(1).strip()
        if not os.path.isabs(p):
            p = str(ROOT / p)
        if os.path.isfile(p) and p not in found:
            found.append(p)
    for m in _WIN_IMG_RE.finditer(text):
        p = m.group(1).strip().rstrip('.,;)')
        if os.path.isfile(p) and p not in found:
            found.append(p)
    return found


def last_json(text):
    for line in reversed((text or '').splitlines()):
        s = line.strip()
        if s.startswith('{') and s.endswith('}'):
            try:
                return json.loads(s)
            except Exception:
                pass
    return None


def build_command(m, prompt, image):
    mid = m['id']
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    ext = m.get('ext') or 'bin'
    out = OUT_DIR / (time.strftime('%Y%m%d_%H%M%S') + '_' + uuid.uuid4().hex[:4] + '_' + mid + '.' + ext)
    if mid in IMAGE_RUNNERS:
        cmd = [VENV_PY, 'gen.py', '--json', 'image', prompt, '--model', IMAGE_RUNNERS[mid], '-o', str(out)]
        if mid == 'flux1-dev-turbo':
            cmd.append('--fast')
    elif mid in VIDEO_RUNNERS:
        cmd = [VENV_PY, 'gen.py', '--json', 'video', prompt, '--model', VIDEO_RUNNERS[mid], '-o', str(out)]
        if image:
            cmd += ['--image', image]
    elif mid == 'minimax-h3':
        cmd = [VENV_PY, 'h3.py', '--json', '--fast', '--4step', prompt, '-o', str(out)]
        if image:
            cmd += ['--image', image]
    elif mid == 'ace-step':
        cmd = [VENV_PY, 'music.py', '--json', prompt, '-o', str(out)]
    else:
        return None, out
    return cmd, out


def format_ok(m, fp, data, elapsed):
    kind_cn = {'image': '图片', 'video': '视频', 'audio': '音频'}.get(m.get('kind') or data.get('kind'), '文件')
    lines = ['✅ 生成完成', '', '- 模型：' + m['name'], '- 类型：' + kind_cn]
    if fp:
        lines.append('- 文件：' + fp)
        lines.append('- 打开：[' + os.path.basename(fp) + '](file:///' + fp.replace('\\', '/') + ')')
    size = data.get('size')
    parts = []
    if isinstance(size, (list, tuple)) and len(size) == 2:
        parts.append(str(size[0]) + '×' + str(size[1]))
    if data.get('steps') is not None:
        parts.append(str(data.get('steps')) + ' 步')
    if data.get('seed') is not None:
        parts.append('seed ' + str(data.get('seed')))
    if data.get('frames') is not None:
        parts.append(str(data.get('frames')) + ' 帧')
    if parts:
        lines.append('- 参数：' + ' · '.join(parts))
    lines.append('- 耗时：' + str(data.get('seconds', elapsed)) + ' s')
    return '\n'.join(lines)


def generate_text(m, prompt, image_refs):
    if not m.get('callable'):
        return ('「' + m['name'] + '」是配套组件，不能单独生成。\n功能：' + m['capability'] + '\n' + CALLABLE_HINT)
    images = []
    for ref in image_refs:
        p = materialize_image(ref)
        if p and p not in images:
            images.append(p)
    for p in images_from_prompt(prompt):
        if p not in images:
            images.append(p)
    clean = prompt
    for p in images:
        clean = clean.replace(p, ' ')
    clean = re.sub(r'\s+', ' ', clean).strip(' \t\r\n-—:：')
    if not clean:
        return '请给出生成提示词（例如：一只戴护目镜的柴犬坐在驾驶舱，金色黄昏）。'
    if m.get('image_required') and not images:
        return ('「' + m['name'] + '」需要首帧图：请在消息里写出本机图片的完整路径（例如 C:\\Pictures\\first.png），或者直接上传图片。'
                '文生视频可改选 wan22-ti2v / ltx25 / minimax-h3。')
    image = images[0] if images else None
    with GEN_LOCK:
        if m['id'] == 'ace-step' and not ensure_comfy():
            return '❌ ComfyUI 未能启动（' + COMFY + ' 无法访问）。请先在视频工作区运行 start-ai.cmd 查看报错。'
        cmd, out = build_command(m, clean, image)
        if cmd is None:
            return '该模型暂未接入直调。'
        env = os.environ.copy()
        env['PYTHONUTF8'] = '1'
        env['PYTHONIOENCODING'] = 'utf-8'
        t0 = time.time()
        try:
            proc = subprocess.run(cmd, cwd=str(ROOT), env=env, stdin=subprocess.DEVNULL, capture_output=True,
                                  text=True, encoding='utf-8', errors='replace', timeout=GEN_TIMEOUT,
                                  creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
        except subprocess.TimeoutExpired:
            return '❌ 生成超时（>' + str(GEN_TIMEOUT) + 's）。产物目录：' + str(OUT_DIR)
        except OSError as exc:
            return '❌ 无法启动生成进程：' + str(exc)
        elapsed = round(time.time() - t0, 1)
        payload = last_json(proc.stdout)
        data = {}
        if isinstance(payload, dict):
            data = payload.get('data') if isinstance(payload.get('data'), dict) else payload
        ok = bool(payload.get('ok')) if isinstance(payload, dict) else False
        fp = None
        if data:
            cand = data.get('file') or data.get('output') or data.get('path')
            if cand and os.path.isfile(cand):
                fp = os.path.abspath(cand)
        if not fp and os.path.isfile(out):
            fp = str(out)
        if proc.returncode == 0 and (fp or ok):
            return format_ok(m, fp, data, elapsed)
        detail = ''
        if isinstance(payload, dict):
            detail = str(payload.get('message') or payload.get('code') or '')
        err = (proc.stderr or '').strip().splitlines()
        tail = '\n'.join(err[-8:]) if err else ''
        return '❌ 生成失败（' + m['name'] + '）\n' + (detail + '\n' if detail else '') + (tail[-1200:] if tail else '')


class Handler(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def log_message(self, *args):
        return

    def _send_json(self, obj, status=200):
        b = json.dumps(obj, ensure_ascii=False).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(b)))
        self.send_header('Connection', 'close')
        self.end_headers()
        self.wfile.write(b)

    def do_GET(self):
        path = urllib.parse.urlparse(self.path).path
        if path == '/health':
            self._send_json({'ok': True, 'service': 'comfy-gateway', 'host': HOST, 'port': PORT, 'comfyui': comfy_alive(0.6), 'out_dir': str(OUT_DIR), 'models': len(all_models())})
        elif path in ('/v1/models', '/models'):
            self._send_json({'object': 'list', 'data': [{
                'id': m['id'], 'object': 'model', 'created': 0, 'owned_by': 'comfyui', 'name': m['name'],
                'x_kind': m['kind'], 'x_callable': m['callable'], 'x_capability': m['capability']} for m in all_models()]})
        else:
            self._send_json({'error': {'message': 'not found: ' + path, 'type': 'invalid_request_error'}}, 404)

    def do_POST(self):
        path = urllib.parse.urlparse(self.path).path
        if path not in ('/v1/chat/completions', '/chat/completions'):
            self._send_json({'error': {'message': 'not found: ' + path, 'type': 'invalid_request_error'}}, 404)
            return
        try:
            n = int(self.headers.get('Content-Length') or 0)
            body = json.loads(self.rfile.read(n).decode('utf-8')) if n else {}
        except Exception as exc:
            self._send_json({'error': {'message': 'invalid JSON: ' + str(exc), 'type': 'invalid_request_error'}}, 400)
            return
        model_id = str(body.get('model') or '')
        m = find_model(model_id)
        if not m:
            self._send_json({'error': {'message': 'unknown model: ' + model_id, 'type': 'invalid_request_error', 'code': 'model_not_found'}}, 404)
            return
        prompt, image_refs = extract_user(body.get('messages'))
        cid = 'chatcmpl-' + uuid.uuid4().hex[:20]
        if not body.get('stream'):
            text = generate_text(m, prompt, image_refs)
            self._send_json({'id': cid, 'object': 'chat.completion', 'created': int(time.time()), 'model': model_id,
                             'choices': [{'index': 0, 'message': {'role': 'assistant', 'content': text}, 'finish_reason': 'stop'}],
                             'usage': {'prompt_tokens': max(1, len(prompt) // 4), 'completion_tokens': max(1, len(text) // 4), 'total_tokens': max(2, (len(prompt) + len(text)) // 4)}})
            return
        self._stream(m, model_id, prompt, image_refs, cid)

    def _stream(self, m, model_id, prompt, image_refs, cid):
        self.send_response(200)
        self.send_header('Content-Type', 'text/event-stream; charset=utf-8')
        self.send_header('Cache-Control', 'no-cache')
        self.send_header('Connection', 'close')
        self.end_headers()
        def emit(delta, finish=None):
            obj = {'id': cid, 'object': 'chat.completion.chunk', 'created': int(time.time()), 'model': model_id,
                   'choices': [{'index': 0, 'delta': delta, 'finish_reason': finish}]}
            self.wfile.write(('data: ' + json.dumps(obj, ensure_ascii=False) + '\n\n').encode('utf-8'))
            self.wfile.flush()
        try:
            head = ('🎬 已收到「' + m['name'] + '」请求，正在生成（首次可能要先启动 ComfyUI，请耐心等待）…\n\n') if m.get('callable') else 'ℹ️ '
            emit({'role': 'assistant', 'content': head})
            box = {}
            def work():
                try:
                    box['text'] = generate_text(m, prompt, image_refs)
                except Exception as exc:
                    box['text'] = '❌ 网关内部错误：' + str(exc)
            t = threading.Thread(target=work, daemon=True)
            t.start()
            while t.is_alive():
                t.join(8)
                if t.is_alive():
                    emit({'content': ''})
            text = box.get('text', '')
            if not m.get('callable') and text.startswith('ℹ️ '):
                text = text[2:]
            emit({'content': text})
            emit({}, finish='stop')
            self.wfile.write(b'data: [DONE]\n\n')
            self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass


def serve():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    try:
        (OUT_DIR / 'gateway.pid').write_text(str(os.getpid()), encoding='utf-8')
    except OSError:
        pass
    srv = ThreadingHTTPServer((HOST, PORT), Handler)
    print('[comfy-gateway] listening on http://%s:%d/v1  models=%d' % (HOST, PORT, len(all_models())), flush=True)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        srv.server_close()


if __name__ == '__main__':
    try:
        sys.stdout.reconfigure(encoding='utf-8', errors='replace')
        sys.stderr.reconfigure(encoding='utf-8', errors='replace')
    except Exception:
        pass
    serve()
