/** NETWORK-UX3/COMM3: focused acceptance of the released code, ONLY in a disposable local DB.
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
  {id:"buyer",key:"end_user",label:"Utilizzatori",title:"Scopri fornitori e terzisti",suggest:["Commercianti","Terzisti"],width:390},
  {id:"producer",key:"producer",label:"Produttori",title:"Sviluppa nuovi canali e clienti",suggest:["Commercianti","Utilizzatori"],width:1440},
  {id:"trader",key:"trader_distributor",label:"Commercianti",title:"Trova clienti e partner di lavorazione",suggest:["Utilizzatori","Terzisti"],width:390},
  {id:"processor",key:"processor_service_provider",label:"Terzisti",title:"Fai incontrare capacità produttiva e domanda",suggest:["Commercianti","Utilizzatori"],width:1440},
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
let checkedRoles=0,commercialChecked=false;
async function dismiss(page){
  const dialog=page.getByRole("dialog",{name:"Cookie e privacy",exact:true});
  if(await dialog.isVisible())await dialog.getByRole("button",{name:"Accetta necessari",exact:true}).click();
}
async function login(s){
  const context=await browser.newContext({viewport:{width:s.width,height:900},locale:"it-IT",reducedMotion:"reduce",serviceWorkers:"block"});
  await context.route("**/*",route=>["127.0.0.1","localhost"].includes(new URL(route.request().url()).hostname)?route.continue():route.abort());
  const page=await context.newPage();
  const errors=[];
  page.on("pageerror",error=>errors.push(error.message));
  await page.goto(base+"/login",{waitUntil:"domcontentloaded",timeout:90000});
  await dismiss(page);
  await page.locator('input[name="email"]').fill(s.person.email);
  await page.locator('input[name="password"]').fill(s.person.password);
  await page.getByRole("button",{name:"Accedi",exact:true}).click();
  await page.waitForURL(u=>u.pathname==="/dashboard",{timeout:90000});
  await page.goto(base+search,{waitUntil:"domcontentloaded",timeout:90000});
  await dismiss(page);
  return {context,page,errors};
}
async function verifyRole(page,s){
  const panel=rolePanel(page);
  await panel.waitFor({state:"visible",timeout:90000});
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
  for(const s of specs){
    const run=await login(s);
    try{
      const p=run.page;
      await verifyRole(p,s);
      checkedRoles++;
      if(s.id==="buyer"){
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
        const add=receiver.getByRole("button",{name:"Aggiungi 2 fornitori",exact:true});
        await add.waitFor({state:"visible"});
        assert.equal(await add.isEnabled(),true,"Valid draft must allow explicit add");
        // Do not add suppliers, launch, send, email, or confirm any commercial operation.
        await receiver.getByRole("button",{name:"Annulla selezione",exact:true}).click();
        await receiver.waitFor({state:"hidden"});
        commercialChecked=true;
      }
      assert.deepEqual(run.errors,[],"Browser runtime errors for "+s.id);
      console.log("NETWORK-ROADMAP-QA ROLE PASS",s.key,s.width);
    }finally{await run.context.close();}
  }
  assert.equal(checkedRoles,4);
  assert.equal(commercialChecked,true);
  assert.equal(await count("buyer_rfq_suppliers"),beforeSuppliers,"No supplier added before explicit confirmation");
  assert.equal(await count("buyer_rfq_campaigns"),beforeCampaigns,"No RFQ created by the handoff");
  const campaign=ok(await service.from("buyer_rfq_campaigns").select("status").eq("id",buyer.rfq).single(),"buyer draft");
  assert.equal(campaign.status,"draft");
  console.log("NETWORK-ROADMAP-QA PASS: 4 declared roles, override/reset, private shortlist, real comparison, verified RFQ preview, cancellation; no RFQ changes or external requests");
}finally{await browser.close();}
