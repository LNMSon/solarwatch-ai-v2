"""Strict UTC edited daily reports; missing, malformed or provisional is unknown."""
from datetime import UTC, datetime, timedelta
import re


def onsets(data, day):
    text=data.decode('ascii'); lines=text.splitlines(); date=day.strftime('%Y%m%d')
    created=re.search(r'^:Created: (.+) UT\s*$',text,re.M)
    if (f':Product: {date}events.txt' not in lines or day.strftime(':Date: %Y %m %d') not in lines
        or not created or datetime.strptime(created[1].strip(),'%Y %b %d %H%M').date()<=day
        or not any(day.strftime('Edited Events for %Y %b %d') in line for line in lines)
        or not any(line.startswith('#Event    Begin') for line in lines)):
        raise ValueError('unqualified edited daily report')
    seen=set(); result=[]; rows=0
    for line in lines:
        if not line.strip() or line.startswith((':','#')): continue
        rows+=1
        if len(line)<46 or not line[:4].strip().isdigit(): raise ValueError('incomplete event record')
        if line[43:46]!='XRA': continue
        ident=int(line[:4]); hhmm=line[11:15]; m=re.fullmatch(r'([ABCMX])(\d+(?:\.\d+)?)',line[58:].split()[0]);
        if ident in seen or not hhmm.isdigit() or not m: raise ValueError('ambiguous XRA')
        seen.add(ident); t=datetime(day.year,day.month,day.day,int(hhmm[:2]),int(hhmm[2:]),tzinfo=UTC)
        if float(m[2])*dict(A=.001,B=.01,C=.1,M=1,X=10)[m[1]]>=1: result.append(int(t.timestamp()//60))
    if not rows: raise ValueError('empty report cannot establish completeness')
    return sorted(set(result))
