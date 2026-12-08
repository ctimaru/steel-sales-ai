// Real browser/component test; all providers, rows and source URLs are synthetic.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { build } from "esbuild";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import { chromium } from "playwright";
const fixture="\nimport React,{useState} from \"react\";\nimport {createRoot} from \"react-dom/client\";\nimport {IndustrialCoveragePanel} from \"./components/super-ai1-industrial-coverage-panel\";\nimport {useIndustrialConversation} from \"./components/use-super-ai1-industrial-conversation\";\nimport {RfqAiIntakeUx} from \"./components/rfq-ai-intake-ux\";\nimport {DistintaSmartBox} from \"./components/distinta-smart-box\";\nimport {DistintaSheet} from \"./components/distinta-sheet\";\nimport {calculateBuyerDistintaLine,calculateBuyerDistintaTotals} from \"./lib/buyer-distinta\";\nimport {emptyBuyerDocumentRequirements} from \"./lib/buyer-distinta-documents\";\nimport {normalizeCoverageDraft} from \"./lib/super-ai1-chat-coverage-input\";\nimport {integrateSupplierCoverage} from \"./lib/super-ai1-integrated-coverage\";\nconst uid=n=>\"00000000-0000-4000-8000-\"+String(n).padStart(12,\"0\");\nconst initial=[\n {id:\"A\",description:\"Tubo rettangolare 200 × 100 × 6 mm\",standard:\"EN 10219\",grade:\"S355J2H\",quantityMode:\"bars\",quantity:\"40\",barLengthM:\"12\",weightKgM:\"26,402\",targetEurT:\"\",finish:\"\",note:\"\"},\n {id:\"B\",description:\"Tubo quadro 100 × 100 × 5 mm\",standard:\"EN 10219\",grade:\"S235JRH\",quantityMode:\"meters\",quantity:\"100\",barLengthM:\"\",weightKgM:\"14,087\",targetEurT:\"\",finish:\"\",note:\"\"}\n];\nwindow.fixtureMode=\"ready\";\nwindow.fixtureCalls=0;\nwindow.fixtureWrites=0;\nwindow.fixtureParserCalls=0;\nasync function analyze(input){\n window.fixtureCalls++;\n const mode=window.fixtureMode;\n await new Promise(r=>setTimeout(r,mode===\"slow\"?1000:50));\n if(mode===\"locked\")return {ok:false,reason:\"locked\",rows:[]};\n if(mode===\"unavailable\")return {ok:false,reason:\"unavailable\",rows:[]};\n const normalized=normalizeCoverageDraft(input);\n if(!normalized.ok)return normalized;\n const batch=normalized.batch, country=batch.country;\n const scope={organizationId:uid(1),userId:uid(2)};\n const start=Date.now(),tools=[\"propose_distinta\",\"find_industrial_evidence\"];\n const auth=()=>({authority:{...scope,active:true,allowedTools:tools,remainingSteps:5,nowMs:Date.now()},mandate:{...scope,id:uid(3),revoked:false,expiresAtMs:start+30000,allowedTools:tools,maxSteps:5},allowedCountries:[country]});\n let spec;\n const items=[{id:uid(10),name:\"Acciaieria sintetica A\",countryCode:country},{id:uid(11),name:\"Produttore sintetico B\",countryCode:country}];\n const readers={isCountry:c=>[\"IT\",\"RO\"].includes(c),readScope:async()=>({status:\"ready\",scope}),readAccess:async()=>({modules:{producers:{italy:true,europe:true}}}),\n readDirectory:async(org,c,page,q)=>{spec=q;return {status:\"ready\",data:{module:\"producers\",country:c,page,limit:2,total:2,items}};},\n readClaims:async()=>[{id:uid(20),companyId:uid(10),productScope:\"structural\",sourceUrl:\"https://example.test/technical\",sourceTitle:\"Evidenza sintetica\",observedAt:new Date(start-1000).toISOString(),rightsStatus:\"link_only\",evidenceStatus:\"first_party_observed\",kind:\"technical_standard\",value:spec.standard}],\n readCatalogs:async()=>[{id:uid(30),companyId:uid(10),title:\"Catalogo sintetico\",sourceUrl:\"https://example.test/catalog.pdf\",documentType:\"official_pdf\",languageCodes:[\"it\"],editionYear:2026,rightsStatus:\"link_only\",sourceStatus:\"official_link_observed\"}]};\n return {ok:true,result:await integrateSupplierCoverage(batch,auth,readers)};\n}\nfunction App(){\n const [lines,setLines]=useState(initial),[locale,setLocale]=useState(\"it\"),[title,setTitle]=useState(\"RDO sintetica\"),[documents,setDocuments]=useState(emptyBuyerDocumentRequirements);\n const calculated=lines.map(calculateBuyerDistintaLine),totals=calculateBuyerDistintaTotals(calculated);\n const {coverageRef,industrialDialog}=useIndustrialConversation({enabled:true,lines,locale,ready:true,allComplete:calculated.every(l=>l.complete)});\n const update=(id,patch)=>setLines(old=>old.map(l=>l.id===id?{...l,...patch}:l));\n return <main className=\"mx-auto max-w-7xl p-3 sm:p-5\" lang={locale}>\n  <header className=\"mb-3 flex flex-wrap items-center justify-between gap-2\"><h1 className=\"text-xl font-bold text-[#0f2e23]\">Nuova richiesta · fixture sintetica</h1><label>Lingua <select aria-label=\"Fixture locale\" value={locale} onChange={e=>setLocale(e.target.value)}><option value=\"it\">IT</option><option value=\"en\">EN</option></select></label></header>\n  <div className=\"mx-auto grid w-full max-w-7xl items-start gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]\">\n   <div className=\"min-w-0 space-y-3\"><RfqAiIntakeUx mode=\"text\" focused workspace authenticated onModeChange={()=>{}} onInsertTextLines={()=>{window.fixtureWrites++;return false;}} industrialDialog={industrialDialog} focusedView={controls=><DistintaSmartBox ai={controls} aiEnabled={locale===\"it\"} catalogOptions={[]} onAdd={()=>{window.fixtureWrites++;return false;}}/>}/><IndustrialCoveragePanel ref={coverageRef} lines={lines} locale={locale} ready={true} analyze={analyze}/></div>\n   <DistintaSheet lines={lines} calculated={calculated} totalMeters={totals.totalMeters} totalTonnes={totals.totalTonnes} title={title} onTitleChange={setTitle} ready={true} onUpdateLine={update} onChangeStandard={(id,standard)=>update(id,{standard})} onDuplicate={()=>{}} onRemove={id=>setLines(old=>old.filter(l=>l.id!==id))} documents={documents} onDocumentsChange={setDocuments} savedId={null} savePending={false} rfqPending={false} saveMessage={null} rfqMessage={null} onSave={()=>window.fixtureWrites++} onCreateRfq={()=>window.fixtureWrites++}/>\n  </div>\n </main>;\n}\ncreateRoot(document.getElementById(\"root\")).render(<App/>);\n";
const built=await build({stdin:{contents:fixture,loader:"tsx",resolveDir:process.cwd()},bundle:true,format:"iife",write:false,jsx:"automatic",platform:"browser",define:{"process.env.NODE_ENV":JSON.stringify("production")},plugins:[{name:"fixture-next-link",setup(b){b.onResolve({filter:/^next\/link$/},()=>({path:"next-link",namespace:"fixture"}));b.onResolve({filter:/^@\/app\/.*\/rfq-hub\/distinta\/(?:ai-actions|private-pdf-actions)$/},a=>({path:a.path,namespace:"fixture-server"}));b.onLoad({filter:/.*/,namespace:"fixture-server"},()=>({contents:'export async function analyzeRfqAiFreeText(){window.fixtureParserCalls++;return {ok:false,error:"Fixture parser disabled"};}export async function analyzePrivatePdf(){throw new Error("No PDF in fixture");}',loader:"js"}));b.onLoad({filter:/.*/,namespace:"fixture"},()=>({contents:'import React from "react";export default function Link({children,...props}){return React.createElement("a",props,children)}',loader:"js",resolveDir:process.cwd()}));}}]});
const cssPath=resolve("app/globals.css");
const raw=await readFile(cssPath,"utf8");
const scoped=raw.replace('@import "tailwindcss";','@import "tailwindcss" source(none);\n@source "../components/super-ai1-industrial-coverage-panel.tsx";\n@source "../components/distinta-sheet.tsx";\n@source "../components/distinta-smart-box.tsx";\n@source "../components/rfq-ai-intake-ux.tsx";\n@source "../components/rfq-ai-text-review.tsx";\n@source "../components/buyer-distinta-builder.tsx";\n@source "../tests/super-ai1-d4-browser.mjs";');
const css=(await postcss([tailwind({base:process.cwd()})]).process(scoped,{from:cssPath})).css;
const html='<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/fixture.css"></head><body><div id="root"></div><script src="/fixture.js"></script></body></html>';
const server=createServer((req,res)=>{if(req.url==="/fixture.js"){res.writeHead(200,{"content-type":"text/javascript"});res.end(built.outputFiles[0].text);}else if(req.url==="/fixture.css"){res.writeHead(200,{"content-type":"text/css"});res.end(css);}else{res.writeHead(200,{"content-type":"text/html; charset=utf-8"});res.end(html);}});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const port=server.address().port;
const browser=await chromium.launch({channel:"chrome",headless:true});
const screenshots=resolve(process.env.RUNNER_TEMP??"/tmp","super-ai1-d4-synthetic-screenshots");await mkdir(screenshots,{recursive:true});
try{
 for(const width of [1440,768,390,320]){
  const page=await browser.newPage({viewport:{width,height:1000}});
  const errors=[];page.on("pageerror",e=>errors.push(String(e)));
  await page.goto("http://127.0.0.1:"+port);const panel=page.getByTestId("industrial-coverage-panel");
  await panel.waitFor();const button=panel.getByRole("button",{name:"Analizza distinta"});
  assert.equal(await button.isDisabled(),true);
  await panel.getByLabel("Paese dei produttori").selectOption("IT");
  await button.click();const result=page.getByTestId("industrial-coverage-result");await result.waitFor();
  assert.match(await result.innerText(),/Indizi su tutte le righe/);
  assert.match(await result.innerText(),/Copertura esatta documentata/);
  await result.getByText("Acciaieria sintetica A",{exact:true}).click();
  assert.equal(await result.getByRole("link",{name:/Evidenza sintetica/}).count(),2);
  assert.equal(await result.getByRole("link",{name:"Catalogo sintetico"}).count(),1);
  assert.equal(await page.getByTestId("distinta-sheet").count(),1);
  const layout=await page.evaluate(()=>({doc:document.documentElement.scrollWidth,w:innerWidth,p:document.querySelector('[data-testid="industrial-coverage-panel"]').getBoundingClientRect().toJSON(),sheet:document.querySelector('[data-testid="distinta-sheet"]').getBoundingClientRect().toJSON()}));
  assert.ok(layout.doc<=layout.w+1,JSON.stringify(layout));
  if(width===1440)assert.ok(layout.sheet.x>layout.p.x+layout.p.width-1,JSON.stringify(layout));
  else assert.ok(layout.sheet.y>=layout.p.y+layout.p.height-1,JSON.stringify(layout));
  await page.screenshot({path:resolve(screenshots,"coverage-"+width+".png"),fullPage:true});
  // Editing invalidates results, including an in-flight stale response.
  await page.getByLabel("Quantità riga 1").fill("41");await result.waitFor({state:"detached"});
  if(width===1440){
   await page.evaluate(()=>window.fixtureMode="slow");
   await button.click();await page.getByLabel("Quantità riga 1").fill("42");
   await page.waitForFunction(()=>!document.querySelector('[data-testid="industrial-coverage-panel"] button[disabled]'));
   assert.equal(await result.count(),0);
   await page.evaluate(()=>window.fixtureMode="locked");await button.click();
   await panel.getByRole("alert").waitFor();assert.match(await panel.getByRole("alert").innerText(),/Accesso non disponibile/);assert.equal(await result.count(),0);
   await page.getByLabel("Fixture locale").selectOption("en");await page.evaluate(()=>window.fixtureMode="ready");await panel.getByRole("button",{name:"Analyse bill of materials"}).click();await result.waitFor();assert.match(await result.innerText(),/Industrial evidence/);
  }
  assert.equal(await page.evaluate(()=>window.fixtureWrites),0);assert.deepEqual(errors,[]);
  await page.close();
 }
 // Same composer, real conversation controller and canonical panel. No model or DB.
 const page=await browser.newPage({viewport:{width:1440,height:1000}});
 const errors=[];page.on("pageerror",e=>errors.push(String(e)));
 await page.goto("http://127.0.0.1:"+port);
 const composer=page.getByTestId("distinta-smart-box").locator("textarea");
 const result=page.getByTestId("industrial-coverage-result");
 const panel=page.getByTestId("industrial-coverage-panel");
 const assistant=page.getByTestId("commercial-rfq-assistant-message");
 async function turn(message,expected){
  await composer.fill(message);await composer.press("Enter");
  await assistant.last().filter({hasText:expected}).waitFor({timeout:15000});
 }
 await turn("fonti",/Non ci sono fonti/);
 await turn("cerca produttori",/In quale Paese/);
 assert.equal(await page.evaluate(()=>window.fixtureCalls),0);
 await turn("IT",/Consulta il pannello/);await result.waitFor();
 assert.equal(await page.evaluate(()=>window.fixtureCalls),1);
 assert.equal(await panel.getByLabel("Paese dei produttori").inputValue(),"IT");
 await turn("mostra fonti",/Consulta le evidenze/);
 await turn("alternative tecniche",/Quale articolo/);
 await turn("2",/ipotesi di confronto/);
 await turn("8 mm",/Non applicato/);
 assert.match(await assistant.last().innerText(),/5 → 8 mm/);
 assert.equal(await page.getByLabel("Quantità riga 2").inputValue(),"100");
 assert.match(await page.getByTestId("distinta-sheet").innerText(),/100 × 100 × 5/);
 await turn("prepara RFQ",/Nessuna RFQ/);
 assert.equal(await page.getByTestId("distinta-choose-suppliers").evaluate(el=>document.activeElement===el),true);
 await turn("invia RFQ",/Non invio richieste/);
 await page.screenshot({path:resolve(screenshots,"conversation-1440.png"),fullPage:true});
 assert.equal(await page.evaluate(()=>window.fixtureWrites),0);
 assert.equal(await page.evaluate(()=>window.fixtureParserCalls),0);
 await turn("alternative tecniche",/Quale articolo/);
 await page.getByLabel("Quantità riga 1").fill("41");
 await turn("2",/Distinta o la lingua è cambiata/);
 assert.equal(await result.count(),0);
 await page.evaluate(()=>window.fixtureMode="slow");
 await composer.fill("cerca produttori in Romania");await composer.press("Enter");
 await page.getByLabel("Quantità riga 1").fill("42");
 await assistant.last().filter({hasText:/Distinta è cambiata durante l'analisi/}).waitFor({timeout:15000});
 assert.equal(await result.count(),0);
 await page.evaluate(()=>window.fixtureMode="locked");
 await turn("cerca produttori in Italia",/ricerca non è autorizzata/);
 assert.equal(await result.count(),0);
 await page.getByLabel("Fixture locale").selectOption("en");
 await page.evaluate(()=>window.fixtureMode="ready");
 await turn("find producers in Romania",/Review the evidence panel/);await result.waitFor();
 await turn("compare line 1 with thickness 8 mm",/Not applied/);
 await page.getByLabel("Fixture locale").selectOption("it");
 await turn("Cerco 40 barre quadro 100x100x5 S355J2H EN 10219 da 12 m",/Non sono riuscito/);
 assert.equal(await page.evaluate(()=>window.fixtureParserCalls),1);
 assert.equal(await page.evaluate(()=>window.fixtureWrites),0);
 assert.deepEqual(errors,[]);await page.close();
 console.log("SUPER_AI1_D4B_CONVERSATIONAL_BROWSER_PASS");
 console.log("SUPER_AI1_D4_SYNTHETIC_BROWSER_PASS");
}finally{await browser.close();await new Promise(r=>server.close(r));}
