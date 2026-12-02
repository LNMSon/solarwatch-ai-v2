"""Single holdout unlock after verifying frozen selection and estimator digests."""
import hashlib,json,pickle
from itertools import product
import numpy as np
import lightgbm as lgb
import torch
from sklearn.metrics import average_precision_score,roc_auc_score
from .train import RUN,EVID,ROOT,OUT,SEEDS,Net,calibrated,frozen
from pipeline.features import NAMES,normalize,extract,eligible,paired_v1


def metrics(y,p,cut,bc,bp):
    if not len(y):return {}
    def div(a,b):return float(a/b) if b else None
    call=p>=cut; tp=int((call&(y==1)).sum());fp=int((call&(y==0)).sum());fn=int((~call&(y==1)).sum());tn=len(y)-tp-fp-fn;bs=float(np.mean((p-y)**2)); bins=[];ece=0.
    for k in range(10):
        take=np.minimum((p*10).astype(int),9)==k;n=int(take.sum());obs=float(y[take].mean()) if n else None;pred=float(p[take].mean()) if n else None
        if n:ece+=abs(obs-pred)*n/len(y)
        bins.append(dict(lower=k/10,n=n,predicted=pred,observed=obs))
    return dict(n=len(y),positive=int(y.sum()),brier=bs,bss_climatology=1-bs/bc if bc else None,bss_persistence=1-bs/bp if bp else None,pr_auc=float(average_precision_score(y,p)) if y.any() else None,roc_auc=float(roc_auc_score(y,p)) if np.unique(y).size==2 else None,ece=ece,bias=float((p-y).mean()),precision=div(tp,tp+fp),recall=div(tp,tp+fn),f1=div(2*tp,2*tp+fp+fn),tp=tp,tn=tn,fp=fp,fn=fn,bins=bins)

def frozen_predictor(lock):
    scale=np.load(RUN/'scale.npz'); tree=lgb.Booster(model_file=str(RUN/'tree.txt'));refit=pickle.loads((RUN/'v1.pkl').read_bytes()); nets=[]
    for seed in SEEDS:
        net=Net(len(lock['features'])).cuda().eval();net.load_state_dict(torch.load(RUN/f'net-{seed}.pt',weights_only=True));nets.append(net)
    def predict(x,s,v):
        tab=normalize(x,scale['mu'],scale['sd']); seq=normalize(s,scale['cm'][:,None],scale['cs'][:,None]);tp=tree.predict(tab,num_threads=4); vt=np.isfinite(v).all(1);pred=dict(climatology=np.full(len(x),lock['baseline_prevalence']),persistence=np.asarray(lock['persistence_rates'])[(x[:,NAMES.index('max_60m')]>=-5).astype(int)],v1_frozen=frozen(v),v1_refit=np.full(len(x),np.nan));
        if vt.any():pred['v1_refit'][vt]=refit.predict_proba(v[vt])[:,1]
        with torch.inference_mode():nn=np.mean([np.concatenate([net(torch.from_numpy(tab[i:i+128]).cuda(),torch.from_numpy(seq[i:i+128]).cuda()).sigmoid().cpu().numpy() for i in range(0,len(x),128)]) for net in nets],axis=0)
        for k,m in lock['models'].items():pred[k]=calibrated((1-m['weight'])*tp+m['weight']*nn,m['calibration'])
        return pred
    return predict,tree,refit

def unlock():
    dest=EVID/'sprint2-holdout.json'; guard=RUN/'holdout-unlocked';lockpath=EVID/'sprint2-validation-lock.json';lock=json.loads(lockpath.read_bytes());data=OUT/'issues.npz'
    if dest.exists() or guard.exists():raise RuntimeError('holdout already unlocked')
    if hashlib.file_digest(data.open('rb'),'sha256').hexdigest()!=lock['dataset_sha256'] or any(hashlib.sha256((RUN/n).read_bytes()).hexdigest()!=h for n,h in lock['artifacts'].items()):raise ValueError('frozen inputs changed')
    guard.touch(exist_ok=False);d=np.load(data);test=d['split']==2;times=d['times'][test]; y=d['y'][test];x=d['tab'][test];s=d['seq'][test];v=d['v1'][test];vok=np.isfinite(v).all(1);champ=lock['candidate'];predict,tree,refit=frozen_predictor(lock)
    pred=predict(x,s,v); thresholds=lock['thresholds']|{k:m['threshold'] for k,m in lock['models'].items()};masks={'matched':vok&(y>=0),'native':y>=0};summary={};
    for group,mask in masks.items():
        summary[group]={}
        for name,p in pred.items():
            k=mask&np.isfinite(p);r=metrics(y[k],p[k],thresholds[name],np.mean((pred['climatology'][k]-y[k])**2),np.mean((pred['persistence'][k]-y[k])**2));r['issued']=int(np.isfinite(p).sum());r['input_eligible']=len(y);summary[group][name]=r
    k=masks['matched'];yy=y[k];tt=times[k];pp={n:p[k] for n,p in pred.items()};blocks=(tt-tt.min())//10080;groups=[np.flatnonzero(blocks==b) for b in np.unique(blocks)]; rng=np.random.default_rng(4201); ci={};delta={}; metric_names=('brier','bss_climatology','bss_persistence','pr_auc','roc_auc','ece','bias','precision','recall','f1','tp','tn','fp','fn'); names=['climatology','persistence','v1_refit','v1_frozen','tree','tcn']+([champ] if champ not in ('tree','tcn',None) else []); samples={n:{m:[] for m in metric_names} for n in names};deltas={n:[] for n in names}
    for _ in range(1000):
        ix=np.concatenate([groups[j] for j in rng.integers(0,len(groups),len(groups))]); yt=yy[ix];bc=np.mean((pp['climatology'][ix]-yt)**2);bp=np.mean((pp['persistence'][ix]-yt)**2); cb=np.mean((pp[champ][ix]-yt)**2) if champ else None
        for n in names:
            m=metrics(yt,pp[n][ix],thresholds[n],bc,bp)
            for field in metric_names:
                if m[field] is not None:samples[n][field].append(m[field])
            if cb is not None:deltas[n].append(cb-m['brier'])
    interval=lambda a:np.quantile(a,[.025,.975]).tolist() if len(a) else None
    ci={n:{m:interval(arr) for m,arr in fields.items()} for n,fields in samples.items()};delta={n:interval(arr) for n,arr in deltas.items()}; baselines=names[:4];passed=bool(champ and all(delta[n][1]<0 and summary['matched'][champ]['brier']<summary['matched'][n]['brier'] for n in baselines) and all(abs(summary[g][champ]['bias'])<=.05 for g in masks));stress=[];raw=d['stream'];origin=int(d['origin']);indices=times-origin;drop=np.random.default_rng(1307).random(len(raw))<.5
    for bscale in (.98,1.02):
        variants=[extract(raw[i-1440:i,1]*bscale) for i in indices];xt=np.stack([p[0] for p in variants]);st=np.stack([p[1] for p in variants]); bpred=predict(xt,st,v)
        for ascale,dropout in product((.6353,1.3647),(False,True)):
            a=raw[:,0]*ascale
            if dropout:a[drop]=np.nan
            vv=np.stack([paired_v1(a[i-60:i],raw[i-60:i,1]*bscale) for i in indices]);vk=np.isfinite(vv).all(1);pr=bpred.copy();pr['v1_frozen']=frozen(vv);pr['v1_refit']=np.full(len(vv),np.nan)
            if vk.any():pr['v1_refit'][vk]=refit.predict_proba(vv[vk])[:,1]
            for n in dict.fromkeys([x for x in ('v1_frozen','v1_refit',champ) if x]):
                for g,k0 in [('matched',vk&vok),('available',np.ones(len(vk),bool))]:
                    good=k0&np.isfinite(pr[n])&(y>=0); old=good if g=='matched' else np.isfinite(pred[n])&(y>=0);bs=lambda p,k: float(np.mean((p[k]-y[k])**2));bias=lambda p,k:float((p[k]-y[k]).mean());stress.append(dict(model=n,a_scale=ascale,b_scale=bscale,dropout=dropout,subset=g,input_eligible=len(y),issued=int((k0&np.isfinite(pr[n])).sum()),reference_issued=int((k0&np.isfinite(pred[n])).sum()),scored=int(good.sum()),brier_delta=bs(pr[n],good)-bs(pred[n],old) if good.any() and old.any() else None,bias_delta=bias(pr[n],good)-bias(pred[n],old) if good.any() and old.any() else None))
    importance=tree.feature_importance('gain');top=[{'feature':NAMES[i],'gain':float(importance[i])} for i in np.argsort(-importance)[:10]];result=dict(candidate=champ,promoted=passed,matched_metric_ci=ci,paired_candidate_minus_model_brier_ci=delta,performance=summary,stress=stress,importance_method='LightGBM training split gain; not causal attributions or TCN importance',top_ten=top,lock_sha256=hashlib.sha256(lockpath.read_bytes()).hexdigest(),test_input_eligible=len(y),test_scheduled=json.loads((EVID/'sprint2-splits.json').read_bytes())['splits'][2]['scheduled']);dest.write_text(json.dumps(result,indent=2,allow_nan=False)+'\n');print(champ,passed,delta)

if __name__=='__main__':unlock()
