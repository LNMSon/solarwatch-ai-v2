from datetime import UTC, datetime
from dataclasses import dataclass
import json
import time
import requests

BASE='https://services.swpc.noaa.gov'
PATHS={**{f'xray_{d}d':f'/json/goes/primary/xrays-{d}-day.json' for d in (1,7)},
       'flares':'/json/goes/primary/xray-flares-7-day.json','plasma':'/json/rtsw/rtsw_wind_1m.json',
       'magnetic':'/json/rtsw/rtsw_mag_1m.json','kp':'/products/noaa-planetary-k-index.json',
       'scales':'/products/noaa-scales.json','regions':'/json/solar_regions.json',
       **{f'index_{w}':f'/products/animations/suvi-primary-{w}.json' for w in (195,131,304)}}
LIMITS={'xray_1d':10,'xray_7d':10,'plasma':20,'magnetic':20,'kp':390,'scales':30,'regions':2160,'flares':1440}

def stamp(t): return t.astimezone(UTC).isoformat(timespec='seconds').replace('+00:00','Z')

def clock(v,now):
    if not isinstance(v,str): return None
    try:
        t=datetime.fromisoformat(v); t=t.replace(tzinfo=UTC) if t.tzinfo is None else t.astimezone(UTC)
        return t if t<=now else None
    except (ValueError,OverflowError): return None

def issue_status(t,issued,limit):
    if t is None or t>issued: return 'unavailable'
    return 'ok' if (issued-t).total_seconds()<=60*limit else 'stale'

def observation(key,url,t,fetched,limit,http,*,issued=None):
    age=(fetched-t).total_seconds()/60 if t is not None and fetched is not None else None
    return dict(source_name=key,source_url=url,observed_at_utc=stamp(t) if t else None,
                fetched_at_utc=stamp(fetched) if fetched else None,http_status=http,
                status='unavailable' if age is None or age<0 else issue_status(t,issued or fetched,limit),
                age_minutes=round(age,3) if age is not None and age>=0 else None)

@dataclass
class Fetch:
    url:str
    at:datetime
    http:int|None
    data:object
    error:str|None=None

def fetch(url,binary=False):
    status=None; cap=8_000_000; error=None
    for attempt in range(3):
        try:
            with requests.get(url,timeout=(10,10),stream=True,allow_redirects=False) as r:
                status=r.status_code
                if status in (429,500,502,503,504): raise requests.ConnectionError(f'HTTP {status}')
                if status!=200: raise ValueError(f'HTTP {status}')
                data=bytearray()
                for part in r.iter_content(65536):
                    if len(data)+len(part)>cap: raise ValueError('byte cap')
                    data.extend(part)
                def reject(v): raise ValueError(v)
                value=bytes(data) if binary else json.loads(data,parse_constant=reject)
                return Fetch(url,datetime.now(UTC),status,value)
        except (ValueError,requests.RequestException) as exc:
            error=type(exc).__name__+': '+str(exc)
            if not isinstance(exc,requests.RequestException) or attempt==2: break
            time.sleep(.25*2**attempt)
    return Fetch(url,datetime.now(UTC),status,None,error)
