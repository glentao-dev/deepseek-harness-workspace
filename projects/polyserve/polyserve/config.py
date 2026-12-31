"""Configuration loading and path helpers for PolyServe."""
from __future__ import annotations
import json, os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_CONFIG = ROOT / 'config' / 'models.json'

def _expand(value):
    if isinstance(value, str):
        return value.replace('${ROOT}', str(ROOT)).replace('${HOME}', str(Path.home()))
    if isinstance(value, list):
        return [_expand(v) for v in value]
    if isinstance(value, dict):
        return {k: _expand(v) for k, v in value.items()}
    return value

def load_config(path=None):
    cfg_path = Path(path or os.environ.get('POLYSERVE_CONFIG') or DEFAULT_CONFIG)
    data = json.loads(cfg_path.read_text(encoding='utf-8-sig'))
    data = _expand(data)
    srv = data.setdefault('server', {})
    srv.setdefault('host', '127.0.0.1')
    srv.setdefault('port', 8090)
    srv.setdefault('max_loaded', 1)
    srv.setdefault('idle_ttl_s', 300)
    srv.setdefault('start_timeout_s', 240)
    srv.setdefault('request_timeout_s', 3600)
    srv.setdefault('log_dir', str(ROOT / 'logs'))
    models = data.setdefault('models', {})
    for name, m in models.items():
        m.setdefault('id', name)
        m.setdefault('ttl_s', srv['idle_ttl_s'])
        m.setdefault('context_length', 8192)
        m.setdefault('start_timeout_s', srv['start_timeout_s'])
        m.setdefault('kind', 'llm')
    data['_config_path'] = str(cfg_path)
    return data

def rel(path):
    """Resolve a path relative to the PolyServe root unless absolute."""
    p = Path(path)
    return p if p.is_absolute() else (ROOT / p)
