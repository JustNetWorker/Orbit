#!/usr/bin/env python3
"""Build a single self-hosted, offline asset using only the Python standard library."""
from pathlib import Path
import hashlib, json
ROOT=Path(__file__).resolve().parent
def read(name):return (ROOT/'src'/name).read_text(encoding='utf-8')
def once(s,marker,replacement):
    if s.count(marker)!=1: raise ValueError(f'Expected exactly one {marker}')
    return s.replace(marker,replacement)
def as_script_string(s):
    return json.dumps(s,ensure_ascii=False).replace('<',r'\u003c').replace('\u2028',r'\u2028').replace('\u2029',r'\u2029')
def build():
    settings=read('settings.js')
    desk=once(read('desk.html'),'/* ORBIT_RELEASE_CSS */',read('driver-center.css'))
    desk=once(desk,'/* ORBIT_RELEASE_MODULES */',';\n'.join([settings,read('theme-studio.js'),read('driver-center.js')])+';')
    panel=once(read('panel.js'),'/* ORBIT_DESK_HTML */',as_script_string(desk))
    out=once(read('wrapper.html'),'/* ORBIT_SETTINGS_SOURCE */',settings)
    out=once(out,'/* ORBIT_PANEL_SOURCE */',as_script_string(panel))
    dst=ROOT/'dist'/'orbit.html'
    dst.parent.mkdir(exist_ok=True)
    dst.write_bytes(out.encode('utf-8'))
    (dst.parent/"SHA256SUMS").write_bytes((hashlib.sha256(dst.read_bytes()).hexdigest()+"  orbit.html\n").encode("ascii"))
    return dst
if __name__=='__main__':print(build())
