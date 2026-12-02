"""Construct chronologically locked hourly issue examples. Unknown labels are never zero."""
import hashlib,json
from collections import Counter
from datetime import date,timedelta
import numpy as np
from .acquire_multiyear import ROOT,RAW,flux
from pipeline.catalog import onsets
from pipeline.features import eligible,extract,paired_v1

OUT=ROOT/'data_processed'; EVID=ROOT.parent/'evidence'; epoch=date(1970,1,1)
def minute(d): return (d-epoch).days*1440

def build():
    protocol=json.loads((EVID/'sprint2-protocol.json').read_text()); bounds=[minute(date.fromisoformat(protocol[k])) for k in ('start','train_end_exclusive','validation_end_exclusive','end_exclusive')]; origin=bounds[0]; n=bounds[-1]-origin
    stream=np.full((n,2),np.nan); cat=np.zeros(n//1440,bool); events=[]; sats=np.zeros(n//1440,int); manifest=json.loads((RAW/'manifest.json').read_text()); errors=Counter()
    for r in manifest:
        day=date.fromisoformat(r['date']); i=minute(day)-origin
        if not 0<=i<n: continue
        if 'sha256' not in r: errors[r['product']]+=1;continue
        raw=(RAW/r['file']).read_bytes(); assert hashlib.sha256(raw).hexdigest()==r['sha256']
        if r['product']=='flux': stream[i:i+1440]=flux(raw,r['file'],day,r['satellite']); sats[i//1440]=r['satellite']
        else: ev=onsets(raw,day);cat[i//1440]=True;events.extend(ev)
    events=np.array(sorted(set(events)),dtype=int); eps=np.cumsum(np.r_[True,np.diff(events)>1440]) if events.size else np.array([],int); cross=set()
    for bound in bounds[1:-1]: cross.update(set(eps[events<bound])&set(eps[events>=bound]))
    times=[];tabs=[];seq=[];paired=[];ys=[];splits=[];info=[];previous=None
    for part,(lo,hi) in enumerate(zip(bounds,bounds[1:])):
        counts=Counter();captured=set(); candidates=range(lo+1440+(2880 if part else 0),hi-360,60)
        if previous is not None: assert candidates.start-1440-previous>=2880
        previous=candidates[-1]+360
        for t in candidates:
            counts['scheduled']+=1;i=t-origin; hist=stream[i-1440:i];a,b=hist.T
            if not eligible(b):continue
            counts['past_eligible']+=1; observable=cat[i//1440:(i+360)//1440+1].all() and np.all(np.isfinite(stream[i:i+361,1])); ix=np.arange(*np.searchsorted(events,[t,t+360],side='right'))
            if any(e in cross for e in eps[ix]): counts['episode_purged']+=1;continue
            y=int(len(ix)>0) if observable else -1
            if observable: captured.update(ix);counts['scored']+=1;counts['positive']+=y
            tab,s=extract(b);v=paired_v1(a,b);counts['paired_scored']+=int(observable and np.isfinite(v).all());times.append(t);tabs.append(tab);seq.append(s.astype('f4'));paired.append(v);ys.append(y);splits.append(part)
        info.append(dict(split=part,start=str(epoch+timedelta(days=lo//1440)),end_exclusive=str(epoch+timedelta(days=hi//1440)),**counts,scored_events=len(captured),scored_episodes=len(set(eps[sorted(captured)])),catalog_events=int(((events>=lo)&(events<hi)).sum())))
    OUT.mkdir(exist_ok=True); np.savez(OUT/'issues.npz',times=times,tab=tabs,seq=seq,v1=paired,y=ys,split=splits,events=events,episode=eps,stream=stream,origin=origin)
    days=[epoch+timedelta(days=origin//1440+i) for i in range(len(cat))]; months=sorted({d.strftime('%Y-%m') for d in days}); summary=dict(manifest_sha256=hashlib.sha256((RAW/'manifest.json').read_bytes()).hexdigest(),splits=info,errors=errors,spacecraft_days=Counter(map(int,sats)),switches=[(str(days[j]),int(sats[j])) for j in range(len(days)) if not j or sats[j]!=sats[j-1]],monthly={m:{'catalog':int(cat[mask].sum()),'flux':int((sats[mask]>0).sum())} for m in months if (mask:=np.array([d.strftime('%Y-%m')==m for d in days])).any()});(EVID/'sprint2-splits.json').write_text(json.dumps(summary,indent=2)+'\n');print(info)

if __name__=='__main__':build()
