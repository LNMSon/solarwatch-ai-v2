from datetime import timedelta
from .config import LIMITS,clock,observation,stamp
from .providers import pairs,trend,flare_class,buckets,wind,flares,regions,geomag

def aggregate(feeds,now):
    now=now.replace(microsecond=0)  # Decisions use the exact published issue instant.
    sources={}
    def record(key,at):
        r=feeds[key]; sources[key]=observation(key,r.url,clock(at,r.at),r.at,LIMITS[key],r.http,issued=now)
    periods={}
    for k in ('xray_1d','xray_7d'):
        rows=[r for r in pairs(feeds[k].data,feeds[k].at) if r['at']>stamp(now-timedelta(days=1))]
        periods[k]=rows; record(k,rows[-1]['at'] if rows else None)
    choices=[k for k in periods if periods[k]]; key=max(choices,key=lambda k:(periods[k][-1]['at'],k=='xray_1d'),default=None)
    rows=periods.get(key,[]); latest=rows[-1] if rows else None
    last=[periods[k][-1] for k in choices]
    conflict=len(last)==2 and last[0]['at']==last[1]['at'] and any(last[0][f]!=last[1][f] for f in ('b','satellite'))
    if conflict:
        key=None; rows=[]; latest=None
        for period in choices: sources[period]['status']='unavailable'
    fresh=bool(key and sources[key]['status']=='ok'); xray=dict(source=key,current=latest,noaa_class=flare_class(latest['b']) if fresh else None,trace_5m=buckets(rows,5),trend_15m=trend(rows,now,fresh))
    sw={}
    for k in ('plasma','magnetic'):
        sw[k]=wind(feeds[k].data,now,k=='magnetic',fetched=feeds[k].at); record(k,max((m['latest']['at'] for m in sw[k] if m['latest']),default=None))
    f=flares(feeds['flares'].data,now,fetched=feeds['flares'].at); record('flares',max((v for r in f for v in (r['end'],r['max'],r['begin']) if v),default=None))
    reg=regions(feeds['regions'].data,feeds['regions'].at); record('regions',reg['observed_date'])
    # SWPC supplies only a calendar date. Bound freshness from its start,
    # but do not expose an invented midnight capture or an exact age.
    sources['regions'].update(observed_at_utc=None,age_minutes=None)
    geo,scale_time=geomag(feeds['kp'].data,feeds['scales'].data,now); record('kp',geo['current']['at'] if geo['current'] else None); record('scales',stamp(scale_time) if scale_time else None)
    scales=geo['scales'] if sources['scales']['status']=='ok' else None; kp=geo['current']['value'] if sources['kp']['status']=='ok' else None
    geo['scales']=scales
    if kp is None: geo.update(current=None,auroral_latitude_note=None)
    complete=fresh and scales and kp is not None and all(sources[k]['status']=='ok' for k in ('plasma','magnetic')) and all(m['latest'] and (now-clock(m['latest']['at'],now)).total_seconds()<=1200 for group in sw.values() for m in group)
    if complete:
        speed=sw['plasma'][0]['latest']['value']; bz=sw['magnetic'][1]['latest']['value']
        complete=speed<600 and bz>-10
    storm=(scales and scales['G']>=1) or (kp is not None and kp>=5); active=(scales and max(scales.values())>0) or (fresh and latest['b']>=1e-5)
    level='Storm' if storm else 'Active' if active else 'Quiet' if complete and kp<4 and latest['b']<1e-6 else 'Unsettled'
    headline={'Storm':'Planetary geomagnetic storm indicators are elevated.','Active':'Current instruments indicate elevated activity.','Quiet':'Current core instruments show low activity.','Unsettled':'Conditions are mixed or coverage is incomplete; quiet cannot be confirmed.'}[level]
    brief=dict(overall_status=level,headline=headline,radio='HF radio disruption is possible on the sunlit side.' if scales and scales['R'] else 'No current NOAA radio blackout indication.' if scales else 'Radio impact unknown: current NOAA scales unavailable.',gps='Disturbed conditions can reduce high-latitude positioning accuracy.' if storm else 'No site-specific GPS impact can be inferred.',aurora='The auroral oval may expand equatorward.' if storm else 'Visibility depends on magnetic latitude, darkness and sky conditions.')
    snapshot=dict(schema_version='2.0.0',generated_at_utc=stamp(now),plain_english_brief=brief,sources=list(sources.values()),xray=xray,solar_wind=sw,geomagnetic=geo,active_regions=reg,recent_flares=f,suvi=[],forecast=dict(status='model_pending_sprint_2',model_version=None))
    return snapshot,dict(schema_version='2.0.0',generated_at_utc=stamp(now),source=key,samples=rows)
