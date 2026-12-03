"""Local CPU issuance and reconciliation. A retrieval after t never proves availability at t."""
import argparse,hashlib,json,os
from collections import Counter
from datetime import UTC,datetime,timedelta
from pathlib import Path
from tempfile import NamedTemporaryFile
import numpy as np
from .config import BASE,PATHS,stamp,fetch
from .schemas import validate
from .consistency import validate_xrs
from .ledger import assemble,blank,check,check_forecast,key,successor
from .features import minute_grid,grid_end,eligible,extract,NAMES
from .model import Runtime,PRODUCTION
from .catalog import onsets
from .ingest import encoded
from .editions import decode

CAT='https://www.ngdc.noaa.gov/stp/space-weather/swpc-products/daily_reports/solar_event_reports/'

def save(path,obj):
    with NamedTemporaryFile(dir=path.parent,delete=False) as f:f.write(encoded(obj));temp=f.name
    os.replace(temp,path)

def load_live(path):
    snap,buf=[decode((path/f).read_bytes()) for f in ('snapshot.json','xrays_1m_24h.json')];validate('Snapshot',snap);validate('Buffer',buf);validate_xrs(snap,buf);raw=(path/'verification-context.json').read_bytes();digest=hashlib.sha256(raw).hexdigest();ctx=decode(raw);src=next(s for s in snap['sources'] if s['source_name']=='xray_7d');
    if digest!=buf['evidence_sha256'] or ctx['generated_at_utc']!=buf['generated_at_utc'] or ctx['url']!=BASE+PATHS['xray_7d'] or (ctx['http'],ctx['fetched_at'])!=(src['http_status'],src['fetched_at_utc']):raise ValueError('unbound verification context')
    rows=ctx['samples'];validate('Pair[]',rows);edge=datetime.fromisoformat(ctx['fetched_at']);prior=edge-timedelta(days=7)
    for row in rows:
        t=datetime.fromisoformat(row['at']);
        if not prior<t<=edge or t.second or row['satellite']<1:raise ValueError('invalid 7-day grid')
        prior=t
    if rows and ctx['http']!=200:raise ValueError('missing context provenance')
    if buf['source']=='xray_7d' and [r for r in rows if r['at']>stamp(datetime.fromisoformat(buf['generated_at_utc'])-timedelta(days=1))]!=buf['samples']:raise ValueError('7-day/buffer mismatch')
    return snap,buf,ctx

def forecast(rows,source,issue,now,rt,reason=None,*,fetched_at,digest):
    f=blank(); w=minute_grid(rows,issue);b=w[:,1]; valid=np.flatnonzero(np.isfinite(b));f.update(issue_time=stamp(issue),source=source,count_1h=int((valid>=1380).sum()),count_24h=len(valid),latest_input=stamp(grid_end(issue)-timedelta(minutes=1440-int(valid[-1]))) if len(valid) else None)
    f.update(input_fetched_at=fetched_at,input_sha256=digest)
    if rt is None:return dict(f,reason='No qualified operational model')
    f['model_version']=rt.cfg['version']
    if reason or not eligible(b) or not len(valid) or valid[-1]<1430:return dict(f,status='abstained',reason=reason or 'Insufficient recent XRS-B coverage')
    tab,seq=extract(b);p,lo,hi=rt.predict(tab,seq);t=rt.cfg['threshold'];drivers=[dict(feature=n,value=float(tab[NAMES.index(n)])) for n in rt.cfg['drivers'] if np.isfinite(tab[NAMES.index(n)])][:3];f.update(status='ok',reason=None,issued_at=stamp(now),probability=p,lower=lo,upper=hi,threshold=t,classification='alert' if p>=t else 'no_alert',risk='High' if p>=t else 'Elevated' if p>=t/2 else 'Low',drivers=drivers);check_forecast(f);return f

def resolve(e,now,minutes,catalog,digest):
    t=datetime.fromisoformat(e['forecast']['issue_time']);start=int(t.timestamp()//60);end=t+timedelta(hours=6)
    if e['outcome']!='pending' or now<end+timedelta(minutes=15):return e
    days={t.date(),end.date()};reports=[catalog(d) for d in sorted(days)];complete=all(r is not None for r in reports) and all(i in minutes for i in range(start+1,start+361))
    if not complete:
        if now<end+timedelta(days=3):return e
        outcome='unscorable'
    else:
        yes=any(start<u<=start+360 for ev,_ in reports for u in ev);alert=e['forecast']['classification']=='alert';outcome=('hit' if alert else 'miss') if yes else ('false_alarm' if alert else 'correct_negative')
    proof=hashlib.sha256(encoded([digest,str(t),[r[1] if r is not None else None for r in reports]])).hexdigest();return dict(e,outcome=outcome,reconciled_at=stamp(now),evidence_sha256=proof)

def verify_issuance_replay(recorded, replay, mode):
    """Compare two schema-validated forecasts, not two versions of ledger history."""
    from math import isclose, isfinite

    def compare(path, a, b, *, derived=False):
        if derived and type(a) is float and type(b) is float:
            matches = isfinite(a) and isfinite(b) and isclose(a, b, rel_tol=0, abs_tol=1e-5)
        else:
            matches = type(a) is type(b) and a == b
        if not matches:
            raise ValueError(f"{mode} {recorded['issue_time']} {path}: recorded={a!r} replay={b!r}")

    for field in replay:
        if field == 'drivers':
            a, b = recorded[field], replay[field]
            compare('drivers.length', len(a), len(b))
            for i, (left, right) in enumerate(zip(a, b)):
                for name in right:
                    compare(f'drivers[{i}].{name}', left[name], right[name], derived=name == 'value')
        else:
            compare(field, recorded[field], replay[field], derived=field in ('probability', 'lower', 'upper'))


def verify_public(s,b,ledger,card):
    validate_xrs(s,b);check(ledger);validate('ModelCard',card);f=s['forecast'];check_forecast(f)
    if (card['status']=='qualified')!=(card['active_version']=='solarwatch-v2.0-op'):raise ValueError('invalid model qualification')
    if f['status']=='ok':
        if f['model_version']!=card['active_version'] or not any(e['mode']=='prospective' and e['forecast']==f for e in ledger['entries']):raise ValueError('unbound public forecast')
        if datetime.fromisoformat(ledger['generated_at_utc'])>=datetime.fromisoformat(f['issue_time'])+timedelta(hours=6):raise ValueError('expired public forecast')
        original=f['input_sha256']==hashlib.sha256(encoded(b)).hexdigest()
        if s['generated_at_utc']<f['issue_time'] and not original:
            raise ValueError('original prospective receipt does not match buffer')
    if f['issue_time'] is not None and (f['status']!='ok' or original):
        issue=datetime.fromisoformat(f['issue_time']);grid=minute_grid(b['samples'],issue)[:,1];good=np.flatnonzero(np.isfinite(grid))
        if (f['source'],f['count_1h'],f['count_24h'],f['latest_input'])!=(b['source'],int((good>=1380).sum()),len(good),stamp(grid_end(issue)-timedelta(minutes=1440-int(good[-1]))) if len(good) else None):raise ValueError('forecast/buffer coverage mismatch')
        if f['status']=='ok':
            source=next(v for v in s['sources'] if v['source_name']==f['source'])
            if source['status']!='ok' or not b['generated_at_utc']<f['issue_time'] or datetime.fromisoformat(f['issued_at'])-datetime.fromisoformat(b['generated_at_utc'])>timedelta(minutes=10):
                raise ValueError('invalid original prospective acquisition time')
            replay=forecast(b['samples'],b['source'],issue,datetime.fromisoformat(f['issued_at']),Runtime(),fetched_at=source['fetched_at_utc'],digest=f['input_sha256'])
            verify_issuance_replay(f,replay,'prospective')
    if ledger['generated_at_utc']<s['generated_at_utc']:raise ValueError('ledger predates ingestion')

def run(path,backfill=False):
    s,b,ctx=load_live(path)
    now=datetime.now(UTC).replace(microsecond=0)
    hour=now.replace(minute=0,second=0)
    at=datetime.fromisoformat(b['generated_at_utc'])
    card_path=PRODUCTION/'model_card.json'
    if card_path.exists():
        card=json.loads(card_path.read_bytes())
    else:
        card=dict(status='not_evaluated',candidate=None,active_version=None,target='New M1+ flare onset in six hours.',coverage='No qualified model.',split_policy='No evaluation available.',holdout_policy='No holdout results available.',uncertainty='Not available.',limitations='The production model card is absent.',evidence=[],feature_count=0,sequence_channels=[],splits=[],metrics=[],intervals=[],reliability=[],stress=[],importance=[],threshold=None,runtime_bytes=None,cpu_p95_ms=None)
    validate('ModelCard',card)
    rt=Runtime(PRODUCTION) if card['status']=='qualified' else None
    lp=path/'forecast-ledger.json'
    old=json.loads(lp.read_bytes()) if lp.exists() else assemble([],at)
    check(old)
    entries={key(e):e for e in old['entries']}
    skipped=Counter()
    src=next((v for v in s['sources'] if v['source_name']==b['source']),None)
    fresh=timedelta(0)<=now-at<=timedelta(minutes=10)
    err=None
    if not fresh or not src or src['status']!='ok':
        err='Stale or unavailable operational buffer'
    elif at>=now:
        err='Input was not acquired before issuance'
    def issue(mode,t,rows,source,reason):
        k=(mode,stamp(t)[:13])
        if k in entries:
            if mode=='prospective' and (rt is None or entries[k]['forecast']['model_version']!=card['active_version']):
                return forecast(rows,source,t,now,None,fetched_at=src['fetched_at_utc'] if src else None,digest=hashlib.sha256(encoded(b)).hexdigest())
            return entries[k]['forecast']
        f=forecast(rows,source,t,now,rt,reason,fetched_at=ctx['fetched_at'] if mode=='backfill' else src['fetched_at_utc'] if src else None,digest=b['evidence_sha256'] if mode=='backfill' else hashlib.sha256(encoded(b)).hexdigest())
        if f['status']=='ok':
            completed=datetime.now(UTC).replace(microsecond=0)
            if mode=='prospective':
                # Stamp the completed prediction, not its start. If a minute-grid
                # or hour boundary moved under inference, abstain rather than retarget.
                if (completed<t or grid_end(completed)!=grid_end(t) or completed.hour!=t.hour
                    or completed-datetime.fromisoformat(f['latest_input'])>timedelta(minutes=10)):
                    f=forecast(rows,source,completed,completed,rt,'Input grid or freshness changed during computation',fetched_at=f['input_fetched_at'],digest=f['input_sha256'])
                else:f.update(issue_time=stamp(completed),issued_at=stamp(completed))
            else:f['issued_at']=stamp(completed)
        if f['status']=='ok':entries[k]=dict(mode=mode,forecast=f,outcome='pending',reconciled_at=None,evidence_sha256=None)
        else: skipped[f['reason']]+=1
        return f
    s['forecast']=issue('prospective',now,b['samples'],b['source'],err)
    if backfill:
        for h in range(168,0,-1):issue('backfill',hour-timedelta(hours=h),ctx['samples'],'xray_7d',None if fresh and ctx['http']==200 else 'No fresh retrospective context')
    cache={}
    reports_path=path/'verification-reports.json'
    receipts=json.loads(reports_path.read_bytes()) if reports_path.exists() else {}
    if receipts.get('context_sha256')!=b['evidence_sha256']:receipts=dict(context_sha256=b['evidence_sha256'],reports={})
    def catalog(day):
        if day>=now.date():return None
        if day not in cache:
            feed=fetch(CAT+day.strftime('%Y/%m/%Y%m%devents.txt'),binary=True)
            try: cache[day]=(onsets(feed.data,day),hashlib.sha256(feed.data).hexdigest()) if feed.http==200 and feed.data else None
            except (ValueError,IndexError,UnicodeError):cache[day]=None
            receipts['reports'][day.isoformat()]=dict(fetched_at=stamp(feed.at),url=feed.url,http=feed.http,text=feed.data.decode('ascii') if cache[day] is not None else None)
        return cache[day]
    minutes={int(datetime.fromisoformat(r['at']).timestamp()//60) for r in ctx['samples']};updated=[]
    for e in entries.values():
        resolved=resolve(e,datetime.now(UTC),minutes,catalog,b['evidence_sha256'])
        if resolved is not e:resolved['reconciled_at']=stamp(datetime.now(UTC))
        updated.append(resolved)
    save(reports_path,receipts)
    ledger=assemble(updated,datetime.now(UTC));successor(old,ledger);validate('Snapshot',s);verify_public(s,b,ledger,card);save(lp,ledger)
    (path/'model_card.json').write_bytes(card_path.read_bytes() if card_path.exists() else encoded(card))
    save(path/'snapshot.json',s);print(json.dumps(dict(forecast=s['forecast'],entries=len(ledger['entries']),summaries=ledger['summaries'],skipped=skipped,backfill_hours=168 if backfill else 0)))

def cli(backfill=False):
    p=argparse.ArgumentParser();p.add_argument('--live-dir',required=True,type=Path);run(p.parse_args().live_dir,backfill)
if __name__=='__main__':cli()
