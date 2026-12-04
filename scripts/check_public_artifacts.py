"""Validate downloaded public payloads with the same closed contract as the publisher."""
from datetime import datetime, date
from hashlib import sha256
import json
from pathlib import Path
import re
import sys

from PIL import Image
from pipeline.config import BASE, PATHS, LIMITS, issue_status
from pipeline.infer_and_verify import verify_public
from scripts.publish import CARD_SHA256
from pipeline.schemas import validate
from pipeline.suvi_images import capture
from pipeline.public_images import unavailable
from pipeline.editions import generation_id, verify_manifest


def require(ok, message):
    if not ok:
        raise ValueError(message)


def unique(pairs):
    result = dict(pairs)
    require(len(result) == len(pairs), 'duplicate JSON key')
    return result


def check(root):
    modern = (root/'latest.json').exists() or (root/'gen').exists()
    if modern:
        gid = generation_id((root/'latest.json').read_bytes())
        edition = root/'gen'/gid
        names = verify_manifest(gid, (edition/'manifest.json').read_bytes(), lambda n: (edition/n).read_bytes())
        for name in names:
            require((root/name).read_bytes() == (edition/name).read_bytes(), 'inconsistent edition alias: '+name)
    payload = []
    for name, kind in [('snapshot', 'Snapshot'), ('xrays_1m_24h', 'Buffer'),
                       ('forecast-ledger', 'ForecastLedger'), ('model_card', 'ModelCard')]:
        value = json.loads((root / (name + '.json')).read_bytes(), object_pairs_hook=unique)
        validate(kind, value)
        payload.append(value)
    s, b, ledger, card = payload
    require(sha256((root/'model_card.json').read_bytes()).hexdigest() == CARD_SHA256, 'unrecognized production model card bytes')
    require(re.fullmatch('[a-f0-9]{64}', b['evidence_sha256'] or ''), 'invalid buffer evidence digest')
    verify_public(s, b, ledger, card)
    frozen = Path(__file__).resolve().parents[1] / 'frontend/public/fallback-live'
    # The bundled archive is not the live branch's predecessor. Each bootstrap
    # reconstructs backfills from its own fetch; only prospective issues are
    # historical commitments across these artifacts. Publication checks both
    # modes against the actual branch predecessor with ledger.successor.
    old = {e['forecast']['issue_time'][:13]: e['forecast'] for e in
           json.loads((frozen/'forecast-ledger.json').read_bytes())['entries'] if e['mode'] == 'prospective'}
    for e in ledger['entries']:
        f = e['forecast']
        require((f['threshold'], f['model_version']) == (card['threshold'], card['active_version']), 'ledger qualification mismatch')
        if e['mode'] == 'prospective':
            previous = old.get(f['issue_time'][:13])
            require(previous is None or f == previous, 'reviewed historical issuance changed')
    now = datetime.fromisoformat(s['generated_at_utc'])
    sources = {v['source_name']: v for v in s['sources']}
    bands = {195, 131, 304}
    require(len(sources) == len(s['sources']) and sources.keys() == PATHS.keys() | {f'suvi_{w}' for w in bands}, 'unexpected provenance source set')
    for name, o in sources.items():
        if name in PATHS:
            require(o['source_url'] == BASE + PATHS[name], 'wrong endpoint: ' + name)
        fetched = datetime.fromisoformat(o['fetched_at_utc']) if o['fetched_at_utc'] else None
        t = datetime.fromisoformat(o['observed_at_utc']) if o['observed_at_utc'] else None
        require(not fetched or fetched <= now, 'future receipt: ' + name)
        require(not t or (fetched and t <= fetched and o['http_status'] == 200), 'invalid observation receipt: ' + name)
        if t:
            require(o['age_minutes'] is not None and abs((fetched - t).total_seconds()/60 - o['age_minutes']) < 0.018, 'incorrect observation age: ' + name)
        else:
            require(o['age_minutes'] is None, 'age without observation: ' + name)
        if name == 'regions' and s['active_regions']['observed_date']:
            require(t is None, 'regions report is date-only')
            day = date.fromisoformat(s['active_regions']['observed_date'])
            t = datetime.combine(day, datetime.min.time(), now.tzinfo)
        if name not in ('xray_1d', 'xray_7d'):  # validate_xrs handles conflicting equal-time feeds.
            require(o['status'] == issue_status(t, now, LIMITS.get(name, 30)), 'incorrect capture freshness: ' + name)
    f = s['forecast']
    if f['status'] == 'ok' and s['generated_at_utc'] < f['issue_time']:
        require(f['source'] == b['source'] and f['input_fetched_at'] == sources[f['source']]['fetched_at_utc']
                and f['input_sha256'] == sha256((root/'xrays_1m_24h.json').read_bytes()).hexdigest(),
                'issue does not bind fetched buffer bytes')
        require(0 < (datetime.fromisoformat(f['issued_at']) - now).total_seconds() <= 600,
                'original input exceeds issuance age limit')
    require(len(s['suvi']) == 3 and {i['wavelength'] for i in s['suvi']} == bands, 'incomplete SUVI bands')
    historical = {i['wavelength']: i for i in json.loads((frozen/'snapshot.json').read_bytes())['suvi']}
    for item in s['suvi']:
        w = item['wavelength']
        o = sources[f'suvi_{w}']
        if item['path'] is None:
            unavailable(item, s)
            require(not (root/f'images/suvi-{w}.webp').exists(), 'unavailable SUVI has image bytes')
            continue
        require(item['path'] == f'images/suvi-{w}.webp' and o == item['observation'], 'unbound SUVI image')
        url = o['source_url']
        require(url.startswith(BASE + '/') and o['observed_at_utc'] and o['http_status'] == 200, 'missing SUVI provenance')
        path = url[len(BASE):]
        indexed = sources[f'index_{w}']['observed_at_utc']
        if indexed:
            require(capture(path, w, datetime.fromisoformat(o['fetched_at_utc'])) == datetime.fromisoformat(indexed) == datetime.fromisoformat(o['observed_at_utc']), 'SUVI composite clock or URL mismatch')
        else:
            require(path == f'/images/animations/suvi/primary/{w}/latest.png', 'invalid unindexed SUVI URL')
        with Image.open(root / item['path']) as image:
            require(image.format == 'WEBP' and image.size == (768, 768) and image.n_frames == 1, 'invalid WebP format or dimensions')
            image.load()
            require(any(lo != hi for lo, hi in image.convert('RGB').getextrema()), 'blank WebP')
        if all(o[k] == historical[w]['observation'][k] for k in ('source_url', 'observed_at_utc', 'fetched_at_utc')):
            require((root/item['path']).read_bytes() == (frozen/item['path']).read_bytes(), 'frozen SUVI bytes differ')
    if not modern:
        pins = json.loads((frozen.parents[1]/'src/lib/legacy-capture.json').read_bytes())
        for name, expected in pins.items():
            require(sha256((root/name).read_bytes()).hexdigest() == expected, 'unrecognized legacy capture: '+name)


if __name__ == '__main__':
    check(Path(sys.argv[1]))
