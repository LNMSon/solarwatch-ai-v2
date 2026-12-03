"""Publish only validated known artifacts using an explicit compare-and-swap lease."""
import argparse
import json
from pipeline.public_images import proven_images
from pathlib import Path
from pipeline.publication_base import REF, BASE_FILE, branch

from pipeline.infer_and_verify import verify_public,verify_issuance_replay,load_live,forecast,resolve,CAT
from pipeline.catalog import onsets
from pipeline.model import Runtime
from pipeline.ledger import successor,key
from pipeline.ingest import encoded
from datetime import datetime
from hashlib import sha256

CARD_SHA256 = 'a69d8ba6cbe0ded9ab94ee4b9e859e3b3d4f16873d893f8f9059e2fcc49843a6'

def publish(remote,out,*,require_base=False):
    with branch(remote) as (git,oid,old,prior_raw):
        base=out/BASE_FILE
        if require_base or base.exists():
            if json.loads(base.read_bytes()) != dict(ref=old,bootstrap=prior_raw is None):
                raise ValueError('ref moved since collection')
        ledger=json.loads(prior_raw) if prior_raw is not None else None
        tree={}; images={}
        snap,buf,ctx=load_live(out)
        ledger_raw=(out/'forecast-ledger.json').read_bytes();current=json.loads(ledger_raw)
        card_raw=(out/'model_card.json').read_bytes();card=json.loads(card_raw)
        if sha256(card_raw).hexdigest()!=CARD_SHA256:raise ValueError('noncanonical production card bytes')
        verify_public(snap,buf,current,card)
        if ledger is not None:successor(ledger,current)
        prior={key(e):e for e in ledger['entries']} if ledger else {}
        changed=[e for e in current['entries'] if e['outcome']!='pending' and e!=prior.get(key(e))]
        if changed:
            receipts=json.loads((out/'verification-reports.json').read_bytes())
            if receipts['context_sha256']!=buf['evidence_sha256']:raise ValueError('unbound reconciliation context')
            minutes={int(datetime.fromisoformat(r['at']).timestamp()//60) for r in ctx['samples']}
            for e in changed:
                at=datetime.fromisoformat(e['reconciled_at'])
                if ctx['generated_at_utc']>e['reconciled_at']:raise ValueError('reconciliation uses future observations')
                def catalog(day):
                    if day>=at.date():return None
                    r=receipts['reports'].get(day.isoformat())
                    if not r or r['url']!=CAT+day.strftime('%Y/%m/%Y%m%devents.txt') or r['fetched_at']>e['reconciled_at']:raise ValueError('missing reconciliation receipt')
                    if r['http']!=200 or r['text'] is None:return None
                    raw=r['text'].encode('ascii');return onsets(raw,day),sha256(raw).hexdigest()
                pending=dict(e,outcome='pending',reconciled_at=None,evidence_sha256=None)
                if resolve(pending,at,minutes,catalog,buf['evidence_sha256'])!=e:raise ValueError('outcome does not reproduce from evidence')
        rt=None
        for e in current['entries']:
            if key(e) in prior:continue
            if ledger is not None and e['mode']=='backfill': raise ValueError('backfill after bootstrap')
            if card['status']!='qualified':raise ValueError('issuance without qualified model')
            f=e['forecast'];back=e['mode']=='backfill';source='xray_7d' if back else buf['source']
            fetched=ctx['fetched_at'] if back else next(s['fetched_at_utc'] for s in snap['sources'] if s['source_name']==source)
            if not back:
                if f!=snap['forecast'] or (ledger and f['issued_at']<ledger['generated_at_utc']):
                    raise ValueError('new prospective is not the current issue')
                # Permit the archived split-clock receipt, not fresh backdating.
                if f['issue_time']!=f['issued_at']:
                    from pipeline.public_images import FALLBACK
                    archived=json.loads((FALLBACK/'forecast-ledger.json').read_bytes())
                    if not any(x['mode']=='prospective' and x['forecast']==f for x in archived['entries']):
                        raise ValueError('new prospective needs one actual issuance timestamp')
                if sha256((out/'xrays_1m_24h.json').read_bytes()).hexdigest()!=f['input_sha256']:
                    raise ValueError('input receipt differs from collected bytes')
                generated=datetime.fromisoformat(buf['generated_at_utc']);issue=datetime.fromisoformat(f['issue_time'])
                if not generated<issue or (datetime.fromisoformat(f['issued_at'])-generated).total_seconds()>600 or not any(s['source_name']==source and s['status']=='ok' for s in snap['sources']):raise ValueError('prospective input was not available before target')
            digest=buf['evidence_sha256'] if back else sha256(encoded(buf)).hexdigest()
            if (digest,fetched)!=(f['input_sha256'],f['input_fetched_at']):raise ValueError('new issuance lacks original input receipt')
            if rt is None:rt=Runtime()
            replay=forecast(ctx['samples'] if back else buf['samples'],source,datetime.fromisoformat(f['issue_time']),datetime.fromisoformat(f['issued_at']),rt,fetched_at=fetched,digest=digest)
            verify_issuance_replay(f,replay,e['mode'])
        for filename,obj in [('snapshot.json',snap),('xrays_1m_24h.json',buf)]:
            tree[filename]=('100644','blob',oid('hash-object','-w','--stdin',data=encoded(obj)))
        for name,raw in proven_images(out,snap):
            images[name.removeprefix('images/')]=('100644','blob',oid('hash-object','-w','--stdin',data=raw))
        def tree_id(entries): return oid('mktree',data=''.join(f'{mode} {kind} {sha}\t{name}\n' for name,(mode,kind,sha) in entries.items()).encode())
        if images: tree['images']=('040000','tree',tree_id(images))
        for name,raw in [('forecast-ledger.json',ledger_raw),('model_card.json',card_raw)]:
            tree[name]=('100644','blob',oid('hash-object','-w','--stdin',data=raw))
        commit=oid('commit-tree',tree_id(tree),'-m','SolarWatch '+snap['generated_at_utc'])
        git('push','--porcelain',f'--force-with-lease={REF}:{old}',remote,f'{commit}:{REF}'); return commit

if __name__=='__main__':
    p=argparse.ArgumentParser(); p.add_argument('remote'); p.add_argument('out',type=Path); p.add_argument('--require-base',action='store_true'); a=p.parse_args(); print(publish(a.remote,a.out,require_base=a.require_base))
