// Actual F2 component + isolated PostgreSQL state. No hosted account or
// network call; the browser acceptance checks layout and native form validation.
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
assert.equal(process.env.EU_F2_LOCAL_VISUAL,"1");
const out=path.join(process.env.RUNNER_TEMP,"eu-f2-visual");
await fs.mkdir(out,{recursive:true});
function load(file){
  const source=require("node:fs").readFileSync(path.resolve(root,file),"utf8");
  const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
  const mod={exports:{}};
  const resolve=id=>id==="@/lib/net-eu-engine1-operations"?load("lib/net-eu-engine1-operations.ts"):require(id);
  new Function("require","module","exports",js)(resolve,mod,mod.exports);
  return mod.exports;
}
const {parseOperationsState,parseReviewQuery}=load("lib/net-eu-engine1-operations.ts");
const input=JSON.parse(await fs.readFile(path.join(process.env.RUNNER_TEMP,"eu-f2-state.json"),"utf8"));
const state=parseOperationsState(input);
assert.ok(state&&state.periodic_enabled&&state.cycle_cap===2&&state.history.length===4,"actual SQL state must decode");
const {EuropeanDiscoveryOperationsView}=load("components/eu-discovery-operations.tsx");
const proposal=parseReviewQuery({op:"lower_cap",value:"1",reason:"capacity"});
const stylePath=path.resolve("app/globals.css");
const css=(await postcss([tailwind({base:root})]).process(await fs.readFile(stylePath,"utf8"),{from:stylePath})).css;
const browser=await chromium.launch({executablePath:"/usr/bin/google-chrome",headless:true,args:["--no-sandbox"]});
const submit=async()=>{throw new Error("No hosted mutation in static fixture");};
try{
 for(const width of [1440,390,320]){
   const page=await browser.newPage({viewport:{width,height:width===1440?1000:844},deviceScaleFactor:1});
   await page.route("**/*",route=>route.abort());
   const render=async(s,p,requested=false)=>{
     const html=renderToStaticMarkup(React.createElement(EuropeanDiscoveryOperationsView,{state:s,proposal:p,requested,requestId:"00000000-0000-4000-8000-000000000001",submit}));
     const padding=width===1440?24:12,contentWidth=width===1440?width-270:width;
     await page.setContent('<!doctype html><html lang="it"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style></head><body><div style="max-width:'+contentWidth+'px;margin:auto;padding:'+padding+'px">'+html+'</div></body></html>');
   };
   await render(state,null);
   assert.equal(await page.getByRole("button",{name:"Prepara pausa"}).count(),1);
   assert.equal(await page.getByRole("button",{name:"Verifica peso"}).count(),2);
   assert.equal(await page.getByRole("button",{name:"Applica modifica"}).count(),0);
   await page.screenshot({path:path.join(out,"operations-"+width+".png"),fullPage:true});
   await render(state,proposal,true);
   const review=page.getByTestId("eu-operation-review");
   await review.waitFor();
   assert.equal(await review.getByText("Valore attuale",{exact:true}).count(),1);
   assert.equal(await review.getByText("Nuovo valore",{exact:true}).count(),1);
   const confirm=review.getByRole("checkbox",{name:"Confermo i valori mostrati"});
   assert.equal(await confirm.isChecked(),false);
   assert.equal(await confirm.evaluate(el=>el.form.checkValidity()),false);
   await confirm.check();
   assert.equal(await confirm.evaluate(el=>el.form.checkValidity()),true);
   await confirm.uncheck();
   const layout=await page.getByTestId("eu-discovery-operations").evaluate(el=>{
     const root=el.getBoundingClientRect();
     const overflowing=[...el.querySelectorAll("section,form,header,button,a,h2,h3,input,select")].filter(x=>{
       if(x.getAttribute("type")==="hidden")return false;
       const b=x.getBoundingClientRect();
       return b.left<root.left-1||b.right>root.right+1||x.scrollWidth>x.clientWidth+2;
     }).map(x=>x.tagName+":"+x.textContent.slice(0,40));
     return {overflowing,rootWidth:el.clientWidth,scrollWidth:el.scrollWidth,viewport:innerWidth};
   });
   assert.deepEqual(layout.overflowing,[],JSON.stringify(layout));
   assert.ok(layout.scrollWidth<=layout.rootWidth+2,JSON.stringify(layout));
   await page.screenshot({path:path.join(out,"confirm-"+width+".png"),fullPage:true});
   await render(null,proposal,true);
   await page.getByText(/Comandi non disponibili/).waitFor();
   assert.equal(await page.getByRole("button",{name:"Applica modifica"}).count(),0);
   if(width===390)await page.screenshot({path:path.join(out,"unavailable-390.png"),fullPage:true});
   await page.close();
 }
 console.log("EU_F2_VISUAL_PASS: actual operations view, 1440/390/320, confirmation required, no overflow, unavailable state");
}finally{await browser.close();}
