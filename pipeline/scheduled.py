"""Manual and scheduled jobs share the same acquisition and ledger admission path."""
import argparse,json,time
from pathlib import Path
from .ingest import run as ingest
from .infer_and_verify import run as reconcile
from . import backfill_recent
from .publication_base import BASE_FILE


def cycle(path,*,sleep=time.sleep,collect=ingest):
    collect(path)
    # Receipts have whole-second precision. Never manufacture a later timestamp.
    sleep(1)
    base=path/BASE_FILE
    bootstrap=base.exists() and json.loads(base.read_bytes())['bootstrap']
    operation=backfill_recent.run if bootstrap else reconcile
    operation(path)

if __name__=='__main__':
    ap=argparse.ArgumentParser();ap.add_argument('--out',type=Path,required=True);cycle(ap.parse_args().out)
