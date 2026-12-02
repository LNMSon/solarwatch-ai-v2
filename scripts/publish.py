"""Publish only validated known artifacts using an explicit compare-and-swap lease."""
import argparse
import json
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from PIL import Image
from pipeline.schemas import validate

REF='refs/heads/live-data'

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
                git('cat-file','-e',blob); ledger=blob
        elif previous.returncode!=2: raise ValueError('cannot establish branch state')
        tree={}; images={}
        for filename,kind in [('snapshot.json','Snapshot'),('xrays_1m_24h.json','Buffer')]:
            raw=(out/filename).read_bytes(); obj=json.loads(raw); validate(kind,obj)
            if kind=='Snapshot': snapshot=obj
            elif obj['generated_at_utc']!=snapshot['generated_at_utc']: raise ValueError('buffer epoch mismatch')
            tree[filename]=('100644','blob',oid('hash-object','-w','--stdin',data=raw))
        for item in snapshot['suvi']:
            if item['path'] is None: continue
            w=item['wavelength']; name=f'suvi-{w}.webp'
            if w not in (195,131,304) or item['path']!='images/'+name: raise ValueError('unexpected image path')
            path=out/'images'/name
            with Image.open(path) as im:
                if im.format!='WEBP' or im.size!=(768,768): raise ValueError('bad image')
                im.load()
            images[name]=('100644','blob',oid('hash-object','-w','--stdin',data=path.read_bytes()))
        def tree_id(entries): return oid('mktree',data=''.join(f'{mode} {kind} {sha}\t{name}\n' for name,(mode,kind,sha) in entries.items()).encode())
        if images: tree['images']=('040000','tree',tree_id(images))
        if ledger: tree['forecast-ledger.json']=('100644','blob',ledger)
        commit=oid('commit-tree',tree_id(tree),'-m','SolarWatch '+snapshot['generated_at_utc'])
        git('push','--porcelain',f'--force-with-lease={REF}:{old}',remote,f'{commit}:{REF}'); return commit

if __name__=='__main__':
    p=argparse.ArgumentParser(); p.add_argument('remote'); p.add_argument('out',type=Path); a=p.parse_args(); print(publish(a.remote,a.out))
