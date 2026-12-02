"""Bounded NOAA science XRS and edited daily catalogue acquisition. Run as module."""
import argparse, hashlib, io, json, re, time
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
import h5py
import numpy as np
import requests
from pipeline.catalog import onsets

ROOT=Path(__file__).resolve().parent; RAW=ROOT/'data_raw'; STUDY=ROOT.parents[1]/'study'
SCI='https://data.ngdc.noaa.gov/platforms/solar-space-observing-satellites/goes/goes{sat}/l2/data/xrsf-l2-avg1m_science/{month}/'
CAT='https://www.ngdc.noaa.gov/stp/space-weather/swpc-products/daily_reports/solar_event_reports/'

def flux(data,name,day,sat):
    with h5py.File(io.BytesIO(data)) as f:
        if f.attrs['id'].decode()!=name or f.attrs['platform'].decode()!=f'g{sat}' or f['time'].attrs['units']!=b'seconds since 2000-01-01 12:00:00 UTC': raise ValueError('invalid flux identity or clock')
        offset=(f['time'][:].astype(float)-(day-date(2000,1,1)).days*86400+43200)/60
        if not np.all(np.isfinite(offset)&(offset==np.floor(offset))&(offset>=0)&(offset<1440)) or not np.all(np.diff(offset)>0): raise ValueError('invalid minute coordinates')
        result=np.full((1440,2),np.nan)
        for j,k in enumerate(('xrsa','xrsb')):
            ds=f[k+'_flux']; v=ds[:]; q=f[k+'_flag'][:]
            if ds.attrs['units']!=b'W/m2' or v.shape!=q.shape or v.shape!=offset.shape: raise ValueError('invalid flux schema')
            ok=(q==0)&(v>0)&np.isfinite(v)&(v!=ds.attrs['_FillValue']);result[offset[ok].astype(int),j]=v[ok]
        return result

def get(url,cap):
    with requests.get(url,stream=True,timeout=(5,15)) as r:
        r.raise_for_status(); data=bytearray()
        for chunk in r.iter_content(65536):
            if len(chunk)+len(data)>cap: raise ValueError('response byte cap')
            data.extend(chunk)
        return bytes(data)

def run(start,end,workers):
    if not 0<=(end-start).days<=1100 or not 1<=workers<=8: raise ValueError('date or worker cap')
    RAW.mkdir(exist_ok=True); days=[start+timedelta(days=i) for i in range((end-start).days+1)]; manifest=RAW/'manifest.json'; prior=json.loads(manifest.read_text()) if manifest.exists() else []; cache={r['url']:r for r in prior if r.get('sha256')}; old={r['url']:r for r in json.loads((STUDY/'manifest.json').read_text()) if r.get('sha256')} if (STUDY/'manifest.json').exists() else {}; jobs=[]; directory_errors={}
    def listing(pair):
        month,sat=pair; url=SCI.format(sat=sat,month=month)
        try: return pair,set(re.findall(r'href="(sci_xrsf-l2-avg1m_g\d+_d\d{8}_v[\d-]+\.nc)"',get(url,100000).decode()))
        except (ValueError,requests.RequestException) as e: directory_errors[url]=str(e);return pair,set()
    with ThreadPoolExecutor(workers) as pool:
        indexes=dict(pool.map(listing,[(m,s) for m in sorted({d.strftime('%Y/%m') for d in days}) for s in (16,18,19)]))
        for d in days:
            day=d.strftime('%Y%m%d'); month=d.strftime('%Y/%m'); name=day+'events.txt'; jobs.append((d,None,name,CAT+month+'/'+name))
            # Choose one spacecraft per UTC day, never splice instruments to fill a gap.
            found=False
            for sat in ((16,18,19) if d<date(2025,4,7) else (19,18,16)):
                names=[n for n in indexes[month,sat] if '_d'+day+'_' in n];
                if names:
                    name=max(names,key=lambda n:tuple(map(int,n.split('_v')[1][:-3].split('-'))));jobs.append((d,sat,name,SCI.format(sat=sat,month=month)+name));found=True;break
            if not found: jobs.append((d,0,'',None))
        def download(job):
            d,sat,name,url=job; row=dict(date=d.isoformat(),product='flux' if sat is not None else 'catalog',satellite=sat,file=name,url=url)
            if not url: return dict(row,error='no qualified listing')
            try:
                p=RAW/name; source='NOAA'; cap=600000 if sat else 100000
                receipt=p.with_suffix(p.suffix+'.receipt'); retained=json.loads(receipt.read_bytes()) if receipt.exists() else None
                if retained and retained['url']==url:cache[url]=retained
                if url in cache and p.exists(): data=p.read_bytes(); source='verified local'; expected=cache[url]['sha256']
                elif url in old and (STUDY/'raw'/name).exists(): data=(STUDY/'raw'/name).read_bytes();source='verified prior receipt';expected=old[url]['sha256']
                else: data=get(url,cap); expected=None
                digest=hashlib.sha256(data).hexdigest()
                if expected and digest!=expected: raise ValueError('cached hash mismatch')
                if sat:
                    x=flux(data,name,d,sat); row.update(version=name.split('_v')[1][:-3],valid_b=int(np.isfinite(x[:,1]).sum()),valid_a=int(np.isfinite(x[:,0]).sum()),quality='individual band flag == 0')
                else: row['event_count']=len(onsets(data,d))
                if source!='verified local': tmp=p.with_suffix('.part');tmp.write_bytes(data);tmp.replace(p)
                record=dict(row,bytes=len(data),sha256=digest,source=source,verified_at=datetime.now(UTC).isoformat())
                tmp=receipt.with_suffix('.receipt.part');tmp.write_text(json.dumps(record));tmp.replace(receipt)
                return record
            except Exception as e: return dict(row,error=f'{type(e).__name__}: {e}')
        rows=list(pool.map(download,jobs))
    combined={(r['date'],r['product']):r for r in prior+rows}; tmp=manifest.with_suffix('.part'); tmp.write_text(json.dumps(list(combined.values()),indent=1));tmp.replace(manifest)
    print(json.dumps(dict(start=str(start),end=str(end),days=len(days),qualified=sum('sha256' in r for r in rows),downloaded_bytes=sum(r['bytes'] for r in rows if r.get('source')=='NOAA'),errors=[r for r in rows if 'error' in r][:8],directory_failure_count=len(directory_errors),directory_examples=list(directory_errors.items())[:2])))

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--start',required=True,type=date.fromisoformat);p.add_argument('--end',required=True,type=date.fromisoformat);p.add_argument('--workers',type=int,default=8);a=p.parse_args();t=time.monotonic();run(a.start,a.end,a.workers); print('wall_seconds',time.monotonic()-t)
