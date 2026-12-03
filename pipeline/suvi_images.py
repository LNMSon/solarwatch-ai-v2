"""SWPC Level-2 SUVI composites. Report exposure-window start, not HTTP Date."""
from datetime import UTC,datetime
from io import BytesIO
import re
from PIL import Image,UnidentifiedImageError
from .config import BASE,fetch,observation,clock
from .providers import records

def capture(path,w,now):
    if type(path) is not str: return None
    match=re.fullmatch(rf'/images/animations/suvi/primary/{w}/or_suvi-l2-ci{w}_g\d+_s(\d{{8}}T\d{{6}}Z)_e(\d{{8}}T\d{{6}}Z)_v[\d-]+\.png',path)
    if not match: return None
    try: start,end=(datetime.strptime(v,'%Y%m%dT%H%M%SZ').replace(tzinfo=UTC) for v in match.groups())
    except ValueError: return None
    return start if start<=end<=now else None

def indexed(raw,w,now):
    return max(((t,r['url']) for r in records(raw) if (t:=capture(r.get('url'),w,now))),default=None)

def render_png(raw,start,fetched):
    if not isinstance(raw,bytes): raise ValueError('not an image')
    with Image.open(BytesIO(raw)) as im:
        if im.format!='PNG' or im.width!=im.height or not 768<=im.width<=4096: raise ValueError('invalid dimensions or format')
        if start is None: start=clock(im.info.get('DATE-OBS'),fetched)
        if not start: raise ValueError('unknown capture')
        im.load(); rgb=im.convert('RGB').resize((768,768),Image.Resampling.LANCZOS)
        if all(lo==hi for lo,hi in rgb.getextrema()): raise ValueError('blank image')
        buf=BytesIO(); rgb.save(buf,'WEBP',quality=84,method=6); return start,buf.getvalue()

def image(w,index,download=fetch):
    selected=indexed(index.data,w,index.at); start,path=selected or (None,f'/images/animations/suvi/primary/{w}/latest.png')
    ix=observation(f'index_{w}',index.url,start,index.at,30,index.http)
    r=download(BASE+path,True); output=None
    try:
        if r.http!=200: raise ValueError('source unavailable')
        start,output=render_png(r.data,start,r.at)
    except (OSError,ValueError,UnidentifiedImageError,Image.DecompressionBombError):
        start=None
    obs=observation(f'suvi_{w}',r.url,start,r.at,30,r.http)
    item=dict(wavelength=w,path=f'images/suvi-{w}.webp' if output else None,observation=obs)
    if not output:
        item['reason'] = 'Invalid source image or capture time' if r.http == 200 else 'Source image unavailable'
    return item,ix,output
