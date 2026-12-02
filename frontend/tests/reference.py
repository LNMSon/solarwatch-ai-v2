"""Emit daily independent JPL DE405 heliocentric J2000 ecliptic XYZ (AU). Offline."""
from datetime import date, timedelta
from hashlib import sha256
from math import cos, sin, radians
from pathlib import Path
import json
import re

root = Path(__file__).resolve().parent / 'sources'
def pinned(name, digest):
    data = (root / name).read_bytes()
    assert sha256(data).hexdigest() == digest, name
    return data.decode('ascii')

header = pinned('header.405', '1839f173ffa0df0abd3987a6ba73c1ff8942e79eb6ec9eb7f24065816d62aa94')
coeffs = pinned('ascp2020.405', 'c71df85a18820129f945ae0753815d514fdf8decc7dff8375c895611e9afbbbe')
groups = re.split(r'GROUP\s+\d+', header)
names = groups[3].split()[1:]
constants = dict(zip(names, map(float, groups[4].replace('D', 'E').split()[1:]), strict=True))
layout = list(zip(*(map(int, row.split()) for row in groups[5].strip().splitlines()), strict=True))
records = []
for chunk in re.split(r'^\s*\d+\s+1018[^\S\n]*$', coeffs, flags=re.M)[1:]:
    record = list(map(float, chunk.replace('D', 'E').split()))
    assert len(record) == 1020 and record[-2:] == [0., 0.]
    records.append(record[:1018])

def position(record, jd, body):
    offset, order, sections = layout[body]
    segment = (jd - record[0]) / (record[1] - record[0]) * sections
    idx = int(segment)
    x = 2 * (segment - idx) - 1
    start = offset - 1 + idx * 3 * order
    def chebyshev(c):
        # Clenshaw recurrence for sum c[k] * T_k(x); JPL retains the full c[0].
        a = b = 0.
        for v in c[:0:-1]:
            a, b = 2*x*a-b+v, a
        return c[0] + x*a - b
    return [chebyshev(record[j:j+order]) for j in range(start, start+3*order, order)]

ob = radians(84381.448 / 3600)
first, last = date(2025, 1, 1), date(2028, 12, 31)
for offset in range((last-first).days+1):
    day = first + timedelta(days=offset)
    jd = 2440587.5 + (day-date(1970,1,1)).days + 69.184/86400
    rec = next(r for r in records if r[0] <= jd < r[1])
    sun, moon = position(rec, jd, 10), position(rec, jd, 9)
    vectors = []
    for i in range(8):
        xyz = position(rec, jd, i)
        if i == 2:
            xyz = [b - m/(1 + constants['EMRAT']) for b, m in zip(xyz, moon)]
        x,y,z = [(b-s) / 149597870.7 for b,s in zip(xyz, sun)]
        vectors.append([x, cos(ob)*y+sin(ob)*z, -sin(ob)*y+cos(ob)*z])
    print(json.dumps([day.isoformat(), vectors], separators=(',', ':')))
