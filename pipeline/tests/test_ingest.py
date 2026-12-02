from datetime import UTC, datetime, timedelta
import pytest
from pipeline.providers import pairs, trend, wind
from pipeline.config import observation, stamp
from pipeline.suvi_images import indexed
from pipeline.schemas import validate

NOW=datetime(2026,1,2,1,tzinfo=UTC)
def row(m, band, sat=18, flux=1e-6):
    return dict(time_tag=stamp(NOW-timedelta(minutes=m)),energy=band,satellite=sat,flux=flux,electron_contaminaton=False)
A,B='0.05-0.4nm','0.1-0.8nm'
def series(minutes):
    return pairs([row(m,b,flux=10**(-6-m/20)) for m in minutes for b in (A,B)],NOW)

def test_pairs():
    rows=[row(1,A),row(1,B,19),row(0,A),dict(row(0,B),electron_contaminaton=True),row(-1,A),row(-1,B),row(2,A),row(2,B,flux=float('inf'))]
    assert pairs(rows,NOW)==[dict(at=row(1,B)['time_tag'],satellite=19,a=None,b=1e-6)]

@pytest.mark.parametrize('minutes,expected',[(range(15),'rising'),(range(10),'unknown'),([0,1,2,3,4,5,6,7,13,14],'unknown'),(range(2,15),'unknown')])
def test_trend(minutes,expected):
    assert trend(series(minutes),NOW,True)['direction']==expected

def test_stale_switch():
    rows=series(range(15)); assert trend(rows,NOW,False)['direction']=='unknown'
    rows[4]['satellite']=19; assert trend(rows,NOW,True)['direction']=='unknown'

def test_freshness():
    assert observation('a','https://example.org',NOW,NOW,5,200)['age_minutes']==0
    assert observation('a','https://example.org',NOW-timedelta(minutes=6),NOW,5,200)['status']=='stale'
    assert observation('a','https://example.org',None,NOW,5,404)['age_minutes'] is None

def test_bad_image_index():
    assert indexed([{'url':'https://example.org/latest.png'}],195,NOW) is None

def test_schema():
    with pytest.raises(ValueError): validate('Snapshot',{'schema_version':'2.0.0'})

def test_outage_clocks_and_period_failover():
    from pipeline.aggregate import aggregate
    from pipeline.config import Fetch,BASE,PATHS
    feeds={k:Fetch(BASE+p,NOW,503,None) for k,p in PATHS.items()}
    s,b=aggregate(feeds,NOW)
    assert s['plain_english_brief']['overall_status']=='Unsettled' and not b['samples']
    feeds['xray_7d']=Fetch(BASE+PATHS['xray_7d'],NOW,200,[row(1,A),row(1,B)])
    feeds['magnetic']=Fetch(BASE+PATHS['magnetic'],NOW,200,[dict(time_tag=stamp(NOW-timedelta(minutes=6)),active=True,overall_quality=0,source='SOLAR1',bt=8,bz_gsm=-2)])
    s,b=aggregate(feeds,NOW); clocks={r['source_name']:r for r in s['sources']}
    assert b['source']=='xray_7d' and s['xray']['noaa_class']=='C1.0'
    assert clocks['magnetic']['age_minutes']==6 and clocks['plasma']['status']=='unavailable'
    assert s['plain_english_brief']['overall_status']!='Quiet'
    feeds['xray_1d']=Fetch(BASE+PATHS['xray_1d'],NOW,200,[row(1,A),row(1,B,flux=1e-5)])
    s,b=aggregate(feeds,NOW); assert s['xray']['current'] is None and not b['samples']

def test_alias_needs_explicit_capture():
    from io import BytesIO
    from PIL import Image,PngImagePlugin
    from pipeline.config import Fetch,BASE
    from pipeline.suvi_images import image
    ix=Fetch(BASE+'/index',NOW,404,None); png=Image.new('RGB',(768,768)); png.putpixel((100,100),(255,255,255))
    for captured in (False,True):
        buf=BytesIO(); meta=PngImagePlugin.PngInfo()
        if captured: meta.add_text('DATE-OBS',stamp(NOW-timedelta(minutes=45)))
        png.save(buf,'PNG',pnginfo=meta)
        item,idx,blob=image(195,ix,lambda url,binary:Fetch(url,NOW,200,buf.getvalue()))
        assert idx['status']=='unavailable'
        assert item['observation']['source_url'].endswith('/195/latest.png')
        assert item['observation']['status']==('stale' if captured else 'unavailable')
        assert bool(blob)==captured

@pytest.mark.parametrize('delay,expected',[(60,'Active'),(61,'Unsettled'),(120,'Unsettled')])
def test_issue_boundary(delay,expected):
    from pipeline.aggregate import aggregate
    from pipeline.config import BASE,PATHS,Fetch
    feeds={k:Fetch(BASE+p,NOW,503,None) for k,p in PATHS.items()}
    feeds['xray_1d'].data=[row(9,A),row(9,B,flux=2e-5)]
    feeds['xray_1d'].http=200
    s,_=aggregate(feeds,NOW+timedelta(seconds=delay))
    src=next(p for p in s['sources'] if p['source_name']=='xray_1d')
    assert src['age_minutes']==9 and src['status']==('ok' if delay==60 else 'stale')
    assert s['xray']['noaa_class']==('M2.0' if delay==60 else None)
    assert s['plain_english_brief']['overall_status']==expected

@pytest.mark.parametrize('flags,valid',[
    ({},False),({'electron_contamination':False},True),
    ({'electron_contaminaton':False,'electron_contamination':False},True),
    ({'electron_contaminaton':False,'electron_contamination':True},False),
    ({'electron_contaminaton':True,'electron_contamination':False},False),
    ({'electron_contaminaton':False,'electron_contamination':0},False),
    ({'electron_contaminaton':None},False),({'electron_contamination':'false'},False)])
def test_flag_spellings(flags,valid):
    a=row(1,A); del a['electron_contaminaton']; a.update(flags)
    result=pairs([a,row(1,B)],NOW)
    assert result==[dict(at=a['time_tag'],satellite=18,a=1e-6 if valid else None,b=1e-6)]
    b=dict(a,energy=B)
    assert bool(pairs([row(1,A),b],NOW)) is valid

def test_kp_scales_expire_after_retrieval():
    from pipeline.aggregate import aggregate
    from pipeline.config import BASE,PATHS,Fetch
    feeds={k:Fetch(BASE+p,NOW,503,None) for k,p in PATHS.items()}
    feeds['kp'].data=[dict(time_tag=stamp(NOW-timedelta(minutes=389)),Kp=7,station_count=8)]
    t=NOW-timedelta(minutes=29)
    feeds['scales'].data={'0':dict(DateStamp=t.date().isoformat(),TimeStamp=t.time().isoformat(),**{k:{'Scale':3} for k in 'RSG'})}
    for key in ('kp','scales'): feeds[key].http=200
    s,_=aggregate(feeds,NOW+timedelta(minutes=2))
    assert s['geomagnetic']['peak_24h']==7
    assert all(s['geomagnetic'][k] is None for k in ('current','scales','auroral_latitude_note'))
    assert s['plain_english_brief']['overall_status']=='Unsettled' and 'unknown' in s['plain_english_brief']['radio']
