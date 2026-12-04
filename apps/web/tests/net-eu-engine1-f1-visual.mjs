// Render the actual view with a synthetic/isolated SQL snapshot. No Next
// test route, hosted login, secret, browser network request or deployment.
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

const require=createRequire(import.meta.url);
const root=process.cwd();
assert.ok(process.env.EU_F1_LOCAL_VISUAL==="1","Disposable visual only");
const out=path.join(process.env.RUNNER_TEMP,"eu-f1-visual");
await fs.mkdir(out,{recursive:true});
const input=JSON.parse(await fs.readFile(path.join(process.env.RUNNER_TEMP,"eu-f1-snapshot.json"),"utf8"));
function load(file){
  const source=require("node:fs").readFileSync(path.resolve(root,file),"utf8");
  const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
  const mod={exports:{}};
  // This executes only trusted repository source in disposable CI. Actual
  // next/link is reused; no auth/session mock is introduced into app code.
  new Function("require","module","exports",js)(require,mod,mod.exports);
  return mod.exports;
}
const {parseEuMonitor}=load("lib/net-eu-engine1-monitor.ts");
const snapshot=parseEuMonitor(input);
assert.ok(snapshot,"SQL projection must pass the actual UI decoder");
const {EuropeanDiscoveryControlCenterView}=load("components/eu-discovery-control-center.tsx");
const stylePath=path.resolve("app/globals.css");
const css=(await postcss([tailwind({base:root})]).process(await fs.readFile(stylePath,"utf8"),{from:stylePath})).css;
const browser=await chromium.launch({executablePath:"/usr/bin/google-chrome",headless:true,args:["--no-sandbox"]});
try{
 for(const width of [1440,390,320]){
   const page=await browser.newPage({viewport:{width,height:width===1440?1000:844},deviceScaleFactor:1});
   await page.route("**/*",route=>route.abort());
   const html=renderToStaticMarkup(React.createElement(EuropeanDiscoveryControlCenterView,{snapshot}));
   // Represent the existing Console content width, not an invented shell.
   const padding=width===1440?24:12;
   const contentWidth=width===1440?width-270:width;
   await page.setContent('<!doctype html><html lang="it"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style></head><body><div style="max-width:'+contentWidth+'px;margin:auto;padding:'+padding+'px">'+html+'</div></body></html>');
   await page.getByRole("heading",{name:"European Discovery Control Center"}).waitFor();
   assert.equal(await page.getByRole("button",{name:"Aggiorna dati"}).count(),1);
   assert.equal(await page.getByRole("heading",{name:"Germania",exact:true}).count(),1);
   assert.equal(await page.getByRole("heading",{name:"Romania",exact:true}).count(),1);
   assert.equal(await page.getByText("Configurazione in conflitto",{exact:true}).count(),1);
   const layout=await page.getByTestId("eu-discovery-control-center").evaluate(el=>{
     const root=el.getBoundingClientRect();
     const overflowing=[...el.querySelectorAll("section,header,dl,button,a,h1,h2,h3")].filter(x=>{
       const b=x.getBoundingClientRect();
       return b.left<root.left-1||b.right>root.right+1||x.scrollWidth>x.clientWidth+2;
     }).map(x=>x.tagName+":"+x.textContent.slice(0,40));
     return {overflowing,rootWidth:el.clientWidth,scrollWidth:el.scrollWidth,viewport:innerWidth};
   });
   assert.deepEqual(layout.overflowing,[],JSON.stringify(layout));
   assert.ok(layout.scrollWidth<=layout.rootWidth+2,JSON.stringify(layout));
   await page.screenshot({path:path.join(out,"monitor-"+width+".png"),fullPage:true});
   const empty=renderToStaticMarkup(React.createElement(EuropeanDiscoveryControlCenterView,{snapshot:null}));
   await page.setContent('<!doctype html><html lang="it"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style></head><body><div style="padding:12px">'+empty+'</div></body></html>');
   await page.getByText("Telemetria europea non disponibile",{exact:true}).waitFor();
   assert.equal(await page.getByRole("heading",{name:"Germania",exact:true}).count(),0);
   assert.equal(await page.getByText("—",{exact:true}).count(),4);
   if(width===390)await page.screenshot({path:path.join(out,"monitor-unavailable-390.png"),fullPage:true});
   await page.close();
 }
 console.log("EU_F1_VISUAL_PASS: actual view with isolated SQL snapshot, 1440/390/320 widths, unavailable state, no horizontal overflow");
}finally{await browser.close();}
