"""NOAA product-specific decoding; each clock belongs to its own instrument."""
from collections import defaultdict
from datetime import datetime,timedelta
import math
import re
import numpy as np
from .config import clock,stamp

DAY=timedelta(days=1)

def records(raw): return (r for r in raw if type(r) is dict) if type(raw) is list else ()

def number(v,lo=-math.inf,hi=math.inf):
    if type(v) not in (float,int,str): return None
    try: n=float(v)
    except (ValueError,OverflowError): return None
    return n if math.isfinite(n) and lo<=n<=hi else None

def integer(v,lo=1,hi=100000):
    n=number(v,lo,hi); return int(n) if n is not None and n.is_integer() else None

def text(v): return v if type(v) is str and v.strip() else None

def pairs(raw,now,*,window=DAY):
    bands={'0.05-0.4nm':'a','0.1-0.8nm':'b'}; grouped=defaultdict(dict)
    for r in records(raw):
        t=clock(r.get('time_tag'),now); sat=integer(r.get('satellite')); band=r.get('energy'); f=number(r.get('flux'),0)
        if not t or t<=now-window or t.second or t.microsecond or not sat or not isinstance(band,str) or band not in bands: continue
        flags=[r[k] for k in ('electron_contaminaton','electron_contamination') if k in r]
        if not f or not flags or any(flag is not False for flag in flags): f=None
        bucket=grouped[t,sat]; key=bands[band]; bucket[key]=f if bucket.get(key,f)==f else None
    by_time=defaultdict(list)
    for (t,sat),b in grouped.items():
        if b.get('b'): by_time[t].append(dict(at=stamp(t),satellite=sat,a=b.get('a'),b=b['b']))
    return [by_time[t][0] for t in sorted(by_time) if len(by_time[t])==1]

def buckets(rows,minutes):
    result={}
    for r in rows: result[int(datetime.fromisoformat(r['at']).timestamp())//(60*minutes)]=r
    return list(result.values())

def trend(rows,now,fresh):
    # Evaluate against wall clock, not a conveniently complete older interval.
    edge=now.replace(second=0,microsecond=0); start=edge-timedelta(minutes=14)
    selected={r['at']:r for r in rows if stamp(start)<=r['at']<=stamp(edge)}
    data=[selected[k] for k in sorted(selected)]
    out=dict(direction='unknown',sample_count=len(data),delta_log10=None,slope_log10_per_min=None)
    if not fresh or len(data)<10 or len({r['satellite'] for r in data})!=1: return out
    x=np.array([(datetime.fromisoformat(r['at'])-start).total_seconds()/60 for r in data]); y=np.log10([r['b'] for r in data])
    if x[0]>1 or x[-1]<13 or max(np.diff(x))>3: return out
    slope=float(np.polyfit(x,y,1)[0]); return dict(direction='rising' if slope>=.01 else 'falling' if slope<=-.01 else 'steady',sample_count=len(data),delta_log10=float(y[-1]-y[0]),slope_log10_per_min=slope)

def flare_class(flux):
    for code,bound in [('X',1e-4),('M',1e-5),('C',1e-6),('B',1e-7),('A',1e-8)]:
        if flux>=bound or code=='A': return f'{code}{flux/bound:.1f}'

def wind(raw,now,magnetic,*,fetched):
    fields=[('bt','Bt','nT',0),('bz_gsm','Bz GSM','nT',-math.inf)] if magnetic else [('proton_speed','Speed','km/s',0),('proton_density','Density','p/cm³',0),('proton_temperature','Temperature','K',0)]
    series=[{} for _ in fields]
    for r in records(raw):
        t=clock(r.get('time_tag'),fetched); src=text(r.get('source'))
        if not t or not now-DAY<t or not src or r.get('active') is not True or r.get('overall_quality')!=0: continue
        for rows,(key,name,unit,lo) in zip(series,fields):
            n=number(r.get(key),lo)
            if n is not None and (key!='proton_speed' or n>0):
                p=dict(at=stamp(t),value=n,instrument=src); rows[t]=p if rows.get(t,p)==p else None
    result=[]
    for data,(_,name,unit,_) in zip(series,fields):
        rows=[data[t] for t in sorted(data) if data[t] is not None]; vals=[r['value'] for r in rows]
        result.append(dict(name=name,unit=unit,latest=rows[-1] if rows else None,min_24h=min(vals,default=None),max_24h=max(vals,default=None),trace_15m=buckets(rows,15)))
    return result

def flares(raw,now,*,fetched):
    out=[]
    for r in records(raw):
        b=clock(r.get('begin_time'),fetched); m=clock(r.get('max_time'),fetched); e=clock(r.get('end_time'),fetched)
        if not b or b<now-timedelta(days=7) or (m and m<b) or (e and e<(m or b)): continue
        cls=text(r.get('max_class')); cls=cls if cls and re.fullmatch(r'[ABCMX]\d+(?:\.\d+)?',cls) else None
        out.append(dict(begin=stamp(b),max=stamp(m) if m else None,end=stamp(e) if e else None,max_class=cls,satellite=integer(r.get('satellite')),region=integer(r.get('region'))))
    return sorted(out,key=lambda f:f['begin'],reverse=True)

def regions(raw,now):
    rows=[(r,t.date().isoformat()) for r in records(raw) if (t:=clock(r.get('observed_date'),now))]; day=max((d for _,d in rows),default=None); found={}
    for r,d in rows:
        n=integer(r.get('region'))
        if d!=day or not n or not text(r.get('location')): continue
        item=dict(number=n,location=text(r.get('location')),hale=text(r.get('mag_class')),area=number(r.get('area'),0),**{s+'_probability':number(r.get(s+'_flare_probability'),0,100) for s in 'cmx'})
        found[n]=item if found.get(n,item)==item else None
    def complexity(r):
        h=(r['hale'] or '').upper(); return ('D' in h,'G' in h,'B' in h,r['area'] or 0)
    return dict(observed_date=day,regions=sorted(filter(None,found.values()),key=complexity,reverse=True))

def geomag(kraw,sraw,now):
    kp={}
    for r in records(kraw):
        t=clock(r.get('time_tag'),now); k=number(r.get('Kp'),0,9)
        if t and t>now-DAY and k is not None and integer(r.get('station_count')):
            p=dict(at=stamp(t),value=k,instrument='NOAA planetary Kp'); kp[t]=p if kp.get(t,p)==p else None
    series=[kp[t] for t in sorted(kp) if kp[t] is not None]; current=series[-1] if series else None
    s=sraw.get('0') if type(sraw) is dict else None; s=s if type(s) is dict else {}; t=clock(f"{s.get('DateStamp')}T{s.get('TimeStamp')}",now)
    scales={k:integer(s[k].get('Scale'),0,5) if type(s.get(k)) is dict else None for k in 'RSG'}
    if not t or None in scales.values(): t=scales=None
    lat=None
    if current and (now-datetime.fromisoformat(current['at'])).total_seconds()<=390*60:
        lat=f"Rough midnight oval guide: about {round(67-2*current['value'])}° magnetic latitude (67 − 2 × Kp). Assumes a typical dark, clear sky; not a local visibility forecast."
    return dict(current=current,peak_24h=max((r['value'] for r in series),default=None),series=series,scales=scales,auroral_latitude_note=lat),t
