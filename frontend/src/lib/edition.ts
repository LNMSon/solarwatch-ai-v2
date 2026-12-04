import capture from './legacy-capture.json' with {type:'json'};

// A generation is addressed by the hash of the exact manifest bytes, not its
// creation time. Never resolve a member relative to a mutable branch URL.
const receipts = ['snapshot.json', 'forecast-ledger.json', 'model_card.json', 'xrays_1m_24h.json'] as const;
const allowed = new Set<string>([...receipts, ...[195, 131, 304].map(b => `images/suvi-${b}.webp`)]);
const utf8 = new TextDecoder('utf-8', {fatal: true});
const digest = (v: unknown): v is string => typeof v === 'string' && v.length === 64 && !/[^a-f0-9]/.test(v);
const object = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);

export async function sha256(bytes: ArrayBuffer) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), b => b.toString(16).padStart(2, '0')).join('');
}

// JSON.parse accepts duplicate keys (last wins). After checking the grammar,
// walk just the string and object tokens to reject ambiguous signed content.
function json(bytes: ArrayBuffer) {
  const text = utf8.decode(bytes);
  const value = JSON.parse(text);
  const scopes: Set<string>[] = [];
  for (const token of text.matchAll(/"(?:[^"\\]|\\.)*"\s*:?|[{}]/g)) {
    const t = token[0];
    if (t === '{') scopes.push(new Set());
    else if (t === '}') scopes.pop();
    else if (t.endsWith(':')) {
      const key = JSON.parse(t.slice(0, -1));
      const scope = scopes[scopes.length - 1];
      if (scope.has(key)) throw Error('Duplicate generation key');
      scope.add(key);
    }
  }
  return value;
}

type Get = (path: string, signal?: AbortSignal) => Promise<Response>;
async function verified(get: Get, path: string, hash: string, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const response = await get(path, signal);
  if (!response.ok) throw Error('Edition file unavailable');
  const bytes = await response.arrayBuffer();
  if (await sha256(bytes) !== hash) throw Error('Edition file digest mismatch');
  signal?.throwIfAborted();
  return bytes;
}

async function readManifest(get: Get) {
  const head = await get('latest.json');
  if (!head.ok) {
    if (head.status !== 404 && head.status !== 410) throw Error('Edition pointer unavailable');
    return null;
  }
  const p = json(await head.arrayBuffer());
  if (!object(p) || Object.keys(p).length !== 2 || p.schema_version !== 1 || !digest(p.generation_id)) throw Error('Invalid edition pointer');
  const root = `gen/${p.generation_id}/`;
  const m = json(await verified(get, root + 'manifest.json', p.generation_id));
  if (!object(m) || Object.keys(m).length !== 3 || m.schema_version !== 1 || typeof m.generated_at_utc !== 'string' || !object(m.members)) throw Error('Invalid manifest');
  if (!receipts.every(name => Object.hasOwn(m.members as object, name)) || Object.entries(m.members).some(([name, hash]) => !allowed.has(name) || !digest(hash))) throw Error('Invalid manifest members');
  if (m.members['model_card.json'] !== capture['model_card.json']) throw Error('Unrecognized model card');
  return {root, members: m.members as Record<string, string>, generated: m.generated_at_utc};
}

export async function readEdition(base: string, get: Get) {
  const manifest = await readManifest(get);
  // Only pointer absence admits a root read. Its authority is the exact
  // captured bytes, never the remote aliases themselves.
  const {root, members, generated} = manifest ?? {root: '', members: capture, generated: null};
  const [s, l, c, b] = await Promise.all(receipts.map(async name => json(await verified(get, root + name, members[name]))));
  if (!s || (manifest && s.generated_at_utc !== generated) || !Array.isArray(s.suvi) || s.suvi.length > 3) throw Error('Edition snapshot mismatch');
  const rasters = new Map<number, {path: string; hash: string}>();
  for (const image of s.suvi) {
    if (image?.path === null) continue;
    const path = `images/suvi-${image?.wavelength}.webp`;
    if (image?.path !== path || !Object.hasOwn(members, path)) throw Error('Unbound edition image');
    rasters.set(image.wavelength, {path: root + path, hash: (members as Record<string,string>)[path]});
  }
  if (Object.keys(members).length !== receipts.length + rasters.size) throw Error('Unreferenced edition image');
  async function loadRaster(band: number, signal: AbortSignal) {
    const member = rasters.get(band);
    if (!member) throw Error('Unbound edition image');
    const bytes = await verified(get, member.path, member.hash, signal);
    return new Blob([bytes], {type: 'image/webp'});
  }
  return {base: base + root, legacy: !manifest, s, l, c, b, bufferDigest: members['xrays_1m_24h.json'], loadRaster};
}
