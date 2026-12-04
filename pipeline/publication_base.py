"""Read exactly the advertised live-data ref; absence, transport errors and corruption are distinct."""
import argparse
from contextlib import contextmanager
import json
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from .editions import decode, prior_edition
from .ledger import check

REF = 'refs/heads/live-data'
BASE_FILE = 'publication-base.json'


@contextmanager
def branch(remote):
    with TemporaryDirectory() as tmp:
        env = dict(os.environ, GIT_AUTHOR_NAME='SolarWatch', GIT_COMMITTER_NAME='SolarWatch',
                   GIT_AUTHOR_EMAIL='solarwatch@users.noreply.github.com', GIT_COMMITTER_EMAIL='solarwatch@users.noreply.github.com')
        def git(*args, data=None, check=True):
            return subprocess.run(['git', *args], cwd=tmp, input=data, stdout=subprocess.PIPE, check=check, env=env)
        def oid(*args, data=None):
            return git(*args, data=data).stdout.decode().strip()
        git('init', '--quiet', '--bare')
        result = git('ls-remote', '--exit-code', '--refs', remote, REF, check=False)
        old, raw = '', None
        if result.returncode == 0:
            old, ref = result.stdout.decode().split()
            if ref != REF: raise ValueError('unexpected ref')
            git('fetch', '--quiet', '--no-tags', remote, REF)
            if oid('rev-parse', 'FETCH_HEAD') != old: raise ValueError('ref moved during fetch')
            previous = prior_edition(git, old)
            entry = oid('ls-tree', old, '--', 'forecast-ledger.json')
            if entry:
                mode, kind, blob, name = entry.split()
                if (mode, kind, name) != ('100644', 'blob', 'forecast-ledger.json'): raise ValueError('invalid ledger entry')
                raw = git('cat-file', 'blob', blob).stdout
                check(decode(raw))
            elif git('ls-tree', '-r', '--name-only', old).stdout:
                raise ValueError('existing publication has no forecast ledger')
        elif result.returncode != 2 or result.stdout:
            raise ValueError('cannot establish branch state')
        yield git, oid, old, raw, previous if old else {}


def prepare(remote, out):
    with branch(remote) as (_, __, old, raw, previous):
        out.mkdir(parents=True, exist_ok=False)
        if raw is not None: (out/'forecast-ledger.json').write_bytes(raw)
        (out/BASE_FILE).write_text(json.dumps(dict(ref=old, bootstrap=raw is None)))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(); parser.add_argument('remote'); parser.add_argument('out', type=Path)
    args = parser.parse_args(); prepare(args.remote, args.out)
