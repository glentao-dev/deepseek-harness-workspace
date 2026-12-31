"""Hardware probe (RAM via ctypes, GPUs/VRAM via llama-server --list-devices)."""
from __future__ import annotations
import ctypes, re, subprocess
from pathlib import Path

class _MEMORYSTATUSEX(ctypes.Structure):
    _fields_ = [('dwLength', ctypes.c_ulong), ('dwMemoryLoad', ctypes.c_ulong),
                ('ullTotalPhys', ctypes.c_ulonglong), ('ullAvailPhys', ctypes.c_ulonglong),
                ('ullTotalPageFile', ctypes.c_ulonglong), ('ullAvailPageFile', ctypes.c_ulonglong),
                ('ullTotalVirtual', ctypes.c_ulonglong), ('ullAvailVirtual', ctypes.c_ulonglong),
                ('ullAvailExtendedVirtual', ctypes.c_ulonglong)]

def memory():
    try:
        st = _MEMORYSTATUSEX(); st.dwLength = ctypes.sizeof(st)
        ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(st))
        return {'total_mib': round(st.ullTotalPhys / 2**20), 'avail_mib': round(st.ullAvailPhys / 2**20),
                'load_pct': int(st.dwMemoryLoad)}
    except Exception as e:
        return {'error': str(e)}

def gpus(llama_server):
    out = []
    try:
        p = subprocess.run([str(llama_server), '--list-devices'], capture_output=True, text=True, timeout=30,
                           encoding='utf-8', errors='replace')
        for line in (p.stdout + p.stderr).splitlines():
            m = re.match(r'\s*(\S+):\s*(.+?)\s+\((\d+) MiB,\s*(\d+) MiB free\)', line)
            if m:
                out.append({'id': m.group(1), 'name': m.group(2).strip(), 'total_mib': int(m.group(3)), 'free_mib': int(m.group(4))})
    except Exception as e:
        out.append({'error': str(e)})
    return out

def size_gib(path):
    p = Path(path)
    if not p.exists(): return 0.0
    if p.is_file(): return p.stat().st_size / 2**30
    return sum(f.stat().st_size for f in p.rglob('*') if f.is_file()) / 2**30
