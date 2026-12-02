import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {bindsIssue,isForecastLedger,isSnapshot} from '../src/lib/snapshot.ts';
import type {ForecastLedger} from '../src/types/solarwatch.ts';
const load=(name:string)=>JSON.parse(readFileSync(new URL(`../public/fallback-live/${name}.json`,import.meta.url),'utf8'));
const original=load('forecast-ledger');assert(isForecastLedger(original));
const mutations:((ledger:ForecastLedger)=>void)[]=[
  l=>{l.entries.at(-1)!.forecast.input_sha256=null},
  l=>{l.summaries[1].pending++},
  l=>{const f=l.entries.at(-1)!.forecast;f.input_fetched_at=f.issue_time},
  l=>{l.entries.at(-1)!.forecast.issued_at=l.generated_at_utc='2026-12-02T10:01:00Z'},
  l=>{l.entries[0].reconciled_at=l.entries[0].forecast.issue_time},
  l=>{l.entries.reverse()},
];
for(const mutate of mutations){const ledger:ForecastLedger=structuredClone(original);mutate(ledger);assert(!isForecastLedger(ledger));}
const s=load('snapshot');assert(isSnapshot(s));const card=load('model_card');assert(bindsIssue(s,original,card));
const revised=structuredClone(s);revised.forecast.drivers[0].value+=1;assert(!bindsIssue(revised,original,card));
s.forecast.input_sha256=null;assert(!isSnapshot(s));console.log('saved bundle passes; six ledger mutations, substituted driver and missing snapshot digest rejected');
