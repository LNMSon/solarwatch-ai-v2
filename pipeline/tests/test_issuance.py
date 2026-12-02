"""Prospective admission on real code paths, in an isolated temporary ledger."""
from datetime import UTC,datetime,timedelta
import hashlib,json
import pytest
from pipeline import infer_and_verify as iv
from pipeline.aggregate import aggregate
from pipeline.ingest import context,encoded
from pipeline.config import BASE,PATHS,Fetch,stamp

HOUR=datetime(2026,12,3,1,tzinfo=UTC)

def collect(path,at,flux):
    feeds={k:Fetch(BASE+p,at,503,None) for k,p in PATHS.items()};samples=[]
    for i in range(1,1441):samples.append(dict(time_tag=stamp(HOUR-timedelta(minutes=i)),energy='0.1-0.8nm',satellite=18,flux=flux,electron_contaminaton=False))
    feeds['xray_1d']=Fetch(BASE+PATHS['xray_1d'],at,200,samples);s,b=aggregate(feeds,at);c=encoded(context(feeds,at));b['evidence_sha256']=hashlib.sha256(c).hexdigest()
    for name,data in [('verification-context.json',c),('snapshot.json',encoded(s)),('xrays_1m_24h.json',encoded(b))]:(path/name).write_bytes(data)

def test_no_late_or_revised_issuance_and_missing_model(tmp_path,monkeypatch):
    class Clock(datetime):
        value=HOUR
        @classmethod
        def now(cls,tz=None):return cls.value
    monkeypatch.setattr(iv,'datetime',Clock);load=lambda f:json.loads((tmp_path/f).read_bytes());before=HOUR-timedelta(seconds=20);collect(tmp_path,before,1e-6);iv.run(tmp_path);issued=load('snapshot.json')['forecast'];assert issued['status']=='ok' and issued['input_fetched_at']==stamp(before) and issued['latest_input']<issued['issue_time'];assert len(load('forecast-ledger.json')['entries'])==1
    Clock.value=HOUR+timedelta(minutes=3);collect(tmp_path,Clock.value,2e-5);iv.run(tmp_path);assert load('snapshot.json')['forecast']==issued and len(load('forecast-ledger.json')['entries'])==1
    monkeypatch.setattr(iv,'PRODUCTION',tmp_path/'missing-model');iv.run(tmp_path);assert load('snapshot.json')['forecast']['status']=='unavailable'; assert load('forecast-ledger.json')['entries'][0]['forecast']==issued

@pytest.mark.parametrize(('retrieval','delay','reason'),[(1,10,'Outside as-of issuance window'),(-20,60,'Outside as-of issuance window'),(-601,0,'Stale or unavailable operational buffer')])
def test_boundary_admission(tmp_path,monkeypatch,retrieval,delay,reason):
    class Clock(datetime):
        @classmethod
        def now(cls,tz=None):return HOUR+timedelta(seconds=delay)
    monkeypatch.setattr(iv,'datetime',Clock);collect(tmp_path,HOUR+timedelta(seconds=retrieval),1e-6);iv.run(tmp_path);s=json.loads((tmp_path/'snapshot.json').read_bytes());assert s['forecast']['reason']==reason and s['forecast']['probability'] is None
    assert json.loads((tmp_path/'forecast-ledger.json').read_bytes())['entries']==[]
    (tmp_path/'verification-context.json').write_bytes(b'{}');
    with pytest.raises(ValueError,match='unbound'):iv.load_live(tmp_path)
