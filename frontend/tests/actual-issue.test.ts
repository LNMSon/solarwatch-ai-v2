import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {bindsIssue,isForecastLedger,isSnapshot} from '../src/lib/snapshot.ts';
import {issuedWindow} from '../src/views/liveLogic.ts';
const load=(name:string)=>JSON.parse(readFileSync(new URL(`../public/fallback-live/${name}.json`,import.meta.url),'utf8'));
const s=load('snapshot'), l=load('forecast-ledger'), card=load('model_card');
assert(bindsIssue(s,l,card),'immutable legacy receipt');
const e=l.entries.find((x:{mode:string})=>x.mode==='prospective');
const issue='2026-12-02T10:17:31Z', end='2026-12-02T16:17:31Z';
Object.assign(s.forecast,{issue_time:issue,issued_at:issue,input_fetched_at:'2026-12-02T10:16:30Z',latest_input:'2026-12-02T10:08:00Z'});
e.forecast=structuredClone(s.forecast); l.generated_at_utc='2026-12-02T16:17:30Z';
assert(isSnapshot(s)&&bindsIssue(s,l,card),'actual issue with cross-hour receipt');
assert.equal(issuedWindow(s.forecast,false,Date.parse(end)-1)?.state,'Window open');
assert.equal(issuedWindow(s.forecast,false,Date.parse(end))?.state,'Window ended');
assert(!bindsIssue(s,{...l,generated_at_utc:end},card),'receipt at exact expiry');
for(const patch of [{issued_at:'2026-12-02T10:17:32Z'},{input_fetched_at:issue},{latest_input:'2026-12-02T10:07:30Z'}]) {
  const bad=structuredClone(l); Object.assign(bad.entries.at(-1).forecast,patch); assert(!isForecastLedger(bad));
}
const dup=structuredClone(e);dup.forecast.issue_time=dup.forecast.issued_at='2026-12-02T10:17:32Z';
const duplicate={...l,entries:[...l.entries,dup],summaries:l.summaries.map((x:{mode:string,pending:number})=>x.mode==='prospective'?{...x,pending:x.pending+1}:x)};
assert(!isForecastLedger(duplicate));
const wrong=structuredClone(l);wrong.entries.at(-1).forecast.input_sha256='1'.repeat(64);assert(!bindsIssue(s,wrong,card));
console.log('Actual issue: cross-hour binding, original legacy, strict six-hour expiry, same-hour duplicate, stale input, mismatched receipt and delayed issue gates passed.');
const batch=load('forecast-ledger'), bulletin=load('snapshot');
for(const [time,minute] of [['01:25:15','01:24'],['02:40:17','02:39']]){
  const actual=`2026-12-03T${time}Z`, input=`2026-12-03T${minute}`;
  const row=structuredClone(e);
  Object.assign(row.forecast,{issue_time:actual,issued_at:actual,input_fetched_at:`${input}:45Z`,latest_input:`${input}:00Z`});
  batch.entries.push(row);batch.summaries[0].pending++;batch.generated_at_utc=actual;
  Object.assign(bulletin,{generated_at_utc:actual,forecast:row.forecast});
  assert(isSnapshot(bulletin)&&bindsIssue(bulletin,batch,card),actual);
}
console.log('Operational-clock fixtures: 01:25:15Z and 02:40:17Z accepted successively alongside the legacy receipt.');
