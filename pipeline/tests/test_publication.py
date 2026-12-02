import json,os,shutil,subprocess
from pathlib import Path
import pytest
from scripts.publish import publish, REF

ROOT=Path(__file__).resolve().parents[2]
def test_repeat_with_ledger_and_fail_closed(tmp_path):
    remote=tmp_path/'remote.git'; out=tmp_path/'out'; shutil.copytree(ROOT/'frontend/public/fallback-live',out)
    s=json.loads((out/'snapshot.json').read_text()); (out/'xrays_1m_24h.json').write_text(json.dumps(dict(schema_version='2.0.0',generated_at_utc=s['generated_at_utc'],source=None,samples=[])))
    def git(*args,data=None):
        return subprocess.check_output(['git','--git-dir',str(remote),*args],input=data,env={**os.environ,'GIT_AUTHOR_NAME':'Test','GIT_AUTHOR_EMAIL':'test@example.org','GIT_COMMITTER_NAME':'Test','GIT_COMMITTER_EMAIL':'test@example.org'}).decode().strip()
    git('init','--bare','--quiet','--initial-branch=main'); root=git('commit-tree',git('mktree',data=b''),'-m','unrelated main'); git('update-ref','refs/heads/main',root)
    first=publish(str(remote),out); assert git('rev-list','--count',REF)=='1'
    ledger=b'{"audit":"unchanged"}\n'; blob=git('hash-object','-w','--stdin',data=ledger)
    def inject(mode):
        tree=git('mktree',data=f'{mode} blob {blob}\tforecast-ledger.json\n'.encode()); c=git('commit-tree',tree,'-m','ledger'); git('update-ref',REF,c); return c
    inject('100644'); second=publish(str(remote),out)
    assert second!=first and git('rev-list','--count',REF)=='1' and git('rev-parse',REF+':forecast-ledger.json')==blob
    assert git('rev-parse','main')==root and git('rev-parse',REF)==second
    bad=inject('120000')
    with pytest.raises(ValueError,match='invalid ledger'): publish(str(remote),out)
    assert git('rev-parse',REF)==bad and git('rev-parse','main')==root
