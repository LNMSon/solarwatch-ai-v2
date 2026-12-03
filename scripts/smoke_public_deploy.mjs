// Local-only two-origin acceptance. No DNS, browser download, provider call or deployment.
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { createHash, X509Certificate } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import https from 'node:https';
import tls from 'node:tls';
import { tmpdir } from 'node:os';
import { join, resolve, extname, sep } from 'node:path';
import { createRequire } from 'node:module';
import { parseArgs, promisify } from 'node:util';
import { publicNames, root, verifyFiles } from './verify_public_deploy.mjs';
import { inspectBrowser } from './verify_public_browser.mjs';
const {chromium}=createRequire(new URL('../frontend/package.json',import.meta.url))('playwright-core');
const {values}=parseArgs({options:{fixture:{type:'string'},screenshots:{type:'string'},receipt:{type:'string'}}});
const temp=await mkdtemp(join(tmpdir(),'sw-smoke-')),dist=join(temp,'dist');
const servers=[];
async function start(server){servers.push(server);await new Promise((done,fail)=>server.once('error',fail).listen(0,'127.0.0.1',done));return `127.0.0.1:${server.address().port}`;}
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.webp':'image/webp','.json':'application/json'};
try {
  const fixture=values.fixture?resolve(values.fixture):join(temp,'fixture');
  if(!values.fixture) execFileSync(process.env.PYTHON || 'python',['-m','pipeline.publication_fixture',fixture],{cwd:root,stdio:['ignore',2,2]});
  let folder=join(fixture,'public'),fault='',headerOrigin='*';
  const key=join(temp,'key.pem'),cert=join(temp,'cert.pem');
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',key,'-out',cert,'-days','1','-subj','/CN=127.0.0.1','-addext','subjectAltName=IP:127.0.0.1'],{stdio:'ignore'});
  const pem=await readFile(cert,'utf8');tls.setDefaultCACertificates([...tls.getCACertificates('default'),pem]);
  const spki=createHash('sha256').update(new X509Certificate(pem).publicKey.export({format:'der',type:'spki'})).digest('base64');
  const data='https://'+await start(https.createServer({key:await readFile(key),cert:pem},async(req,res)=>{
    try {
      const path=new URL(req.url,'http://localhost').pathname,name=path.slice('/live-data/'.length);
      const member=/^gen\/[a-f0-9]{64}\/(.+)$/.exec(name)?.[1];
      if(req.method!=='GET'||!path.startsWith('/live-data/')||!(name==='latest.json'||publicNames.includes(name)||member==='manifest.json'||publicNames.includes(member))) {res.writeHead(404).end();return;}
      let mime=name.endsWith('.json')?'text/plain; charset=utf-8':'image/webp';
      const headers={'cache-control':'no-cache','x-content-type-options':'nosniff'};
      if(fault!=='missing-cors')headers['access-control-allow-origin']=fault==='bad-cors'?'https://wrong.invalid':fault==='multiple-cors'?`${headerOrigin}, *`:headerOrigin;
      // Exercise malformed legacy bodies independently of the manifest's byte gate.
      if(fault && name==='latest.json'){res.writeHead(404,headers).end();return;}
      let bytes=await readFile(join(folder,name));
      if(name==='snapshot.json' && ['extra-key','wrong-source','unbound-band'].includes(fault)){
        const s=JSON.parse(bytes);
        if(fault==='extra-key')s.xray.extra=true;
        if(fault==='wrong-source')s.sources.find(o=>o.source_name==='plasma').source_url='https://example.invalid/plasma';
        if(fault==='unbound-band')s.suvi[1].observation=s.suvi[0].observation;
        bytes=Buffer.from(JSON.stringify(s));
      }
      if(name==='xrays_1m_24h.json' && fault==='unbound-buffer'){const b=JSON.parse(bytes);b.samples.at(-1).b*=2;bytes=Buffer.from(JSON.stringify(b));}
      if(name==='model_card.json' && fault==='reencoded-card')bytes=Buffer.concat([bytes,Buffer.from(' ')]);
      if(name==='images/suvi-304.webp' && fault==='wrong-mime')mime='text/plain';
      if(name==='images/suvi-304.webp' && fault==='swapped-webp')bytes=await readFile(join(folder,'images/suvi-131.webp'));
      if(name==='images/suvi-304.webp' && fault==='short-webp')bytes=bytes.subarray(0,128);
      res.writeHead(200,{...headers,'content-type':mime}).end(bytes);
    }catch{res.writeHead(500).end();}
  }))+'/live-data/';
  execFileSync('npm',['run','build','--','--outDir',dist],{cwd:join(root,'frontend'),env:{...process.env,DIST_DIR:dist,VITE_LIVE_DATA_BASE_URL:data},stdio:['ignore',2,2]});
  const {headers:rules}=JSON.parse(await readFile(join(root,'frontend/vercel.json')));
  const cf=await readFile(join(dist,'_headers'),'utf8');
  const raw='https://raw.githubusercontent.com';
  const releaseCSP=rules[0].headers.find(h=>h.key==='Content-Security-Policy').value;
  for(const name of ['connect-src','img-src'])assert(releaseCSP.split(';').find(t=>t.trim().startsWith(name+' ')).split(/\s+/).includes(raw));
  assert(cf.includes('Content-Security-Policy: '+releaseCSP+'\n'),'Pages and Vercel CSP disagree');
  const testCSP=releaseCSP.replaceAll(raw,new URL(data).origin);
  function vercelHeaders(path){
    const result={};
    for(const {source,headers} of rules){
      const bundle=/^\/assets\/:bundle\(([^()]+)\)\.:ext\(([^()]+)\)$/.exec(source);
      assert(source==='/(.*)' || bundle,'unknown Vercel rule: '+source);
      const match=source==='/(.*)' || new RegExp(`^/assets/(?:${bundle[1]})\\.(?:${bundle[2]})$`).test(path);
      if(match) for(const h of headers) result[h.key]=h.value;
    }
    return result;
  }
  function pagesHeaders(path){
    let active=false;const result={};
    for(const line of cf.split('\n')){
      if(!line.trim())continue;
      if(!/^\s/.test(line)){active=line==='/*'||line===path;continue;}
      if(!active)continue;
      const item=line.trim();if(item.startsWith('! ')){delete result[item.slice(2)];continue;}
      const index=item.indexOf(':');result[item.slice(0,index)]=item.slice(index+1).trim();
    }return result;
  }
  const served=new Map();
  const app='http://'+await start(http.createServer(async(req,res)=>{
    try{
      const pathname=new URL(req.url,'http://localhost').pathname, path=resolve(dist,'.'+(pathname==='/'?'/index.html':pathname));
      if(!path.startsWith(dist+sep))throw Error();
      const body=await readFile(path),headers=vercelHeaders(pathname);
      assert.deepEqual(pagesHeaders(pathname),headers,'host policy disagreement: '+pathname);
      headers['Content-Security-Policy']=fault==='shipped-csp'?releaseCSP:testCSP;served.set(pathname,headers['Cache-Control']);
      res.writeHead(200,{...headers,'Content-Type':types[extname(path)]||'application/octet-stream'}).end(body);
    }catch(err){if(err.code!=='ENOENT')console.error(err);res.writeHead(404).end();}
  }))+'/';
  const neg={};
  for(const [kind,re] of Object.entries({'missing-cors':/Access-Control-Allow-Origin/,'bad-cors':/Access-Control-Allow-Origin/,'multiple-cors':/Access-Control-Allow-Origin/,'extra-key':/keys differ/,'wrong-source':/wrong endpoint/,'unbound-band':/unbound SUVI/,'unbound-buffer':/differs from buffer/,'reencoded-card':/unrecognized production model card/,'wrong-mime':/Content-Type/,'short-webp':/WebP|image file|could not create decoder|failed to read|OSError/i,'swapped-webp':/frozen SUVI bytes differ/})){
    fault=kind; await assert.rejects(()=>verifyFiles(app,data),re);neg[kind]='rejected';
  }
  // Chromium independently enforces CORS and falls back visibly for a broken snapshot.
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'chromium',args:[`--ignore-certificate-errors-spki-list=${spki}`]});
  try {
    for(const kind of ['shipped-csp','missing-cors','bad-cors','extra-key']){
      fault=kind; const page=await browser.newPage();
      await page.route('**/*',r=>[new URL(app).origin,new URL(data).origin].includes(new URL(r.request().url()).origin)?r.continue():r.abort());
      const violations=[];
      await page.exposeFunction('recordPolicyViolation',(directive,blocked)=>violations.push({directive,blocked}));
      await page.addInitScript(()=>document.addEventListener('securitypolicyviolation',e=>window.recordPolicyViolation(e.effectiveDirective,e.blockedURI)));
      const response=await page.goto(app);
      await page.getByText('Archived bulletin · not live',{exact:true}).waitFor({timeout:10000});
      if(kind==='shipped-csp'){
        assert.equal(response.headers()['content-security-policy'],releaseCSP);
        assert(violations.some(v=>v.directive==='connect-src' && v.blocked.startsWith(data)),'shipped CSP did not block unlisted origin');
        neg[kind]={violations,fallback:'Archived bulletin · not live'};
      }else{assert.deepEqual(violations,[]);neg[kind]+='; labeled archive in Chromium';}
      await page.close();
    }
  }finally{await browser.close();}
  fault='';headerOrigin='*';
  const command=['scripts/verify_public_deploy.mjs','--app-url',app,'--data-url',data];
  const {stdout}=await promisify(execFile)(process.execPath,command,{cwd:root,timeout:60000,env:{...process.env,NODE_EXTRA_CA_CERTS:cert}});
  const cli=JSON.parse(stdout);
  const shots=values.screenshots?resolve(values.screenshots):undefined;
  const latest=await verifyFiles(app,data);
  assert.deepEqual(cli.files,latest.files);
  const current=await inspectBrowser({app,data,...latest,shots,spki});
  for(const label of ['desktop','mobile']){
    assert(current[label].dated,'historical fixture must show stale state with actual current clock');
    assert.equal(current[label].contentSecurityPolicy,testCSP);
  }
  folder=join(fixture,'first');headerOrigin=new URL(app).origin;
  const first=await verifyFiles(app,data);
  const replay=await inspectBrowser({app,data,...first,shots,spki,historical:true});
  const receipt={checked_at:new Date().toISOString(),scope:'Loopback only; no public deployment',app,data,releaseCSP,testCSP,cli:{command,checked_at:cli.checked_at,errors:[...cli.browser.desktop.errors,...cli.browser.mobile.errors]},served:Object.fromEntries(served),negative:neg,current:{generated_at:latest.snapshot.generated_at_utc,files:latest.files,...current},replay:{generated_at:first.snapshot.generated_at_utc,files:first.files,...replay}};
  const text=JSON.stringify(receipt,null,2)+'\n';if(values.receipt)await writeFile(values.receipt,text);process.stdout.write(text);
}finally{
  for(const server of servers){server.closeAllConnections();await new Promise(done=>server.close(done));}await rm(temp,{recursive:true,force:true});
}
