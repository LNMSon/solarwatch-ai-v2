"""Cross-artifact checks after structural validation, before either publication path."""
from datetime import datetime, timedelta
from math import isclose

from .config import BASE, PATHS, LIMITS, issue_status
from .providers import buckets, flare_class, trend


def validate_xrs(snapshot, buffer):
    issue = datetime.fromisoformat(snapshot['generated_at_utc'])
    x = snapshot['xray']
    key, samples = buffer['source'], buffer['samples']
    if buffer['generated_at_utc'] != snapshot['generated_at_utc'] or key != x['source']:
        raise ValueError('XRS issue or source mismatch')

    sources = {}
    for src in snapshot['sources']:
        name = src['source_name']
        if name not in ('xray_1d', 'xray_7d'):
            continue
        if name in sources or src['source_url'] != BASE + PATHS[name]:
            raise ValueError('invalid XRS endpoint')
        observed = src['observed_at_utc']
        fetched = src['fetched_at_utc']
        if (fetched and datetime.fromisoformat(fetched) > issue) or (observed and (not fetched or observed > fetched)):
            raise ValueError('invalid XRS source clocks')
        t = datetime.fromisoformat(observed) if observed else None
        withheld = key is None and src['status']=='unavailable'
        if (not withheld and src['status'] != issue_status(t, issue, LIMITS[name])) or (t and src['http_status'] != 200):
            raise ValueError('invalid XRS source status')
        sources[name] = src
    if set(sources) != {'xray_1d', 'xray_7d'}:
        raise ValueError('missing XRS provenance')

    observed = {k:s['observed_at_utc'] for k,s in sources.items() if s['observed_at_utc']}
    preferred = max(observed, key=lambda k:(observed[k], k=='xray_1d'), default=None)
    if key is None:
        # The collector also withholds a pair on an unresolved equal-clock conflict.
        tied = len(observed)==2 and len(set(observed.values()))==1 and all(s['status']=='unavailable' for s in sources.values())
        if samples or (observed and not tied):
            raise ValueError('unselected XRS source with usable data')
    elif key != preferred or not samples or samples[-1]['at'] != observed[key]:
        raise ValueError('buffer does not cover selected XRS endpoint')
    prior = issue - timedelta(days=1)
    for row in samples:
        t = datetime.fromisoformat(row['at'])
        if not prior < t <= issue or t.second or row['satellite'] < 1:
            raise ValueError('invalid XRS sample ordering, cadence, interval or satellite')
        prior = t
    latest = samples[-1] if samples else None
    fresh = key is not None and sources[key]['status'] == 'ok'
    if x['current'] != latest or x['trace_5m'] != buckets(samples, 5) or x['noaa_class'] != (flare_class(latest['b']) if fresh else None):
        raise ValueError('XRS latest, trace or class differs from buffer')
    for field, expected in trend(samples, issue, fresh).items():
        value = x['trend_15m'][field]
        if isinstance(expected,float) and value is not None and isclose(value,expected,abs_tol=1e-14,rel_tol=1e-12):
            continue
        if value != expected:
            raise ValueError(f'XRS trend differs from buffer: {field}')
