"""Append once per (mode, UTC hour); only pending resolution may change."""
from datetime import datetime,timedelta
import re
from .schemas import validate
from .config import stamp

MODES=('prospective','backfill'); FIELDS={'pending':'pending','unscorable':'unscorable','hit':'hits','miss':'misses','false_alarm':'false_alarms','correct_negative':'correct_negatives'}

def blank(reason='not evaluated after ingest'):
    return dict(status='unavailable',reason=reason,model_version=None,issue_time=None,issued_at=None,latest_input=None,input_fetched_at=None,input_sha256=None,source=None,count_1h=0,count_24h=0,probability=None,lower=None,upper=None,threshold=None,classification=None,risk=None,drivers=[])

def key(e):return e['mode'],e['forecast']['issue_time'][:13]

def check_forecast(f):
    validate('Forecast',f)
    if not (0<=f['count_1h']<=60 and f['count_1h']<=f['count_24h']<=1440): raise ValueError('invalid counts')
    if f['status']!='ok':
        if not f['reason'] or any(f[k] is not None for k in ('probability','threshold','lower','upper','classification','risk')) or f['drivers']:raise ValueError('invalid abstention')
        return
    if not f['issue_time'] or not f['issued_at'] or not f['latest_input'] or not f['model_version'] or f['source'] not in ('xray_1d','xray_7d') or not f['latest_input']<f['issue_time']<=f['issued_at'] or f['count_1h']<48 or f['count_24h']<1008 or f['reason'] is not None:raise ValueError('invalid issuance')
    if not f['input_fetched_at'] or not f['latest_input']<=f['input_fetched_at']<=f['issued_at'] or not re.fullmatch('[a-f0-9]{64}',f['input_sha256'] or ''):raise ValueError('invalid input receipt')
    p,t=f['probability'],f['threshold'];lo,hi=f['lower'],f['upper']
    if None in (p,t,lo,hi) or not 0<=lo<=p<=hi<=1 or not 0<=t<=1 or f['classification']!=('alert' if p>=t else 'no_alert') or f['risk']!=('High' if p>=t else 'Elevated' if p>=t/2 else 'Low') or not 2<=len(f['drivers'])<=3:raise ValueError('invalid forecast decision')

def assemble(entries,now):
    rows=sorted((e for e in entries if e['forecast']['issue_time']>stamp(now-timedelta(days=30))),key=key); summaries=[]
    for mode in MODES:
        summary=dict.fromkeys(FIELDS.values(),0);summary['mode']=mode
        for e in rows:
            if e['mode']==mode:summary[FIELDS[e['outcome']]]+=1
        summaries.append(summary)
    return dict(generated_at_utc=stamp(now),entries=rows,summaries=summaries)

def check(ledger):
    validate('ForecastLedger',ledger);now=datetime.fromisoformat(ledger['generated_at_utc']); keys=set()
    for e in ledger['entries']:
        f=e['forecast']; check_forecast(f); k=key(e)
        if k in keys or f['status']!='ok' or f['issued_at']>stamp(now):raise ValueError('invalid ledger issuance')
        keys.add(k);t=datetime.fromisoformat(f['issue_time']); issued=datetime.fromisoformat(f['issued_at']);
        aligned=t.minute==t.second==0
        if e['mode']=='backfill' and not aligned:raise ValueError('backfill requires hourly target')
        if e['mode']=='prospective':
            legacy=aligned and t<=issued<t+timedelta(minutes=1)
            if (issued!=t and not legacy) or f['input_fetched_at']>=f['issue_time'] or t-datetime.fromisoformat(f['latest_input'])>timedelta(minutes=10):raise ValueError('late prospective issuance')
        resolved=e['outcome']!='pending';at=e['reconciled_at'];digest=e['evidence_sha256'];
        if resolved!=(at is not None) or resolved!=(digest is not None) or (resolved and (not re.fullmatch('[a-f0-9]{64}',digest) or datetime.fromisoformat(at)<max(t+timedelta(minutes=375),issued) or at>stamp(now))):raise ValueError('invalid resolution clocks')
        if e['outcome'] not in ('unscorable','pending') and (e['outcome'] in ('hit','false_alarm'))!=(f['classification']=='alert'):raise ValueError('outcome contradicts issuance')
    if assemble(ledger['entries'],now)!=ledger:raise ValueError('ledger retention, order or summary mismatch')

def successor(old,new):
    check(old);check(new);now=datetime.fromisoformat(new['generated_at_utc']); newer={key(e):e for e in new['entries']}
    if new['generated_at_utc']<old['generated_at_utc']:raise ValueError('ledger clock regression')
    for e in old['entries']:
        if e['forecast']['issue_time']<=stamp(now-timedelta(days=30)):continue
        n=newer.get(key(e));
        if not n or n['forecast']!=e['forecast'] or e['outcome']!='pending' and e!=n:raise ValueError('ledger history changed')
