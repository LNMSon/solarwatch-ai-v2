"""Frozen model features on the 1,440 minute timestamps strictly before issuance."""
from datetime import datetime,timedelta
import numpy as np

HORIZONS=(15,60,180,360,720,1440)
NAMES=tuple(f'{stat}_{w}m' for w in HORIZONS for stat in ('mean','max','min','std','p90','p20_elevation','slope','curvature'))+tuple(f'{stat}_{level}_{w}m' for w in (360,1440) for level in ('C1','C5','M1') for stat in ('duration','missing'))+tuple(f'{stat}_{level}' for level in ('C5','M1') for stat in ('peak','since_peak_minutes'))+('peak_decay_24h','coverage_1h','coverage_24h')
CHANNELS=('mean_log_b','background_relative','adjacent_difference','max_log_b','coverage')

def grid_end(issue):
    """Exclusive grid bound; a :00 sample is causal at :01, not at :00."""
    if issue.utcoffset()!=timedelta(0):raise ValueError('UTC issue required')
    return issue.replace(second=0,microsecond=0)+timedelta(minutes=bool(issue.second or issue.microsecond))

def minute_grid(samples,issue):
    result=np.full((1440,2),np.nan); seen=set(); start=int(grid_end(issue).timestamp()//60)-1440
    for r in samples:
        stamp=datetime.fromisoformat(r['at']).timestamp(); i=int(stamp//60)-start
        if not 0<=i<1440: continue
        if stamp%60 or i in seen: raise ValueError('ambiguous minute')
        seen.add(i);result[i]=r['a'],r['b']
    return result

def paired_v1(a,b):
    w=np.array((a[-60:],b[-60:]),dtype=float)
    if w.shape!=(2,60) or not np.all(np.isfinite(w)&(w>0)): return np.full(3,np.nan)
    z=np.log10(w);return np.array([z[0].mean(),z[1].mean(),z[1,-15:].mean()-z[1,:15].mean()])

def eligible(b):
    valid=np.isfinite(b)&(b>0); return bool(valid[-60:].sum()>=48 and valid.sum()>=1008)

def extract(b):
    b=np.asarray(b,dtype=float)
    if b.shape!=(1440,): raise ValueError('require exact 24h grid')
    valid=(b>0)&np.isfinite(b); z=np.full_like(b,np.nan);np.log10(b,out=z,where=valid); bg=np.percentile(z[valid],20) if valid.any() else np.nan; out=[]
    for w in HORIZONS:
        k=np.flatnonzero(valid[-w:]); v=z[-w:][k]
        if not len(v): out.extend([np.nan]*8);continue
        center=k-k.mean(); slope=np.dot(center,v-v.mean())/np.dot(center,center) if len(k)>1 else np.nan
        mid=w//2; halves=[]
        for mask in (k<mid,k>=mid):
            x=k[mask]; y=v[mask]; x=x-x.mean() if len(x) else x; halves.append(np.dot(x,y)/np.dot(x,x) if len(x)>1 else np.nan)
        out.extend((v.mean(),v.max(),v.min(),v.std(),np.percentile(v,90),np.percentile(v,20)-bg,slope,(halves[1]-halves[0])/max(1,mid)))
    for w in (360,1440):
        for level in (1e-6,5e-6,1e-5):out.extend((np.count_nonzero(b[-w:]>=level),w-valid[-w:].sum()))
    # Most recent independent threshold excursion peak, never bridge missing runs.
    for level in (5e-6,1e-5):
        ix=np.flatnonzero(valid&(b>=level));
        if len(ix):
            runs=np.flatnonzero(np.diff(ix)>1); last=ix[runs[-1]+1:] if len(runs) else ix; p=last[np.argmax(b[last])];out.extend((z[p],1440-p))
        else: out.extend((np.nan,np.nan))
    out.extend((z[np.flatnonzero(valid)[-1]]-np.max(z[valid]) if valid.any() else np.nan, valid[-60:].mean(),valid.mean()))
    bins=z.reshape(288,5); counts=valid.reshape(288,5).sum(1); mean=np.full(288,np.nan);np.divide(np.nansum(bins,axis=1),counts,out=mean,where=counts>0); maximum=np.max(np.where(np.isfinite(bins),bins,-np.inf),axis=1);maximum[counts==0]=np.nan
    diff=np.r_[np.nan,np.diff(mean)]; diff[1:][~(valid.reshape(288,5)[:-1,-1]&valid.reshape(288,5)[1:,0])]=np.nan
    return np.asarray(out),np.stack((mean,mean-bg,diff,maximum,counts/5))

def normalize(x,center,scale):
    return np.where(np.isfinite(x),(x-center)/scale,0).astype(np.float32)
