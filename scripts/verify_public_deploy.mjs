// Read-only deployment gate. Install frontend dependencies and the pipeline's CPU environment first.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, X509Certificate } from 'node:crypto';
import { mkdtemp, mkdir, rm, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { inspectBrowser } from './verify_public_browser.mjs';

export const jsonNames = ['snapshot.json','xrays_1m_24h.json','forecast-ledger.json','model_card.json'];
export const bands = [195,131,304];
export const publicNames = [...jsonNames, ...bands.map(w=>`images/suvi-${w}.webp`)];
export const root = fileURLToPath(new URL('../', import.meta.url));
export function base(value) {
  const u = new URL(value);
  assert(u.protocol === 'https:' || (u.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(u.hostname)), 'HTTPS required outside loopback');
  assert(!u.username && !u.password && !u.search && !u.hash, 'expected a credential-free URL without query or fragment');
  return u.href.replace(/\/?$/, '/');
}
async function download(url, origin, types, limit, allowAbsent=false) {
  const res = await fetch(url,{headers:origin ? {Origin:origin} : {}, signal:AbortSignal.timeout(15000),redirect:'error',credentials:'omit'});
  if(allowAbsent && [404,410].includes(res.status)) return null;
  assert.equal(res.status,200,`${url}: HTTP ${res.status}`);
  const mime = res.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  assert(types.includes(mime),`${url}: invalid Content-Type ${mime}`);
  const cors = res.headers.get('access-control-allow-origin');
  if(origin && origin !== new URL(url).origin) assert(cors === '*' || cors === origin,`${url}: invalid Access-Control-Allow-Origin: ${cors}`);
  const chunks = []; let length = 0;
  for await (const chunk of res.body) {
    length += chunk.length; assert(length <= limit,`${url}: response too large`); chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks,length);
  return {bytes,receipt:{mime,cors,bytes:length,sha256:createHash('sha256').update(bytes).digest('hex')}};
}
export async function verifyFiles(app,data) {
  await download(app,null,['text/html'],1_000_000);
  const dir=await mkdtemp(join(tmpdir(),'sw-verify-'));
  try {
    const files={},origin=new URL(app).origin,jsonTypes=['application/json','text/plain'];
    let snapshot,prefix='',names=[...jsonNames],manifest;
    const pointer=await download(data+'latest.json',origin,jsonTypes,1024,true);
    if(pointer){
      const head=JSON.parse(pointer.bytes);
      assert.deepEqual(Object.keys(head).sort(),['generation_id','schema_version']);
      assert(head.schema_version===1 && /^[0-9a-f]{64}$/.test(head.generation_id));
      prefix=`gen/${head.generation_id}/`;
      const raw=await download(data+prefix+'manifest.json',origin,jsonTypes,8192);
      assert.equal(raw.receipt.sha256,head.generation_id,'content-addressed manifest mismatch');
      manifest=JSON.parse(raw.bytes);
      names=Object.keys(manifest.members);
      assert(names.every(n=>publicNames.includes(n)) && jsonNames.every(n=>names.includes(n)));
      await mkdir(join(dir,prefix,'images'),{recursive:true});
      await writeFile(join(dir,'latest.json'),pointer.bytes);
      await writeFile(join(dir,prefix,'manifest.json'),raw.bytes);
    }
    await mkdir(join(dir,'images'));
    for(const name of names){
      const json=name.endsWith('.json');
      const {bytes,receipt}=await download(data+prefix+name,origin,json?jsonTypes:['image/webp'],name==='snapshot.json'?199999:4_000_000);
      if(manifest){
        assert.equal(receipt.sha256,manifest.members[name],'edition member mismatch: '+name);
        await writeFile(join(dir,prefix,name),bytes);
      }
      await writeFile(join(dir,name),bytes); files[name]=receipt;
      if(name==='snapshot.json'){
        snapshot=JSON.parse(bytes);
        if(!manifest){
          for(const {path} of snapshot.suvi){
            if(path===null) continue;
            assert(publicNames.includes(path) && path.startsWith('images/'),'invalid legacy image path');
            names.push(path);
          }
        }
      }
    }
    execFileSync(process.env.PYTHON || 'python',['-m','scripts.check_public_artifacts',dir],{cwd:root,timeout:30000,stdio:['ignore','ignore','pipe']});
    return {files,snapshot,prefix};
  } finally {await rm(dir,{recursive:true,force:true});}
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  try {
    const {values}=parseArgs({options:{'app-url':{type:'string'},'data-url':{type:'string'}}});
    if(!values['app-url'] || !values['data-url']) throw Error('Usage: node scripts/verify_public_deploy.mjs --app-url URL --data-url URL');
    const app=base(values['app-url']),data=base(values['data-url']);
    const {files,snapshot,prefix}=await verifyFiles(app,data);
    // Chromium has its own trust store. Extend trust for this exact disposable
    // loopback certificate only; never bypass public TLS validation.
    const loopback=[app,data].every(u=>new URL(u).hostname==='127.0.0.1');
    const cert=loopback && process.env.NODE_EXTRA_CA_CERTS;
    const spki=cert && createHash('sha256').update(new X509Certificate(await readFile(cert)).publicKey.export({format:'der',type:'spki'})).digest('base64');
    const browser=await inspectBrowser({app,data,files,snapshot,prefix,spki});
    console.log(JSON.stringify({app,data,checked_at:new Date().toISOString(),generated_at:snapshot.generated_at_utc,files,browser},null,2));
  } catch(err){console.error(err.message);process.exitCode=1;}
}
