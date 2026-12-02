/** C3.B3.B: hosted Chrome -> real server actions -> exact staging, synthetic only. */
import assert from "node:assert/strict";
import { readFileSync,mkdirSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { createRouteGuard } from "./ags-b53-hosted-route-guard.mjs";
const base="https://steel-sales-qiqip59ob-ctimaru-5113.vercel.app",url="https://lwrrrphakpbjhbzljqhn.supabase.co";
assert.equal(process.env.CI,"true");
assert.equal(process.env.GITHUB_REPOSITORY,"ctimaru/steel-sales-ai");
assert.equal(process.env.GITHUB_REF,"refs/heads/ops/agents1-c3-hosted-qa-20261202");
assert.equal(process.env.GITHUB_EVENT_NAME,"workflow_dispatch");
assert.equal(process.env.REQUESTED_PROJECT_REF,"lwrrrphakpbjhbzljqhn");
assert.equal(process.env.QA_MODE,"accept");
assert.equal(process.env.QA_APPROVAL,"AGS_B53_SYNTHETIC_ONLY");
assert.ok(process.env.RUNNER_TEMP);
assert.ok(process.env.VERCEL_AUTOMATION_BYPASS_SECRET?.length>=15);
const people=JSON.parse(readFileSync(path.join(process.env.RUNNER_TEMP,"ags-b53-personas.json"),"utf8"));
const owner=people.find(p=>p.id==="buyer"),processor=people.find(p=>p.id==="processor");
assert.equal(owner.email,"ags-b53-qa-buyer@smartsteelsales.test");
assert.equal(processor.email,"ags-b53-qa-processor@smartsteelsales.test");
const snapshot="00000000-0000-4000-8000-000000053311",savedPath="/rfq-hub/distinte/"+snapshot;
const original=[{description:"RHS 200x100x6"},{description:"CHS 168.3x6.3"}];
const browser=await chromium.launch({executablePath:"/usr/bin/google-chrome",headless:true,args:["--no-sandbox","--disable-dev-shm-usage"]});
let stage="login";
const routeGuards=[];
let functionalPass=false, failureStage=null, teardownFailed=false;
const visualDir=path.join(process.env.RUNNER_TEMP,"agents1-service-visual");
mkdirSync(visualDir,{recursive:true});
async function login(person,width,target){
 const context=await browser.newContext({viewport:{width,height:900},locale:"it-IT",reducedMotion:"reduce",serviceWorkers:"block"});
 const guard=createRouteGuard(context,async route=>{
  const request=route.request(),u=new URL(request.url()),method=request.method();
  if(u.origin===base){
   if(!["GET","HEAD"].includes(method)&&!(method==="POST"&&["/login",savedPath,"/commercial"].includes(u.pathname)))return route.abort("blockedbyclient");
   // Do not forward the protection credential through an HTTP redirect.
   // Return same-origin redirects to the browser; deny any external target.
   const response=await route.fetch({headers:{...request.headers(),"x-vercel-protection-bypass":process.env.VERCEL_AUTOMATION_BYPASS_SECRET},maxRedirects:0,timeout:90000});
   const location=response.headers()["location"];
   if(location&&response.status()>=300&&response.status()<400&&new URL(location,u).origin!==base){await response.dispose();return route.abort("blockedbyclient");}
   try{return await route.fulfill({response});}finally{await response.dispose();}
  }
  if(u.origin===url&&(["GET","HEAD"].includes(method)||(method==="POST"&&u.pathname==="/auth/v1/token")))return route.continue();
  return route.abort("blockedbyclient");
 },()=>stage);
 routeGuards.push(guard);
 await context.route("**/*",guard.handle);
 const p=await context.newPage(),errors=[];p.on("pageerror",error=>errors.push(error.name));p.setDefaultTimeout(30000);
 await p.goto(base+"/login?next="+encodeURIComponent(target),{waitUntil:"domcontentloaded",timeout:90000});
 const cookie=p.getByRole("dialog",{name:"Cookie e privacy",exact:true});
 if(await cookie.isVisible())await cookie.getByRole("button",{name:"Accetta necessari",exact:true}).click();
 await p.locator('input[name="email"]').fill(person.email);await p.locator('input[name="password"]').fill(person.password);
 await p.getByRole("button",{name:"Accedi",exact:true}).click();
 await p.waitForURL(u=>u.origin===base&&u.pathname===target,{timeout:90000});
 const cookies=await context.cookies(base);
 assert.ok(cookies.some(c=>c.name.startsWith("sb-lwrrrphakpbjhbzljqhn-auth-token")),"Staging GoTrue cookie missing");
 assert.ok(!cookies.some(c=>c.name.includes("ecrafjdummcdfycznitx")),"Production auth cookie refused");
 if(await cookie.isVisible())await cookie.getByRole("button",{name:"Accetta necessari",exact:true}).click();
 return {p,context,errors};
}
async function captureAction(p,control,file){
 await control.evaluate(el=>el.scrollIntoView({block:"center",inline:"nearest",behavior:"instant"}));
 await control.click({trial:true,timeout:30000});
 const unobstructed=await control.evaluate(el=>{const r=el.getBoundingClientRect();const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return r.top>=0&&r.bottom<=innerHeight&&!!hit&&el.contains(hit);});
 assert.ok(unobstructed,"Action visible above fixed navigation");
 await p.screenshot({path:path.join(visualDir,file),animations:"disabled",fullPage:false});
}
async function fit(p){const dims=await p.evaluate(()=>({w:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));assert.ok(dims.scroll<=dims.w+12,"Unexpected horizontal overflow");}
try{
 const buyer=await login(owner,390,savedPath),p=buyer.p,scope=p.getByTestId("industrial-service-buyer-workspace");
 await scope.waitFor({timeout:60000});
 stage="buyer-initial-empty";
 // Hosted seed guarantees zero requests. The editor must render directly,
 // without the reset button used by the local pre-populated fixture.
 const form=scope.getByTestId("industrial-service-draft");
 const reset=scope.getByRole("button",{name:"+ Nuova richiesta",exact:true});
 const linked=scope.getByRole("combobox",{name:"Richieste collegate",exact:true});
 const initial=await scope.evaluate(el=>({
   editor:!!el.querySelector('[data-testid="industrial-service-draft"]'),
   readOnly:el.textContent?.includes("Distinta in sola lettura.")??false,
   review:!!el.querySelector('[data-testid="industrial-service-recipient-review"]'),
   received:!!el.querySelector('[data-testid="industrial-service-received-offer"]')
 }));
 console.log("B53 BUYER EMPTY STATE",JSON.stringify({...initial,resetButtons:await reset.count(),linkedSelectors:await linked.count()}));
 assert.equal(await reset.count(),0,"Fresh hosted snapshot must not require a reset");
 assert.equal(await linked.count(),0,"Fresh hosted snapshot must have no linked requests");
 assert.equal(initial.readOnly,false,"QA buyer must be writable");
 assert.equal(initial.review,false,"No pre-existing review allowed");
 assert.equal(initial.received,false,"No pre-existing offers allowed");
 await form.waitFor({state:"visible",timeout:60000});
 const add=form.getByRole("button",{name:"+ Lavorazione",exact:true});
 await add.waitFor({state:"visible"});
 assert.ok(await add.isEnabled(),"Fresh hosted draft must allow adding an operation");
 assert.equal(await form.getByTestId("industrial-service-operation-row").count(),0,"Fresh draft must start empty");
 await fit(p);
 console.log("B53 HOSTED EMPTY DRAFT PASS");
 stage="buyer-add-first-operation";
 await form.getByRole("button",{name:"+ Lavorazione",exact:true}).click();
 const first=form.getByTestId("industrial-service-operation-row").nth(0);
 await first.waitFor({state:"visible"});
 assert.equal(await first.locator("legend").innerText(),"Operazione 1");
 stage="buyer-select-first-capability";
 const capability=first.getByRole("combobox",{name:"Competenza",exact:true});
 await capability.waitFor({state:"visible"});
 assert.equal(await capability.locator('option[value="cut_to_length"]').count(),1,"Actual active cutting capability");
 await capability.selectOption("cut_to_length");
 assert.equal(await capability.inputValue(),"cut_to_length");
 await first.getByLabel("Quantità",{exact:true}).fill("40");
 await first.getByLabel("Descrizione operativa",{exact:true}).fill("QA browser taglio 40 pezzi");
 for(const m of original)await first.getByRole("checkbox",{name:m.description,exact:true}).check();
 stage="buyer-add-second-operation";
 await form.getByRole("button",{name:"+ Lavorazione",exact:true}).click();
 const second=form.getByTestId("industrial-service-operation-row").nth(1);
 await second.waitFor({state:"visible"});
 assert.equal(await second.locator("legend").innerText(),"Operazione 2");
 await second.getByRole("combobox",{name:"Tipo",exact:true}).selectOption("setup");
 await second.getByRole("combobox",{name:"Competenza",exact:true}).selectOption("cut_to_length");
 assert.equal(await second.getByRole("combobox",{name:"Unità",exact:true}).inputValue(),"lot");
 await second.getByLabel("Quantità",{exact:true}).fill("1");
 await second.getByLabel("Descrizione operativa",{exact:true}).fill("QA browser attrezzaggio");
 for(const m of original)await second.getByRole("checkbox",{name:m.description,exact:true}).check();
 stage="buyer-save-draft";
 await form.getByRole("button",{name:"Salva bozza lavorazioni",exact:true}).click({trial:true,timeout:30000});
 await form.getByRole("button",{name:"Salva bozza lavorazioni",exact:true}).click();
 const review=scope.getByTestId("industrial-service-recipient-review");
 await review.waitFor({timeout:60000});
 stage="buyer-confirm-recipient";
 assert.ok((await scope.getByTestId("industrial-service-disclosure").innerText()).includes("QA browser taglio 40 pezzi"));
 assert.equal(await review.locator('input[type="checkbox"]').count(),2,"Exactly one eligible recipient plus confirmation");
 await review.getByRole("checkbox",{name:/B53 QA Processor/}).check();
 const confirm=review.getByRole("button",{name:"Conferma richiesta lavorazioni",exact:true});
 assert.equal(await confirm.isEnabled(),false);
 await review.getByRole("checkbox",{name:/Confermo il destinatario/}).check();
 const disclosure=await scope.getByTestId("industrial-service-disclosure").innerText();
 assert.ok(!disclosure.includes("cut_to_length")&&disclosure.includes("1 lotto"),"Localized operation labels");
 await captureAction(p,confirm,"buyer-recipient-review-390.png");
 await confirm.click();
 await scope.getByRole("heading",{name:"Offerte ricevute · lavorazioni",exact:true}).waitFor({timeout:60000});
 assert.equal(await scope.getByTestId("industrial-service-received-offer").count(),1);
 await fit(p);
 console.log("AGENTS1.C3B3 BROWSER BUYER PASS",JSON.stringify({viewport:390,operations:2,recipients:1}));
 stage="processor-quote";
 const proc=await login(processor,1440,"/commercial"),q=proc.p,inbox=q.getByTestId("industrial-service-processor-inbox");
 await inbox.waitFor({timeout:60000});
 const selector=inbox.getByRole("combobox",{name:"Richiesta",exact:true});
 assert.equal(await selector.locator("option").count(),2,"Only reserved active invitation");
 await selector.selectOption({index:1});
 const editor=inbox.getByTestId("industrial-service-offer");
 await editor.waitFor({timeout:60000});
 assert.ok(!(await editor.innerText()).includes("B53_PRIVATE_NOTE"),"Private source notes must not leak");
 for(const [i,qty,rate] of [[1,"40","3,50"],[2,"1","60"]]){
   const row=editor.getByTestId("industrial-service-quote-row").nth(i-1);
   await row.waitFor({state:"visible"});
   assert.equal(await row.locator("legend").innerText(),"Riga "+i);
   await row.getByRole("combobox",{name:"Risposta",exact:true}).selectOption("quoted");
   await row.getByLabel("Quantità offerta",{exact:true}).fill(qty);
   await row.getByLabel(/Prezzo \(/).fill(rate);
 }
 assert.match(await editor.innerText(),/200,00/);
 const submit=editor.getByRole("button",{name:"Conferma offerta",exact:true});
 assert.equal(await submit.isEnabled(),false);
 stage="processor-save-draft";
 await editor.getByRole("button",{name:"Salva bozza",exact:true}).click();
 const checked=editor.getByRole("checkbox",{name:/Ho verificato la bozza salvata/});
 await checked.check({timeout:60000});
 assert.ok((await editor.innerText()).includes("1 lotto"),"Localized setup unit");
 await captureAction(q,submit,"processor-confirmation-1440.png");
 stage="processor-submit";
 await submit.click();
 await editor.getByRole("region",{name:"Storico revisioni",exact:true}).getByText("Revisione 1",{exact:true}).waitFor({timeout:60000});
 await fit(q);assert.deepEqual(proc.errors,[]);
 console.log("B53 PROCESSOR OFFER PASS",JSON.stringify({viewport:1440,netServiceCents:20000,revision:1}));
 stage="buyer-received-offer";
 await scope.getByRole("button",{name:"Aggiorna offerte",exact:true}).click();
 const received=scope.getByTestId("industrial-service-received-offer");
 await received.getByText(/Rev\. 1/).waitFor({timeout:60000});
 assert.match(await received.innerText(),/200,00/);
 assert.equal(await received.count(),1);
 assert.match(await received.innerText(),/B53 QA Processor/);
 assert.match(await received.innerText(),/1 revisione/);
 await received.evaluate(el=>el.scrollIntoView({block:"center",inline:"nearest",behavior:"instant"}));
 await p.screenshot({path:path.join(visualDir,"buyer-received-390.png"),animations:"disabled",fullPage:false});
 assert.deepEqual(buyer.errors,[]);
 console.log("B53 BUYER READBACK PASS",JSON.stringify({viewport:390,netServiceCents:20000,revision:1}));
 stage="buyer-revoke";
 await received.getByRole("button",{name:"Revoca accesso",exact:true}).click();
 await received.getByRole("button",{name:"Conferma revoca accesso",exact:true}).click();
 await received.getByText("Accesso revocato",{exact:true}).waitFor({timeout:60000});
 assert.match(await received.innerText(),/200,00/,"Buyer history preserved");
 await q.reload({waitUntil:"domcontentloaded",timeout:90000});
 await q.waitForURL(u=>u.origin===base&&u.pathname==="/commercial",{timeout:30000});
 await inbox.waitFor({state:"detached",timeout:60000});
 assert.deepEqual(proc.errors,[]);
 console.log("B53 REVOCATION PASS",JSON.stringify({buyerHistoryPreserved:true,processorInboxRemoved:true}));
 functionalPass=true;
}catch(e){
 failureStage=stage;
 const safeName=["TimeoutError","TargetClosedError","AssertionError","Error"].includes(e?.name)?e.name:"Error";
 console.error("B53 HOSTED BROWSER FAIL",stage,safeName);
}finally{
 // Keep interception active while closing both contexts. Suppress only the
 // expected cancellation of in-flight routes during intentional close.
 stage="browser-teardown";
 for(const guard of routeGuards)guard.beginClose();
 const closed=await Promise.allSettled(routeGuards.map(guard=>guard.close()));
 teardownFailed=closed.some(r=>r.status==="rejected");
 try{await browser.close();}catch{teardownFailed=true;}
}
const routeErrors=routeGuards.flatMap(g=>g.state.errors);
const pendingRoutes=routeGuards.reduce((n,g)=>n+g.state.pending.size,0);
const cancelledRoutes=routeGuards.reduce((n,g)=>n+g.state.cancelled,0);
console.log("B53 ROUTE TEARDOWN",JSON.stringify({functionalPass,contexts:routeGuards.length,pendingRoutes,cancelledRoutes,routeErrors,teardownFailed}));
if(!functionalPass||routeErrors.length||pendingRoutes||teardownFailed)throw new Error("B53 acceptance failed at "+(failureStage??"browser-teardown"));
console.log("B53 HOSTED BROWSER PASS",JSON.stringify({buyerViewport:390,processorViewport:1440,realGoTrueLogins:2,netServiceCents:20000,revoked:true,historyPreserved:true}));
