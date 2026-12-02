/** NETWORK-AGENTS1.A: four isolated industrial QA actors against released code, ONLY in a disposable local DB.
 * No hosted authentication, external requests, messages, RFQ sending or real entitlement changes.
 * Reuses DEMOTEST23 local synthetic identities and campaign fixtures.
 */
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { createClient } from "@supabase/supabase-js";
import commercialFixture from "./network-agents1-commercial-fixture.cjs";
import { runSyntheticOffers } from "./network-agents1-offers.mjs";
import { runProcessorDiscovery } from "./network-agents1-processor.mjs";

const base=process.env.DEMOTEST23_WEB_URL;
const dbUrl=process.env.NEXT_PUBLIC_SUPABASE_URL;
assert.equal(base,"http://127.0.0.1:3000");
assert.equal(dbUrl,"http://127.0.0.1:54321");
assert.equal(process.env.FLOW1_LOCAL_PROVIDER,"true");
assert.equal(process.env.NETWORK_VISUAL_FIXTURE,"true");
assert.ok(process.env.RUNNER_TEMP);
const secret=process.env.DEMOTEST23_LOCAL_SERVICE_ROLE_KEY;
const anon=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
assert.ok(secret&&anon,"Disposable local credentials required");
const options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const service=createClient(dbUrl,secret,options);
const people=JSON.parse(readFileSync(path.join(process.env.RUNNER_TEMP,"demotest23-personas.json"),"utf8"));
const specs=[
  {id:"buyer",agent:"Buyer Agent",section:"markets",key:"end_user",label:"Utilizzatori",title:"Scopri fornitori e terzisti",suggest:["Commercianti","Terzisti"],width:390},
  {id:"producer",agent:"Producer Agent",section:"products",key:"producer",label:"Produttori",title:"Sviluppa nuovi canali e clienti",suggest:["Commercianti","Utilizzatori"],width:1440},
  {id:"trader",agent:"Distributor Agent",section:"stock",key:"trader_distributor",label:"Commercianti",title:"Trova clienti e partner di lavorazione",suggest:["Utilizzatori","Terzisti"],width:390},
  {id:"processor",agent:"Processor Agent",section:"facilities",key:"processor_service_provider",label:"Terzisti",title:"Fai incontrare capacità produttiva e domanda",suggest:["Commercianti","Utilizzatori"],width:1440},
].map((s,i)=>({...s,person:people.find(p=>p.id===s.id),
  company:"00000000-0000-4000-8000-0000000a920"+(i+1),
  name:"DEMO Net Roadmap "+s.label,
  domain:"net-roadmap-"+s.id+".example.test"}));
function ok(result,label){
  assert.ifError(result.error);
  assert.notEqual(result.data,undefined,label);
  return result.data;
}
async function rpc(client,name,args){return ok(await client.rpc(name,args),name);}
async function count(table){const r=await service.from(table).select("id",{count:"exact",head:true});assert.ifError(r.error);return r.count;}
// QA readback clients must never revoke the browser actor's independent session.
// Supabase signOut defaults to global; always close only this disposable session.
async function closeLocalSession(db){assert.ifError((await db.auth.signOut({scope:"local"})).error);}
const now=new Date();
for(const s of specs){
  const p=s.person;
  assert.ok(p&&p.org&&p.userId,"Missing synthetic identity");
  assert.ok(p.email.endsWith("@example.test")&&s.domain.endsWith(".example.test"),"Synthetic accounts only");
  const existing=ok(await service.from("organization_network_company_links").select("id")
    .eq("organization_id",p.org).eq("link_status","active"),"existing link");
  assert.equal(existing.length,0,"Never replace an existing company link");
  ok(await service.from("network_companies").insert({
    id:s.company,legal_name:s.name,country_code:"IT",website_url:"https://"+s.domain,
    website_domain:s.domain,description:"Synthetic Network roadmap acceptance company",
    publication_status:"published",claimed_status:"claimed",verification_status:"unverified",
  }),"company fixture");
  const claim=ok(await service.from("network_company_claims").insert({
    network_company_id:s.company,organization_id:p.org,requested_by:p.userId,
    status:"approved",reviewed_by:p.userId,reviewed_at:now.toISOString(),
    proof_method:"manual_review",proof_status:"verified",proof_verified_by:p.userId,proof_verified_at:now.toISOString(),
  }).select("id").single(),"local claim");
  ok(await service.from("organization_network_company_links").insert({
    organization_id:p.org,network_company_id:s.company,claim_id:claim.id,
    linked_by:p.userId,link_status:"active",
  }),"local active link");
  ok(await service.from("organization_product_entitlement_events").insert({
    organization_id:p.org,product_key:"network_access",event_type:"granted",
    source_kind:"pilot",source_reference:"NETWORK-ROADMAP-QA-local-only",
    idempotency_key:"network.roadmap.qa."+s.id,actor_authority_type:"system",
    metadata:{synthetic:true,no_production:true},
  }),"local-only entitlement");
  const client=createClient(dbUrl,anon,options);
  assert.ifError((await client.auth.signInWithPassword({email:p.email,password:p.password})).error);
  await rpc(client,"p3_7b_set_role",{p_network_company_id:s.company,p_role_key:s.key,p_enabled:true,p_is_primary:true});
  const role=await rpc(client,"netux11_free_directory",{p_organization_id:p.org,p_query:null,p_role:null,p_region:null,p_limit:1});
  assert.equal(role.viewer_role,s.key,"Actual declared role mismatch: "+s.id);
  if(s.id==="producer"||s.id==="trader"){
    ok(await service.from("network_contacts").insert({
      company_id:s.company,contact_type:"sales",display_name:"Synthetic company contact",
      email:"sales@"+s.domain,publication_status:"published",
      privacy_classification:"company_channel",privacy_legal_basis:"not_applicable_company_data",
      lia_status:"not_required",art14_status:"not_required",privacy_reviewed_by:p.userId,
      privacy_reviewed_at:now.toISOString(),privacy_review_expires_at:new Date(now.getTime()+86400000).toISOString(),
      privacy_review_note:"Disposable local fixture, no real company or outreach.",
    }),"local contact fixture");
  }
  await closeLocalSession(client);
}
const buyer=specs[0].person;
const suppliers=specs.filter(s=>s.id==="producer"||s.id==="trader");
const client=createClient(dbUrl,anon,options);
assert.ifError((await client.auth.signInWithPassword({email:buyer.email,password:buyer.password})).error);
const reach=await rpc(client,"netcontact1_rfq_reachability",{p_organization_id:buyer.org,p_company_ids:suppliers.map(s=>s.company)});
assert.equal(reach.contract,"netcontact1-reach-v1");
for(const s of suppliers)assert.ok(reach.items.some(x=>x.company_id===s.company&&["platform","email"].includes(x.channel)),"Fixture must really be reachable: "+s.id);
await closeLocalSession(client);

const beforeSuppliers=await count("buyer_rfq_suppliers");
const beforeCampaigns=await count("buyer_rfq_campaigns");
const browser=await chromium.launch({channel:"chrome",headless:true});
const search="/network?country=IT&q="+encodeURIComponent("DEMO Net Roadmap");
const rolePanel=p=>p.getByTestId("network-compact-persona");
const selection=p=>p.getByTestId("network-rfq-selection-bar");
const compare=p=>p.getByTestId("network-supplier-comparison");
const row=(p,s)=>p.locator('[id="directory-company-'+s.company+'"]');
const checkbox=(p,s)=>p.locator('input[form="network-rfq-selection"][name="supplier"][value="'+s.company+'"]');
// Default acceptance always covers all four. Buyer-only is an explicit QA follow-up,
 // never a full-suite PASS. All four disposable companies remain seeded.
const scope=process.env.NETWORK_AGENTS1_SCOPE??"all";
assert.ok(["all","buyer","commercial","offers","processor"].includes(scope),"Unknown QA scope");
const processorScope=scope==="processor";
const offers=scope==="offers";
const commercial=scope==="commercial"||offers;
if(commercial)assert.equal(process.env.CI,"true");
const activeSpecs=scope==="all"?specs:specs.filter(s=>s.id==="buyer");
const beforeSnapshots=await count("buyer_distintas");
const beforeDispatches=await count("buyer_rfq_dispatches");
const beforeDeliveries=await count("buyer_distinta_deliveries");
const beforeQuotes=await count("buyer_rfq_quotes");
let scenario=null,quotesChecked=false;
console.log("NETWORK-AGENTS1 SCOPE",scope,activeSpecs.length);
let checkedRoles=0,commercialChecked=false;
const reports=[];
const ids=new Set(specs.map(s=>s.company));
const roleByLabel=Object.fromEntries(specs.map(s=>[s.label,s]));
// Probe precisely the same authorized SQL contracts used by the compact reader.
// This distinguishes fixture/access failures from UI regressions without guessing.
async function probe(s){
  const scoped=createClient(dbUrl,anon,options);
  assert.ifError((await scoped.auth.signInWithPassword({email:s.person.email,password:s.person.password})).error);
  try{
    const org={p_organization_id:s.person.org};
    const access=await rpc(scoped,"pa1_3_network_access_state",org);
    assert.equal(access.can_access_network,true,"Local Network access not entitled: "+s.id);
    const pro=await rpc(scoped,"netpro1b_access_state",org);
    assert.equal(pro.legacy_full_network,true,"Local PRO access mismatch: "+s.id);
    const view=await rpc(scoped,"netux11_free_directory",{...org,p_query:null,p_role:null,p_region:null,p_limit:1});
    assert.equal(view.viewer_role,s.key,"Actual role readback");
    const browseArgs={...org,p_access:"pro",p_source:"published",p_query:"DEMO Net Roadmap",p_role:null,p_region:null,p_persona:s.key,p_page:1,p_limit:18};
    // Restored production facade: actual JWT must still be checked in the private guard.
    const foreign=specs.find(other=>other.id!==s.id);
    for(const mode of ["free","pro"]){
      const denied=await scoped.rpc("netlaunch4b_browse_page",{...browseArgs,p_access:mode,p_organization_id:foreign.person.org});
      assert.equal(denied.error?.code,"42501","Foreign tenant must be denied: "+mode);
    }
    const anonymous=createClient(dbUrl,anon,options);
    const denied=await anonymous.rpc("netlaunch4b_browse_page",browseArgs);
    assert.ok(denied.error&&!denied.data,"Anonymous caller must not receive directory data");
    const free=await rpc(scoped,"netlaunch4b_browse_page",{...browseArgs,p_access:"free"});
    assert.equal(free.contract,"netlaunch4b-page-v1");
    assert.ok(free.items.some(x=>x.id===s.company),"Own active tenant must retain Free browse");
    const browse=await rpc(scoped,"netlaunch4b_browse_page",browseArgs);
    assert.equal(browse.contract,"netlaunch4b-page-v1");
    assert.equal(browse.source,"published");
    assert.equal(typeof browse.total,"number");
    assert.equal(typeof browse.has_more,"boolean");
    assert.ok(Number.isInteger(browse.page)&&Number.isInteger(browse.page_size));
    assert.ok(Array.isArray(browse.items));
    for(const id of ids)assert.ok(browse.items.some(x=>x.id===id),"Published synthetic fixture missing from browse: "+id);
    console.log("NETWORK-AGENTS1 PREFLIGHT PASS",s.agent,JSON.stringify({role:view.viewer_role,pro:pro.legacy_full_network,total:browse.total,pageSize:browse.page_size}));
  }finally{await closeLocalSession(scoped);}
}
async function diagnose(run,s,stage){
  if(!run)return;
  const page=run.page;
  const state=await page.evaluate(()=>({path:location.pathname,queryKeys:[...new URLSearchParams(location.search).keys()],title:document.title.slice(0,100),headings:[...document.querySelectorAll("h1")].map(e=>e.textContent?.trim().slice(0,100)).slice(0,4),compact:!!document.querySelector('[data-testid="network-compact-experience"]'),persona:!!document.querySelector('[data-testid="network-compact-persona"]'),alerts:document.querySelectorAll('[role="alert"]').length,login:!!document.querySelector('input[name="password"]')})).catch(()=>({unavailable:true}));
  console.error("NETWORK-AGENTS1 DIAGNOSTIC",s.agent,stage,JSON.stringify({state,http:run.http.slice(-8),pageErrorCount:run.errors.length}));
}
async function dismiss(page){
  const dialog=page.getByRole("dialog",{name:"Cookie e privacy",exact:true});
  if(await dialog.isVisible())await dialog.getByRole("button",{name:"Accetta necessari",exact:true}).click();
}
async function session(s){
  const context=await browser.newContext({viewport:{width:s.width,height:900},locale:"it-IT",reducedMotion:"reduce",serviceWorkers:"block"});
  await context.route("**/*",route=>{
    const url=new URL(route.request().url());
    return ["127.0.0.1","localhost"].includes(url.hostname)?route.continue():route.abort();
  });
  const page=await context.newPage();
  const errors=[],http=[];
  page.on("pageerror",error=>errors.push(error.name));
  page.on("response",response=>{
    const u=new URL(response.url());
    if(response.request().isNavigationRequest())http.push({path:u.pathname,status:response.status()});
  });
  page.setDefaultTimeout(20000);
  return {context,page,errors,http};
}
async function navigate(page,route){
  const response=await page.goto(base+route,{waitUntil:"domcontentloaded",timeout:90000});
  if(response)assert.ok(response.status()<400,"HTTP "+response.status()+" on "+new URL(response.url()).pathname);
}
async function login(run,s){
  const page=run.page;
  // Same explicit next-target sign-in contract as the accepted UX1.D browser test.
  await navigate(page,"/login?next="+encodeURIComponent(search));
  await dismiss(page);
  await page.locator('input[name="email"]').fill(s.person.email);
  await page.locator('input[name="password"]').fill(s.person.password);
  await page.getByRole("button",{name:"Accedi",exact:true}).click();
  await page.waitForURL(u=>u.pathname==="/network"&&u.searchParams.get("q")==="DEMO Net Roadmap",{timeout:90000});
  await dismiss(page);
}
async function verifySuggestedDiscovery(page,s){
  const label=s.suggest[0],target=roleByLabel[label];
  await rolePanel(page).getByRole("link",{name:label+" →",exact:true}).click();
  await page.waitForURL(u=>u.searchParams.get("role")===target.key);
  assert.equal(new URL(page.url()).searchParams.get("country"),"IT");
  assert.equal(new URL(page.url()).searchParams.get("q"),"DEMO Net Roadmap");
  await row(page,target).waitFor({state:"visible"});
  for(const other of specs.filter(x=>x.key!==target.key))assert.equal(await row(page,other).count(),0,"Role filter leaked another synthetic role");
  await page.goBack({waitUntil:"domcontentloaded"});
  await page.waitForURL(u=>u.pathname==="/network"&&!u.searchParams.has("role"));
  await verifyRole(page,s);
}
async function localActor(person){
  const db=createClient(dbUrl,anon,options);
  assert.ifError((await db.auth.signInWithPassword({email:person.email,password:person.password})).error);
  return db;
}
async function commercialLines(db,id){
  const lines=ok(await db.from("buyer_distinta_lines").select("line_position,description,standard_code,grade_code,quantity_mode,quantity,bar_length_m,line_meters,line_tonnes,target_eur_t").eq("distinta_id",id).order("line_position"),"private saved lines");
  assert.equal(lines.length,2);
  assert.deepEqual(lines.map(x=>x.line_position),[1,2]);
  for(const [i,line] of lines.entries()){
    assert.equal(line.standard_code,"EN 10219");assert.equal(line.grade_code,"S355J2H");
    assert.equal(line.quantity_mode,"bars");assert.equal(Number(line.quantity),20);
    assert.equal(Number(line.bar_length_m),3);assert.equal(Number(line.line_meters),60);
    assert.ok(Number(line.line_tonnes)>0);assert.equal(line.target_eur_t,null);
    assert.match(line.description,i===0?/100\s*[x×]\s*100\s*[x×]\s*5/i:/120\s*[x×]\s*80\s*[x×]\s*4/i);
  }
  return lines;
}
async function createCommercialDraft(page){
  await navigate(page,"/commercial?compose=1&method=ai#commercial-ai-intake");
  await dismiss(page);
  const composer=page.locator("#distinta-smart-box");
  await composer.waitFor({state:"visible",timeout:60000});
  await composer.fill(commercialFixture.text);
  await page.getByRole("button",{name:"Analizza la richiesta con AI"}).click();
  const articles=page.locator(".rfqai3-candidate");
  await articles.first().waitFor({state:"visible",timeout:60000});
  assert.equal(await articles.count(),2,"Two synthetic proposed rows");
  assert.equal(await page.getByTestId("distinta-sheet").count(),0,"No unapproved rows in bill");
  for(let i=1;i<=2;i++)await page.getByRole("article",{name:"Articolo AI "+i,exact:true}).locator('input[type="checkbox"]').check();
  await page.getByRole("button",{name:"Inserisci 2 articoli nella distinta",exact:true}).click();
  await page.waitForFunction(()=>document.querySelectorAll('[data-testid="distinta-sheet-lines"] > li').length===2);
  const live=page.getByTestId("distinta-sheet");
  await live.getByLabel("Nome della distinta").fill(commercialFixture.title);
  await live.getByRole("button",{name:"Salva solo la distinta",exact:true}).click();
  const savedLink=live.getByTestId("comm-rfq-saved-distinta-link");
  await savedLink.waitFor({state:"visible",timeout:60000});
  const href=await savedLink.getAttribute("href");
  assert.match(href,/^\/rfq-hub\/distinte\/[0-9a-f-]{36}$/i);
  const id=href.split("/").at(-1);
  const db=await localActor(buyer);
  try{
    const snapshot=ok(await db.from("buyer_distintas").select("id,owner_user_id,organization_id,title,line_count,total_meters,total_tonnes").eq("id",id).single(),"own snapshot");
    assert.equal(snapshot.organization_id,buyer.org);assert.equal(snapshot.owner_user_id,buyer.userId);
    assert.equal(snapshot.title,commercialFixture.title);assert.equal(snapshot.line_count,2);
    assert.equal(Number(snapshot.total_meters),120);assert.ok(Number(snapshot.total_tonnes)>0);
    const lines=await commercialLines(db,id);
    assert.equal(await count("buyer_rfq_campaigns"),beforeCampaigns,"Private save alone must not create RFQ");
    assert.equal(await count("buyer_rfq_dispatches"),beforeDispatches);
    assert.equal(await count("buyer_distinta_deliveries"),beforeDeliveries);
    await savedLink.click();
    await page.waitForURL(u=>u.pathname==="/rfq-hub/distinte/"+id);
    await page.getByRole("button",{name:"Avvia RFQ multi-fornitore",exact:true}).click();
    await page.waitForURL(u=>/^\/rfq-hub\/[0-9a-f-]{36}$/i.test(u.pathname),{timeout:60000});
    const rfqId=new URL(page.url()).pathname.split("/").at(-1);
    const draft=ok(await db.from("buyer_rfq_campaigns").select("id,source_distinta_id,organization_id,owner_user_id,status,launched_at").eq("id",rfqId).single(),"new own draft");
    assert.equal(draft.source_distinta_id,id);assert.equal(draft.organization_id,buyer.org);
    assert.equal(draft.owner_user_id,buyer.userId);assert.equal(draft.status,"draft");assert.equal(draft.launched_at,null);
    assert.equal(await count("buyer_rfq_suppliers"),beforeSuppliers,"Draft starts without suppliers");
    console.log("NETWORK-AGENTS1.C1 DISTINTA PASS",JSON.stringify({rows:2,bars:40,meters:120,ai:"deterministic-local",draft:true}));
    return {id,rfqId,lines};
  }finally{await closeLocalSession(db);}
}
async function verifyCommercialDraft(page){
  const db=await localActor(buyer);
  try{
    const campaign=ok(await db.from("buyer_rfq_campaigns").select("source_distinta_id,status,launched_at,organization_id").eq("id",scenario.rfqId).single(),"own RFQ");
    assert.equal(campaign.source_distinta_id,scenario.id);assert.equal(campaign.organization_id,buyer.org);
    assert.equal(campaign.status,"draft");assert.equal(campaign.launched_at,null);
    assert.deepEqual(await commercialLines(db,scenario.id),scenario.lines,"RFQ handoff must preserve immutable source lines");
    const persisted=ok(await db.from("buyer_rfq_suppliers").select("supplier_network_company_id,supplier_name,status,identity_source,delivery_channel,supplier_email_normalized,sent_at,provider_message_id").eq("rfq_id",scenario.rfqId),"buyer suppliers");
    assert.equal(persisted.length,2);
    assert.deepEqual(persisted.map(r=>r.supplier_network_company_id).sort(),suppliers.map(s=>s.company).sort());
    for(const r of persisted){
      assert.equal(r.status,"draft");assert.equal(r.identity_source,"network_company");
      assert.ok(["platform","email","both"].includes(r.delivery_channel));
      assert.ok(!r.supplier_email_normalized||r.supplier_email_normalized.endsWith(".example.test"));
      assert.equal(r.sent_at,null);assert.equal(r.provider_message_id,null);
    }
    await page.getByRole("heading",{level:1,name:commercialFixture.title,exact:true}).waitFor({timeout:60000});
    const body=await page.locator("body").innerText();
    for(const s of suppliers)assert.ok(body.includes(s.name),"RFQ detail must show "+s.id);
    console.log("NETWORK-AGENTS1.C1 HANDOFF PASS",JSON.stringify({selected:2,persisted:2,rows:2,dispatches:0}));
  }finally{await closeLocalSession(db);}
  for(const s of specs.filter(s=>s.id!=="buyer")){
    const other=await localActor(s.person);
    try{
      for(const [table,column,id] of [["buyer_distintas","id",scenario.id],["buyer_distinta_lines","distinta_id",scenario.id],["buyer_rfq_campaigns","id",scenario.rfqId]]){
        const result=ok(await other.from(table).select("id").eq(column,id),"other tenant isolation");
        assert.equal(result.length,0,"Private buyer data leaked to "+s.id+" in "+table);
      }
      console.log("NETWORK-AGENTS1.C1 ISOLATION PASS",s.agent);
    }finally{await closeLocalSession(other);}
  }
}
async function verifyOwnWorkspace(page,s){
  await navigate(page,"/network/manage#summary");
  await page.getByRole("heading",{level:1,name:s.name,exact:true}).waitFor();
  const summary=page.getByTestId("company-role-summary");
  await summary.waitFor();
  assert.equal(await summary.getAttribute("data-industrial-role"),s.key);
  const nav=page.getByRole("navigation",{name:"Gestione azienda",exact:true});
  assert.equal(new Set(await nav.locator("a").evaluateAll(links=>links.map(a=>a.getAttribute("href")))).size,10);
  const link=nav.locator('a[href="#'+s.section+'"]');
  await link.click();
  await page.locator("#company-panel-"+s.section).waitFor({state:"visible"});
  assert.equal(await link.getAttribute("aria-current"),"page");
  const publicLink=page.getByRole("link",{name:"Vedi profilo nel Network",exact:true});
  assert.equal(await publicLink.getAttribute("href"),"/network/"+s.company);
  await publicLink.click();
  await page.waitForURL(u=>u.pathname==="/network/"+s.company);
  await page.getByTestId("network-profile-ux1a").getByRole("heading",{level:1,name:s.name,exact:true}).waitFor();
  const metrics=await page.evaluate(()=>({w:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));
  assert.ok(metrics.scroll<=metrics.w+12,"Unexpected company profile horizontal overflow");
}
async function verifyRole(page,s){
  const panel=rolePanel(page);
  await panel.waitFor({state:"visible",timeout:30000});
  await panel.getByText(s.title,{exact:true}).waitFor();
  await panel.getByText("Ruolo azienda: "+s.label,{exact:true}).waitFor();
  const nav=panel.getByRole("navigation",{name:"Cambia prospettiva di ricerca"});
  assert.equal(await nav.getByRole("link").count(),4);
  assert.equal(await nav.getByRole("link",{name:s.label,exact:true}).getAttribute("aria-current"),"page");
  for(const label of s.suggest)await panel.getByRole("link",{name:label+" →",exact:true}).waitFor();
  const strip=page.getByTestId("network-producers-entry");
  await strip.getByText("Network PRO · Accesso Network completo",{exact:true}).waitFor();
  const metrics=await page.evaluate(()=>({w:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));
  assert.ok(metrics.scroll<=metrics.w+12,"Unexpected horizontal page overflow: "+s.id);
}
try{
  if(processorScope){
    await runProcessorDiscovery({specs,localActor,closeLocalSession,session,login,navigate,dismiss,row});
    assert.equal(await count("buyer_distintas"),beforeSnapshots,"Processor discovery creates no material snapshot");
    assert.equal(await count("buyer_rfq_campaigns"),beforeCampaigns,"No RFQ campaign");
    assert.equal(await count("buyer_rfq_suppliers"),beforeSuppliers,"No material recipient");
    assert.equal(await count("buyer_rfq_dispatches"),beforeDispatches,"No dispatch");
    assert.equal(await count("buyer_distinta_deliveries"),beforeDeliveries,"No delivery");
    assert.equal(await count("buyer_rfq_quotes"),beforeQuotes,"No false material quote");
    for(const name of ["product-flow1-provider.jsonl","product-flow1-provider-guard-codes.txt"])assert.ok(!existsSync(path.join(process.env.RUNNER_TEMP,name)),"Unexpected email provider attempt");
    console.log("NETWORK-AGENTS1.C3A PASS",JSON.stringify({scope,actors:2,serviceDiscovery:true,materialMutations:0,dispatches:0,serviceQuotation:"not-tested"}));
  }else{
  for(const s of activeSpecs){
    let run,stage="preflight";
    const started=Date.now();
    try{
      await probe(s);
      stage="login";run=await session(s);await login(run,s);
      const p=run.page;
      if(commercial){
        stage="commercial-create-distinta-draft";scenario=await createCommercialDraft(p);
        stage="commercial-network-session-continuity";
        // Same browser context, no relogin or session injection after API readback.
        await navigate(p,search);
        const returned=new URL(p.url());
        assert.equal(returned.pathname,"/network","Buyer session lost after private readback");
        assert.equal(returned.searchParams.get("country"),"IT");
        assert.equal(returned.searchParams.get("q"),"DEMO Net Roadmap");
        assert.equal(await p.locator('input[name="password"]').count(),0,"Unexpected login redirect");
        await dismiss(p);
        await rolePanel(p).waitFor({state:"visible",timeout:30000});
        console.log("NETWORK-AGENTS1.C1 SESSION PASS",JSON.stringify({sameBrowserContext:true,relogin:false,path:returned.pathname}));
      }else{
        stage="declared-role";await verifyRole(p,s);
        stage="suggested-discovery";await verifySuggestedDiscovery(p,s);
      }
      checkedRoles++;
      if(s.id==="buyer"){
        stage="buyer-override-and-rfq-preview";
        if(!commercial){
        const panel=rolePanel(p);
        await panel.getByRole("navigation").getByRole("link",{name:"Produttori",exact:true}).click();
        await p.waitForURL(u=>u.searchParams.get("persona")==="producer");
        await panel.getByText(specs[1].title,{exact:true}).waitFor();
        await panel.getByText("Ruolo azienda: Utilizzatori",{exact:true}).waitFor();
        let url=new URL(p.url());
        assert.equal(url.searchParams.get("country"),"IT");
        assert.equal(url.searchParams.get("q"),"DEMO Net Roadmap");
        await panel.getByRole("link",{name:"Ripristina prospettiva",exact:true}).click();
        await p.waitForURL(u=>!u.searchParams.has("persona"));
        await verifyRole(p,s);
        }
        stage=commercial?"commercial-network-selection":"buyer-compare-and-shortlist";
        for(const target of suppliers){
          await row(p,target).waitFor({state:"visible",timeout:90000});
          await checkbox(p,target).check();
        }
        await selection(p).getByRole("button",{name:"Confronta",exact:true}).click();
        await compare(p).waitFor();
        assert.equal(await compare(p).locator("tbody tr").count(),2);
        for(const target of suppliers)await compare(p).getByRole("link",{name:target.name,exact:true}).waitFor();
        await selection(p).getByRole("button",{name:"Chiudi confronto",exact:true}).click();
        for(const target of suppliers){
          const save=row(p,target).getByTestId("network-save-toggle");
          await save.click();
          await p.waitForFunction(id=>{
            const b=document.getElementById("directory-company-"+id)?.querySelector('[data-testid="network-save-toggle"]');
            return b?.getAttribute("aria-pressed")==="true"&&!b.hasAttribute("data-pending");
          },target.company);
        }
        await p.getByTestId("network-shortlist-link").click();
        await p.waitForURL(u=>u.pathname==="/network/saved");
        const saved=p.getByTestId("network-saved-list");
        for(const target of suppliers){
          await saved.getByRole("link",{name:"Apri profilo di "+target.name,exact:true}).waitFor();
          await checkbox(p,target).check();
        }
        await selection(p).getByRole("button",{name:"Distinta / RFQ →",exact:true}).click();
        await p.waitForURL(u=>u.pathname==="/rfq-hub"&&u.searchParams.get("from")==="network",{timeout:90000});
        const receiver=p.getByTestId("rfq-network-supplier-receiver");
        await receiver.waitFor({state:"visible",timeout:90000});
        for(const target of suppliers)await receiver.getByText(target.name,{exact:true}).waitFor({timeout:90000});
        // A visible preview is not yet a selected draft or a completed transition.
        // Select the actual fixture via the same UI a buyer uses; never inject state.
        stage="buyer-select-own-draft";
        const picker=receiver.getByRole("combobox");
        const targetRfq=commercial?scenario.rfqId:buyer.rfq;
        await picker.locator('option[value="'+targetRfq+'"]').waitFor({state:"attached"});
        const targets=await picker.locator("option").evaluateAll(options=>options.map(o=>o.value).filter(Boolean));
        for(const other of specs.filter(x=>x.id!=="buyer")){
          assert.ok(!targets.includes(other.person.rfq),"Foreign draft exposed to buyer");
        }
        await picker.selectOption({value:targetRfq});
        assert.equal(await picker.inputValue(),targetRfq,"Buyer must select the known own draft");
        const add=receiver.getByRole("button",{name:"Aggiungi 2 fornitori",exact:true});
        stage="buyer-explicit-add-readiness";
        // Trial checks real actionability after React completes its transition;
        // it does not dispatch the click or mutate RFQ state.
        await add.click({trial:true,timeout:20000});
        assert.equal(await add.isEnabled(),true,"Valid selected draft must allow explicit add");
        console.log("NETWORK-AGENTS1 BUYER PREVIEW PASS",JSON.stringify({targets:targets.length,selectedOwnDraft:true,suppliers:suppliers.length,actionable:true}));
        if(commercial){
          stage="commercial-confirm-local-suppliers";
          assert.equal(await count("buyer_rfq_suppliers"),beforeSuppliers,"No mutation before explicit add");
          await add.click();
          await receiver.getByText("2 fornitori aggiunti alla RFQ. Nessun invio è partito.",{exact:true}).waitFor({timeout:60000});
          await receiver.getByRole("link",{name:"Apri la RFQ e rivedi i destinatari →",exact:true}).click();
          await p.waitForURL(u=>u.pathname==="/rfq-hub/"+scenario.rfqId);
          stage="commercial-readback-and-tenant-isolation";await verifyCommercialDraft(p);
          if(offers){
            assert.equal(await count("buyer_rfq_dispatches"),beforeDispatches,"C1 must finish without dispatch");
            assert.equal(await count("buyer_distinta_deliveries"),beforeDeliveries,"C1 must finish without delivery");
            console.log("NETWORK-AGENTS1.C1 PRECONDITION PASS");
            stage="commercial-offer-simulation";
            const db=await localActor(buyer);
            try{await runSyntheticOffers({browser,page:p,buyerDb:db,scenario,suppliers,specs,localActor,closeLocalSession});quotesChecked=true;}
            finally{await closeLocalSession(db);}
          }
        }else{
          stage="buyer-cancel-preview";
          await receiver.getByRole("button",{name:"Annulla selezione",exact:true}).click();
          await receiver.waitFor({state:"hidden"});
        }
        commercialChecked=true;
      }
      if(!commercial){stage="owned-workspace-and-public-profile";await verifyOwnWorkspace(p,s);}
      assert.deepEqual(run.errors,[],"Browser runtime errors for "+s.id);
      reports.push({agent:s.agent,result:"PASS",width:s.width,elapsedMs:Date.now()-started});
      console.log("NETWORK-AGENTS1 ROLE PASS",s.agent,s.key,s.width);
    }catch(error){
      reports.push({agent:s.agent,result:"FAIL",stage,errorType:error?.name??"Error",elapsedMs:Date.now()-started});
      console.error("NETWORK-AGENTS1 ROLE FAIL",s.agent,stage,error?.name??"Error",String(error?.message??"").slice(0,1500));
      await diagnose(run,s,stage);
    }finally{if(run)await run.context.close();}
  }
  // Always check the safety invariants, even when individual agents fail.
  console.log("NETWORK-AGENTS1 REPORT",JSON.stringify(reports));
  assert.equal(await count("buyer_rfq_dispatches"),beforeDispatches+(offers?2:0),"Only explicitly confirmed local invitations in offer scope");
  assert.equal(await count("buyer_distinta_deliveries"),beforeDeliveries,"No Distinta deliveries");
  if(commercial){
    if(!offers){
      for(const name of ["product-flow1-provider.jsonl","product-flow1-provider-guard-codes.txt"])
        assert.ok(!existsSync(path.join(process.env.RUNNER_TEMP,name)),"Unexpected email provider attempt");
    }else assert.equal(quotesChecked,true,"Both synthetic supplier offers and comparison must pass");
    assert.equal(await count("buyer_distintas"),beforeSnapshots+1,"Exactly one new source snapshot");
    assert.equal(await count("buyer_rfq_campaigns"),beforeCampaigns+1,"Exactly one new campaign");
    assert.equal(await count("buyer_rfq_suppliers"),beforeSuppliers+2,"Exactly two explicitly confirmed suppliers");
  }else{
    assert.equal(await count("buyer_rfq_suppliers"),beforeSuppliers,"No supplier added before explicit confirmation");
    assert.equal(await count("buyer_rfq_campaigns"),beforeCampaigns,"No RFQ created by the handoff");
  }
  const campaign=ok(await service.from("buyer_rfq_campaigns").select("status").eq("id",buyer.rfq).single(),"original buyer draft");
  assert.equal(campaign.status,"draft");
  assert.equal(checkedRoles,activeSpecs.length,"Every selected role/discovery journey must pass");
  assert.equal(commercialChecked,true,commercial?"Integrated commercial draft must pass":"Buyer RFQ preview/cancel must pass");
  assert.equal(reports.filter(r=>r.result==="PASS").length,activeSpecs.length,"Every selected agent must pass; no failures hidden");
  console.log(offers?"NETWORK-AGENTS1.C2 PASS":commercial?"NETWORK-AGENTS1.C1 PASS":scope==="all"?"NETWORK-AGENTS1 FULL PASS":"NETWORK-AGENTS1 BUYER-ONLY PASS",JSON.stringify({scope,roles:checkedRoles,commercialChecked,quotesChecked,rfqMutations:commercial?3:0,localDispatches:offers?2:0,externalDeliveries:0}));
  }
}finally{await browser.close();}
