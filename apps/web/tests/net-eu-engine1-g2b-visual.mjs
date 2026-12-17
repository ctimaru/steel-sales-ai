// Actual G2.B owner panel from real isolated SQL aggregates. No hosted calls.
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
const require=createRequire(import.meta.url),root=process.cwd();
assert.equal(process.env.EU_G2B_LOCAL_VISUAL,"1");
const out=path.join(process.env.RUNNER_TEMP,"eu-g2b-visual");await fs.mkdir(out,{recursive:true});
function load(file){
 const source=require("node:fs").readFileSync(path.resolve(root,file),"utf8");
 const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
 const mod={exports:{}};new Function("require","module","exports",js)(require,mod,mod.exports);return mod.exports;
}
const {parseAiBudget}=load("lib/net-eu-engine1-ai-budget.ts");
const {EuropeanAiBudgetView}=load("components/eu-ai-budget.tsx");
const held=parseAiBudget(JSON.parse(await fs.readFile(path.join(process.env.RUNNER_TEMP,"eu-g2b-held.json"),"utf8")));
const confirmed=parseAiBudget(JSON.parse(await fs.readFile(path.join(process.env.RUNNER_TEMP,"eu-g2b-confirmed.json"),"utf8")));
assert.ok(held&&held.state==="held"&&confirmed&&confirmed.state==="authorized");
const cssPath=path.resolve("app/globals.css");
const css=(await postcss([tailwind({base:root})]).process(await fs.readFile(cssPath,"utf8"),{from:cssPath})).css;
const browser=await chromium.launch({executablePath:"/usr/bin/google-chrome",headless:true,args:["--no-sandbox"]});
try{
 for(const width of [1440,390,320]){
  const page=await browser.newPage({viewport:{width,height:width===1440?1000:844},deviceScaleFactor:1});
  await page.route("**/*",route=>route.abort());
  const render=async(s)=>{
   const html=renderToStaticMarkup(React.createElement(EuropeanAiBudgetView,{state:s}));
   const padding=width===1440?24:12,contentWidth=width===1440?width-270:width;
   await page.setContent('<!doctype html><html lang="it"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style></head><body><div style="max-width:'+contentWidth+'px;margin:auto;padding:'+padding+'px">'+html+'</div></body></html>');
  };
  await render(held);
  await page.getByText("Prenotazione da riconciliare",{exact:true}).waitFor();
  await page.getByText(/Nuova inferenza bloccata/).waitFor();
  const layout=await page.getByTestId("eu-ai-budget").evaluate(el=>{
   const r=el.getBoundingClientRect();
   const bad=[...el.querySelectorAll("header,div,p,h2")].filter(x=>{const b=x.getBoundingClientRect();return b.left<r.left-1||b.right>r.right+1||x.scrollWidth>x.clientWidth+2;}).map(x=>x.textContent.slice(0,40));
   return {bad,width:el.clientWidth,scroll:el.scrollWidth};
  });
  assert.deepEqual(layout.bad,[],JSON.stringify(layout));assert.ok(layout.scroll<=layout.width+2);
  assert.equal(await page.locator("form,button").count(),0);
  await page.screenshot({path:path.join(out,"budget-held-"+width+".png"),fullPage:true});
  await render(confirmed);
  await page.getByText("Autorizzato per manutenzione protetta",{exact:true}).waitFor();
  if(width===1440)await page.screenshot({path:path.join(out,"budget-confirmed-1440.png"),fullPage:true});
  await render(null);
  await page.getByText("Registro non disponibile",{exact:true}).waitFor();
  assert.equal(await page.getByText("Costi provider riconciliati · mese",{exact:true}).count(),0);
  if(width===390)await page.screenshot({path:path.join(out,"budget-unavailable-390.png"),fullPage:true});
  await page.close();
 }
 console.log("EU_G2B_VISUAL_PASS: isolated SQL aggregates, held/confirmed/missing, 1440/390/320, no controls or overflow");
}finally{await browser.close();}
