"""Retrospective replay, never prospective evidence."""
from .infer_and_verify import cli
if __name__=='__main__':cli(backfill=True)
