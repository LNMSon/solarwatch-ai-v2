"""Independent consumer wire inspection, plus negative checks at nested boundaries."""
import json,re
from pathlib import Path
from copy import deepcopy
import pytest
from pipeline.schemas import FIELDS,ENUMS,validate
ROOT=Path(__file__).resolve().parents[2]; PUBLIC=ROOT/'frontend/public/fallback-live'

def test_contract_agrees_with_typescript():
    ts=(ROOT/'frontend/src/types/solarwatch.ts').read_text()
    declarations=dict(re.findall(r'export interface (\w+) \{([^}]+)\}',ts))
    assert declarations.keys()==FIELDS.keys()
    def kind(t):
        if t.endswith('?'): return kind(t[:-1])+' | null'
        if t.endswith('[]'): return kind(t[:-2])+'[]'
        return 'string' if t in ('utc','url','str') else 'number' if t in ('scale','int','prob','positive','num','nonnegative') else t
    for k,body in declarations.items():
        expected={a:kind(b) for a,b in (v.split(':') for v in FIELDS[k].split())}
        assert dict(re.findall(r'  (\w+): ([^;]+);',body))==expected
    assert {k:json.loads('['+v.replace(' | ',',')+']') for k,v in re.findall(r'export type (\w+) = ([^;]+);',ts)}==ENUMS

def test_frozen_wire_contract():
    s=json.loads((PUBLIC/'snapshot.json').read_bytes()); validate('Snapshot',s)
    assert set(s)==set('schema_version generated_at_utc plain_english_brief sources xray solar_wind geomagnetic active_regions recent_flares suvi forecast'.split())
    from pipeline.ledger import check_forecast
    assert s['schema_version']=='2.0.0'
    check_forecast(s['forecast'])
    for parent,k,v in [('forecast','model_version',''),('plain_english_brief','overall_status','Unknown'),('xray','trace_5m',[{'at':'today'}]),('geomagnetic','peak_24h',float('nan')),('active_regions','extra',None)]:
        bad=deepcopy(s);bad[parent][k]=v
        with pytest.raises(ValueError): validate('Snapshot',bad)
    for i in s['suvi']:
        from PIL import Image
        assert i['path']==f"images/suvi-{i['wavelength']}.webp" and i['observation']['observed_at_utc']
        with Image.open(PUBLIC/i['path']) as im: assert im.size==(768,768) and im.format=='WEBP'; im.load()
