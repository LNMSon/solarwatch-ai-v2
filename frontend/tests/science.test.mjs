// Scoped browser regression; no model fitting, remote request, or full app build.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createServer } from "vite";
const entry = `import React from 'react'; import {createRoot} from 'react-dom/client'; import Science from '/src/views/Science.tsx';
try {
  const card=await(await fetch('/archive/model_card.json')).json();
  const root=createRoot(document.querySelector('main'));
  const tick=()=>new Promise(resolve=>setTimeout(resolve,40));
  const render=async card=>{root.render(React.createElement(Science,{data:{card,saved:true,snapshot:{generated_at_utc:'2026-12-02T09:59:18Z'}}}));await tick()};
  const check=(v,msg)=>{if(!v)throw Error(msg)};
  await render(card);
  const lead=document.querySelector('header').innerText;
  for(const fact of ['0.0810','0.1352','4,182','30.04%','63.8%','30.0%'])check(lead.includes(fact),'missing lead: '+fact);
  check(!lead.includes('dropout'),'simulated dropout competes with holdout');
  const methods=[...document.querySelectorAll('details')].find(d=>d.querySelector('table'));
  check(methods&&!methods.open,'methods not collapsed');
  methods.querySelector('summary').click();await tick();
  const tables=document.querySelectorAll('table');
  const [cohort,metric,bin,scale]=document.querySelectorAll('select');
  const select=async(el,v)=>{el.value=v;el.dispatchEvent(new Event('change',{bubbles:true}));await tick()};
  check(tables[0].tBodies[0].rows.length===7 && tables[0].innerText.includes('-0.012680 to -0.004611'),'matched CI');
  await select(cohort,'native'); check(tables[0].innerText.includes('0.080725'),'native Brier');
  await select(metric,'pr_auc');check(tables[0].innerText.includes(card.metrics.find(r=>r.model===card.candidate && r.subset==='native').pr_auc.toFixed(6)),'native AP');
  for(let i=0;i<10;i++){
    await select(bin,String(i));
    const expected=card.reliability.filter(b=>['v1_frozen',card.candidate].includes(b.model)&&Math.round(b.lower*10)===i);
    const readouts=document.querySelectorAll('.sci-readout');for(const [j,b] of expected.entries())check(readouts[j].innerText.includes(b.n.toLocaleString('en-US')+' hours'),'bin count '+i);
  }
  document.querySelectorAll('rect[fill="transparent"]')[2].dispatchEvent(new MouseEvent('click',{bubbles:true}));await tick();check(bin.value==='2','chart point selection');
  const toggle=document.querySelector('input');
  for(const b of ['0.98','1.02']){await select(scale,b);for(const drop of [true,false]){toggle.click();await tick();const text=tables[1].innerText;check(text.includes('-36.47%')&&text.includes('+36.47%')&&text.includes('4,839 / 5,058'),'signed shifts');check(drop?text.includes('0 / 5,058')&&text.includes('Undefined'):text.includes('4,831 / 5,058')&&!text.includes('Undefined'),'v1 dropout');}}
  await render({...card,status:'evaluated_but_rejected',active_version:null});check(document.body.innerText.includes('evaluated but rejected'),'rejected card');
  await render(null);check(document.body.innerText.includes('No validated model card')&&!document.querySelector('table'),'missing card');
  document.body.dataset.result='PASS';
}catch(e){document.body.dataset.result=e.message}`;
const server = await createServer({
  appType: "custom",
  server: { host: "127.0.0.1", port: 0 },
  plugins: [
    {
      name: "science-check",
      resolveId(id) {
        if (id === "/science-check-entry.js") return id;
      },
      load(id) {
        if (id === "/science-check-entry.js") return entry;
      },
      configureServer(s) {
        s.middlewares.use("/science-check", (_, res) => {
          res.setHeader("Content-Type", "text/html");
          res.end(
            '<meta name="viewport" content="width=device-width"><main></main><script type="module" src="/science-check-entry.js"></script>',
          );
        });
      },
    },
  ],
});
try {
  await server.listen();
  const { stdout } = await promisify(execFile)(
    process.env.CHROMIUM || "chromium",
    [
      "--headless",
      "--no-sandbox",
      "--disable-gpu",
      "--disable-dev-shm-usage",
      "--virtual-time-budget=12000",
      "--window-size=320,800",
      "--dump-dom",
      `http://127.0.0.1:${server.httpServer.address().port}/science-check`,
    ],
    { timeout: 20000 },
  );
  assert.equal(stdout.match(/data-result="([^"]+)"/)?.[1], "PASS");
  console.log(
    "PASS: matched/native metrics and paired CI, 10 reliability bins, pointer selection, both fixed B scales × dropout states, rejected and missing card.",
  );
} finally {
  await server.close();
}
