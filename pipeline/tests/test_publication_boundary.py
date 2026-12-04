"""Offline consumer boundary: actual Git transport, root commit, evidence and lease."""
from datetime import UTC, datetime
from hashlib import sha256
import json
import os
import subprocess
import pytest
from pipeline.ledger import assemble
from pipeline.publication_base import BASE_FILE, REF, prepare
from pipeline.publication_fixture import exercise, historical_input
from pipeline.public_images import FALLBACK
from pipeline import scheduled
from scripts.publish import CARD_SHA256, publish


def local(tmp_path):
    remote=tmp_path/'test.git'
    env=dict(os.environ,GIT_AUTHOR_NAME='Test',GIT_COMMITTER_NAME='Test',GIT_AUTHOR_EMAIL='test@example.invalid',GIT_COMMITTER_EMAIL='test@example.invalid')
    def git(*args,data=None):return subprocess.check_output(['git','--git-dir',str(remote),*args],input=data,env=env).decode().strip()
    git('init','--quiet','--bare'); main=git('commit-tree',git('mktree',data=b''),'-m','unrelated'); git('update-ref','refs/heads/main',main)
    return str(remote),git,main


def test_real_replay_and_root_trees(tmp_path):
    records=exercise(tmp_path/'smoke'); a,b=records
    assert a['commit']!=b['commit'] and a['main']==b['main']
    assert a['sha256']['snapshot.json']!=b['sha256']['snapshot.json']
    assert a['sha256']['model_card.json']==b['sha256']['model_card.json']==CARD_SHA256
    assert a['sha256']['xrays_1m_24h.json']==sha256((FALLBACK/'xrays_1m_24h.json').read_bytes()).hexdigest()
    snap=[json.loads((tmp_path/'smoke'/r['directory']/'snapshot.json').read_bytes()) for r in records]
    assert snap[0]['forecast']==snap[1]['forecast'] and snap[0]['forecast']['status']=='ok'
    for before,after in zip(snap[0]['suvi'],snap[1]['suvi'],strict=True):
        name=before['path']; assert a['sha256'][name]==b['sha256'][name]==sha256((FALLBACK/name).read_bytes()).hexdigest()
        assert dict(before['observation'],status='stale')==after['observation']


def test_prospective_replay_preserves_recorded_values(tmp_path,monkeypatch):
    from pipeline.model import Runtime
    remote,git,_=local(tmp_path); out=tmp_path/'out'; prepare(remote,out); historical_input(out)
    original=Runtime.predict
    monkeypatch.setattr(Runtime,'predict',lambda rt,*args:tuple(x+1e-8 for x in original(rt,*args)))
    publish(remote,out,require_base=True)
    assert json.loads(git('show',REF+':snapshot.json'))['forecast']==json.loads((out/'snapshot.json').read_bytes())['forecast']


@pytest.mark.parametrize(('field','a','b','accept'),[
    ('value',0.,1e-5,True), ('value',10000.,10000.00002,False),
    ('feature','mean_15m','mean_60m',False), ('value',0.,False,False),
    ('value',0.,0,False), ('value',None,0.,False),
    ('value',float('inf'),float('inf'),False), ('value',float('nan'),float('nan'),False),
])
def test_replay_driver_policy(field,a,b,accept):
    from pipeline.infer_and_verify import verify_issuance_replay
    f=json.loads((FALLBACK/'snapshot.json').read_bytes())['forecast']
    def driver(value):
        return dict(f,drivers=[dict(f['drivers'][0],**{field:value}),*f['drivers'][1:]])
    if accept:
        verify_issuance_replay(driver(a),driver(b),'prospective')
    else:
        with pytest.raises(ValueError,match=rf'drivers\[0\]\.{field}: recorded=.* replay='):
            verify_issuance_replay(driver(a),driver(b),'prospective')


@pytest.mark.parametrize('corruption',['absent_image','outage','duplicate','clock','source','swapped','noncanonical','other_card','wrong_buffer','buffer_bytes','stale_base','issuance','backdated'])
def test_failed_candidate_never_changes_ref(tmp_path,corruption):
    remote,git,main=local(tmp_path); git('update-ref',REF,main)
    out=tmp_path/'out'; prepare(remote,out); historical_input(out)
    p=out/'snapshot.json'; s=json.loads(p.read_bytes()); i=s['suvi'][0]; image=out/i['path']
    if corruption=='absent_image': image.unlink()
    elif corruption=='outage': i['path']=None
    elif corruption=='duplicate': s['suvi'][0]=s['suvi'][1]
    elif corruption in ('source','clock'):
        k,v=('source_url','https://example.invalid/file') if corruption=='source' else ('observed_at_utc','2026-12-02T09:49:00Z')
        i['observation'][k]=v; next(x for x in s['sources'] if x['source_name']==i['observation']['source_name'])[k]=v
    elif corruption=='swapped': image.write_bytes((out/s['suvi'][1]['path']).read_bytes())
    elif corruption=='noncanonical':
        card=out/'model_card.json'; card.write_bytes(card.read_bytes()+b'\n')
    elif corruption=='other_card': (out/'model_card.json').write_bytes(b'{}')
    elif corruption=='wrong_buffer':
        buf=out/'xrays_1m_24h.json'; obj=json.loads(buf.read_bytes()); obj['samples'].pop();buf.write_text(json.dumps(obj))
    elif corruption=='buffer_bytes':
        buf=out/'xrays_1m_24h.json';buf.write_bytes(buf.read_bytes()+b'\n')
    elif corruption=='backdated':
        f=s['forecast'];f['issued_at']='2026-12-02T10:00:08Z'
        lp=out/'forecast-ledger.json';led=json.loads(lp.read_bytes());led['entries'][0]['forecast']=f;led['generated_at_utc']=f['issued_at'];lp.write_text(json.dumps(led))
    elif corruption=='stale_base': git('update-ref','-d',REF)
    elif corruption=='issuance':
        s['forecast']['probability']+=2e-5
        lp=out/'forecast-ledger.json'; led=json.loads(lp.read_bytes());led['entries'][0]['forecast']=s['forecast']; lp.write_text(json.dumps(led))
    p.write_text(json.dumps(s))
    with pytest.raises((ValueError,FileNotFoundError)):publish(remote,out,require_base=True)
    assert git('rev-parse','main')==main
    if corruption=='stale_base': assert not git('for-each-ref',REF)
    else: assert git('rev-parse',REF)==main


@pytest.mark.parametrize('prior',['absent','no-ledger','valid-empty','empty-bytes','invalid','null','transport'])
def test_bootstrap_only_after_successful_remote_read(tmp_path,monkeypatch,prior):
    remote,git,main=local(tmp_path); out=tmp_path/'out'; now=datetime(2026,12,3,tzinfo=UTC)
    if prior not in ('absent','transport'):
        tree=git('mktree',data=b'')
        if prior!='no-ledger':
            raw={'valid-empty':json.dumps(assemble([],now)).encode(),'empty-bytes':b'','invalid':b'{}','null':b'null'}[prior]; blob=git('hash-object','-w','--stdin',data=raw)
            tree=git('mktree',data=f'100644 blob {blob}\tforecast-ledger.json\n'.encode())
        git('update-ref',REF,git('commit-tree',tree,'-m','prior'))
    if prior in ('empty-bytes','invalid','null','transport'):
        with pytest.raises(ValueError):prepare(remote if prior!='transport' else str(tmp_path/'unreachable.git'),out)
        assert not out.exists();return
    prepare(remote,out); attempted=[]
    monkeypatch.setattr(scheduled.backfill_recent,'run',lambda path:attempted.append('backfill'))
    monkeypatch.setattr(scheduled,'reconcile',lambda path:attempted.append('reconcile'))
    scheduled.cycle(out,collect=lambda _:None,sleep=lambda _:None)
    assert attempted==['reconcile' if prior=='valid-empty' else 'backfill']


def test_existing_nonempty_branch_without_ledger_is_not_a_bootstrap(tmp_path):
    remote,git,_=local(tmp_path)
    snapshot=git('hash-object','-w','--stdin',data=b'captured legacy snapshot')
    tree=git('mktree',data=f'100644 blob {snapshot}\tsnapshot.json\n'.encode())
    existing=git('commit-tree',tree,'-m','partial legacy publication')
    git('update-ref',REF,existing)
    out=tmp_path/'out'
    with pytest.raises(ValueError,match='ledger'):
        prepare(remote,out)
    assert not out.exists()

@pytest.mark.parametrize('phase',['fetch','push'])
def test_real_git_race_never_replaces_competing_root(tmp_path,monkeypatch,phase):
    remote,git,main=local(tmp_path); git('update-ref',REF,main);out=tmp_path/'out';prepare(remote,out);historical_input(out)
    competitor=git('commit-tree',git('mktree',data=b''),'-m','competitor'); original=subprocess.run
    def race(args,*a,**kw):
        if args[:2]==['git',phase]:git('update-ref',REF,competitor,main)
        return original(args,*a,**kw)
    monkeypatch.setattr(subprocess,'run',race)
    with pytest.raises((ValueError,subprocess.CalledProcessError)):publish(remote,out,require_base=True)
    assert git('rev-parse',REF)==competitor and git('rev-parse','main')==main


def test_cold_scheduled_backfill_replays_and_repeat_does_not_backfill(tmp_path,monkeypatch):
    """Use real captured inputs, reports, model and Git; replace only network and wall clock."""
    import gzip
    from pipeline import infer_and_verify as iv
    from pipeline.config import Fetch
    from pipeline.publication_fixture import FIXTURES
    remote,git,main=local(tmp_path)
    out=tmp_path/'cold'; prepare(remote,out); historical_input(out); (out/'forecast-ledger.json').unlink()
    historical=json.loads(gzip.decompress((FIXTURES/'historical-reports.json.gz').read_bytes()))
    reports={r['url']:r for r in historical['reports'].values()}
    class Clock(datetime):
        value=datetime.fromisoformat('2026-12-02T09:59:59Z')
        @classmethod
        def now(cls,tz=None):return cls.value
    def catalog(url,binary):
        r=reports[url]; return Fetch(url,datetime.fromisoformat(r['fetched_at']),r['http'],r['text'].encode('ascii'))
    monkeypatch.setattr(iv,'datetime',Clock); monkeypatch.setattr(iv,'fetch',catalog)
    scheduled.cycle(out,collect=lambda _:None,sleep=lambda _:None)
    # The publish runner has the same pinned model and evidence, not necessarily
    # the same floating-point kernels. Keep a real prediction underneath the drift.
    predict=iv.Runtime.predict
    def shifted(delta):
        return lambda rt,*args: tuple(x+delta for x in predict(rt,*args))
    before=git('show-ref')
    receipt=out/'verification-reports.json';raw_receipt=receipt.read_bytes()
    future=json.loads(raw_receipt)
    for report in future['reports'].values():report['fetched_at']='2026-12-02T10:00:00Z'
    receipt.write_text(json.dumps(future))
    with pytest.raises(ValueError,match='missing reconciliation receipt'):publish(remote,out,require_base=True)
    assert git('show-ref')==before
    receipt.write_bytes(raw_receipt)
    monkeypatch.setattr(iv.Runtime,'predict',shifted(2e-5))
    with pytest.raises(ValueError,match=r'(backfill|prospective) .*probability: recorded=.* replay='):
        publish(remote,out,require_base=True)
    assert git('show-ref')==before
    monkeypatch.setattr(iv.Runtime,'predict',shifted(1e-8))
    ledger_path=out/'forecast-ledger.json'
    raw=ledger_path.read_bytes(); candidate=json.loads(raw)
    next(e for e in candidate['entries'] if e['mode']=='backfill')['forecast']['threshold']+=1e-10
    ledger_path.write_text(json.dumps(candidate))
    with pytest.raises(ValueError,match=r'backfill .*threshold: recorded=.* replay='):
        publish(remote,out,require_base=True)
    assert git('show-ref')==before
    ledger_path.write_bytes(raw)
    first=publish(remote,out,require_base=True)
    assert git('rev-list','--parents','-1',REF)==first
    assert json.loads(git('show',REF+':forecast-ledger.json'))==json.loads(raw)
    ledger=json.loads(git('show',REF+':forecast-ledger.json')); assert len(ledger['entries'])>100
    assert sum(e['mode']=='prospective' for e in ledger['entries'])==1 and any(e['outcome']=='correct_negative' for e in ledger['entries'])
    repeat=tmp_path/'repeat'; prepare(remote,repeat); assert json.loads((repeat/BASE_FILE).read_bytes())==dict(ref=first,bootstrap=False)
    # Re-run the same qualified observation. No fresh retrospective entries are admitted.
    import shutil
    for f in out.iterdir():
        if f.name not in (BASE_FILE,'forecast-ledger.json'):
            if f.is_dir():shutil.copytree(f,repeat/f.name)
            else:shutil.copyfile(f,repeat/f.name)
    scheduled.cycle(repeat,collect=lambda _:None,sleep=lambda _:None)
    publish(remote,repeat,require_base=True)
    assert json.loads(git('show',REF+':forecast-ledger.json'))==ledger and git('rev-parse','main')==main
