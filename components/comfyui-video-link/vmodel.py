# -*- coding: utf-8 -*-
"""vmodel — ComfyUI 视频模型 CLI（DSH「视频模型」分组的命令行入口）。

  vmodel list                         全部模型（10 个可直调 + 27 个配套组件）
  vmodel show <id>                    模型能力与调用方式
  vmodel run <id> "提示词" [--image 首帧图]   经网关直调生成
  vmodel start | stop | status        网关（127.0.0.1:8098）管理
"""
import argparse
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))
from comfy_catalog import GATEWAY_MODELS, link_models  # noqa: E402

BASE = 'http://127.0.0.1:8098'
PYW = ROOT / 'ComfyUI' / '.venv-rocm101' / 'pythonw.exe'
PIDFILE = ROOT / 'output' / 'gateway' / 'gateway.pid'
LOGFILE = ROOT / 'output' / 'gateway' / 'gateway.log'


def req(path, payload=None, timeout=10):
    data = json.dumps(payload, ensure_ascii=False).encode('utf-8') if payload is not None else None
    headers = {'Content-Type': 'application/json'} if data is not None else {}
    r = urllib.request.Request(BASE + path, data=data, headers=headers)
    with urllib.request.urlopen(r, timeout=timeout) as resp:
        return resp.status, json.loads(resp.read().decode('utf-8'))


def health(timeout=8):
    try:
        return req('/health', timeout=timeout)[1]
    except Exception:
        return None


def ensure_gateway(wait=20):
    h = health()
    if h and h.get('ok'):
        return h
    py = str(PYW if PYW.exists() else Path(sys.executable))
    flags = 0
    if os.name == 'nt':
        flags = 0x00000008 | 0x00000200 | 0x08000000
    LOGFILE.parent.mkdir(parents=True, exist_ok=True)
    log = open(LOGFILE, 'ab')
    subprocess.Popen([py, str(ROOT / 'comfy_gateway.py'), '--serve'], cwd=str(ROOT),
                     stdin=subprocess.DEVNULL, stdout=log, stderr=log, creationflags=flags, close_fds=True)
    t0 = time.time()
    while time.time() - t0 < wait:
        time.sleep(0.5)
        h = health()
        if h and h.get('ok'):
            return h
    return None


def cmd_status(args):
    h = health()
    if not h:
        print('网关：未运行（http://127.0.0.1:8098）')
        return 1
    print('网关：运行中  http://%s:%s/v1' % (h.get('host'), h.get('port')))
    print('ComfyUI：%s（http://127.0.0.1:8188）' % ('在线' if h.get('comfyui') else '未运行（首次生成时自动启动）'))
    print('模型：%d 个（可直调 %d 个）' % (h.get('models', 0), sum(1 for m in link_models() if m.get('callable'))))
    print('产物目录：%s' % h.get('out_dir'))
    return 0


def cmd_start(args):
    h = ensure_gateway()
    if h:
        print('网关已启动：http://127.0.0.1:8098/v1（%d 个模型）' % h.get('models', 0))
        return 0
    print('网关启动失败，日志：' + str(LOGFILE))
    return 1


def cmd_stop(args):
    if not PIDFILE.exists():
        print('没有找到网关 PID 文件（可能未运行）')
        return 1
    try:
        pid = int(PIDFILE.read_text(encoding='utf-8').strip())
    except Exception:
        print('PID 文件损坏')
        return 1
    rc = 0
    if os.name == 'nt':
        rc = subprocess.call(['taskkill', '/PID', str(pid), '/F'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    else:
        try:
            os.kill(pid, 15)
        except OSError:
            rc = 1
    try:
        PIDFILE.unlink()
    except OSError:
        pass
    print('网关已停止（pid %d）' % pid if rc == 0 else '停止失败（pid %d）' % pid)
    return 0 if rc == 0 else 1


def _kind(k):
    return {'image': '图像', 'video': '视频', 'audio': '音频', 'component': '组件'}.get(k, k)


def cmd_list(args):
    models = link_models()
    print('ComfyUI 模型条目 %d 个（%d 个可直调入口 + %d 个配套组件；覆盖 36 个模型文件，FLUX 画质/加速各一个入口）' % (len(models), sum(1 for m in models if m.get('callable')), sum(1 for m in models if not m.get('callable'))))
    print('%-22s %-4s %-4s %s' % ('id', '类型', '直调', '功能'))
    print('-' * 100)
    for m in models:
        print('%-22s %-4s %-4s %s' % (m['id'], _kind(m.get('kind')), '✓' if m.get('callable') else '·', m['name']))
    return 0


def cmd_show(args):
    m = next((x for x in link_models() if x['id'] == args.model), None)
    if not m:
        print('找不到模型：' + args.model)
        return 1
    print('id：' + m['id'])
    print('名称：' + m['name'])
    print('类型：' + _kind(m.get('kind')))
    print('可直调：' + ('是' if m.get('callable') else '否（配套组件，由可直调模型自动加载）'))
    print('文件：' + str(m.get('file')))
    print('能力：' + str(m.get('capability')))
    if m.get('callable'):
        extra = '，图生视频在提示词里写首帧图片完整路径' if m.get('accepts_image') else ''
        req_img = '（必须提供首帧图）' if m.get('image_required') else ''
        print('调用：vmodel run %s "提示词"%s%s' % (m['id'], ' --image 首帧.png' if m.get('accepts_image') else '', req_img or extra))
        for g in GATEWAY_MODELS:
            if g['id'] == m['id']:
                print('ComfyUI 用法：' + g.get('call', ''))
    return 0


def cmd_run(args):
    h = ensure_gateway()
    if not h:
        print('网关启动失败，日志：' + str(LOGFILE))
        return 1
    prompt = args.prompt
    if args.image:
        prompt = '首帧图片：' + os.path.abspath(args.image) + '\n' + prompt
    body = {'model': args.model, 'stream': False, 'messages': [{'role': 'user', 'content': prompt}]}
    try:
        _, data = req('/v1/chat/completions', body, timeout=2500)
        print(data['choices'][0]['message']['content'])
        return 0
    except urllib.error.HTTPError as exc:
        try:
            print('HTTP %d：%s' % (exc.code, exc.read().decode('utf-8', 'replace')))
        except Exception:
            print('HTTP %d：%s' % (exc.code, exc))
        return 1
    except Exception as exc:
        print('调用失败：' + str(exc))
        return 1


def main():
    try:
        sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    except Exception:
        pass
    ap = argparse.ArgumentParser(prog='vmodel', description='ComfyUI 视频模型命令行（DSH「视频模型」分组同源）')
    sub = ap.add_subparsers(dest='cmd')
    sub.add_parser('list', help='列出全部 ComfyUI 模型').set_defaults(func=cmd_list)
    sp = sub.add_parser('show', help='查看模型能力与调用方式')
    sp.add_argument('model')
    sp.set_defaults(func=cmd_show)
    sp = sub.add_parser('run', help='经网关直调生成')
    sp.add_argument('model')
    sp.add_argument('prompt')
    sp.add_argument('--image', default=None, help='首帧图片路径（图生视频）')
    sp.set_defaults(func=cmd_run)
    sub.add_parser('start', help='启动网关').set_defaults(func=cmd_start)
    sub.add_parser('stop', help='停止网关').set_defaults(func=cmd_stop)
    sub.add_parser('status', help='查看网关与 ComfyUI 状态').set_defaults(func=cmd_status)
    args = ap.parse_args()
    if not getattr(args, 'func', None):
        ap.print_help()
        return 0
    return args.func(args)


if __name__ == '__main__':
    sys.exit(main())
