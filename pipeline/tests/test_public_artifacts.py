from copy import deepcopy
import json
from pathlib import Path
from shutil import copytree

import pytest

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

    if mode == 'backfill':
        check(tmp_path)
    else:
        with pytest.raises(ValueError, match='reviewed historical issuance changed'):
            check(tmp_path)
    # A successor in the same publication stream cannot replace either issuance.
    with pytest.raises(ValueError, match='ledger history changed'):
        successor(old, current)
