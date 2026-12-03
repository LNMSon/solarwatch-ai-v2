"""Closed wire contract. No coercion, extras, nonfinite numbers or credential-bearing URLs."""
import math
import json
from pathlib import Path
import re
from datetime import datetime
from urllib.parse import urlsplit

_wire=json.loads((Path(__file__).resolve().parents[1]/'frontend/src/types/wire.json').read_text())
FIELDS=_wire['fields']
ENUMS=_wire['enums']

def validate(t, v, path='$'):
    if t.endswith('?'):
        if v is not None: validate(t[:-1],v,path)
        return
    if t.endswith('[]') and type(v) is list:
        for i,x in enumerate(v): validate(t[:-2],x,f'{path}[{i}]')
        return
    if t in FIELDS and type(v) is dict:
        fields=dict(k.split(':') for k in FIELDS[t].split())
        if t == 'Image' and v.get('path') is None:
            fields['reason'] = 'str'
            if not isinstance(v.get('reason'), str) or not v['reason'].strip() or not isinstance(v.get('observation'), dict) or v['observation'].get('status') != 'unavailable':
                raise ValueError(f'{path}: unavailable image requires an unavailable observation and reason')
        if v.keys()!=fields.keys(): raise ValueError(f'{path}: keys differ: {v.keys() ^ fields.keys()}')
        for k,s in fields.items(): validate(s,v[k],f'{path}.{k}')
        return
    if t in ENUMS and v in ENUMS[t]: return
    if t=='str' and type(v) is str and v: return
    if t=='utc' and isinstance(v,str) and re.fullmatch(r'\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ',v):
        datetime.fromisoformat(v); return
    if t=='url' and isinstance(v,str):
        u=urlsplit(v)
        if u.scheme=='https' and u.hostname and not (u.username or u.password or u.query or u.fragment): return
    if t=='null' and v is None: return
    if t=='int' and type(v) is int: return
    if type(v) in (float,int) and math.isfinite(v):
        if t=='num' or t=='nonnegative' and v>=0 or t=='positive' and v>0 or t=='prob' and 0<=v<=100 or t=='scale' and type(v) is int and 0<=v<=5: return
    raise ValueError(f'{path}: expected {t}')
