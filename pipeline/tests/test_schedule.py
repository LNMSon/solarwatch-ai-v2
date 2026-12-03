"""Exercise the scheduler, real forecast and local CAS publisher, never the live ledger."""
import json,subprocess
from datetime import datetime,timedelta
import pytest
from pipeline import scheduled, infer_and_verify as iv
from scripts.publish import publish, REF
from scripts.check_public_artifacts import check as check_public_artifacts
from test_issuance import HOUR,collect
from pipeline.publication_fixture import retain_saved_images

@pytest.mark.parametrize('delay',[5,25])
def test_late_executor_and_manual_retry_publish_only_once_per_hour(tmp_path,monkeypatch,delay):
    path=tmp_path/'data';path.mkdir();remote=tmp_path/'branch.git';subprocess.run(['git','init','--quiet','--bare',remote],check=True)
    class Clock(datetime):
        value=HOUR+timedelta(minutes=delay,seconds=14)
        @classmethod
        def now(cls,tz=None):return cls.value
    def wait(seconds):Clock.value+=timedelta(seconds=seconds)
    def ingest(out):
        collect(out,Clock.value,1e-6)
        f=out/'snapshot.json'; snap=json.loads(f.read_bytes()); retain_saved_images(out,snap); f.write_text(json.dumps(snap))
    monkeypatch.setattr(iv,'datetime',Clock)
    def trigger():
        scheduled.cycle(path,collect=ingest,sleep=wait)
        publish(str(remote),path)
        from tempfile import mkdtemp
        from pathlib import Path
        exported=Path(mkdtemp(dir=tmp_path))
        for name in subprocess.check_output(['git','--git-dir',remote,'ls-tree','-r','--name-only',REF],text=True).splitlines():
            artifact=exported/name;artifact.parent.mkdir(parents=True,exist_ok=True)
            artifact.write_bytes(subprocess.check_output(['git','--git-dir',remote,'show',REF+':'+name]))
        check_public_artifacts(exported)
        return json.loads((path/'snapshot.json').read_bytes())['forecast']
    first=trigger()
    assert first['status']=='ok' and first['issue_time']==first['issued_at']==Clock.value.strftime('%FT%TZ')
    assert first['input_fetched_at']<first['issue_time']
    Clock.value+=timedelta(minutes=15)
    assert trigger()==first
    Clock.value+=timedelta(hours=1)
    second=trigger()
    ledger=json.loads(subprocess.check_output(['git','--git-dir',remote,'show',REF+':forecast-ledger.json']))
    assert second['issue_time']==second['issued_at']==Clock.value.strftime('%FT%TZ')
    assert [e['forecast'] for e in ledger['entries']]==[first,second]
