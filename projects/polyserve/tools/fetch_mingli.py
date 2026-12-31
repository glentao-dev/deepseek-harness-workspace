#!/usr/bin/env python3
"""Download all ZHENYI Mingli-AI v0.1.0 Release assets with resume + parallel curl workers."""
import argparse, concurrent.futures as cf, hashlib, json, os, subprocess, sys, threading, time, urllib.request

API = 'https://api.github.com/repos/ZHENYI-ORG/Mingli-AI/releases/tags/v0.1.0'
HEADERS = {'User-Agent': 'PolyServe-fetch/0.1'}

def api_get(url):
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=60) as r: return json.load(r)

def human(n):
    for u in ('B','KB','MB','GB','TB'):
        if n < 1024: return f'{n:.1f}{u}'
        n /= 1024
    return f'{n:.1f}PB'

def sha256(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for b in iter(lambda: f.read(1 << 20), b''): h.update(b)
    return h.hexdigest()

def fetch_one(a, dest, state, lock):
    mirrors = ['https://ghproxy.net/', 'https://gh-proxy.com/', '']
    name = a['name']; size = int(a['size']); url = a['browser_download_url']
    digest = (a.get('digest') or '').replace('sha256:', '')
    final = os.path.join(dest, name); part = final + '.part'
    if os.path.exists(final) and os.path.getsize(final) == size:
        if not digest or sha256(final) == digest:
            with lock: state['done'] += size; state['ok'].append(name)
            return True
    for attempt in range(1, 9):
        before = os.path.getsize(part) if os.path.exists(part) else 0
        mirror = mirrors[(attempt - 1) % len(mirrors)]
        cmd = ['curl.exe','-sS','-L','--fail','--connect-timeout','20','--max-time','3600',
               '--retry','2','--retry-delay','2','-C','-','-o',part,mirror + url]
        rcode = subprocess.run(cmd).returncode
        have = os.path.getsize(part) if os.path.exists(part) else 0
        with lock: state['bytes'] += max(0, have - before)
        if rcode == 0 and have == size:
            if digest:
                got = sha256(part)
                if got != digest:
                    print(f'[BAD-HASH] {name} want {digest} got {got}', flush=True)
                    os.replace(part, part + '.bad'); continue
            os.replace(part, final)
            with lock: state['done'] += size; state['ok'].append(name)
            print(f'[OK] {name} {human(size)}', flush=True); return True
        print(f'[retry {attempt}] {name} curl={rcode} have={human(have)}/{human(size)}', flush=True)
        time.sleep(min(3 * attempt, 20))
    with lock: state['failed'].append(name)
    return False

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--dest', required=True); ap.add_argument('--workers', type=int, default=6)
    ap.add_argument('--manifest', default=None); ap.add_argument('--only', nargs='*', default=None)
    a = ap.parse_args(); dest = os.path.abspath(a.dest); os.makedirs(dest, exist_ok=True)
    mf = os.path.join(dest, '_manifest.json')
    if a.manifest: assets = json.load(open(a.manifest, encoding='utf-8'))
    elif os.path.exists(mf): assets = json.load(open(mf, encoding='utf-8'))
    else:
        import urllib.request as _u
        req = _u.Request(API, headers=HEADERS)
        with _u.urlopen(req, timeout=60) as resp: assets = json.load(resp)['assets']
        json.dump(assets, open(mf, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    if a.only: assets = [x for x in assets if x['name'] in set(a.only)]
    total = sum(int(x['size']) for x in assets)
    state = {'bytes': 0, 'done': 0, 'ok': [], 'failed': []}; lock = threading.Lock()
    t0 = time.time(); last = t0
    with cf.ThreadPoolExecutor(max_workers=a.workers) as ex:
        futs = [ex.submit(fetch_one, x, dest, state, lock) for x in assets]
        while any(not f.done() for f in futs):
            time.sleep(10); now = time.time()
            if now - last >= 15:
                with lock: b = state['bytes']; done = state['done']
                print('[progress] %.2f/%.2f GB (%.1f%%) | %s/s | ok=%d/%d failed=%d' % (done/1e9, total/1e9, done*100/total, human(b/(now-t0)), len(state['ok']), len(assets), len(state['failed'])), flush=True); last = now
        results = [f.result() for f in futs]
    ok = sum(1 for r in results if r)
    print('[done] ok=%d/%d failed=%d -> %s' % (ok, len(assets), len(state['failed']), dest), flush=True)
    return 0 if ok == len(assets) else 1

if __name__ == '__main__': sys.exit(main())
