"""Exclusive on-demand model manager with idle unload (Strata-like policy)."""
from __future__ import annotations
import threading, time
from .backends import BackendError, make_backend, tail

class ManagerError(RuntimeError): pass

class ModelManager:
    def __init__(self, cfg):
        self.cfg = cfg; self.server = cfg['server']
        self.backends = {mid: make_backend(mid, m, self.server) for mid, m in cfg['models'].items()}
        self.lock = threading.RLock(); self.cv = threading.Condition(self.lock)
        self.current = None; self.inflight = 0; self.last_used = 0.0; self.loaded_at = 0.0
        self.state = 'idle'; self.last_error = ''; self.switches = 0; self.requests = 0
        self._stop = threading.Event()
        self._reaper = threading.Thread(target=self._reap_loop, name='polyserve-reaper', daemon=True)
        self._reaper.start()

    def model_cfg(self, model_id):
        if model_id in self.backends: return self.cfg['models'][model_id]
        # allow aliases: match the last path segment
        for mid, m in self.cfg['models'].items():
            if m.get('alias') == model_id: return m
        raise ManagerError(f'unknown model: {model_id}')

    def resolve_id(self, model_id):
        if model_id in self.backends: return model_id
        for mid, m in self.cfg['models'].items():
            if m.get('alias') == model_id: return mid
        return None

    def acquire(self, model_id):
        mid = self.resolve_id(model_id)
        if mid is None: raise ManagerError(f'unknown model: {model_id}')
        backend = self.backends[mid]
        with self.cv:
            # Wait for in-flight requests on the current model to drain before switching.
            while self.inflight > 0 and self.current != mid:
                self.cv.wait(timeout=1.0)
            if self.current == mid and backend.is_alive() and backend.probe():
                self.inflight += 1; self.last_used = time.time(); self.requests += 1
                return mid, backend
            # stop current
            if self.current is not None and self.current != mid:
                old = self.backends.get(self.current)
                if old:
                    self.state = f'stopping {self.current}'
                    try: old.stop()
                    except Exception: pass
                self.current = None
            elif self.current == mid:
                try: backend.stop()
                except Exception: pass
                self.current = None
            # enforce max_loaded = 1 (only 1 backend is ever kept warm)
            if not backend.is_alive() or not backend.probe():
                self.state = f'loading {mid}'
                t0 = time.time()
                try:
                    backend.start(); backend.wait_ready(mid and self.cfg['models'][mid].get('start_timeout_s', self.server['start_timeout_s']))
                except Exception as e:
                    self.last_error = str(e); self.state = 'error'
                    try: backend.stop()
                    except Exception: pass
                    raise ManagerError(str(e))
                self.switches += 1; self.loaded_at = time.time()
                print(f'[polyserve] loaded {mid} in {self.loaded_at - t0:.1f}s', flush=True)
            self.current = mid; self.inflight += 1; self.last_used = time.time(); self.requests += 1
            self.state = 'ready'; self.last_error = ''
            return mid, backend

    def release(self, model_id=None):
        with self.cv:
            if self.inflight > 0: self.inflight -= 1
            self.last_used = time.time(); self.cv.notify_all()

    def unload(self, model_id=None, force=True):
        with self.cv:
            if model_id and self.current and model_id not in (self.current, self.resolve_id(model_id)): return False
            if self.inflight > 0 and not force: return False
            if self.current is not None:
                b = self.backends.get(self.current)
                if b:
                    try: b.stop()
                    except Exception: pass
                self.current = None; self.state = 'idle'
                if self.inflight > 0: self.inflight = 0
                self.cv.notify_all(); return True
            return False

    def _reap_loop(self):
        while not self._stop.wait(5.0):
            try:
                if not self.cv.acquire(timeout=0.1): continue
                try:
                    if self.current and self.inflight == 0:
                        ttl = self.cfg['models'][self.current].get('ttl_s', self.server['idle_ttl_s'])
                        if ttl and time.time() - self.last_used > ttl:
                            print(f'[polyserve] idle unload {self.current} after {ttl}s', flush=True)
                            self.unload(self.current)
                finally: self.cv.release()
            except Exception: pass

    def shutdown(self):
        self._stop.set()
        try: self.unload(None, force=True)
        except Exception: pass

    def status(self):
        if not self.lock.acquire(timeout=0.05):
            return {'state': self.state, 'current': self.current, 'inflight': self.inflight, 'switches': self.switches, 'requests': self.requests}
        try:
            return {'state': self.state, 'current': self.current, 'inflight': self.inflight, 'requests': self.requests,
                    'switches': self.switches, 'last_error': self.last_error, 'loaded_at': self.loaded_at,
                    'last_used': self.last_used, 'idle_ttl_s': self.server['idle_ttl_s'],
                    'models': {mid: b.status() for mid, b in self.backends.items()}}
        finally: self.lock.release()
