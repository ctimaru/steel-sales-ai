// Actual F3 view and isolated SQL payload. No hosted account, network or mutation.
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
assert.equal(process.env.EU_F3_LOCAL_VISUAL,"1");
const out=path.join(process.env.RUNNER_TEMP,"eu-f3-visual");await fs.mkdir(out,{recursive:true});
function load(file){
 const source=require("node:fs").readFileSync(path.resolve(root,file),"utf8");
 const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
 const mod={exports:{}};
 const resolve=id=>id==="@/lib/net-eu-engine1-intelligence"?load("lib/net-eu-engine1-intelligence.ts"):require(id);
 new Function("require","module","exports",js)(resolve,mod,mod.exports);return mod.exports;
}
const {parseOperationalIntelligence}=load("lib/net-eu-engine1-intelligence.ts");
const input=JSON.parse(await fs.readFile(path.join(process.env.RUNNER_TEMP,"eu-f3-snapshot.json"),"utf8"));
const data=parseOperationalIntelligence(input);
assert.ok(data&&data.italy.queue.waiting===2&&data.italy.publications.companies_24h===2&&data.germany.native.finished_24h===2,"SQL snapshot must pass actual decoder");
const {EuropeanOperationalIntelligenceView}=load("components/eu-operational-intelligence.tsx");
const stylePath=path.resolve("app/globals.css");
const css=(await postcss([tailwind({base:root})]).process(await fs.readFile(stylePath,"utf8"),{from:stylePath})).css;
const browser=await chromium.launch({executablePath:"/usr/bin/google-chrome",headless:true,args:["--no-sandbox"]});
try{
 for(const width of [1440,390,320]){
  const page=await browser.newPage({viewport:{width,height:width===1440?1000:844},deviceScaleFactor:1});
  await page.route("**/*",route=>route.abort());
  const render=async(d)=>{
   const html=renderToStaticMarkup(React.createElement(EuropeanOperationalIntelligenceView,{data:d}));
   const padding=width===1440?24:12,contentWidth=width===1440?width-270:width;
   await page.setContent('<!doctype html><html lang="it"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style></head><body><div style="max-width:'+contentWidth+'px;margin:auto;padding:'+padding+'px">'+html+'</div></body></html>');
  };
  await render(data);
  await page.getByRole("heading",{name:"Rendimento e attività nazionale"}).waitFor();
  assert.equal(await page.getByRole("heading",{name:"Italia",exact:true}).count(),1);
  assert.equal(await page.getByRole("heading",{name:"Romania",exact:true}).count(),1);
  assert.equal(await page.getByRole("heading",{name:"Germania",exact:true}).count(),1);
  assert.equal(await page.getByText("Non disponibili",{exact:true}).count(),1);
  assert.equal(await page.getByText("Domini in attesa inferiori alla capacità giornaliera residua.",{exact:true}).count(),1);
  const layout=await page.getByTestId("eu-operational-intelligence").evaluate(el=>{
   const root=el.getBoundingClientRect();
   const overflowing=[...el.querySelectorAll("section,header,dl,dt,dd,a,h2,h3,h4")].filter(x=>{
    const b=x.getBoundingClientRect();return b.left<root.left-1||b.right>root.right+1||x.scrollWidth>x.clientWidth+2;
   }).map(x=>x.tagName+":"+x.textContent.slice(0,40));
   return {overflowing,rootWidth:el.clientWidth,scrollWidth:el.scrollWidth,viewport:innerWidth};
  });
  assert.deepEqual(layout.overflowing,[],JSON.stringify(layout));assert.ok(layout.scrollWidth<=layout.rootWidth+2,JSON.stringify(layout));
  await page.screenshot({path:path.join(out,"intelligence-"+width+".png"),fullPage:true});
  await render({...data,italy:{queue:null,runs:null,reviews:null,publications:null},germany:{native:null,publications:null}});
  await page.getByText("Registro SEED1 non disponibile.",{exact:true}).waitFor();
  assert.equal(await page.getByText("Registro tentativi nativo non disponibile in questo ambiente.",{exact:true}).count(),1);
  if(width===390)await page.screenshot({path:path.join(out,"partial-390.png"),fullPage:true});
  await render(null);
  await page.getByText(/Intelligence nazionale non disponibile/).waitFor();
  assert.equal(await page.getByRole("heading",{name:"Italia",exact:true}).count(),0);
  if(width===390)await page.screenshot({path:path.join(out,"unavailable-390.png"),fullPage:true});
  await page.close();
 }
 console.log("EU_F3_VISUAL_PASS: actual SQL intelligence, 1440/390/320, missing country and missing snapshot states, no overflow");
}finally{await browser.close();}
