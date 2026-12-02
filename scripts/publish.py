"""Publish only validated known artifacts using an explicit compare-and-swap lease."""
import argparse
import json
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from PIL import Image
from pipeline.schemas import validate
from pipeline.consistency import validate_xrs

REF='refs/heads/live-data'

from pipeline.infer_and_verify import verify_public,load_live,forecast,resolve,CAT
from pipeline.catalog import onsets
from io import BytesIO
from pipeline.model import PRODUCTION,Runtime
from pipeline.ledger import successor,key
from pipeline.ingest import encoded
from datetime import datetime
from hashlib import sha256

def publish(remote,out):
    with TemporaryDirectory() as tmp:
        def git(*args,data=None,check=True):
            return subprocess.run(['git',*args],cwd=tmp,input=data,stdout=subprocess.PIPE,check=check,env={**os.environ,'GIT_AUTHOR_NAME':'SolarWatch','GIT_COMMITTER_NAME':'SolarWatch','GIT_AUTHOR_EMAIL':'solarwatch@users.noreply.github.com','GIT_COMMITTER_EMAIL':'solarwatch@users.noreply.github.com'})
        def oid(*args,data=None): return git(*args,data=data).stdout.decode().strip()
        git('init','--quiet','--bare'); previous=git('ls-remote','--exit-code','--refs',remote,REF,check=False)
        ledger=None; old=''
        if previous.returncode==0:
            old,ref=previous.stdout.decode().split()
            if ref!=REF: raise ValueError('unexpected ref')
            git('fetch','--quiet','--no-tags',remote,REF)
            if oid('rev-parse','FETCH_HEAD')!=old: raise ValueError('ref moved during fetch')
            entry=oid('ls-tree',old,'--','forecast-ledger.json')
            if entry:
                mode,kind,blob,name=entry.split()
                if (mode,kind,name)!=('100644','blob','forecast-ledger.json'): raise ValueError('invalid ledger entry')
                ledger=json.loads(git('cat-file','blob',blob).stdout)
        elif previous.returncode!=2: raise ValueError('cannot establish branch state')
        tree={}; images={}
        snap,buf,ctx=load_live(out)
        ledger_raw=(out/'forecast-ledger.json').read_bytes();current=json.loads(ledger_raw)
        card_raw=(out/'model_card.json').read_bytes();card=json.loads(card_raw)
        if card!=json.loads((PRODUCTION/'model_card.json').read_bytes()):raise ValueError('unrecognized production card')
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
            if card['status']!='qualified':raise ValueError('issuance without qualified model')
            f=e['forecast'];back=e['mode']=='backfill';source='xray_7d' if back else buf['source']
            fetched=ctx['fetched_at'] if back else next(s['fetched_at_utc'] for s in snap['sources'] if s['source_name']==source)
            if not back:
                generated=datetime.fromisoformat(buf['generated_at_utc']);issue=datetime.fromisoformat(f['issue_time'])
                if not generated<issue or (datetime.fromisoformat(f['issued_at'])-generated).total_seconds()>600 or not any(s['source_name']==source and s['status']=='ok' for s in snap['sources']):raise ValueError('prospective input was not available before target')
            digest=buf['evidence_sha256'] if back else sha256(encoded(buf)).hexdigest()
            if (digest,fetched)!=(f['input_sha256'],f['input_fetched_at']):raise ValueError('new issuance lacks original input receipt')
            if rt is None:rt=Runtime()
            replay=forecast(ctx['samples'] if back else buf['samples'],source,datetime.fromisoformat(f['issue_time']),datetime.fromisoformat(f['issued_at']),rt,fetched_at=fetched,digest=digest)
            if replay!=f:raise ValueError('new ledger issuance does not reproduce')
        for filename,obj in [('snapshot.json',snap),('xrays_1m_24h.json',buf)]:
            tree[filename]=('100644','blob',oid('hash-object','-w','--stdin',data=encoded(obj)))
        for item in snap['suvi']:
            if item['path'] is None: continue
            w=item['wavelength']; name=f'suvi-{w}.webp'
            if w not in (195,131,304) or item['path']!='images/'+name: raise ValueError('unexpected image path')
            path=out/'images'/name
            image_raw=path.read_bytes()
            with Image.open(BytesIO(image_raw)) as im:
                if im.format!='WEBP' or im.size!=(768,768): raise ValueError('bad image')
                im.load()
            images[name]=('100644','blob',oid('hash-object','-w','--stdin',data=image_raw))
        def tree_id(entries): return oid('mktree',data=''.join(f'{mode} {kind} {sha}\t{name}\n' for name,(mode,kind,sha) in entries.items()).encode())
        if images: tree['images']=('040000','tree',tree_id(images))
        for name,raw in [('forecast-ledger.json',ledger_raw),('model_card.json',card_raw)]:
            tree[name]=('100644','blob',oid('hash-object','-w','--stdin',data=raw))
        commit=oid('commit-tree',tree_id(tree),'-m','SolarWatch '+snap['generated_at_utc'])
        git('push','--porcelain',f'--force-with-lease={REF}:{old}',remote,f'{commit}:{REF}'); return commit

if __name__=='__main__':
    p=argparse.ArgumentParser(); p.add_argument('remote'); p.add_argument('out',type=Path); a=p.parse_args(); print(publish(a.remote,a.out))
