"""Regression for the published cohort semantics; requires neither raw data nor ML packages."""
import json
from pipeline.model import PRODUCTION


def test_reviewed_cohorts_and_stress():
    card=json.loads((PRODUCTION/'model_card.json').read_bytes());s=json.loads((PRODUCTION/'sprint2-supplement.json').read_bytes());orig=json.loads((PRODUCTION/'sprint2-holdout.json').read_bytes());champ=card['candidate'];scores={(v['subset'],v['model']):v for v in card['metrics']};intervals={(v['model'],v['metric']) for v in card['intervals']}
    for n,m in orig['performance']['matched'].items():
        matched=scores['matched',n];assert (matched['issued'],matched['n'])==(4815,4182) and abs(matched['brier']-m['brier'])<1e-12
        for group in ('matched','native'):
            assert all((n,f'{group}/{k}') in intervals for k in ('brier','bss_climatology','bss_persistence','pr_auc','roc_auc','bias','ece','precision','recall','f1','tn','tp','fn','fp','candidate_minus_model_brier'))
    for n in ('v1_frozen','v1_refit'):
        assert (scores['native',n]['issued'],scores['native',n]['n'])==(4831,4198)
    assert (s['scheduled'],s['candidate_retrospective'],s['candidate_recent'],s['candidate_recent_scored'])==(5058,4839,4838,4199)
    for r in card['stress']:
        if r['subset']=='available':
            assert r['input_eligible']==5058
            assert r['issued']==(4839 if r['model']==champ else 4831 if r['dropout']=='no' else 0)
        if not r['scored']:assert r['brier_delta'] is r['bias_delta'] is None
