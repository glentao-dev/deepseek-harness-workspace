#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""DSH-Bridge personal WeChat adapter (wechatauto-replica, Weixin 4.2.x)."""
import json, logging, os, re, sys, time, urllib.error, urllib.request
from pathlib import Path

BASE = Path(__file__).resolve().parent
LOG_DIR = BASE / 'logs'
CFG_PATH = BASE / 'config.json'
QR_PATH = BASE / 'share' / 'bot-qr.png'
LOG = logging.getLogger('wechat-adapter')

def load_cfg():
    return json.loads(CFG_PATH.read_text(encoding='utf-8-sig'))

def setup_logging():
    LOG_DIR.mkdir(parents=True, exist_ok=True)
    p = LOG_DIR / 'wechat-adapter.log'
    if p.exists() and p.stat().st_size > 5 * 1024 * 1024:
        p.replace(LOG_DIR / 'wechat-adapter.log.1')
    fh = logging.FileHandler(p, encoding='utf-8')
    sh = logging.StreamHandler(sys.stdout)
    logging.basicConfig(level=logging.INFO, format='%(asctime)s %(levelname)s %(message)s', handlers=[fh, sh], force=True)

def patch_search_input():
    """Weixin 4.2.2.13: ValuePattern.SetValue alone does not open the search popup; click + paste does."""
    from wechatauto.uia_driver import WeChatUIA
    def patched(self, ctrl, text):
        try:
            self._click_ctrl(ctrl)
            time.sleep(0.08)
            ctrl.SendKeys('{Ctrl}a{Delete}', waitTime=0.05)
            self._clip_set(text or '')
            ctrl.SendKeys('{Ctrl}v', waitTime=0.05)
            time.sleep(0.12)
            return True
        except Exception as e:
            LOG.debug('patched _set_text failed: %r', e)
            return False
    WeChatUIA._set_text = patched

def find_main_window():
    import win32gui, win32process, psutil
    pids = {p.pid for p in psutil.process_iter(['name']) if (p.info.get('name') or '').lower() in ('weixin.exe', 'wechat.exe')}
    candidates = []
    def cb(h, _):
        try:
            _, pid = win32process.GetWindowThreadProcessId(h)
            if pid not in pids or not win32gui.IsWindowVisible(h): return
            cls = win32gui.GetClassName(h) or ''
            title = win32gui.GetWindowText(h) or ''
            if cls != 'Qt51514QWindowIcon': return
            if title not in ('微信', 'Weixin', 'WeChat'): return
            l, t, r, b = win32gui.GetWindowRect(h)
            if (r - l) * (b - t) >= 200000: candidates.append((h, pid, title, (l, t, r, b)))
        except Exception:
            pass
    win32gui.EnumWindows(cb, None)
    if not candidates:
        raise RuntimeError('Weixin main window not found; make sure it is logged in and not fully hidden')
    candidates.sort(key=lambda x: (x[3][2]-x[3][0])*(x[3][3]-x[3][1]), reverse=True)
    return candidates[0]

def restore_window(hwnd):
    import win32gui, win32con, pyautogui
    if not win32gui.IsWindow(hwnd): return False
    if win32gui.IsIconic(hwnd):
        win32gui.ShowWindow(hwnd, win32con.SW_RESTORE)
        time.sleep(0.35)
    if win32gui.GetForegroundWindow() != hwnd:
        try:
            l, t, r, b = win32gui.GetWindowRect(hwnd)
            pyautogui.click(l + (r - l) // 2, t + 12)
            time.sleep(0.35)
        except Exception:
            pass
        try: win32gui.SetForegroundWindow(hwnd)
        except Exception: pass
        time.sleep(0.25)
    return True

def split_text(text, size=1500, max_chunks=6):
    text = str(text or '').strip()
    if not text: return []
    parts = []
    while text and len(parts) < max_chunks:
        if len(text) <= size:
            parts.append(text); break
        cut = text.rfind('\n', 0, size)
        if cut < size // 2: cut = size
        parts.append(text[:cut].rstrip()); text = text[cut:].lstrip('\n')
    if text and len(parts) >= max_chunks:
        parts[-1] = parts[-1] + '\n...(回复过长，已截断)'
    return parts

def ask_bridge(cfg, text, from_user, room_id=''):
    sec = cfg.get('wechat') or {}
    payload = {'from_user': from_user, 'content': text, 'type': 'text', 'room_id': room_id, 'token': sec.get('token', '')}
    req = urllib.request.Request('http://%s:%s/webhook/wechat' % (cfg.get('host', '127.0.0.1'), cfg.get('port', 8787)),
                                 data=json.dumps(payload, ensure_ascii=False).encode('utf-8'),
                                 headers={'Content-Type': 'application/json'}, method='POST')
    try:
        with urllib.request.urlopen(req, timeout=float(cfg.get('timeout_s', 900)) + 60) as r:
            return json.loads(r.read().decode('utf-8'))
    except urllib.error.HTTPError as e:
        raw = e.read().decode('utf-8', 'replace')
        try: return json.loads(raw)
        except Exception: return {'ok': False, 'error': 'bridge HTTP %s: %s' % (e.code, raw[:300])}
    except Exception as e:
        return {'ok': False, 'error': 'bridge unreachable: %s' % e}

def make_handler(cfg, wx, hwnd):
    section = cfg.get('wechat_adapter') or {}
    allowed = {str(x) for x in (section.get('allowed_users') or [])}
    allowed_names = {str(x) for x in (section.get('allowed_names') or [])}
    allow_groups = bool(section.get('allow_groups', False))
    allowed_groups = {str(x) for x in (section.get('allowed_groups') or [])}
    def send_reply(who, text):
        chunks = split_text(text, int(section.get('reply_chunk_chars', 1500)), int(section.get('max_reply_chunks', 6)))
        for i, chunk in enumerate(chunks):
            last = ''
            for attempt in (1, 2):
                restore_window(hwnd)
                try:
                    r = wx.SendMsg(chunk, who=who)
                    ok = bool(getattr(r, 'is_success', False))
                    last = str(r)
                except Exception as e:
                    ok = False; last = repr(e)
                if ok:
                    LOG.info('reply sent who=%s chunk=%d/%d len=%d', who, i+1, len(chunks), len(chunk))
                    break
                LOG.warning('reply failed who=%s chunk=%d attempt=%d: %s', who, i+1, attempt, last[:300])
                if '已尝试发送但结果未确认' in last or '已提交' in last: break
                time.sleep(1.0)
            time.sleep(0.3)
    def on_all(msg, chat):
        try:
            who = str(getattr(chat, 'who', '') or '')
            if not who: return
            if getattr(msg, 'is_self', False): return
            if getattr(msg, 'is_system', False): return
            is_group = who.endswith('@chatroom')
            if is_group and not allow_groups: return
            if is_group and allowed_groups and who not in allowed_groups: return
            if not is_group and (who.startswith('gh_') or who in ('brandsessionholder', 'filehelper', 'floatbottle', 'medianote')):
                if who != 'filehelper': return
            nick = str(getattr(chat, 'nickname', '') or '')
            if allowed and who not in allowed: return
            if allowed_names and nick not in allowed_names and who not in allowed: return
            mtype = str(getattr(msg, 'type', '') or '')
            if mtype not in ('文本', 'text', 'Text'):
                LOG.info('skip non-text who=%s type=%s', who, mtype)
                return
            text = str(getattr(msg, 'content', '') or '').strip()
            if not text: return
            LOG.info('incoming who=%s nick=%s len=%d text=%s', who, nick, len(text), text[:120].replace('\n', ' '))
            if text == '/id':
                send_reply(who, '你的微信标识：' + who + '\n发送 /models 查看模型，/model <别名> 切换，/print <本机路径> 打印。')
                return
            if text == '/qr':
                if QR_PATH.exists():
                    restore_window(hwnd)
                    try:
                        rr = wx.SendFiles(str(QR_PATH), who=who)
                        LOG.info('qr sent who=%s result=%s', who, rr)
                    except Exception as e:
                        LOG.warning('qr send failed: %r', e)
                else:
                    send_reply(who, '机器人二维码尚未生成（管理员先执行生成脚本）。')
                return
            res = ask_bridge(cfg, text, who, who if is_group else '')
            reply = res.get('reply') or ''
            if not res.get('ok') and not reply:
                reply = '处理失败：' + str(res.get('error') or '未知错误')
            if reply: send_reply(who, reply)
            LOG.info('handled who=%s ok=%s model=%s elapsed=%s', who, res.get('ok'), res.get('model'), res.get('elapsed_s'))
        except Exception as e:
            LOG.exception('callback error: %s', e)
    return on_all

def run_once(cfg):
    import win32gui, psutil
    from wechatauto import WeChat
    from wechatauto.guia import WeChatGUI
    hwnd, pid, title, rect = find_main_window()
    LOG.info('found Weixin hwnd=%s pid=%s title=%s rect=%s', hwnd, pid, title, rect)
    restore_window(hwnd)
    wx = WeChat(gui=WeChatGUI(hwnd=hwnd))
    info = wx._db.get_self_info() or {}
    LOG.info('account nick=%s wxid=%s', info.get('nick_name') or wx.nickname, info.get('username') or wx.who)
    on_all = make_handler(cfg, wx, hwnd)
    r = wx.AddListenAll(on_all, discover=True)
    LOG.info('AddListenAll: %s', r)
    wx.StartListening()
    try:
        while True:
            time.sleep(3)
            if not psutil.pid_exists(pid) or not win32gui.IsWindow(hwnd):
                LOG.warning('Weixin process/window gone; restarting adapter session')
                break
            if not psutil.pid_exists(pid): break
    finally:
        try: wx.StopListening(True)
        except Exception: pass

def main():
    patch_search_input()
    from wechatauto.param import WxParam
    WxParam.ENABLE_FILE_LOGGER = False
    setup_logging()
    cfg = load_cfg()
    LOG.info('wechat-adapter starting (pid=%s)', os.getpid())
    while True:
        try:
            run_once(cfg)
        except KeyboardInterrupt:
            LOG.info('stopped by user'); break
        except Exception as e:
            LOG.exception('adapter cycle failed: %s', e)
        time.sleep(8)

if __name__ == '__main__':
    main()
