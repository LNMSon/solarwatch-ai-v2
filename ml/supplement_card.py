"""Publish diagnostic metadata only, never rebuild an estimator or modify a ledger."""
import hashlib,json
from pathlib import Path
from pipeline.model import PRODUCTION
from pipeline.schemas import validate

NAME='sprint2-supplement.json'

def apply(card,evidence):
    raw=(evidence/NAME).read_bytes();s=json.loads(raw)
    for k,h in s['inputs'].items():
        if hashlib.sha256((evidence/f'sprint2-{k}.json').read_bytes()).hexdigest()!=h:raise ValueError('supplement provenance mismatch')
    card['metrics']=[dict(model=n,subset=c,**{k:v for k,v in r.items() if k not in ('bins','scheduled')}) for c,models in s['performance'].items() for n,r in models.items()]
    card['intervals']=[dict(model=n,metric=f'{c}/{k}',low=b[0],high=b[1]) for c,models in s['metric_ci'].items() for n,m in models.items() for k,b in m.items()]+[dict(model=n,metric=f'{c}/candidate_minus_model_brier',low=b[0],high=b[1]) for c,models in s['paired_candidate_minus_model_brier_ci'].items() for n,b in models.items()]
    card['stress']=[dict(r,dropout='yes' if r['dropout'] else 'no') for r in s['stress']]
    card['coverage']='5,058 scheduled test hours. Retrospective native eligibility: v1 4,831 paired 60-minute histories; candidate 4,839 histories with >=48/60 and >=1008/1440 B minutes, 4,838 also have a B minute in [t-10m,t). Baselines on original B grid. All 361 outcome B minutes and finalized touched-day reports required. Historical SWPC receipt availability unknown.'
    card['limitations']='Post-review supplement, not a new unlock: matched verdict unchanged. Seven-day block resampling is not independent-episode sampling: episodes 179, 189 and 190 cross block edges. Validation reused for stopping, calibration, selection and threshold; no independently timestamped preregistration. Held-out aggregate bias does not ensure local calibration. Science revisions and one archived spacecraft-day overlap are not as-of SWPC parity. Edited reports may miss flares. Three-seed spread is not coverage. Tree gain drivers are not causal. Prospective skill unmeasured.'
    card['evidence']=[r for r in card['evidence'] if r['file']!=NAME]+[dict(file=NAME,sha256=hashlib.sha256(raw).hexdigest())];validate('ModelCard',card)
    return card

if __name__=='__main__':
    root=Path(__file__).resolve().parents[1];evidence=root/'evidence';card=apply(json.loads((PRODUCTION/'model_card.json').read_bytes()),evidence);raw=json.dumps(card,indent=2,allow_nan=False)+'\n'
    for dest in (PRODUCTION,root/'frontend/public/archive',root/'frontend/public/fallback-live'):
        (dest/'model_card.json').write_text(raw)
        if dest.name!='fallback-live':(dest/NAME).write_bytes((evidence/NAME).read_bytes())
