"""Retrospective replay, never prospective evidence."""
from .infer_and_verify import cli,run as reconcile

def run(path):
    if (path/'forecast-ledger.json').exists(): raise ValueError('bootstrap with existing ledger')
    return reconcile(path,backfill=True)
if __name__=='__main__':cli(backfill=True)
