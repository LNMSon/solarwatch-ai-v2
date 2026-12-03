"""Bind each available WebP to original source evidence; validate explicit outages."""
from datetime import datetime
import json
from pathlib import Path
from .config import BASE, PATHS, issue_status, stamp
from .suvi_images import capture, render_png

FALLBACK = Path(__file__).resolve().parents[1] / 'frontend/public/fallback-live'
WAVES = (195, 131, 304)


def unavailable(item, snapshot):
    """Check a missing raster against its own fetch and independently timed index."""
    w, obs = item['wavelength'], item['observation']
    src = lambda key: [s for s in snapshot['sources'] if s['source_name'] == f'{key}_{w}']
    indices = src('index')
    if (item['path'] is not None or not item.get('reason', '').strip() or src('suvi') != [obs]
            or obs['status'] != 'unavailable' or obs['observed_at_utc'] is not None or obs['age_minutes'] is not None
            or not obs['fetched_at_utc'] or obs['fetched_at_utc'] > snapshot['generated_at_utc']
            or len(indices) != 1 or indices[0]['source_url'] != BASE + PATHS[f'index_{w}']):
        raise ValueError('invalid unavailable SUVI observation')
    ix = indices[0]
    fetched = datetime.fromisoformat(obs['fetched_at_utc'])
    if not ix['fetched_at_utc'] or ix['fetched_at_utc'] > obs['fetched_at_utc']:
        raise ValueError('invalid SUVI index receipt')
    url = obs['source_url']
    start = capture(url.removeprefix(BASE), w, fetched) if url.startswith(BASE + '/') else None
    observed = datetime.fromisoformat(ix['observed_at_utc']) if ix['observed_at_utc'] else None
    if observed:
        edge = datetime.fromisoformat(ix['fetched_at_utc'])
        if (start != observed or ix['http_status'] != 200 or observed > edge or ix['age_minutes'] is None
                or abs(ix['age_minutes'] - (edge-observed).total_seconds()/60) > .018):
            raise ValueError('unbound unavailable SUVI capture')
    elif url != BASE + f'/images/animations/suvi/primary/{w}/latest.png' or ix['age_minutes'] is not None:
        raise ValueError('unbound unavailable SUVI alias')
    if ix['status'] != issue_status(observed, datetime.fromisoformat(snapshot['generated_at_utc']), 30):
        raise ValueError('invalid unavailable SUVI index clock')


def proven_images(out, snapshot):
    issued = datetime.fromisoformat(snapshot['generated_at_utc'])
    items = snapshot['suvi']
    if sorted(i['wavelength'] for i in items) != sorted(WAVES):
        raise ValueError('three distinct SUVI observations required')
    frozen = json.loads((FALLBACK / 'snapshot.json').read_bytes())['suvi']
    for item in items:
        w, obs = item['wavelength'], item['observation']
        name = f'images/suvi-{w}.webp'
        if item['path'] is None:
            unavailable(item, snapshot)
            if (out / name).exists() or (out / 'suvi-proof' / f'{w}.png').exists():
                raise ValueError('unavailable SUVI has image bytes')
            continue
        sources = [s for s in snapshot['sources'] if s['source_name'] == f'suvi_{w}']
        if item['path'] != name or sources != [obs] or obs['http_status'] != 200:
            raise ValueError('unbound SUVI observation')
        observed = datetime.fromisoformat(obs['observed_at_utc'])
        fetched = datetime.fromisoformat(obs['fetched_at_utc'])
        if not observed <= fetched <= issued or obs['status'] != issue_status(observed, issued, 30) or abs(obs['age_minutes'] - (fetched-observed).total_seconds()/60) > .018:
            raise ValueError('invalid SUVI clocks')
        url = obs['source_url']; path = url.removeprefix(BASE)
        start = capture(path, w, fetched) if url.startswith(BASE + '/') else None
        alias = path == f'/images/animations/suvi/primary/{w}/latest.png'
        if not alias and start != observed:
            raise ValueError('invalid SUVI source/capture')
        indices = [s for s in snapshot['sources'] if s['source_name'] == f'index_{w}']
        if len(indices) != 1 or indices[0]['source_url'] != BASE + PATHS[f'index_{w}']:
            raise ValueError('missing SUVI index provenance')
        ix = indices[0]
        if not alias and (ix['observed_at_utc'] != stamp(observed) or ix['http_status'] != 200 or not stamp(observed) <= ix['fetched_at_utc'] <= stamp(fetched)):
            raise ValueError('unbound SUVI index capture')
        raw = (out / name).read_bytes()
        png = out / 'suvi-proof' / f'{w}.png'
        if png.is_file():
            t, rendered = render_png(png.read_bytes(), start, fetched)
            if t != observed or rendered != raw:
                raise ValueError('SUVI image differs from source capture')
        else:
            old = next(i for i in frozen if i['wavelength'] == w)['observation']
            if any(obs[k] != v for k,v in old.items() if k != 'status') or raw != (FALLBACK / name).read_bytes():
                raise ValueError('SUVI image lacks matching original evidence')
        yield name, raw
