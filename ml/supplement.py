"""Post-review cohort diagnostics only. No fitting, selection, unlock or changes to the original evidence."""
import hashlib,json
from datetime import date
from itertools import product
import numpy as np
from .build_dataset import EVID,OUT,minute
from .evaluate import frozen_predictor,metrics
from .train import RUN,frozen
from pipeline.features import eligible,paired_v1


def digest(path):
    with path.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()


def native_grid(d,protocol,manifest):
    bounds=[minute(date.fromisoformat(protocol[k])) for k in ('train_end_exclusive','validation_end_exclusive','end_exclusive')]
    times=np.arange(bounds[1]+4320,bounds[2]-360,60); raw=d['stream'];origin=int(d['origin']);events=d['events'];eps=d['episode'];cross=set()
    for edge in bounds[:2]:cross.update(set(eps[events<edge])&set(eps[events>=edge]))
    qualified={minute(date.fromisoformat(r['date']))//1440 for r in manifest if r['product']=='catalog' and 'sha256' in r}
    labels=[];paired=[];covered=[];recent=[];peak=[]
    for t in times:
        i=t-origin;a,b=raw[i-1440:i].T;lo,hi=np.searchsorted(events,[t,t+360],side='right');observable=all(day in qualified for day in range(t//1440,(t+360)//1440+1)) and np.isfinite(raw[i:i+361,1]).all();purged=bool(cross.intersection(eps[lo:hi]));labels.append(int(hi>lo) if observable and not purged else -1);paired.append(paired_v1(a,b) if not purged else np.full(3,np.nan));covered.append(eligible(b) and not purged);recent.append(np.isfinite(b[-10:]).any());peak.append(np.nanmax(b[-60:]) if np.isfinite(b[-60:]).any() else np.nan)
    return times,np.array(labels),np.array(paired),np.array(covered),np.array(recent),np.array(peak)


def summarize(times,y,pred,cuts,champ,bc,bp):
    # Both cohorts use the exact original non-overlapping block origin and joint draws.
    matched=np.logical_and.reduce([np.isfinite(p) for p in pred.values()]);m=matched&(y>=0);anchor=int(times[m].min());block=(times-anchor)//10080
    base={};cis={};pair={};draws={}
    for cohort in ('matched','native'):
        base[cohort]={};cis[cohort]={};pair[cohort]={}
        for n,p in pred.items():
            valid=(matched if cohort=='matched' else np.isfinite(p)); ix=np.flatnonzero(valid&(y>=0));base[cohort][n]=dict(metrics(y[ix],p[ix],cuts[n],np.mean((bc[ix]-y[ix])**2),np.mean((bp[ix]-y[ix])**2)),issued=int(valid.sum()),scheduled=len(y));draws[cohort,n]=({},[])
        population=matched if cohort=='matched' else np.logical_or.reduce([np.isfinite(p) for p in pred.values()])
        groups=[np.flatnonzero((block==i)&population&(y>=0)) for i in np.unique(block[population&(y>=0)])];rng=np.random.default_rng(4201)
        for _ in range(1000):
            idsamp=np.concatenate([groups[j] for j in rng.integers(0,len(groups),len(groups))])
            for n,p in pred.items():
                ix=idsamp[np.isfinite(p[idsamp])];yt=y[ix];r=metrics(yt,p[ix],cuts[n],np.mean((bc[ix]-yt)**2),np.mean((bp[ix]-yt)**2))
                sample,delta=draws[cohort,n];
                for field,value in r.items():
                    if field not in ('bins','n','positive') and value is not None:sample.setdefault(field,[]).append(value)
                common=ix[np.isfinite(pred[champ][ix])];delta.append(np.mean((pred[champ][common]-y[common])**2-(p[common]-y[common])**2))
    for (cohort,n),(sample,delta) in draws.items():
        ci=lambda x:np.quantile(x,[.025,.975]).tolist();cis[cohort][n]={k:ci(v) for k,v in sample.items()};pair[cohort][n]=ci(delta)
    return base,cis,pair,matched,anchor


def main():
    import gzip
    files={k:EVID/f'sprint2-{k}.json' for k in ('protocol','splits','holdout','validation-lock')};obj={k:json.loads(f.read_bytes()) for k,f in files.items()};lock=obj['validation-lock'];original=obj['holdout'];champ=lock['candidate'];assert original['lock_sha256']==digest(files['validation-lock']) and digest(OUT/'issues.npz')==lock['dataset_sha256'] and all(digest(RUN/n)==h for n,h in lock['artifacts'].items());manifest=gzip.decompress((EVID/'sprint2-manifest.json.gz').read_bytes());assert hashlib.sha256(manifest).hexdigest()==obj['splits']['manifest_sha256']
    d=np.load(OUT/'issues.npz');test=d['split']==2;t,y,v,covered,recent,peak=native_grid(d,obj['protocol'],json.loads(manifest));assert np.array_equal(t[covered],d['times'][test]) and np.array_equal(y[covered],d['y'][test]);predict,_,refit=frozen_predictor(lock);raw=d['stream'];indices=t-int(d['origin']);pred0=predict(d['tab'][test],d['seq'][test],d['v1'][test]);cuts=lock['thresholds']|{n:c['threshold'] for n,c in lock['models'].items()};pred={n:np.full(len(t),np.nan) for n in pred0}
    for n,p in pred0.items():pred[n][covered]=p
    def paired_scores(vv):
        ok=np.isfinite(vv).all(1);pv=np.full(len(vv),np.nan)
        if ok.any():pv[ok]=refit.predict_proba(vv[ok])[:,1]
        return {'v1_refit':pv,'v1_frozen':frozen(vv)}
    pred.update(paired_scores(v));bc=np.full(len(t),lock['baseline_prevalence']);bp=np.array(lock['persistence_rates'])[(peak>=1e-5).astype(int)];bp[covered]=pred['persistence'][covered] # exact frozen transform on the original comparison grid
    performance,cis,paired,matched,anchor=summarize(t,y,pred,cuts,champ,bc,bp)
    for n,m in performance['matched'].items():assert abs(m['brier']-original['performance']['matched'][n]['brier'])<1e-12
    for n,bounds in original['paired_candidate_minus_model_brier_ci'].items():np.testing.assert_allclose(paired['matched'][n],bounds,rtol=0,atol=1e-12)
    drop=np.random.default_rng(1307).random(len(raw))<.5; stress=[]
    for bscale,ascale,dropout in product((.98,1.02),(.6353,1.3647),(False,True)):
        a=raw[:,0]*ascale
        if dropout:a[drop]=np.nan
        vv=np.stack([paired_v1(a[i-60:i],raw[i-60:i,1]*bscale) for i in indices]);pr=paired_scores(vv);available_pairs=np.isfinite(vv).all(1)
        for n in (*pr,champ):
            for cohort in ('matched','available'):
                domain=matched&available_pairs if cohort=='matched' else np.ones(len(t),bool);old=pred[n];eligible_new=np.isfinite(pr[n]) if n in pr else covered;k=domain&eligible_new&(y>=0);k0=domain&np.isfinite(old)&(y>=0)
                if n==champ: # Frozen raw-B rerun is identical; only the population accounting changes.
                    prior=next(r for r in original['stress'] if (r['model'],r['subset'],r['a_scale'],r['b_scale'],r['dropout'])==(n,cohort,ascale,bscale,dropout));assert prior['scored']==int(k.sum());db,di=prior['brier_delta'],prior['bias_delta']
                elif k.any() and k0.any():
                    error=pr[n][k]-y[k];ref=old[k0]-y[k0];db=float(np.mean(error**2)-np.mean(ref**2));di=float(error.mean()-ref.mean())
                else:db=di=None
                stress.append(dict(model=n,subset=cohort,a_scale=ascale,b_scale=bscale,dropout=dropout,input_eligible=int(domain.sum()),issued=int((domain&eligible_new).sum()),reference_issued=int((domain&np.isfinite(old)).sum()),scored=int(k.sum()),brier_delta=db,bias_delta=di))
    result=dict(inputs={k:digest(f) for k,f in files.items()},scheduled=len(t),candidate_retrospective=int(covered.sum()),candidate_recent=int((covered&recent).sum()),candidate_recent_scored=int((covered&recent&(y>=0)).sum()),stale_epoch_minutes=t[covered&~recent].tolist(),matched_input=int(matched.sum()),block_origin=anchor,performance=performance,metric_ci=cis,paired_candidate_minus_model_brier_ci=paired,stress=stress)
    (EVID/'sprint2-supplement.json').write_text(json.dumps(result,indent=2,allow_nan=False)+'\n');print({k:v for k,v in result.items() if k not in ('performance','metric_ci','paired_candidate_minus_model_brier_ci','stress')})

if __name__=='__main__':main()
