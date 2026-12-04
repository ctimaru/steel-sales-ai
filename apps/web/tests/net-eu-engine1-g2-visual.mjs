// Actual G2 view, synthetic offline data, no hosted calls.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {createRequire} from "node:module";
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import ts from "typescript";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import {chromium} from "playwright";
import {fixture,now} from "./net-eu-engine1-g1-fixture.mjs";
const require=createRequire(import.meta.url),root=process.cwd();
assert.equal(process.env.EU_G2_LOCAL_VISUAL,"1");
const out=path.join(process.env.RUNNER_TEMP,"eu-g2-visual");await fs.mkdir(out,{recursive:true});
function load(file){
 const source=require("node:fs").readFileSync(path.resolve(root,file),"utf8");
 const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
 const mod={exports:{}};
 new Function("require","module","exports",js)(require,mod,mod.exports);return mod.exports;
}
const {evaluateSpecialists}=load("lib/net-eu-engine1-specialists.ts");
const {parseEuMonitor}=load("lib/net-eu-engine1-monitor.ts");
const {parseOperationsState}=load("lib/net-eu-engine1-operations.ts");
const {parseOperationalIntelligence}=load("lib/net-eu-engine1-intelligence.ts");
const {prepareReasoning,buildAgenda,REASONING_VERSION}=load("lib/net-eu-engine1-reasoning.ts");
const {EuropeanStrategicAgendaView}=load("components/eu-strategic-agenda.tsx");
const f=fixture(),report=evaluateSpecialists({monitor:parseEuMonitor(f.monitor),operations:parseOperationsState(f.operations),intelligence:parseOperationalIntelligence(f.intelligence)},now);
const p=prepareReasoning(report,now);assert.ok(p);
const agenda=buildAgenda(p,now);
assert.equal(agenda.state,"budget_not_configured");
const synthetic=buildAgenda(p,now,"validated",{contract:REASONING_VERSION,digest:p.digest,order:p.packet.entries.map(e=>e.id),relations:p.packet.relations.slice(0,2).map(r=>r.id)});
assert.equal(synthetic.mode,"model");
const cssPath=path.resolve("app/globals.css");
const css=(await postcss([tailwind({base:root})]).process(await fs.readFile(cssPath,"utf8"),{from:cssPath})).css;
const browser=await chromium.launch({executablePath:"/usr/bin/google-chrome",headless:true,args:["--no-sandbox"]});
try{
 for(const width of [1440,390,320]){
  const page=await browser.newPage({viewport:{width,height:width===1440?1000:844},deviceScaleFactor:1});
  await page.route("**/*",route=>route.abort());
  const render=async(a)=>{
   const html=renderToStaticMarkup(React.createElement(EuropeanStrategicAgendaView,{agenda:a}));
   const padding=width===1440?24:12,contentWidth=width===1440?width-270:width;
   await page.setContent('<!doctype html><html lang="it"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style></head><body><div style="max-width:'+contentWidth+'px;margin:auto;padding:'+padding+'px">'+html+'</div></body></html>');
  };
  await render(agenda);
  await page.getByRole("heading",{name:"Agenda strategica"}).waitFor();
  await page.getByText("AI non attiva nella console · percorso protetto",{exact:true}).waitFor();
  assert.equal(await page.locator("ol li").count(),agenda.items.length);
  assert.equal(await page.locator("form,button").count(),0);
  const layout=await page.getByTestId("eu-strategic-agenda").evaluate(el=>{
   const root=el.getBoundingClientRect();
   const overflowing=[...el.querySelectorAll("section,article,header,ol,li,a,h2,h3")].filter(x=>{
    if(x.getClientRects().length===0)return false;const b=x.getBoundingClientRect();return b.left<root.left-1||b.right>root.right+1||x.scrollWidth>x.clientWidth+2;
   }).map(x=>x.tagName+":"+x.textContent.slice(0,40));
   return {overflowing,rootWidth:el.clientWidth,scrollWidth:el.scrollWidth,viewport:innerWidth};
  });
  assert.deepEqual(layout.overflowing,[],JSON.stringify(layout));assert.ok(layout.scrollWidth<=layout.rootWidth+2);
  await page.screenshot({path:path.join(out,"agenda-"+width+".png"),fullPage:true});
  await render(synthetic);
  await page.getByText("Sequenza AI validata",{exact:true}).waitFor();
  assert.equal(await page.locator("ol li").count(),agenda.items.length);
  if(width===390)await page.screenshot({path:path.join(out,"synthetic-model-390.png"),fullPage:true});
  await render(buildAgenda(null,now,"invalid_input"));
  await page.getByText(/Nessuna agenda verificabile/).waitFor();
  assert.equal(await page.locator("ol li").count(),0);
  if(width===390)await page.screenshot({path:path.join(out,"unavailable-390.png"),fullPage:true});
  await page.close();
 }
 console.log("EU_G2_VISUAL_PASS: actual agenda 1440/390/320, default-off, simulated valid model and unavailable states");
}finally{await browser.close();}
