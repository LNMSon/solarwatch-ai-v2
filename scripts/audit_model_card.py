"""Read-only replay of locked test rows, never used for model selection."""
import gzip,hashlib,json
from pathlib import Path
import numpy as np
from pipeline.model import PRODUCTION, Runtime
from pipeline.schemas import validate


def audit():
    root=PRODUCTION.parents[2];card=json.loads((PRODUCTION/'model_card.json').read_bytes());validate('ModelCard',card);archive=root/'frontend/public/archive'; assert (archive/'model_card.json').read_bytes()==(PRODUCTION/'model_card.json').read_bytes()
    for ref in card['evidence']:
        data=(root/'evidence'/ref['file']).read_bytes();assert hashlib.sha256(data).hexdigest()==ref['sha256'];assert all((folder/ref['file']).read_bytes()==data for folder in (PRODUCTION,archive))
    manifest=gzip.decompress((root/'evidence/sprint2-manifest.json.gz').read_bytes());info=json.loads((root/'evidence/sprint2-splits.json').read_bytes());assert hashlib.sha256(manifest).hexdigest()==info['manifest_sha256'];d=np.load(root/'ml/data_processed/issues.npz');times,sp,y=d['times'],d['split'],d['y'];events=d['events'];episodes=d['episode'];rt=Runtime();used=set()
    for part in range(3):
        t=times[(sp==part)&(y>=0)];label=y[(sp==part)&(y>=0)];lo=np.searchsorted(events,t,side='right');hi=np.searchsorted(events,t+360,side='right');assert np.array_equal((hi>lo).astype(int),label);ix=np.unique(np.concatenate([np.arange(a,b) for a,b in zip(lo,hi)]));ep=set(episodes[ix]);assert not ep&used;used|=ep;r=card['splits'][part];assert (r['scored'],r['positive'],r['scored_events'],r['scored_episodes'])==(len(t),sum(label),len(ix),len(ep));
        if part:assert times[sp==part].min()-1440-(times[sp==part-1].max()+360)>=2880
    x,s,v=d['tab'],d['seq'],d['v1'];mask=(sp==2)&(y>=0);pred=np.array([rt.predict(a,b)[0] for a,b in zip(x[mask],s[mask])]);yy=y[mask];vok=np.isfinite(v[mask]).all(1);checks={}
    for group,m in [('native',np.ones(len(pred),bool)),('matched',vok)]:
        cardscore=next(r for r in card['metrics'] if r['model']==card['candidate'] and r['subset']==group);bs=np.mean((pred[m]-yy[m])**2);bias=np.mean(pred[m]-yy[m]);assert abs(cardscore['brier']-bs)<1e-6 and abs(cardscore['bias']-bias)<1e-6;checks[group]=dict(n=int(m.sum()),cpu_brier=bs,cpu_bias=bias,card_brier=cardscore['brier']);
    rows=json.loads(manifest);qualified=[r for r in rows if 'sha256' in r]
    for r in qualified:assert hashlib.sha256((root/'ml/data_raw'/r['file']).read_bytes()).hexdigest()==r['sha256']
    print(json.dumps(dict(manifest_records=len(rows),verified_input_receipts=len(qualified),failed_records=len(rows)-len(qualified),feature_count=card['feature_count'],split_embargo_minutes=2880,scores=checks),indent=2))
if __name__=='__main__':audit()
