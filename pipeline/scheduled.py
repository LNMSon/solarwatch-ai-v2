"""A single runner retains the original pre-hour receipt through the actual issuance.

Only the dedicated :53 UTC job can admit a new issue. Manual/quarter-hour jobs
still collect and reconcile; the ledger owns any existing current-hour forecast.
"""
import argparse,json,time
from datetime import UTC,datetime,timedelta
from pathlib import Path
from .ingest import run as ingest
from .infer_and_verify import run as reconcile
from . import backfill_recent
from .publication_base import BASE_FILE


def cycle(path,started,hourly,*,clock=lambda:datetime.now(UTC),sleep=time.sleep,collect=ingest):
    if started.utcoffset()!=timedelta(0):raise ValueError('UTC start required')
    target=started.replace(minute=0,second=0,microsecond=0)+timedelta(hours=1)
    now=clock();admit=hourly and started.minute>=53 and started<=now<target
    def wait_until(when):
        while (delay:=(when-clock()).total_seconds())>0:sleep(delay)
    if admit:wait_until(target-timedelta(seconds=75))
    collect(path)
    if admit:wait_until(target)
    base=path/BASE_FILE
    bootstrap=base.exists() and json.loads(base.read_bytes())['bootstrap']
    operation=backfill_recent.run if bootstrap else reconcile
    operation(path,allow_issue=admit and target<=clock()<target+timedelta(minutes=1))

if __name__=='__main__':
    ap=argparse.ArgumentParser();ap.add_argument('--out',type=Path,required=True);ap.add_argument('--started',type=datetime.fromisoformat,required=True);ap.add_argument('--hourly',choices=('yes','no'),required=True);args=ap.parse_args();cycle(args.out,args.started,args.hourly=='yes')
