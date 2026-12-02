"""Fit with train/validation only; save immutable validation lock before separate unlock."""
import hashlib,json,pickle,time
from pathlib import Path
import lightgbm as lgb
import numpy as np
import torch
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.metrics import precision_recall_curve
from scipy.special import expit,logit
from .network import Net
from .build_dataset import OUT,EVID,ROOT
from pipeline.features import normalize,NAMES,CHANNELS
RUN=ROOT/'runs'; SEEDS=(17,29,43)

def cut(y,p):
    pr,rc,t=precision_recall_curve(y,p); f=2*pr[:-1]*rc[:-1]/np.maximum(1e-12,pr[:-1]+rc[:-1]);return float(t[f==f.max()].max())

def stats(x,axes):
    mean=np.nanmean(x,axis=axes);std=np.nanstd(x,axis=axes);return np.nan_to_num(mean),np.where(np.isfinite(std)&(std>1e-7),std,1.)

def platt(y,p):
    m=LogisticRegression(C=100,max_iter=500).fit(logit(np.clip(p,1e-7,1-1e-7))[:,None],y);return [float(m.intercept_[0]),float(m.coef_[0,0])]

def calibrated(p,coeff):return expit(coeff[0]+coeff[1]*logit(np.clip(p,1e-7,1-1e-7)))

def frozen(v):return expit(-1.4156071573642035+((v-[-7.274001440734899,-5.739326554063249,-.005080174619462006])/[.3877119555108921,.24890910094901833,.19765477168308684])@[.6394655074780617,.06832652075600179,-.043085770081577886])

def fit():
    if (EVID/'sprint2-holdout.json').exists() or (EVID/'sprint2-validation-lock.json').exists():raise RuntimeError('already locked; refusing refit')
    if not torch.cuda.is_available() or torch.cuda.get_device_capability()!=(12,0): raise RuntimeError('qualified Blackwell device required')
    d=np.load(OUT/'issues.npz'); split=d['split']; labels=d['y']; mask=(split<2)&(labels>=0); x=d['tab'][mask];s=d['seq'][mask];v=d['v1'][mask]; y=labels[mask];train=split[mask]==0;val=~train; vgood=np.isfinite(v).all(1);RUN.mkdir(exist_ok=True);mu,sd=stats(x[train],0); cm,cs=stats(s[train],(0,2));X=normalize(x,mu,sd);S=normalize(s,cm[:,None],cs[:,None]); torch.cuda.synchronize();wall=time.monotonic();torch.cuda.reset_peak_memory_stats()
    refit=make_pipeline(StandardScaler(),LogisticRegression(max_iter=1000,C=1)).fit(v[train&vgood],y[train&vgood]); tree=lgb.LGBMClassifier(n_estimators=400,num_leaves=15,min_child_samples=100,learning_rate=.03,reg_lambda=5,n_jobs=4,verbosity=-1,random_state=7);tree.fit(X[train],y[train],eval_set=[(X[val],y[val])],eval_metric='binary_logloss',callbacks=[lgb.early_stopping(25,verbose=False)]);tp=tree.predict_proba(X[val])[:,1];past=x[:,NAMES.index('max_60m')]>=-5; rates=[float((1+y[train&(past==k)].sum())/(2+(train&(past==k)).sum())) for k in (0,1)];base=float(y[train].mean());gpu=[]; timings=[]; XT,ST,Y=[torch.as_tensor(a,device='cuda',dtype=torch.float32) for a in (X,S,y)]; ti=torch.as_tensor(np.flatnonzero(train),device='cuda');vi=torch.as_tensor(np.flatnonzero(val),device='cuda');epochs=8
    for seed in SEEDS:
        torch.manual_seed(seed);model=Net(X.shape[1]).cuda();opt=torch.optim.AdamW(model.parameters(),lr=.001,weight_decay=.01);sched=torch.optim.lr_scheduler.CosineAnnealingLR(opt,epochs); best=np.inf;start=time.monotonic()
        for epoch in range(epochs):
            model.train()
            for idx in ti[torch.randperm(len(ti),device='cuda')].split(128):
                opt.zero_grad(set_to_none=True)
                with torch.autocast('cuda',dtype=torch.bfloat16): loss=torch.nn.functional.binary_cross_entropy_with_logits(model(XT[idx],ST[idx]),Y[idx]);
                loss.backward();torch.nn.utils.clip_grad_norm_(model.parameters(),2.);opt.step()
            sched.step();model.eval()
            with torch.inference_mode(): p=torch.cat([model(XT[idx],ST[idx]).sigmoid() for idx in vi.split(128)]).cpu().numpy()
            bs=np.mean((p-y[val])**2)
            if bs<best:best=bs;bestp=p;torch.save(model.state_dict(),RUN/f'net-{seed}.pt')
        torch.cuda.synchronize();timings.append(time.monotonic()-start);gpu.append(bestp)
    nn=np.mean(gpu,axis=0); models={};candidates=[]
    for name,weight in [('tree',0.),('tcn',1.),('blend25',.25),('blend50',.50),('blend75',.75)]:
        raw=(1-weight)*tp+weight*nn;c=platt(y[val],raw);p=calibrated(raw,c);score=float(np.mean((p-y[val])**2));bias=float((p-y[val]).mean());models[name]=dict(weight=weight,calibration=c,brier=score,bias=bias,threshold=cut(y[val],p));
        # Stable iteration order above: a tree, then TCN alone, then two-component blends.
        if abs(bias)<=.05:candidates.append((score,name))
    winner=min(candidates,key=lambda c:c[0])[1] if candidates else None;tree.booster_.save_model(str(RUN/'tree.txt'));(RUN/'v1.pkl').write_bytes(pickle.dumps(refit)); np.savez(RUN/'scale.npz',mu=mu,sd=sd,cm=cm,cs=cs);torch.cuda.synchronize(); lock=dict(candidate=winner,models=models,features=list(NAMES),channels=list(CHANNELS),seeds=SEEDS,baseline_prevalence=base,persistence_rates=rates,thresholds=dict(climatology=cut(y[val],np.full(val.sum(),base)),persistence=cut(y[val],np.array(rates)[past[val].astype(int)]),v1_refit=cut(y[val&vgood],refit.predict_proba(v[val&vgood])[:,1]),v1_frozen=.270334621047337),cuda=torch.cuda.get_device_name(),amp='bfloat16',torch=torch.__version__,elapsed_seconds=time.monotonic()-wall,seed_seconds=timings,peak_cuda_bytes=torch.cuda.max_memory_allocated(),tree_iterations=tree.best_iteration_,dataset_sha256=hashlib.file_digest((OUT/'issues.npz').open('rb'),'sha256').hexdigest(),artifacts={p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in RUN.iterdir() if p.is_file()});(EVID/'sprint2-validation-lock.json').write_text(json.dumps(lock,indent=2,allow_nan=False)+'\n');print(winner,lock['elapsed_seconds'],lock['peak_cuda_bytes'])

if __name__=='__main__':fit()
