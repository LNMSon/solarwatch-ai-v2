"""Build an isolated, offline two-cycle publication and export the actual bare trees.

The first issue is the original December 2 prospective receipt. Older backfills
cannot be introduced on this cold root: their original context predates this
capture. They remain intact in the historical fallback, not copied as new issues.
"""
import argparse
from datetime import datetime
import gzip
from hashlib import sha256
import json
import os
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory

from .config import issue_status
from .ingest import encoded
from .ledger import assemble
from .public_images import FALLBACK
from .publication_base import REF, prepare
from scripts.publish import publish

FIXTURES = Path(__file__).parent / 'tests/fixtures/publication'

def retain_saved_images(out, snapshot):
    frozen=json.loads((FALLBACK/'snapshot.json').read_bytes())
    issued=datetime.fromisoformat(snapshot['generated_at_utc'])
    previous={s['source_name']:dict(s) for s in frozen['sources'] if s['source_name'].startswith(('suvi_', 'index_'))}
    for s in previous.values():
        s['status']=issue_status(datetime.fromisoformat(s['observed_at_utc']),issued,30)
    snapshot['sources']=[s for s in snapshot['sources'] if s['source_name'] not in previous]+list(previous.values())
    snapshot['suvi']=[dict(i,observation=previous[i['observation']['source_name']]) for i in frozen['suvi']]
    shutil.copytree(FALLBACK/'images',out/'images',dirs_exist_ok=True)


def historical_input(out, repeat=False):
    """Install exact source observations; the repeat retains qualified historical imagery."""
    def unpack(name): return gzip.decompress((FIXTURES / (name + '.json.gz')).read_bytes())
    frozen = json.loads((FALLBACK/'snapshot.json').read_bytes())
    snapshot = json.loads(unpack('repeat-snapshot')) if repeat else frozen
    if repeat: retain_saved_images(out,snapshot)
    else: shutil.copytree(FALLBACK/'images',out/'images')
    (out/'snapshot.json').write_bytes(encoded(snapshot))
    (out/'verification-context.json').write_bytes(unpack('repeat-verification-context' if repeat else 'hourly-context'))
    (out/'xrays_1m_24h.json').write_bytes(unpack('repeat-xrays_1m_24h') if repeat else (FALLBACK/'xrays_1m_24h.json').read_bytes())
    shutil.copyfile(FALLBACK/'model_card.json',out/'model_card.json')
    old = json.loads(((out if repeat else FALLBACK)/'forecast-ledger.json').read_bytes())
    entries = [e for e in old['entries'] if e['mode']=='prospective' and e['forecast']==snapshot['forecast']]
    if len(entries)!=1: raise ValueError('historical prospective issue missing')
    at = '2026-12-02T10:21:39Z' if repeat else old['generated_at_utc']
    (out/'forecast-ledger.json').write_bytes(encoded(assemble(entries,datetime.fromisoformat(at))))


def exercise(root):
    root=root.resolve(); root.mkdir(exist_ok=False); remote=root/'remote.git'
    env=dict(os.environ,GIT_AUTHOR_NAME='Fixture',GIT_COMMITTER_NAME='Fixture',GIT_AUTHOR_EMAIL='fixture@example.invalid',GIT_COMMITTER_EMAIL='fixture@example.invalid')
    def git(*args,raw=None):return subprocess.check_output(['git','--git-dir',str(remote),*args],input=raw,env=env)
    git('init','--quiet','--bare','--initial-branch=main'); empty=git('mktree',raw=b'').decode().strip()
    main=git('commit-tree',empty,'-m','unrelated main').decode().strip(); git('update-ref','refs/heads/main',main)
    records=[]
    for repeat,destination in ((False,'first'),(True,'public')):
        with TemporaryDirectory(dir=root) as stage:
            out=Path(stage)/'observations'; prepare(str(remote),out); historical_input(out,repeat)
            commit=publish(str(remote),out,require_base=True)
        if git('rev-list','--parents','-1',REF).decode().strip()!=commit or git('rev-parse','main').decode().strip()!=main:
            raise ValueError('published branch is not an independent root')
        files=git('ls-tree','-r','--name-only',REF).decode().splitlines(); hashes={}
        expected={'snapshot.json','forecast-ledger.json','model_card.json','xrays_1m_24h.json',*(f'images/suvi-{w}.webp' for w in (131,195,304))}
        gid=json.loads(git('show',f'{REF}:latest.json'))['generation_id']
        immutable={f'gen/{gid}/{name}' for name in expected|{'manifest.json'}}
        if records:
            immutable.update(name for name in records[-1]['sha256'] if name.startswith('gen/'))
        expected |= immutable | {'latest.json'}
        if set(files)!=expected:raise ValueError('unexpected publication tree')
        for name in files:
            raw=git('show',f'{REF}:{name}'); p=root/destination/name; p.parent.mkdir(parents=True,exist_ok=True); p.write_bytes(raw); hashes[name]=sha256(raw).hexdigest()
        records.append(dict(directory=destination,commit=commit,main=main,sha256=hashes))
    return records

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__); parser.add_argument('new_directory',type=Path)
    print(json.dumps(exercise(parser.parse_args().new_directory),indent=2))
