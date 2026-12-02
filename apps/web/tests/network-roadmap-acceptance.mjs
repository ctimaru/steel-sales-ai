/** NETWORK-AGENTS1.A: four isolated industrial QA actors against released code, ONLY in a disposable local DB.
 * No hosted authentication, external requests, messages, RFQ sending or real entitlement changes.
 * Reuses DEMOTEST23 local synthetic identities and campaign fixtures.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { createClient } from "@supabase/supabase-js";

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
const options={auth:{persistSession:false,autoRefreshToken:false}};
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
  await client.auth.signOut();
}
const buyer=specs[0].person;
const suppliers=specs.filter(s=>s.id==="producer"||s.id==="trader");
const client=createClient(dbUrl,anon,options);
assert.ifError((await client.auth.signInWithPassword({email:buyer.email,password:buyer.password})).error);
const reach=await rpc(client,"netcontact1_rfq_reachability",{p_organization_id:buyer.org,p_company_ids:suppliers.map(s=>s.company)});
assert.equal(reach.contract,"netcontact1-reach-v1");
for(const s of suppliers)assert.ok(reach.items.some(x=>x.company_id===s.company&&["platform","email"].includes(x.channel)),"Fixture must really be reachable: "+s.id);
await client.auth.signOut();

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
assert.ok(["all","buyer"].includes(scope),"Unknown QA scope");
const activeSpecs=scope==="buyer"?specs.filter(s=>s.id==="buyer"):specs;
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
  }finally{await scoped.auth.signOut();}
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
  for(const s of activeSpecs){
    let run,stage="preflight";
    const started=Date.now();
    try{
      await probe(s);
      stage="login";run=await session(s);await login(run,s);
      const p=run.page;
      stage="declared-role";await verifyRole(p,s);
      stage="suggested-discovery";await verifySuggestedDiscovery(p,s);
      checkedRoles++;
      if(s.id==="buyer"){
        stage="buyer-override-and-rfq-preview";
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
        await picker.locator('option[value="'+buyer.rfq+'"]').waitFor({state:"attached"});
        const targets=await picker.locator("option").evaluateAll(options=>options.map(o=>o.value).filter(Boolean));
        for(const other of specs.filter(x=>x.id!=="buyer")){
          assert.ok(!targets.includes(other.person.rfq),"Foreign draft exposed to buyer");
        }
        await picker.selectOption({value:buyer.rfq});
        assert.equal(await picker.inputValue(),buyer.rfq,"Buyer must select the known own draft");
        const add=receiver.getByRole("button",{name:"Aggiungi 2 fornitori",exact:true});
        stage="buyer-explicit-add-readiness";
        // Trial checks real actionability after React completes its transition;
        // it does not dispatch the click or mutate RFQ state.
        await add.click({trial:true,timeout:20000});
        assert.equal(await add.isEnabled(),true,"Valid selected draft must allow explicit add");
        console.log("NETWORK-AGENTS1 BUYER PREVIEW PASS",JSON.stringify({targets:targets.length,selectedOwnDraft:true,suppliers:suppliers.length,actionable:true}));
        // Do not add suppliers, launch, send, email, or confirm any commercial operation.
        stage="buyer-cancel-preview";
        await receiver.getByRole("button",{name:"Annulla selezione",exact:true}).click();
        await receiver.waitFor({state:"hidden"});
        commercialChecked=true;
      }
      stage="owned-workspace-and-public-profile";await verifyOwnWorkspace(p,s);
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
  assert.equal(await count("buyer_rfq_suppliers"),beforeSuppliers,"No supplier added before explicit confirmation");
  assert.equal(await count("buyer_rfq_campaigns"),beforeCampaigns,"No RFQ created by the handoff");
  const campaign=ok(await service.from("buyer_rfq_campaigns").select("status").eq("id",buyer.rfq).single(),"buyer draft");
  assert.equal(campaign.status,"draft");
  assert.equal(checkedRoles,activeSpecs.length,"Every selected role/discovery journey must pass");
  assert.equal(commercialChecked,true,"Buyer RFQ preview/cancel must pass");
  assert.equal(reports.filter(r=>r.result==="PASS").length,activeSpecs.length,"Every selected agent must pass; no failures hidden");
  console.log(scope==="all"?"NETWORK-AGENTS1 FULL PASS":"NETWORK-AGENTS1 BUYER-ONLY PASS",JSON.stringify({scope,roles:checkedRoles,commercialChecked,rfqMutations:0}));
}finally{await browser.close();}
