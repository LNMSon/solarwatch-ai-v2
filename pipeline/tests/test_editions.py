"""Exercise the collector-to-consumer image contract against disposable Git roots."""
from datetime import datetime
from hashlib import sha256
import json
import subprocess

import pytest

from pipeline.config import BASE, PATHS, Fetch
from pipeline.publication_base import REF, prepare
from pipeline.publication_fixture import historical_input
from pipeline.suvi_images import image
from scripts.publish import publish
from test_publication_boundary import local


def omit(out, outages):
    path = out/'snapshot.json'
    snap = json.loads(path.read_bytes())
    now = datetime.fromisoformat(snap['generated_at_utc'])
    for w, status in outages:
        ix = Fetch(BASE + PATHS[f'index_{w}'], now, 503, None)
        item, index, data = image(w, ix, lambda url, binary: Fetch(url, now, status, b'not a PNG'))
        assert data is None and item.get('reason')
        snap['suvi'] = [item if i['wavelength'] == w else i for i in snap['suvi']]
        receipts = {o['source_name']: o for o in (index, item['observation'])}
        snap['sources'] = [receipts.get(s['source_name'], s) for s in snap['sources']]
        (out/f'images/suvi-{w}.webp').unlink()
    path.write_text(json.dumps(snap))


def test_full_missing_corrupt_recovery_and_bounded_retention(tmp_path):
    remote, git, _ = local(tmp_path)
    previous, prior_names = None, set()
    for n, outages in enumerate(([], [(131, 503)], [(131, 503), (304, 200)], [])):
        out = tmp_path/f'cycle-{n}'
        prepare(remote, out); historical_input(out, repeat=n > 0); omit(out, outages)
        publish(remote, out, require_base=True)
        def read(name): return subprocess.check_output(['git', '--git-dir', remote, 'show', f'{REF}:{name}'])
        pointer = json.loads(read('latest.json')); current = pointer['generation_id']
        assert pointer == {'schema_version': 1, 'generation_id': current}
        assert set(git('ls-tree', '--name-only', f'{REF}:gen').splitlines()) == {x for x in (previous, current) if x}
        prefix = f'gen/{current}/'; raw = read(prefix+'manifest.json'); manifest = json.loads(raw)
        assert sha256(raw).hexdigest() == current
        names = {'snapshot.json','forecast-ledger.json','xrays_1m_24h.json','model_card.json'} | {f'images/suvi-{w}.webp' for w in {195,131,304} - {w for w,_ in outages}}
        assert manifest == {'schema_version':1, 'generated_at_utc':json.loads(read('snapshot.json'))['generated_at_utc'], 'members':{name:sha256(read(name)).hexdigest() for name in names}}
        for name in names: assert read(prefix+name) == read(name)
        assert set(git('ls-tree','-r','--name-only', f'{REF}:gen/{current}').splitlines()) == names | {'manifest.json'}
        retained = {f'gen/{previous}/{p}' for p in prior_names}
        assert set(git('ls-tree','-r','--name-only',REF).splitlines()) == names | {'latest.json'} | retained | {prefix+p for p in names | {'manifest.json'}}
        previous, prior_names = current, names | {'manifest.json'}


@pytest.mark.parametrize('mutation', ['duplicate-pointer','generation-member','root-ledger','missing-pointer'])
def test_reject_tampered_predecessor_before_reuse(tmp_path, mutation):
    remote, git, _ = local(tmp_path); out = tmp_path/'first'
    prepare(remote,out); historical_input(out); publish(remote,out)
    entries = git('ls-tree',REF).splitlines()
    assert any(e.endswith('\tlatest.json') for e in entries)
    def replace(lines,name,mode,kind,oid):
        return [e for e in lines if not e.endswith('\t'+name)] + [f'{mode} {kind} {oid}\t{name}']
    def tree(lines): return git('mktree', data=('\n'.join(lines)+'\n').encode())
    poison = git('hash-object','-w','--stdin',data=b'{"schema_version":1,"schema_version":1,"generation_id":"' + b'0'*64 + b'"}')
    if mutation == 'duplicate-pointer': entries = replace(entries,'latest.json','100644','blob',poison)
    elif mutation == 'root-ledger': entries = replace(entries,'forecast-ledger.json','100644','blob',poison)
    elif mutation == 'missing-pointer': entries = [e for e in entries if not e.endswith('\tlatest.json')]
    else:
        gid = json.loads(git('show',f'{REF}:latest.json'))['generation_id']
        bad = tree(replace(git('ls-tree',f'{REF}:gen/{gid}').splitlines(),'snapshot.json','100644','blob',poison))
        entries = replace(entries,'gen','040000','tree',tree([f'040000 tree {bad}\t{gid}']))
    corrupt = git('commit-tree',tree(entries),'-m','damaged fixture'); git('update-ref', REF,corrupt)
    with pytest.raises(ValueError): prepare(remote,tmp_path/'second')
    assert git('rev-parse',REF) == corrupt
