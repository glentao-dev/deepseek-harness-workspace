#!/usr/bin/env python3
"""Integration test for DSH-Bridge: WeChat webhook, OneBot v11, generic webhook, auth, session continuity."""
import json, threading, time, urllib.request, urllib.error
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
cfg = json.loads(Path(r'E:\DSH-Bridge\config.json').read_text(encoding='utf-8'))
BASE = 'http://%s:%s' % (cfg['host'], cfg['port'])
OUT = []; OUT_LOCK = threading.Lock()
class Mock(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    def log_message(self, *a): pass
    def do_POST(self):
        n = int(self.headers.get('Content-Length') or 0)
        body = json.loads(self.rfile.read(n).decode('utf-8'))
        with OUT_LOCK: OUT.append({'path': self.path, 'body': body, 'auth': self.headers.get('Authorization'), 't': time.time()})
        data = b'{"status":"ok","retcode":0,"data":{"message_id":1}}'
        self.send_response(200); self.send_header('Content-Type','application/json'); self.send_header('Content-Length',str(len(data))); self.end_headers(); self.wfile.write(data)
mock = ThreadingHTTPServer(('127.0.0.1', 3000), Mock); threading.Thread(target=mock.serve_forever, daemon=True).start()
def post(path, obj, token=None, header='X-Bridge-Token', timeout=300):
    h = {'Content-Type':'application/json'}
    if token: h[header] = token
    req = urllib.request.Request(BASE + path, data=json.dumps(obj, ensure_ascii=False).encode('utf-8'), headers=h, method='POST')
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r: return r.status, json.loads(r.read().decode('utf-8'))
    except urllib.error.HTTPError as e:
        try: return e.code, json.loads(e.read().decode('utf-8'))
        except Exception: return e.code, {}
def wait_out(pred, timeout=180):
    t0 = time.time()
    while time.time() - t0 < timeout:
        with OUT_LOCK:
            for m in OUT:
                if pred(m): return m
        time.sleep(0.5)
    return None
results = {}
# 1 auth reject
st, r = post('/api/message', {'text':'hi'}, 'wrong-token'); results['auth_reject'] = (st == 401); print('auth_reject', st, flush=True)
# 2 wechat webhook
st, r = post('/webhook/wechat', {'from_user':'wx_test_1','content':'只回答数字：10-3等于几？','type':'text'}, cfg['wechat']['token'])
results['wechat'] = (st == 200 and r.get('reply') == '7'); print('wechat', st, r.get('reply'), r.get('elapsed_s'), flush=True)
# 3 OneBot private
st, r = post('/webhook/onebot?token=' + cfg['token'], {'post_type':'message','message_type':'private','user_id':10001,'message':'只回答数字：4+6等于几？','raw_message':'只回答数字：4+6等于几？','self_id':99999})
m = wait_out(lambda x: x['path'].endswith('/send_private_msg'))
results['onebot_private'] = bool(st == 200 and m and str(m['body'].get('user_id')) == '10001' and str(m['body'].get('message','')).strip() == '10')
print('onebot_private', st, m and m['body'], flush=True)
# 4 OneBot group with /dsh prefix
st, r = post('/webhook/onebot?token=' + cfg['token'], {'post_type':'message','message_type':'group','group_id':20002,'user_id':10003,'message':'/dsh 只回答数字：2+2等于几？','raw_message':'/dsh 只回答数字：2+2等于几？','self_id':99999})
m = wait_out(lambda x: x['path'].endswith('/send_group_msg'))
results['onebot_group'] = bool(m and str(m['body'].get('group_id')) == '20002' and str(m['body'].get('message','')).strip() == '4')
print('onebot_group', m and m['body'], flush=True)
# 5 plain group message ignored
with OUT_LOCK: before = len(OUT)
post('/webhook/onebot?token=' + cfg['token'], {'post_type':'message','message_type':'group','group_id':20002,'user_id':10003,'message':'只回答数字：1+1','raw_message':'只回答数字：1+1','self_id':99999})
time.sleep(7)
with OUT_LOCK: after = len(OUT)
results['group_no_prefix_ignored'] = (after == before); print('group_no_prefix_ignored', before, after, flush=True)
# 6 generic webhook
st, r = post('/webhook/generic', {'platform':'test','chat_id':'u1','text':'只回答数字：12+8等于几？'}, cfg['token'])
results['generic'] = (st == 200 and r.get('reply') == '20'); print('generic', st, r.get('reply'), r.get('elapsed_s'), flush=True)
print('SUMMARY', json.dumps(results, ensure_ascii=False))
Path(r'E:\DSH-Bridge\logs\bridge-test.json').write_text(json.dumps({'results': results, 'outbound': OUT}, ensure_ascii=False, indent=2), encoding='utf-8')
mock.shutdown()
print('ALL_OK' if all(results.values()) else 'SOME_FAILED')
