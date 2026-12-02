"""Package only a statistically qualified frozen estimator; retain evidence on rejection."""
import json,hashlib,shutil,time
from pathlib import Path
from tempfile import TemporaryDirectory
import numpy as np
from pipeline.model import PRODUCTION,Runtime,tree_raw
from pipeline.schemas import validate
from pipeline.features import normalize
from .train import RUN,EVID,OUT,ROOT,Net,SEEDS


def export():
    import torch, lightgbm as lgb
    result=json.loads((EVID/'sprint2-holdout.json').read_bytes());lock=json.loads((EVID/'sprint2-validation-lock.json').read_bytes());name=result['candidate'];public=ROOT.parent/'frontend/public/archive';public.mkdir(exist_ok=True);PRODUCTION.mkdir(parents=True,exist_ok=True);qual=result['promoted'];version=None
    if result['lock_sha256']!=hashlib.sha256((EVID/'sprint2-validation-lock.json').read_bytes()).hexdigest() or name!=lock['candidate']:
        raise ValueError('holdout is not bound to this validation selection')
    matched=result['performance']['matched']
    baselines=('climatology','persistence','v1_refit','v1_frozen')
    gated=bool(name and all(matched[name]['brier']<matched[k]['brier'] and result['paired_candidate_minus_model_brier_ci'][k][1]<0 for k in baselines) and all(abs(result['performance'][g][name]['bias'])<=.05 for g in ('native','matched')))
    if qual!=gated:raise ValueError('reported promotion differs from locked gates')
    if qual and any(hashlib.sha256((RUN/f).read_bytes()).hexdigest()!=h for f,h in lock['artifacts'].items()):
        raise ValueError('estimator changed after validation lock')
    if not qual:
        for file in ('bundle.json','trees.json',*(f'net-{seed}.onnx' for seed in SEEDS)):
            (PRODUCTION/file).unlink(missing_ok=True)
    if qual:
        with TemporaryDirectory(dir=ROOT/'artifacts') as tmp:
            p=Path(tmp); cfg=lock['models'][name].copy();cfg.update(version='solarwatch-v2.0-op',features=lock['features'],channels=lock['channels'],coverage=[48,1008],drivers=[r['feature'] for r in result['top_ten']]);stats=np.load(RUN/'scale.npz');cfg.update({k:v.tolist() for k,v in stats.items()});d=np.load(OUT/'issues.npz');ix=np.flatnonzero((d['split']==1)&(d['y']>=0))[::19];tabs=d['tab'][ix];seqs=d['seq'][ix];x=normalize(tabs,stats['mu'],stats['sd']);s=normalize(seqs,stats['cm'][:,None],stats['cs'][:,None]);parity={}
            if cfg['weight']<1:
                tree=lgb.Booster(model_file=str(RUN/'tree.txt'));trees=[v['tree_structure'] for v in tree.dump_model()['tree_info']];(p/'trees.json').write_text(json.dumps(trees,separators=(',',':')));err=float(np.max(abs(tree.predict(x,num_threads=2)-[tree_raw(trees,row) for row in x])));parity['tree_max_abs']=err;assert err<1e-6
            if cfg['weight']>0:
                import onnxruntime as ort
                for seed in SEEDS:
                    net=Net(x.shape[1]).eval();net.load_state_dict(torch.load(RUN/f'net-{seed}.pt',map_location='cpu',weights_only=True));path=p/f'net-{seed}.onnx';torch.onnx.export(net,(torch.from_numpy(x[:1]),torch.from_numpy(s[:1])),str(path),input_names=['tab','seq'],output_names=['logit'],opset_version=17,dynamo=False);rt=ort.InferenceSession(str(path),providers=['CPUExecutionProvider']);
                    with torch.no_grad(): ref=net(torch.from_numpy(x),torch.from_numpy(s)).numpy()
                    est=np.array([rt.run(None,{'tab':a[None],'seq':b[None]})[0].item() for a,b in zip(x,s)]);err=float(np.max(abs(est-ref)));parity[str(seed)]=err;assert err<1e-5
            cfg['sha256']={f.name:hashlib.sha256(f.read_bytes()).hexdigest() for f in sorted(p.iterdir())};(p/'bundle.json').write_text(json.dumps(cfg,allow_nan=False));rt=Runtime(p);rt.predict(tabs[0],seqs[0]);timings=[]
            for a,b in zip(tabs,seqs):
                t=time.perf_counter();rt.predict(a,b);timings.append(1000*(time.perf_counter()-t))
            size=sum(f.stat().st_size for f in p.iterdir());perf=dict(bytes=size,warm_cpu_p50_ms=np.percentile(timings,50),warm_cpu_p95_ms=np.percentile(timings,95),parity=parity);(EVID/'sprint2-export.json').write_text(json.dumps(perf,indent=2));assert size<5_000_000 and perf['warm_cpu_p95_ms']<100
            for f in p.iterdir():shutil.copyfile(f,PRODUCTION/f.name)
            version=cfg['version']
    evidence=[]
    for file in ['sprint2-protocol.json','sprint2-splits.json','sprint2-validation-lock.json','sprint2-holdout.json','sprint2-product-overlap.json']+(['sprint2-export.json'] if qual else []):
        data=(EVID/file).read_bytes();evidence.append(dict(file=file,sha256=hashlib.sha256(data).hexdigest()));
        for folder in (public,PRODUCTION):(folder/file).write_bytes(data)
    metrics=[]; reliability=[]; intervals=[]
    for subset,models in result['performance'].items():
        for model,m in models.items():
            metrics.append(dict(model=model,subset=subset,**{k:v for k,v in m.items() if k not in ('bins','input_eligible')}))
            if subset=='matched':reliability.extend(dict(model=model,**r) for r in m['bins'])
    for model,fields in result['matched_metric_ci'].items():
        for metric,bounds in fields.items():
            lo,hi=bounds or (None,None);intervals.append(dict(model=model,metric=metric,low=lo,high=hi))
    for model,bounds in result['paired_candidate_minus_model_brier_ci'].items():
        lo,hi=bounds or (None,None);intervals.append(dict(model=model,metric='candidate_minus_model_brier',low=lo,high=hi))
    splits=json.loads((EVID/'sprint2-splits.json').read_bytes())['splits']
    splits=[dict(name=('train','validation','test')[p['split']],**{k:v for k,v in p.items() if k not in ('split','episode_purged')}) for p in splits]
    card=dict(status='qualified' if qual else 'evaluated_but_rejected',candidate=name,active_version=version,target='New edited-report M1+ onset in (UTC issue, issue+6h].',coverage='At least 48/60 and 1008/1440 valid XRS-B history; all 361 verification minutes and finalized touched-day reports.',split_policy='Frozen chronology; 48h embargo beyond nonoverlapping full windows, global 24h episode separation.',holdout_policy='Matched Brier against four references, paired 7-day 95% intervals and absolute bias <=0.05.',uncertainty='Three-seed model spread, not predictive interval coverage.',limitations='Science revisions and a single daily operational overlap do not establish as-of SWPC skill. Edited reports can miss events. Displayed drivers are observed values ranked by component-tree gain, not causal explanations.',evidence=evidence,feature_count=len(lock['features']),sequence_channels=lock['channels'],splits=splits,metrics=metrics,intervals=intervals,reliability=reliability,stress=[dict(r,dropout='yes' if r['dropout'] else 'no') for r in result['stress']],importance=[dict(feature=r['feature'],value=r['gain']) for r in result['top_ten']],threshold=lock['models'][name]['threshold'] if name else None,runtime_bytes=perf['bytes'] if qual else None,cpu_p95_ms=perf['warm_cpu_p95_ms'] if qual else None)
    from .supplement_card import apply,NAME
    if (EVID/NAME).exists():
        apply(card,EVID)
        for folder in (PRODUCTION,public):(folder/NAME).write_bytes((EVID/NAME).read_bytes())
    raw=json.dumps(card,indent=2,allow_nan=False)+'\n';validate('ModelCard',json.loads(raw))
    for folder in (PRODUCTION,public):(folder/'model_card.json').write_text(raw)
    print(card['status'],version)

if __name__=='__main__':export()
