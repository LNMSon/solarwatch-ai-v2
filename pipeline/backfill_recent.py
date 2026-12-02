"""Retrospective replay, never prospective evidence."""
from .infer_and_verify import cli,run as reconcile

def run(path,*,allow_issue):
    if (path/'forecast-ledger.json').exists(): raise ValueError('bootstrap with existing ledger')
    return reconcile(path,backfill=True,allow_issue=allow_issue)
if __name__=='__main__':cli(backfill=True)
