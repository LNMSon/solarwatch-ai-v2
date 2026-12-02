"""Exercise the scheduler, real forecast and local CAS publisher, never the live ledger."""
import json,subprocess
from datetime import datetime,timedelta
import pytest
from pipeline import scheduled, infer_and_verify as iv
from scripts.publish import publish, REF
from test_issuance import HOUR,collect
from pipeline.publication_fixture import retain_saved_images

@pytest.mark.parametrize('scenario',['nominal','slow_collect','late_start','unavailable','quarter'])
def test_clock_to_local_publication(tmp_path,monkeypatch,scenario):
    path=tmp_path/'data';path.mkdir();remote=tmp_path/'branch.git';subprocess.run(['git','init','--quiet','--bare',remote],check=True)
    start=HOUR-timedelta(minutes=7)
    class Clock(datetime):
        value=start if scenario!='late_start' else HOUR+timedelta(seconds=2)
        @classmethod
        def now(cls,tz=None):return cls.value
    def wait(seconds):Clock.value+=timedelta(seconds=seconds)
    def ingest(out):
        if scenario=='slow_collect':wait(110)
        collect(out,Clock.value,0 if scenario=='unavailable' else 1e-6)
        f=out/'snapshot.json'; snap=json.loads(f.read_bytes()); retain_saved_images(out,snap); f.write_text(json.dumps(snap))
    monkeypatch.setattr(iv,'datetime',Clock)
    scheduled.cycle(path,start,scenario!='quarter',clock=Clock.now,sleep=wait,collect=ingest)
    first=json.loads((path/'snapshot.json').read_bytes())['forecast'];publish(str(remote),path)
    assert (first['status']=='ok')==(scenario=='nominal')
    if scenario=='nominal':
        assert first['input_fetched_at']<first['issue_time']==first['issued_at'];Clock.value=HOUR+timedelta(minutes=15)
        scheduled.cycle(path,Clock.value,False,clock=Clock.now,sleep=wait,collect=ingest);publish(str(remote),path)
        assert json.loads((path/'snapshot.json').read_bytes())['forecast']==first
    ledger=json.loads(subprocess.check_output(['git','--git-dir',remote,'show',REF+':forecast-ledger.json']));assert len(ledger['entries'])==int(scenario=='nominal')
