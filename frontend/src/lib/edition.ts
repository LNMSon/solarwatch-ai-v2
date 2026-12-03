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

export async function readEdition(base: string, get: (path: string) => Promise<Response>) {
  const head = await get('latest.json');
  if (head.status === 404 || head.status === 410) return null;
  if (!head.ok) throw Error('Edition pointer unavailable');
  const p = json(await head.arrayBuffer());
  if (!object(p) || Object.keys(p).length !== 2 || p.schema_version !== 1 || !digest(p.generation_id)) throw Error('Invalid edition pointer');
  const root = `gen/${p.generation_id}/`;
  async function verified(name: string, expected: string) {
    const r = await get(root + name);
    if (!r.ok) throw Error('Edition file unavailable');
    const bytes = await r.arrayBuffer();
    if (await sha256(bytes) !== expected) throw Error('Edition file digest mismatch');
    return bytes;
  }
  const m = json(await verified('manifest.json', p.generation_id));
  if (!object(m) || Object.keys(m).length !== 3 || m.schema_version !== 1 || typeof m.generated_at_utc !== 'string' || !object(m.members)) throw Error('Invalid manifest');
  const entries = Object.entries(m.members);
  if (!receipts.every(name => Object.hasOwn(m.members as object, name)) || entries.some(([name, hash]) => !allowed.has(name) || !digest(hash))) throw Error('Invalid manifest members');
  // The operational publisher admits only the reviewed production model card.
  if (m.members['model_card.json'] !== 'a69d8ba6cbe0ded9ab94ee4b9e859e3b3d4f16873d893f8f9059e2fcc49843a6') throw Error('Unrecognized model card');
  const members = new Map(await Promise.all(entries.map(async ([name, hash]) => [name, await verified(name, hash as string)] as const)));
  const [s, l, c, b] = receipts.map(name => json(members.get(name)!));
  if (!s || s.generated_at_utc !== m.generated_at_utc || !Array.isArray(s.suvi) || s.suvi.length !== 3) throw Error('Edition snapshot mismatch');
  const imageBlobs: Record<string, Blob> = {};
  for (const image of s.suvi) {
    if (image?.path === null) continue;
    const path = `images/suvi-${image?.wavelength}.webp`;
    const bytes = members.get(path);
    if (image?.path !== path || !bytes) throw Error('Unbound edition image');
    imageBlobs[image.wavelength] = new Blob([bytes], {type: 'image/webp'});
  }
  if (members.size !== receipts.length + Object.keys(imageBlobs).length) throw Error('Unreferenced edition image');
  return {base: base + root, s, l, c, b, bufferDigest: m.members['xrays_1m_24h.json'] as string, imageBlobs};
}
