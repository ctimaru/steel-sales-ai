// Render the actual G1 component with decoded synthetic inputs. No hosted calls.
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
assert.equal(process.env.EU_G1_LOCAL_VISUAL,"1");
const out=path.join(process.env.RUNNER_TEMP,"eu-g1-visual");await fs.mkdir(out,{recursive:true});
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
const {EuropeanSpecialistsView}=load("components/eu-specialists.tsx");
const f=fixture(),inputs={monitor:parseEuMonitor(f.monitor),operations:parseOperationsState(f.operations),intelligence:parseOperationalIntelligence(f.intelligence)};
assert.ok(inputs.monitor&&inputs.operations&&inputs.intelligence);
const report=evaluateSpecialists(inputs,now);
const cssPath=path.resolve("app/globals.css");
const css=(await postcss([tailwind({base:root})]).process(await fs.readFile(cssPath,"utf8"),{from:cssPath})).css;
const browser=await chromium.launch({executablePath:"/usr/bin/google-chrome",headless:true,args:["--no-sandbox"]});
try{
 for(const width of [1440,390,320]){
  const page=await browser.newPage({viewport:{width,height:width===1440?1000:844},deviceScaleFactor:1});
  await page.route("**/*",route=>route.abort());
  const render=async(r)=>{
   const html=renderToStaticMarkup(React.createElement(EuropeanSpecialistsView,{report:r}));
   const padding=width===1440?24:12,contentWidth=width===1440?width-270:width;
   await page.setContent('<!doctype html><html lang="it"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style></head><body><div style="max-width:'+contentWidth+'px;margin:auto;padding:'+padding+'px">'+html+'</div></body></html>');
  };
  await render(report);
  await page.getByRole("heading",{name:"Raccomandazioni operative"}).waitFor();
  assert.equal(await page.getByRole("heading",{name:"Discovery industriale",exact:true}).count(),1);
  assert.equal(await page.getByRole("heading",{name:"Qualità dei dati",exact:true}).count(),1);
  assert.equal(await page.getByRole("heading",{name:"Capacità e orchestrazione",exact:true}).count(),1);
  await page.getByRole("heading",{name:"Italia · alimentazione esaurita"}).waitFor();
  const proof=page.getByTestId("eu-specialists").locator("summary").filter({hasText:/Evidenze/}).first();
  await proof.click();
  assert.equal(await proof.evaluate(el=>el.parentElement.open),true);
  const layout=await page.getByTestId("eu-specialists").evaluate(el=>{
   const root=el.getBoundingClientRect();
   const overflowing=[...el.querySelectorAll("section,article,header,dl,dt,dd,summary,a,h2,h3,h4")].filter(x=>{
    if(x.getClientRects().length===0)return false; // Closed native details have no layout box.
    const b=x.getBoundingClientRect();return b.left<root.left-1||b.right>root.right+1||x.scrollWidth>x.clientWidth+2;
   }).map(x=>x.tagName+":"+x.textContent.slice(0,40));
   return {overflowing,rootWidth:el.clientWidth,scrollWidth:el.scrollWidth,viewport:innerWidth};
  });
  assert.deepEqual(layout.overflowing,[],JSON.stringify(layout));assert.ok(layout.scrollWidth<=layout.rootWidth+2);
  assert.equal(await page.locator("form,button").count(),0);
  await page.screenshot({path:path.join(out,"specialists-"+width+".png"),fullPage:true});
  await render(evaluateSpecialists({monitor:null,operations:null,intelligence:null},now));
  assert.equal(await page.getByText("Dati insufficienti per una valutazione.",{exact:true}).count(),3);
  assert.equal(await page.locator("article").count(),0);
  if(width===390)await page.screenshot({path:path.join(out,"unavailable-390.png"),fullPage:true});
  await page.close();
 }
 console.log("EU_G1_VISUAL_PASS: actual specialist view, 1440/390/320, expandable evidence, missing sources and no action controls");
}finally{await browser.close();}
