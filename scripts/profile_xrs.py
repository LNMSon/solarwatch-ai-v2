"""Profile frozen SWPC fetch envelopes (arguments), independent of forecast training."""
import json, sys, hashlib
from collections import Counter, defaultdict
from datetime import datetime, timedelta
from pathlib import Path
from pipeline.config import clock, stamp
from pipeline.providers import number, integer


def profile(path):
    raw=path.read_bytes(); env=json.loads(raw); cutoff=datetime.fromisoformat(env['at']); groups=defaultdict(list); reasons=Counter(); bands=Counter(); satellites=Counter(); flags=Counter()
    for r in env['data']:
        t=clock(r.get('time_tag'),cutoff); band=r.get('energy'); sat=integer(r.get('satellite')); bands[band]+=1; satellites[sat]+=1
        if not t or t.second or t.microsecond or not sat or band not in ('0.05-0.4nm','0.1-0.8nm'):
            reasons['metadata']+=1; continue
        f=number(r.get('flux'),0); fs=[r[k] for k in ('electron_contamination','electron_contaminaton') if k in r]; flags[f'{band}:{fs}']+=1
        if not f: reasons[f'{band}:flux']+=1
        if not fs or any(v is not False for v in fs): reasons[f'{band}:flag']+=1; f=None
        groups[t,sat,band].append(f or None)
    ok={(t,s,b) for (t,s,b),v in groups.items() if v[0] and len(set(v))==1}; a={(t,s) for t,s,b in ok if b=='0.05-0.4nm'}; b=ok_b={(t,s) for t,s,k in ok if k=='0.1-0.8nm'}; times=sorted(set(t for t,s in b)); multiplicity=Counter(t for t,s in b)
    counts={str(n):dict(b=sum(t>cutoff-timedelta(minutes=n) and multiplicity[t]==1 for t in times),paired=sum(t>cutoff-timedelta(minutes=n) and multiplicity[t]==1 for t,s in a&ok_b)) for n in (15,60,1440)}
    return dict(url=env['url'],http=env['http'],fetched_at=env['at'],envelope_sha256=hashlib.sha256(raw).hexdigest(),record_count=len(env['data']),bands=bands,satellites=satellites,flags=flags,invalid=reasons,duplicate_extra=sum(len(v)-1 for v in groups.values()),conflict_keys=sum(len(set(v))>1 for v in groups.values()),full_period_good_a=len(a),full_period_good_b=len(b),full_period_pairs=len(a&b),first_b=stamp(times[0]),last_b=stamp(times[-1]),interval_seconds=Counter(int((y-x).total_seconds()) for x,y in zip(times,times[1:])),window_counts=counts)

if __name__=='__main__': print(json.dumps([profile(Path(p)) for p in sys.argv[1:]],indent=2))
