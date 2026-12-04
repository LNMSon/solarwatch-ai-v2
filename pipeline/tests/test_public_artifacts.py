from copy import deepcopy
import json
from pathlib import Path
from shutil import copytree

import pytest

from hashlib import sha256
from pipeline.ledger import blank, successor
from scripts.check_public_artifacts import check


@pytest.mark.parametrize('mode', ['backfill', 'prospective'])
def test_reviewed_history_across_publication_streams(tmp_path, mode):
    frozen = Path(__file__).resolve().parents[2] / 'frontend/public/fallback-live'
    copytree(frozen, tmp_path, dirs_exist_ok=True)
    path = tmp_path / 'forecast-ledger.json'
    old = json.loads(path.read_bytes())
    current = deepcopy(old)
    forecast = next(e['forecast'] for e in current['entries'] if e['mode'] == mode)
    forecast['input_sha256'] = '0' * 64
    forecast['drivers'][0]['value'] += 1
    path.write_text(json.dumps(current))
    # No current issue: exercise the historical check, not snapshot/forecast binding.
    snapshot = tmp_path / 'snapshot.json'
    data = json.loads(snapshot.read_bytes())
    data['forecast'] = blank()
    snapshot.write_text(json.dumps(data))

    # The fixture is a synthetic publication, not an unsigned legacy branch.
    names = ['snapshot.json', 'forecast-ledger.json', 'model_card.json', 'xrays_1m_24h.json',
             *[f'images/suvi-{w}.webp' for w in (131, 195, 304)]]
    members = {name: (tmp_path / name).read_bytes() for name in names}
    manifest = json.dumps({
        'schema_version': 1,
        'generated_at_utc': data['generated_at_utc'],
        'members': {name: sha256(raw).hexdigest() for name, raw in members.items()},
    }, separators=(',', ':')).encode()
    gid = sha256(manifest).hexdigest()
    generation = tmp_path / 'gen' / gid
    (generation / 'images').mkdir(parents=True)
    (generation / 'manifest.json').write_bytes(manifest)
    for name, raw in members.items():
        target = generation / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(raw)
    (tmp_path / 'latest.json').write_text(json.dumps({'schema_version': 1, 'generation_id': gid}))

    if mode == 'backfill':
        check(tmp_path)
    else:
        with pytest.raises(ValueError, match='reviewed historical issuance changed'):
            check(tmp_path)
    # A successor in the same publication stream cannot replace either issuance.
    with pytest.raises(ValueError, match='ledger history changed'):
        successor(old, current)
