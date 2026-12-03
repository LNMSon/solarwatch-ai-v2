"""Collect independently clocked NOAA observations and write a private staging bundle."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC,datetime
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from .aggregate import aggregate
from .config import BASE,PATHS,fetch,clock,issue_status
from .schemas import validate
from .consistency import validate_xrs
from .suvi_images import image

def encoded(value): return (json.dumps(value,separators=(',',':'),allow_nan=False,ensure_ascii=False)+'\n').encode()

def context(feeds,issued):
    from .providers import pairs, DAY
    from .config import stamp
    r=feeds['xray_7d']
    return dict(generated_at_utc=stamp(issued),url=r.url,http=r.http,fetched_at=stamp(r.at),samples=pairs(r.data,r.at,window=7*DAY))

def run(out):
    with ThreadPoolExecutor(max_workers=6) as pool:
        feeds=dict(zip(PATHS,pool.map(fetch,[BASE+p for p in PATHS.values()])))
        def collect_image(w):
            def download(url,binary):
                nonlocal source
                source=fetch(url,binary); return source
            source=None
            item,index,blob=image(w,feeds[f'index_{w}'],download)
            return item,index,blob,source.data if blob else None
        images=list(pool.map(collect_image,(195,131,304)))
    issued=datetime.now(UTC).replace(microsecond=0)
    snapshot,buffer=aggregate(feeds,issued); files={}
    import hashlib
    files['verification-context.json']=encoded(context(feeds,issued))
    buffer['evidence_sha256']=hashlib.sha256(files['verification-context.json']).hexdigest()
    for item,index,blob,original in images:
        for src in (index,item['observation']):
            src['status']=issue_status(clock(src['observed_at_utc'],issued),issued,30)
        snapshot['sources'].extend([index,item['observation']]); snapshot['suvi'].append(item)
        if blob:
            files[item['path']]=blob
            files[f"suvi-proof/{item['wavelength']}.png"]=original
    validate('Snapshot',snapshot); validate('Buffer',buffer)
    validate_xrs(snapshot,buffer)
    files['xrays_1m_24h.json']=encoded(buffer); files['snapshot.json']=encoded(snapshot)
    if len(files['snapshot.json'])>=200000: raise ValueError('snapshot exceeds byte budget')
    out.mkdir(parents=True,exist_ok=True)
    with TemporaryDirectory(dir=out) as tmp:
        for name,data in files.items():
            path=Path(tmp)/name; path.parent.mkdir(exist_ok=True); path.write_bytes(data)
        for name in files:
            dest=out/name; dest.parent.mkdir(exist_ok=True); os.replace(Path(tmp)/name,dest)
    for w in (195,131,304):
        for name in (f'images/suvi-{w}.webp', f'suvi-proof/{w}.png'):
            if name not in files: (out/name).unlink(missing_ok=True)
    for src in snapshot['sources']: print(json.dumps(src,ensure_ascii=False))
    for name,data in files.items(): print(f'{name}: {len(data)} bytes')

if __name__=='__main__':
    parser=argparse.ArgumentParser(); parser.add_argument('--out',required=True,type=Path); run(parser.parse_args().out)
