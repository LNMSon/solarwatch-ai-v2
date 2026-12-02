import json,os,subprocess
from datetime import UTC,datetime,timedelta
from copy import deepcopy
from pipeline.aggregate import aggregate
from pipeline.config import BASE,PATHS,Fetch,stamp
import pytest
from scripts.publish import publish, REF
from pipeline.publication_fixture import retain_saved_images

def artifacts(available=True):
    now=datetime(2026,12,3,1,tzinfo=UTC)
    feeds={k:Fetch(BASE+p,now,503,None) for k,p in PATHS.items()}
    if available:
        feeds['xray_1d'].http=200
        feeds['xray_1d'].data=[dict(time_tag=stamp(now-timedelta(minutes=m)),energy=b,satellite=18,flux=1e-6,electron_contaminaton=False)
            for m in range(15) for b in ('0.05-0.4nm','0.1-0.8nm')]
    return aggregate(feeds,now)

def test_repeat_with_ledger_and_fail_closed(tmp_path):
    remote=tmp_path/'remote.git'; out=tmp_path/'out'; out.mkdir()
    import hashlib
    from pipeline.model import PRODUCTION
    from pipeline.ledger import assemble
    (out/'model_card.json').write_bytes((PRODUCTION/'model_card.json').read_bytes())
    ledger=json.dumps(assemble([],datetime(2026,12,3,1,tzinfo=UTC))).encode()
    (out/'forecast-ledger.json').write_bytes(ledger)
    def install(s,b):
        retain_saved_images(out,s)
        src=next(v for v in s['sources'] if v['source_name']=='xray_7d')
        ctx=json.dumps(dict(generated_at_utc=s['generated_at_utc'],url=src['source_url'],http=src['http_status'],fetched_at=src['fetched_at_utc'],samples=[])).encode()
        b=dict(b,evidence_sha256=hashlib.sha256(ctx).hexdigest())
        (out/'verification-context.json').write_bytes(ctx)
        (out/'snapshot.json').write_text(json.dumps(s)); (out/'xrays_1m_24h.json').write_text(json.dumps(b))
    install(*artifacts(False))
    def git(*args,data=None):
        return subprocess.check_output(['git','--git-dir',str(remote),*args],input=data,env={**os.environ,'GIT_AUTHOR_NAME':'Test','GIT_AUTHOR_EMAIL':'test@example.org','GIT_COMMITTER_NAME':'Test','GIT_COMMITTER_EMAIL':'test@example.org'}).decode().strip()
    git('init','--bare','--quiet','--initial-branch=main'); root=git('commit-tree',git('mktree',data=b''),'-m','unrelated main'); git('update-ref','refs/heads/main',root)
    first=publish(str(remote),out); assert git('rev-list','--count',REF)=='1'
    blob=git('hash-object','-w','--stdin',data=ledger)
    def inject(mode):
        tree=git('mktree',data=f'{mode} blob {blob}\tforecast-ledger.json\n'.encode()); c=git('commit-tree',tree,'-m','ledger'); git('update-ref',REF,c); return c
    inject('100644'); second=publish(str(remote),out)
    assert git('rev-list','--count',REF)=='1' and git('rev-parse',REF+':forecast-ledger.json')==blob
    assert git('rev-parse','main')==root and git('rev-parse',REF)==second
    s,b=artifacts(); install(s,b); valid=publish(str(remote),out)
    assert git('rev-list','--count',REF)=='1' and git('rev-parse',REF+':forecast-ledger.json')==blob
    changes=[('b','source',None),('b','source','xray_7d'),('b','samples',[]),('b','generated_at_utc','2026-01-01T00:00:00Z'),
             ('x','current',None),('x','trace_5m',[]),('x','noaa_class','M2.0'),('x','trend_15m',dict(s['xray']['trend_15m'],sample_count=2))]
    for at in ('2026-12-03T01:01:00Z','2026-12-02T01:00:00Z',b['samples'][0]['at'],'2026-12-03T00:47:01Z'):
        rows=deepcopy(b['samples']);rows[1]['at']=at;changes.append(('b','samples',rows))
    for target,k,v in changes:
        bad_s,bad_b=deepcopy(s),deepcopy(b)
        (bad_b if target=='b' else bad_s['xray'])[k]=v
        install(bad_s,bad_b)
        with pytest.raises(ValueError): publish(str(remote),out)
        assert (git('rev-parse',REF),git('rev-parse','main'),git('rev-parse',REF+':forecast-ledger.json'))==(valid,root,blob)
    (out/'forecast-ledger.json').write_text('{"audit":"not a ledger"}')
    with pytest.raises(ValueError): publish(str(remote),out)
    assert git('rev-parse',REF)==valid
    (out/'forecast-ledger.json').write_bytes(ledger)
    install(s,b)
    bad=inject('120000')
    with pytest.raises(ValueError,match='invalid ledger'): publish(str(remote),out)
    assert git('rev-parse',REF)==bad and git('rev-parse','main')==root
