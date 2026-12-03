from copy import deepcopy
from datetime import UTC,datetime,timedelta
import hashlib,json
from pathlib import Path
import numpy as np
import pytest
from pipeline.config import stamp
from pipeline.catalog import onsets
from pipeline.features import CHANNELS,NAMES,eligible,extract,minute_grid,normalize,paired_v1
from pipeline.infer_and_verify import forecast,resolve,load_live
from pipeline.ledger import assemble,check,successor
from pipeline.model import PRODUCTION,Runtime

T=datetime(2026,1,2,tzinfo=UTC); DIGEST='c'*64

def history():
    return [dict(at=stamp(T-timedelta(minutes=1440-i)),satellite=19,b=float(10**(-6+i/5000)),a=None) for i in range(1440)]

def issue(rows,rt,reason=None):return forecast(rows,'xray_1d',T,T,rt,reason,fetched_at=stamp(T-timedelta(seconds=15)),digest=DIGEST)

def test_train_serve_features_causality_and_runtime():
    rows=history();raw=np.array([r['b'] for r in rows]);rows.extend([dict(rows[-1],at=stamp(T),b=1.0),dict(rows[-1],at=stamp(T+timedelta(minutes=1)),b=1.0)]);grid=minute_grid(rows,T);np.testing.assert_array_equal(grid[:,1],raw);a,s=extract(raw);b,q=extract(grid[:,1]);np.testing.assert_array_equal(a,b);np.testing.assert_array_equal(s,q);assert len(NAMES)==len(a)==67 and s.shape==(len(CHANNELS),288); assert np.isnan(paired_v1(grid[:,0],raw)).all();rt=Runtime();f=issue(rows,rt); assert f['probability']==rt.predict(a,s)[0];assert f['count_24h']==1440 and f['latest_input']==rows[-3]['at'] and f['drivers']==[{'feature':v['feature'],'value':a[NAMES.index(v['feature'])]} for v in f['drivers']]
    for r in rows:r['a']=10.
    assert issue(rows,rt)==f

def test_sparse_stale_missing_and_gate():
    rows=history();rt=Runtime();assert issue(rows,None)['status']=='unavailable';assert issue(rows,rt,'Stale')['probability'] is None; assert issue(rows[:-15],rt)['status']=='abstained';v=np.full(1440,np.nan);v[:960]=1e-6;v[-48:]=1e-5;assert eligible(v);v[-2]=np.nan;assert not eligible(v);v[-2]=1e-5;v[0]=np.nan;assert not eligible(v);_,s=extract(v);missing=s[-1]==0;assert np.all(normalize(s,np.zeros((5,1)),np.ones((5,1)))[:,missing]==0);assert np.isnan(s[2,np.flatnonzero(missing)[-1]+1]);v[:]=np.nan;tab,s=extract(v);assert np.isnan(tab[NAMES.index('mean_1'+'5m')]) and s[-1].sum()==0

def entry(mode='prospective'):
    f=issue(history(),Runtime());return dict(mode=mode,forecast=f,outcome='pending',reconciled_at=None,evidence_sha256=None)

def test_append_once_modes_retention_and_tamper():
    e=entry();b=deepcopy(e);b['mode']='backfill';old=assemble([e,b],T);check(old)
    with pytest.raises(ValueError):check(assemble([e,e],T))
    edit=deepcopy(e);edit['forecast']['drivers'][0]['value']+=1
    with pytest.raises(ValueError,match='history'):successor(old,assemble([edit,b],T))
    with pytest.raises(ValueError,match='history'):successor(old,assemble([b],T))
    late=deepcopy(e);late['forecast']['input_fetched_at']=stamp(T)
    with pytest.raises(ValueError,match='late'):check(assemble([late],T))
    successor(old,assemble([],T+timedelta(days=31)));bad=deepcopy(old);bad['summaries'][0]['hits']=99
    with pytest.raises(ValueError):check(bad)

@pytest.mark.parametrize(('offset','decision','expected'),[(0,'alert','false_alarm'),(0,'no_alert','correct_negative'),(360,'alert','hit'),(360,'no_alert','miss'),(361,'no_alert','correct_negative')])
def test_outcome_boundaries(offset,decision,expected):
    e=entry();e['forecast']['classification']=decision;start=int(T.timestamp()//60); minutes=set(range(start,start+361));catalog=lambda day:([start+offset],DIGEST);assert resolve(e,T+timedelta(minutes=374),minutes,catalog,DIGEST)==e
    assert resolve(e,T+timedelta(minutes=375),minutes,catalog,DIGEST)['outcome']==expected
    assert resolve(e,T+timedelta(days=4),minutes,lambda day:None,DIGEST)['outcome']=='unscorable';minutes.remove(start+200);assert resolve(e,T+timedelta(days=4),minutes,catalog,DIGEST)['outcome']=='unscorable'

@pytest.mark.parametrize('offset,expected',[(0,'false_alarm'),(1,'hit'),(360,'hit'),(361,'false_alarm')])
def test_offhour_future_minute_coverage(offset,expected):
    e=entry();t=T+timedelta(minutes=25,seconds=47);e['forecast'].update(issue_time=stamp(t),issued_at=stamp(t),classification='alert')
    start=int(t.timestamp()//60); minutes=set(range(start+1,start+361));catalog=lambda day:([start+offset],DIGEST)
    assert resolve(e,t+timedelta(minutes=375)-timedelta(seconds=1),minutes,catalog,DIGEST)==e
    assert resolve(e,t+timedelta(minutes=375),minutes,catalog,DIGEST)['outcome']==expected
    minutes.remove(start+360)
    assert resolve(e,t+timedelta(days=4),minutes,catalog,DIGEST)['outcome']=='unscorable'

def test_two_different_issue_instants_in_one_hour_are_not_two_slots():
    first=entry();second=deepcopy(first)
    second['forecast'].update(issue_time=stamp(T+timedelta(seconds=40)),issued_at=stamp(T+timedelta(seconds=40)))
    with pytest.raises(ValueError,match='ledger issuance'):
        check(assemble([first,second],T+timedelta(minutes=1)))

def test_midnight_reports_require_both_days():
    e=entry();t=T-timedelta(hours=6);e['forecast']['issue_time']=stamp(t);start=int(t.timestamp()//60); days=[]
    def catalogue(day):days.append(day);return None if day==T.date() else ([],DIGEST)
    assert resolve(e,T+timedelta(days=4),set(range(start,start+361)),catalogue,DIGEST)['outcome']=='unscorable'; assert days==[t.date(),T.date()]

def test_frozen_artifact_evidence_and_embargo():
    root=PRODUCTION.parents[2];card=json.loads((PRODUCTION/'model_card.json').read_bytes());lock=json.loads((PRODUCTION/'sprint2-validation-lock.json').read_bytes());model=json.loads((PRODUCTION/'bundle.json').read_bytes()); assert card['candidate']==min(lock['models'],key=lambda k:lock['models'][k]['brier']); assert model['threshold']==card['threshold'] and model['features']==list(NAMES)
    for src in card['evidence']:
        a=(PRODUCTION/src['file']).read_bytes();assert hashlib.sha256(a).hexdigest()==src['sha256'] and a==(root/'frontend/public/archive'/src['file']).read_bytes()
    m=next(r for r in card['metrics'] if r['model']==card['candidate'] and r['subset']=='matched');assert m['n']==m['tp']+m['tn']+m['fp']+m['fn'];assert m['n']==sum(b['n'] for b in card['reliability'] if b['model']==card['candidate']);assert abs(m['bias'])<=.05
