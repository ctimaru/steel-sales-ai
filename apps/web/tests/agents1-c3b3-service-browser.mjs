/** C3.B3.B: real browser -> actual server actions -> local database, no delivery. */
import assert from "node:assert/strict";
import { readFileSync,existsSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { createClient } from "@supabase/supabase-js";
const base="http://127.0.0.1:3000",url="http://127.0.0.1:54321";
assert.equal(process.env.CI,"true");
assert.equal(process.env.INDUSTRIAL_SERVICE_LOCAL_PREVIEW,"1");
assert.equal(process.env.NEXT_PUBLIC_SITE_URL,base);
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL,url);
assert.equal(process.env.DEMOTEST23_WEB_URL,base);
assert.ok(process.env.RUNNER_TEMP);
const people=JSON.parse(readFileSync(path.join(process.env.RUNNER_TEMP,"demotest23-personas.json"),"utf8"));
const owner=people.find(p=>p.id==="buyer"),processor=people.find(p=>p.id==="processor");
assert.ok(owner.email.endsWith("@example.test")&&processor.email.endsWith("@example.test"));
const db=createClient(url,process.env.DEMOTEST23_LOCAL_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
const snapshot="00000000-0000-0000-0000-000000023311",savedPath="/rfq-hub/distinte/"+snapshot;
const tables=["buyer_distintas","buyer_rfq_campaigns","buyer_rfq_suppliers","buyer_rfq_quotes","buyer_rfq_dispatches","buyer_distinta_deliveries"];
async function counts(){return Object.fromEntries(await Promise.all(tables.map(async t=>{const r=await db.from(t).select("id",{count:"exact",head:true});assert.equal(r.error,null,t);return [t,r.count];})));}
async function source(){const r=await db.from("buyer_distinta_lines").select("*").eq("distinta_id",snapshot).order("line_position");assert.equal(r.error,null);return r.data;}
const before=await counts(),original=await source();
const browser=await chromium.launch({executablePath:"/usr/bin/google-chrome",headless:true,args:["--no-sandbox","--disable-dev-shm-usage"]});
let stage="login";
async function login(person,width,target){
 const context=await browser.newContext({viewport:{width,height:900},locale:"it-IT",reducedMotion:"reduce",serviceWorkers:"block"});
 await context.route("**/*",route=>["127.0.0.1","localhost"].includes(new URL(route.request().url()).hostname)?route.continue():route.abort());
 const p=await context.newPage(),errors=[];p.on("pageerror",error=>errors.push(error.name));p.setDefaultTimeout(30000);
 await p.goto(base+"/login?next="+encodeURIComponent(target),{waitUntil:"domcontentloaded",timeout:90000});
 const cookie=p.getByRole("dialog",{name:"Cookie e privacy",exact:true});
 if(await cookie.isVisible())await cookie.getByRole("button",{name:"Accetta necessari",exact:true}).click();
 await p.locator('input[name="email"]').fill(person.email);await p.locator('input[name="password"]').fill(person.password);
 await p.getByRole("button",{name:"Accedi",exact:true}).click();
 await p.waitForURL(u=>u.pathname===target,{timeout:90000});
 if(await cookie.isVisible())await cookie.getByRole("button",{name:"Accetta necessari",exact:true}).click();
 return {p,context,errors};
}
async function fit(p){const dims=await p.evaluate(()=>({w:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));assert.ok(dims.scroll<=dims.w+12,"Unexpected horizontal overflow");}
try{
 const buyer=await login(owner,390,savedPath),p=buyer.p,scope=p.getByTestId("industrial-service-buyer-workspace");
 await scope.waitFor({timeout:60000});
 stage="buyer-draft";
 await scope.getByRole("button",{name:"+ Nuova richiesta",exact:true}).click();
 const form=scope.getByTestId("industrial-service-draft");
 await form.getByRole("button",{name:"+ Lavorazione",exact:true}).click();
 const first=form.getByRole("group",{name:"Operazione 1",exact:true});
 await first.getByLabel("Competenza",{exact:true}).selectOption("cut_to_length");
 await first.getByLabel("Quantità",{exact:true}).fill("40");
 await first.getByLabel("Descrizione operativa",{exact:true}).fill("QA browser taglio 40 pezzi");
 for(const m of original)await first.getByRole("checkbox",{name:m.description,exact:true}).check();
 await form.getByRole("button",{name:"+ Lavorazione",exact:true}).click();
 const second=form.getByRole("group",{name:"Operazione 2",exact:true});
 await second.getByLabel("Tipo",{exact:true}).selectOption("setup");
 await second.getByLabel("Competenza",{exact:true}).selectOption("cut_to_length");
 await second.getByLabel("Quantità",{exact:true}).fill("1");
 await second.getByLabel("Descrizione operativa",{exact:true}).fill("QA browser attrezzaggio");
 for(const m of original)await second.getByRole("checkbox",{name:m.description,exact:true}).check();
 await form.getByRole("button",{name:"Salva bozza lavorazioni",exact:true}).click({trial:true,timeout:30000});
 await form.getByRole("button",{name:"Salva bozza lavorazioni",exact:true}).click();
 const review=scope.getByTestId("industrial-service-recipient-review");
 await review.waitFor({timeout:60000});
 assert.ok((await scope.getByTestId("industrial-service-disclosure").innerText()).includes("QA browser taglio 40 pezzi"));
 assert.equal(await review.getByRole("checkbox",{name:/DEMO Service QA producer/}).count(),0);
 await review.getByRole("checkbox",{name:/DEMO Service QA processor/}).check();
 const confirm=review.getByRole("button",{name:"Conferma richiesta lavorazioni",exact:true});
 assert.equal(await confirm.isEnabled(),false);
 await review.getByRole("checkbox",{name:/Confermo i 1 destinatari/}).check();
 await confirm.click();
 await scope.getByRole("heading",{name:"Offerte ricevute · lavorazioni",exact:true}).waitFor({timeout:60000});
 assert.equal(await scope.getByTestId("industrial-service-received-offer").count(),1);
 await fit(p);
 console.log("AGENTS1.C3B3 BROWSER BUYER PASS",JSON.stringify({viewport:390,operations:2,recipients:1}));
 stage="processor-quote";
 const proc=await login(processor,1440,"/commercial"),q=proc.p,inbox=q.getByTestId("industrial-service-processor-inbox");
 await inbox.waitFor({timeout:60000});
 const selector=inbox.getByLabel("Richiesta",{exact:true});
 assert.equal(await selector.locator("option").count(),2,"Only active invitation; earlier B2 was revoked");
 await selector.selectOption({index:1});
 const editor=inbox.getByTestId("industrial-service-offer");
 await editor.waitFor({timeout:60000});
 for(const [i,qty,rate] of [[1,"40","3,50"],[2,"1","60"]]){
   const row=editor.getByRole("group",{name:"Riga "+i,exact:true});
   await row.getByLabel("Risposta",{exact:true}).selectOption("quoted");
   await row.getByLabel("Quantità offerta",{exact:true}).fill(qty);
   await row.getByLabel(/Prezzo \(/).fill(rate);
 }
 assert.match(await editor.innerText(),/200,00/);
 const submit=editor.getByRole("button",{name:"Conferma offerta",exact:true});
 assert.equal(await submit.isEnabled(),false);
 await editor.getByRole("button",{name:"Salva bozza",exact:true}).click();
 const checked=editor.getByRole("checkbox",{name:/Ho verificato la bozza salvata/});
 await checked.check({timeout:60000});
 await submit.click();
 await editor.getByRole("region",{name:"Storico revisioni",exact:true}).getByText("Revisione 1",{exact:true}).waitFor({timeout:60000});
 await fit(q);assert.deepEqual(proc.errors,[]);
 stage="buyer-received-offer";
 await scope.getByRole("button",{name:"Aggiorna offerte",exact:true}).click();
 const received=scope.getByTestId("industrial-service-received-offer");
 await received.getByText(/Rev\. 1/).waitFor({timeout:60000});
 assert.match(await received.innerText(),/200,00/);
 assert.equal(await received.count(),1);
 assert.deepEqual(buyer.errors,[]);
 assert.deepEqual(await source(),original);
 assert.deepEqual(await counts(),before);
 for(const name of ["product-flow1-provider.jsonl","product-flow1-provider-guard-codes.txt"])assert.ok(!existsSync(path.join(process.env.RUNNER_TEMP,name)),"Unexpected external provider path");
 console.log("AGENTS1.C3B3 BROWSER PASS",JSON.stringify({buyerViewport:390,processorViewport:1440,netServiceCents:20000,materialMutations:0,externalDispatches:0}));
}catch(e){console.error("AGENTS1.C3B3 BROWSER FAIL",stage,e?.name??"Error",String(e?.message??"").slice(0,350));throw new Error("Integrated acceptance failed at "+stage);}
finally{await browser.close();}
