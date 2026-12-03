"""Content-addressed bulletin editions. Only enumerated files enter a public Git tree."""
from hashlib import sha256
import json
import re

from .ingest import encoded
from .public_images import WAVES
from .schemas import validate

JSON_MEMBERS = {'snapshot.json', 'forecast-ledger.json', 'model_card.json', 'xrays_1m_24h.json'}
IMAGE_MEMBERS = {f'images/suvi-{w}.webp' for w in WAVES}
DIGEST = re.compile(r'[a-f0-9]{64}')
CARD_SHA256 = 'a69d8ba6cbe0ded9ab94ee4b9e859e3b3d4f16873d893f8f9059e2fcc49843a6'


def decode(raw):
    def unique(pairs):
        obj = dict(pairs)
        if len(obj) != len(pairs): raise ValueError('duplicate JSON key')
        return obj
    return json.loads(raw, object_pairs_hook=unique)


def digest(raw): return sha256(raw).hexdigest()


def fields(obj, names):
    if type(obj) is not dict or obj.keys() != names or type(obj['schema_version']) is not int or obj['schema_version'] != 1:
        raise ValueError('invalid edition fields/version')


def generation_id(pointer):
    obj = decode(pointer); fields(obj, {'schema_version', 'generation_id'})
    gid = obj['generation_id']
    if not isinstance(gid, str) or not DIGEST.fullmatch(gid): raise ValueError('invalid generation ID')
    return gid


def member_names(snapshot):
    items = snapshot['suvi']
    if sorted(i['wavelength'] for i in items) != sorted(WAVES): raise ValueError('invalid SUVI bands')
    names = set(JSON_MEMBERS)
    for item in items:
        name = item['path']
        if name is not None:
            if name != f"images/suvi-{item['wavelength']}.webp": raise ValueError('invalid edition image path')
            names.add(name)
    return names


def verify_manifest(gid, raw, read):
    """Validate identity, exact membership, byte hashes and snapshot clock before reuse."""
    if digest(raw) != gid: raise ValueError('generation manifest hash mismatch')
    m = decode(raw); fields(m, {'schema_version','generated_at_utc','members'})
    names = m['members']
    if not isinstance(names, dict) or not JSON_MEMBERS <= names.keys() <= JSON_MEMBERS | IMAGE_MEMBERS:
        raise ValueError('unexpected generation members')
    docs = {}
    for name, expected in names.items():
        data = read(name)
        if digest(data) != expected: raise ValueError('generation member hash mismatch: ' + name)
        if name in JSON_MEMBERS: docs[name] = decode(data)
    snap = docs['snapshot.json']; validate('Snapshot', snap)
    if m['generated_at_utc'] != snap['generated_at_utc'] or names.keys() != member_names(snap):
        raise ValueError('generation manifest disagrees with snapshot')
    from .infer_and_verify import verify_public
    if names['model_card.json'] != CARD_SHA256: raise ValueError('noncanonical production card bytes')
    verify_public(snap, docs['xrays_1m_24h.json'], docs['forecast-ledger.json'], docs['model_card.json'])
    return names.keys()


def write_tree(oid, entries):
    return oid('mktree',data=b''.join(f'{mode} {kind} {sha}\t{name}\n'.encode() for name,(mode,kind,sha) in entries.items()))


def publish_tree(oid, members, snapshot, previous):
    if members.keys() != member_names(snapshot): raise ValueError('unexpected publication members')
    def blob(data): return ('100644','blob',oid('hash-object','-w','--stdin',data=data))
    def tree(entries): return ('040000','tree',write_tree(oid, entries))
    assets = {}; images = {}
    for name,data in members.items():
        if name in IMAGE_MEMBERS: images[name.split('/')[1]] = blob(data)
        else: assets[name] = blob(data)
    if images: assets['images'] = tree(images)
    manifest = encoded(dict(schema_version=1, generated_at_utc=snapshot['generated_at_utc'],
                            members={name:digest(members[name]) for name in sorted(members)}))
    gid = digest(manifest); editions = dict(previous)
    editions[gid] = tree(dict(assets, **{'manifest.json':blob(manifest)}))
    return write_tree(oid, dict(assets, gen=tree(editions), **{'latest.json':blob(encoded(dict(schema_version=1,generation_id=gid)))}))


def prior_edition(git, old):
    """Return the verified current edition tree only; never copy the predecessor's gen directory."""
    def entries(ref):
        result = {}
        for line in git('ls-tree','-z',ref).stdout.split(b'\0')[:-1]:
            header, name = line.decode().split('\t',1); mode, kind, sha = header.split()
            if name in result: raise ValueError('duplicate tree entry')
            result[name] = mode, kind, sha
        return result
    def expect(entry, mode, kind):
        if entry is None or entry[:2] != (mode,kind): raise ValueError('invalid generation Git entry')
        return entry[2]
    def subtree(entry): return entries(expect(entry,'040000','tree'))
    def read(entry): return git('cat-file','blob',expect(entry,'100644','blob')).stdout
    root = entries(old)
    if 'latest.json' not in root and 'gen' not in root: return {}  # legacy branch
    gid = generation_id(read(root.pop('latest.json',None)))
    editions = subtree(root.pop('gen',None))
    if gid not in editions or len(editions) > 2 or any(not DIGEST.fullmatch(k) for k in editions):
        raise ValueError('invalid generation set')
    for key, entry in editions.items():
        assets = subtree(entry); manifest = read(assets.pop('manifest.json',None))
        if key == gid and assets != root: raise ValueError('compatibility roots differ from current generation')
        files = dict(assets)
        if 'images' in files:
            images = subtree(files.pop('images'))
            if not images: raise ValueError('empty edition image directory')
            files.update(('images/'+k,v) for k,v in images.items())
        names = verify_manifest(key,manifest,lambda n: read(files.get(n)))
        if files.keys() != names: raise ValueError('extra edition members')
    return {gid:editions[gid]}
