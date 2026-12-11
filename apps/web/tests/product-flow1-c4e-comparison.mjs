/** C.4.E: reuse completed FLOW1 material offers and four synthetic GoTrue tenants.
 * Disposable local CI only; no provider/model requests or hosted data.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { createClient } from "@supabase/supabase-js";

const origin = "http://127.0.0.1:3000", url = "http://127.0.0.1:54321";
assert.equal(process.env.CI, "true");
assert.equal(process.env.INDUSTRIAL_SERVICE_LOCAL_PREVIEW, "1");
assert.equal(process.env.DEMOTEST23_WEB_URL, origin);
assert.equal(process.env.NEXT_PUBLIC_SITE_URL, origin);
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL, url);
assert.equal(process.env.FLOW1_LOCAL_PROVIDER, "true");
assert.equal(process.env.RESEND_API_KEY, "flow1-local-synthetic");
assert.equal(process.env.PGPASSWORD, "postgres");
assert.ok(!process.env.VERCEL_ENV && process.env.VERCEL !== "1");
const temp = process.env.RUNNER_TEMP;
assert.ok(temp && path.isAbsolute(temp) && statSync(temp).isDirectory());
const people = JSON.parse(readFileSync(path.join(temp, "demotest23-personas.json"), "utf8"));
assert.equal(people.length, 5);
const expected = {buyer:23301, producer:23302, trader:23303, processor:23304};
const id = n => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const uuid = v => typeof v === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v);
const actors = Object.fromEntries(Object.entries(expected).map(([role,org]) => {
  const p = people.find(x=>x.id===role);
  assert.ok(p && p.email === "dt23-"+role+"@example.test" && uuid(p.userId));
  assert.equal(p.org, "00000000-0000-0000-0000-"+String(org).padStart(12,"0"));
  return [role,p];
}));
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, adminKey = process.env.DEMOTEST23_LOCAL_SERVICE_ROLE_KEY;
assert.ok(key && adminKey);
const options = {auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const admin = createClient(url,adminKey,options), clients = new Map();
const visual = path.join(temp,"agents1-c4e-synthetic-visual");
mkdirSync(visual,{recursive:true,mode:0o700});
function ok(r,label) { assert.equal(r.error,null,label); return r.data; }
async function rpc(db,name,args) { return ok(await db.rpc("ags_service_"+name,args),name); }
async function denied(db,name,args) { const r=await db.rpc("ags_service_"+name,args); assert.equal(r.error?.code,"42501",name+" must deny foreign/revoked access"); }
function sql(q) { return execFileSync("psql",["-XAt","-h","127.0.0.1","-p","54322","-U","postgres","-d","postgres","-v","ON_ERROR_STOP=1","-c",q],{encoding:"utf8",stdio:["ignore","pipe","pipe"]}).trim(); }
function digest(file) { const p=path.join(temp,file); return existsSync(p)?createHash("sha256").update(readFileSync(p)).digest("hex"):null; }
function materialCents(value) {
  // Independently apply positive NUMERIC half-up per line, as RFQH7 does.
  const m=String(value).match(/^(\d+)(?:\.(\d+))?$/); assert.ok(m,"Missing/non-decimal material amount");
  const fraction=(m[2]??"").padEnd(3,"0");
  const n=Number(BigInt(m[1])*100n+BigInt(fraction.slice(0,2))+(fraction[2]>="5"?1n:0n));
  assert.ok(Number.isSafeInteger(n)&&n>0);return n;
}
function money(cents) { return (cents/100).toLocaleString("it-IT",{minimumFractionDigits:2,maximumFractionDigits:2})+" EUR"; }
async function counts() {
  const tables=["buyer_distintas","buyer_rfq_campaigns","buyer_rfq_suppliers","buyer_rfq_quotes","buyer_rfq_dispatches","buyer_distinta_deliveries","buyer_rfq_dispatch_messages"];
  return Object.fromEntries(await Promise.all(tables.map(async t=>{const r=await admin.from(t).select("id",{count:"exact",head:true});assert.equal(r.error,null,t);return [t,r.count];})));
}
async function materialSnapshot(campaign) {
  const c=ok(await admin.from("buyer_rfq_campaigns").select("*").eq("id",campaign.id).single(),"campaign readback");
  const lines=ok(await admin.from("buyer_distinta_lines").select("*").eq("distinta_id",campaign.source_distinta_id).order("line_position"),"source readback");
  const quotes=ok(await admin.from("buyer_rfq_quotes").select("*").eq("rfq_id",campaign.id).order("id"),"quote readback");
  const items=ok(await admin.from("buyer_rfq_quote_lines").select("*").in("quote_id",quotes.map(x=>x.id)).order("id"),"quote lines readback");
  const suppliers=ok(await admin.from("buyer_rfq_suppliers").select("*").eq("rfq_id",campaign.id).order("id"),"supplier readback");
  const dispatches=ok(await admin.from("buyer_rfq_dispatches").select("*").eq("rfq_id",campaign.id).order("id"),"dispatch readback");
  return {c,lines,quotes,items,suppliers,dispatches};
}
let stage="preflight", browser;
const contexts=[];
async function session(person,width,target) {
  const context=await browser.newContext({viewport:{width,height:900},locale:"it-IT",reducedMotion:"reduce",serviceWorkers:"block"});
  contexts.push(context);
  await context.route("**/*",route=>["127.0.0.1","localhost","[::1]"].includes(new URL(route.request().url()).hostname)?route.continue():route.abort());
  const page=await context.newPage();
  const errors=[];page.on("pageerror",e=>errors.push(e.name));
  const actor=person.id==="processor"?"processor":"buyer";
  stage=actor+"-browser-login";
  const targetUrl=new URL(target,origin);
  assert.equal(targetUrl.origin,origin);
  await page.goto(origin+"/login?next="+encodeURIComponent(target),{waitUntil:"domcontentloaded",timeout:90000});
  const consent=page.getByRole("dialog",{name:"Cookie e privacy",exact:true});
  if(await consent.isVisible())await consent.getByRole("button",{name:"Accetta necessari",exact:true}).click();
  await page.locator('input[name="email"]').fill(person.email);
  await page.locator('input[name="password"]').fill(person.password);
  await page.getByRole("button",{name:"Accedi",exact:true}).click();
  await page.waitForURL(u=>u.origin===origin&&u.pathname===targetUrl.pathname,{timeout:90000});
  if(await consent.isVisible())await consent.getByRole("button",{name:"Accetta necessari",exact:true}).click();
  console.log("C4E BROWSER LOGIN PASS",actor,width);
  return {page,context,errors};
}
async function fit(page) { const x=await page.evaluate(()=>[document.documentElement.clientWidth,document.documentElement.scrollWidth]);assert.ok(x[1]<=x[0]+12,"Document overflow"); }
async function tab(panel,name) {
  await panel.page().locator('[data-testid="commercial-offer-decision"][data-decision-ready="true"]').waitFor({state:"visible",timeout:60000});
  const control=panel.getByRole("button",{name,exact:true});
  await control.click();
  await control.and(panel.page().locator('[aria-pressed="true"]')).waitFor({state:"visible",timeout:10000});
}
try {
  assert.equal(sql("select count(*) from supabase_migrations.schema_migrations where version in ('20261202124930','20261202130838')"),"2");
  assert.equal(sql("select count(*) from industrial_service_private.pilot_admissions"),"0","Fresh local service admissions only");
  for(const [role,p] of Object.entries(actors)) {
    const db=createClient(url,key,options);ok(await db.auth.signInWithPassword({email:p.email,password:p.password}),"Local actor login");
    const user=ok(await db.auth.getUser(),"Local actor identity").user;assert.equal(user.id,p.userId);clients.set(role,db);
  }
  const buyer=clients.get("buyer"),processor=clients.get("processor"),producer=clients.get("producer"),trader=clients.get("trader");
  stage="workspace-notification-read-only-transport";
  // Compare the same authorized notification snapshot using the new GET
  // transport and historical POST transport; no mutation or bypass.
  const inboxArgs={p_organization_id:actors.buyer.org,p_filter:"all",p_limit:5,p_offset:0};
  const inboxPost=ok(await buyer.rpc("nc31_workspace_notifications_read",inboxArgs),"Existing workspace notification read");
  const inboxGet=ok(await buyer.rpc("nc31_workspace_notifications_read",inboxArgs,{get:true}).setHeader("Cache-Control","no-store, no-cache"),"Read-only workspace notification GET");
  assert.deepEqual(inboxGet,inboxPost,"GET and POST must return the same authorized notification snapshot");
  assert.equal((await processor.rpc("nc31_workspace_notifications_read",inboxArgs,{get:true})).error?.code,"42501","Foreign notification GET must be denied");
  console.log("C5C NOTIFICATION READ TRANSPORT PASS",JSON.stringify({getMatchesPost:true,foreignDenied:true}));
  const campaigns=ok(await buyer.from("buyer_rfq_campaigns").select("id,title,status,source_distinta_id,owner_user_id,organization_id").in("title",["FLOW1 E2E LOCAL 1440","FLOW1 E2E LOCAL 390"]),"Existing FLOW1 campaigns");
  assert.equal(campaigns.length,2);assert.ok(campaigns.every(c=>uuid(c.id)&&uuid(c.source_distinta_id)&&c.owner_user_id===actors.buyer.userId&&c.organization_id===actors.buyer.org));
  const campaign=campaigns.find(c=>c.title.endsWith("1440")),other=campaigns.find(c=>c.title.endsWith("390"));
  assert.notEqual(campaign.source_distinta_id,other.source_distinta_id);assert.ok(["launched","collecting"].includes(campaign.status));
  const rfqPath="/rfq-hub/"+campaign.id,snapshot=campaign.source_distinta_id;
  const comparison=ok(await buyer.rpc("rfqh5_quote_comparison",{p_rfq_id:campaign.id}),"Authorized material RPC");
  assert.equal(comparison.summary.complete_offer_count,2);assert.equal(comparison.suppliers.length,2);assert.equal(comparison.lines.length,2);
  const totals=comparison.suppliers.map(s=>{
    const q=comparison.lines.map(l=>l.quotes.filter(x=>x.quote_id===s.quote_id));
    assert.ok(q.every(a=>a.length===1&&a[0].is_full_line_coverage));
    return {key:s.quote_id+":"+s.revision_no,cents:q.reduce((sum,a)=>sum+materialCents(a[0].line_offer_total_eur),0)};
  });
  assert.ok(totals.every(t=>Number.isSafeInteger(t.cents)));
  const before=await materialSnapshot(campaign),beforeCounts=await counts();
  assert.equal(before.lines.length,2);assert.equal(before.quotes.length,2);
  const providerFiles=["product-flow1-provider.jsonl","product-flow1-provider-guard-codes.txt"];
  const providerBefore=providerFiles.map(digest);assert.ok(providerBefore[0],"FLOW1 synthetic provider evidence missing");
  const request=id(8401),cut=id(8402),setup=id(8403),company=id(8411);
  const sourceIds=before.lines.map(l=>l.id);
  const lines=[{id:cut,kind:"operation",capabilityKey:"cut_to_length",description:"C4E QA taglio",unit:"piece",quantity:"40",sourceLineIds:sourceIds},{id:setup,kind:"setup",capabilityKey:"cut_to_length",description:"C4E QA attrezzaggio",unit:"lot",quantity:"1",sourceLineIds:sourceIds}];
  stage="default-deny-and-local-fixture";
  await denied(buyer,"buyer_index",{p_org:actors.buyer.org,p_snapshot:snapshot});
  const links=ok(await admin.from("organization_network_company_links").select("id").eq("organization_id",actors.processor.org).eq("link_status","active"),"Local processor links");
  assert.equal(links.length,0,"Existing link requires fixture reconciliation");
  ok(await admin.from("network_companies").insert({id:company,legal_name:"DEMO C4E QA Processor",country_code:"IT",website_domain:"c4e-processor.example.test",website_url:"https://c4e-processor.example.test",publication_status:"published",claimed_status:"claimed",verification_status:"unverified"}),"Synthetic company");
  const now=new Date().toISOString(),p=actors.processor;
  const claim=ok(await admin.from("network_company_claims").insert({network_company_id:company,organization_id:p.org,requested_by:p.userId,status:"approved",reviewed_by:p.userId,reviewed_at:now,proof_method:"manual_review",proof_status:"verified",proof_verified_by:p.userId,proof_verified_at:now}).select("id").single(),"Synthetic claim");
  ok(await admin.from("organization_network_company_links").insert({organization_id:p.org,network_company_id:company,claim_id:claim.id,linked_by:p.userId,link_status:"active"}),"Synthetic link");
  ok(await processor.rpc("p3_7b_set_role",{p_network_company_id:company,p_role_key:"processor_service_provider",p_enabled:true,p_is_primary:true}),"Processor role");
  const facility=ok(await processor.rpc("p3_7b_upsert_facility",{p_network_company_id:company,p_facility_id:null,p_payload:{name:"DEMO C4E local cutting",facility_type:"processing",country_code:"IT",publication_status:"published"}}),"Processor facility");
  ok(await processor.rpc("p3_7b_set_facility_capability",{p_network_company_id:company,p_facility_id:facility.facility_id,p_capability_key:"cut_to_length",p_enabled:true}),"Processor capability");
  ok(await admin.from("organization_product_entitlement_events").insert({organization_id:actors.buyer.org,product_key:"network_access",event_type:"granted",source_kind:"pilot",source_reference:"C4E-local-only",idempotency_key:"agents1.c4e.local",actor_authority_type:"system",metadata:{synthetic:true}}),"Local entitlement");
  sql("insert into industrial_service_private.pilot_admissions(organization_id,area,approval_ref,approved_at,expires_at) values ('"+actors.buyer.org+"','purchasing','LOCAL C4E SYNTHETIC',statement_timestamp(),statement_timestamp()+interval '1 hour'),('"+p.org+"','commercial','LOCAL C4E SYNTHETIC',statement_timestamp(),statement_timestamp()+interval '1 hour')");
  stage="release-same-snapshot";
  ok(await buyer.from("network_saved_companies").insert({organization_id:actors.buyer.org,user_id:actors.buyer.userId,network_company_id:company}),"Explicit shortlist");
  assert.equal(await rpc(buyer,"create",{p_id:request,p_snapshot:snapshot,p_lines:lines}),request);
  assert.deepEqual((await rpc(buyer,"candidates",{p_org:actors.buyer.org,p_request:request})).map(x=>x.id),[company]);
  assert.equal(await rpc(buyer,"release",{p_id:request,p_company_ids:[company],p_confirmed:true}),1);
  const released=await rpc(buyer,"buyer_read",{p_id:request});assert.equal(released.sourceSnapshotId,snapshot);assert.equal(released.recipients.length,1);
  const recipient=released.recipients[0].id;assert.ok(uuid(recipient));
  for(const actor of [producer,trader]) { await denied(actor,"buyer_read",{p_id:request});await denied(actor,"processor_read",{p_recipient:recipient}); }
  await denied(processor,"buyer_read",{p_id:request});
  stage="processor-authorized-rpc-preflight";
  const processorIndex=await rpc(processor,"processor_index",{p_org:p.org});
  assert.equal(processorIndex.length,1,"Only the reserved synthetic service invitation");
  assert.equal(processorIndex[0].id,recipient);
  assert.equal(processorIndex[0].requestId,request);
  assert.equal(processorIndex[0].lineCount,2);
  assert.equal(processorIndex[0].revisionCount,0);
  const processorDetail=await rpc(processor,"processor_read",{p_recipient:recipient});
  assert.equal(processorDetail.recipientId,recipient);
  assert.equal(processorDetail.requestId,request);
  assert.equal(processorDetail.materialOwnership,"customer_supplied");
  assert.deepEqual(processorDetail.lines.map(l=>l.id),[cut,setup]);
  assert.equal(processorDetail.draftVersion,0);
  assert.equal(processorDetail.draft,null);
  assert.deepEqual(processorDetail.revisions,[]);
  console.log("C4E PROCESSOR RPC PREFLIGHT PASS",JSON.stringify({invitations:1,operations:2,draftVersion:0}));
  stage="processor-browser-launch";
  browser=await chromium.launch({headless:true,channel:"chrome"});
  const proc=await session(p,1440,"/commercial"),inbox=proc.page.getByTestId("industrial-service-processor-inbox");
  stage="processor-browser-inbox";
  await inbox.waitFor({state:"visible",timeout:60000});
  stage="processor-browser-hydration";
  await proc.page.locator('[data-testid="industrial-service-processor-inbox"][data-service-ready="true"]').waitFor({state:"visible",timeout:60000});
  const select=inbox.getByRole("combobox",{name:"Richiesta",exact:true});
  assert.equal(await select.locator("option").count(),2);
  assert.equal(await select.locator('option[value="'+recipient+'"]').count(),1,"Actual authorized recipient");
  stage="processor-browser-open-recipient";
  await select.selectOption(recipient);
  const editor=inbox.getByTestId("industrial-service-offer");
  stage="processor-browser-editor";
  await editor.waitFor({state:"visible",timeout:60000});
  assert.equal(await select.inputValue(),recipient);
  console.log("C4E PROCESSOR EDITOR PASS",JSON.stringify({operations:2}));
  stage="processor-browser-fill-quote";
  for(const [i,qty,rate] of [[0,"40","3,50"],[1,"1","60"]]) {
    const row=editor.getByTestId("industrial-service-quote-row").nth(i);await row.waitFor({state:"visible"});
    await row.getByRole("combobox",{name:"Risposta",exact:true}).selectOption("quoted");
    await row.getByLabel("Quantità offerta",{exact:true}).fill(qty);await row.getByLabel(/Prezzo \(/).fill(rate);
  }
  assert.match(await editor.innerText(),/200,00/);
  const submit=editor.getByRole("button",{name:"Conferma offerta",exact:true});assert.equal(await submit.isEnabled(),false);
  stage="processor-browser-save";
  await editor.getByRole("button",{name:"Salva bozza",exact:true}).click();
  stage="processor-browser-confirm";
  await editor.getByRole("checkbox",{name:/Ho verificato la bozza salvata/}).check({timeout:60000});
  stage="processor-browser-submit";
  await submit.click();await editor.getByRole("region",{name:"Storico revisioni",exact:true}).getByText("Revisione 1",{exact:true}).waitFor({timeout:60000});
  await fit(proc.page);assert.deepEqual(proc.errors,[]);
  let detail=await rpc(buyer,"buyer_read",{p_id:request});const revision=detail.recipients[0].revisions[0];assert.equal(revision.offer.fullServiceTotalCents,20000);
  const serviceKey=revision.id+":"+revision.revisionNo;
  console.log("C4E PROCESSOR PASS",JSON.stringify({revision:1,fullCents:20000}));
  stage="buyer-explicit-service-selection";
  const buyerSession=await session(actors.buyer,1440,rfqPath),page=buyerSession.page;
  stage="buyer-explicit-service-selection";
  const panel=page.getByTestId("commercial-offer-decision");await panel.waitFor({state:"visible",timeout:60000});
  await tab(panel,"Lavorazioni");await panel.getByText("Seleziona esplicitamente una richiesta lavorazioni condivisa.",{exact:true}).waitFor();
  assert.equal(await panel.getByTestId("commercial-offer-row").count(),0,"No implicit selection");
  await panel.getByRole("combobox",{name:"Richiesta lavorazioni condivisa",exact:true}).selectOption(request);
  await panel.getByRole("button",{name:"Apri",exact:true}).click();
  await page.waitForURL(u=>u.searchParams.get("lavorazioni")===request,{timeout:60000});
  await panel.getByText(/Richiesta aperta: 2 operazioni/).waitFor({timeout:60000});
  await tab(panel,"Lavorazioni");
  await panel.getByRole("heading",{name:"DEMO C4E QA Processor",exact:true}).waitFor();
  assert.match(await panel.innerText(),/200,00 EUR/);
  stage="buyer-service-private-analysis";
  const assistant=page.getByTestId("commercial-offer-assistant");
  if(!await assistant.evaluate(e=>e.open))await assistant.locator("summary").click();
  await assistant.locator('[data-assistant-ready="true"]').waitFor({state:"attached",timeout:60000});
  const question=assistant.getByRole("textbox",{name:"Domanda privata",exact:true});await question.waitFor({state:"visible"});
  await assistant.getByRole("combobox",{name:"Ambito analisi",exact:true}).selectOption("service");
  const posts=[];const track=r=>{if(r.method()==="POST")posts.push("POST");};page.on("request",track);
  try { await question.fill("Quale offerta completa costa meno?");await assistant.getByRole("button",{name:"Analizza",exact:true}).click();
    const answer=assistant.getByTestId("commercial-offer-assistant-answer");await answer.getByRole("heading",{name:/Benchmark netto condizionato/}).waitFor();
    assert.match(await answer.innerText(),/200,00 EUR/);assert.match(await answer.innerText(),/DEMO C4E QA Processor/);assert.deepEqual(posts,[]);
  }finally{page.off("request",track);}
  await assistant.locator("summary").click();
  stage="buyer-negotiation-private-workspace";
  const workspace=page.getByTestId("rfqc1-chat-workspace"),insights=workspace.getByTestId("commercial-negotiation-insights"),scenario=workspace.getByTestId("commercial-negotiation-scenario");
  // Select the costlier valid fixture so that the observed price gap is exercised.
  const selectedTotal=totals.reduce((a,b)=>a.cents>b.cents?a:b);
  const selectedSupplier=comparison.suppliers.find(s=>s.quote_id+":"+s.revision_no===selectedTotal.key);
  assert.ok(selectedSupplier&&selectedSupplier.validity_until>=new Date().toISOString().slice(0,10));
  const supplierTab=workspace.getByTestId("negotiation-supplier-tab").and(page.locator('[data-supplier-id="'+selectedSupplier.supplier_id+'"]'));
  await supplierTab.click();
  await insights.getByTestId("negotiation-selected-offer").getByText(new RegExp("Rev\\. "+selectedSupplier.revision_no)).waitFor();
  const thread=workspace.getByRole("tabpanel"),composer=workspace.getByTestId("rfqc1-composer");
  const draftInput=composer.getByRole("textbox",{name:"Messaggio al fornitore",exact:true});
  const originalThread=await thread.textContent(),originalDraft=await draftInput.inputValue(),originalURL=page.url();
  const classifyPost=r=>{
    const url=new URL(r.url());
    if(url.origin===origin)return url.pathname==="/dashboard"?"dashboard":url.pathname.startsWith("/api/")?"api":"app";
    if(url.origin==="http://127.0.0.1:54321"){
      if(url.pathname==="/rest/v1/rpc/nc31_workspace_notifications_read")return "local-workspace-notification-read";
      if(url.pathname==="/rest/v1/rpc/nc32_platform_notifications_read")return "local-platform-notification-read";
      return url.pathname.startsWith("/auth/v1/")?"local-auth":url.pathname.startsWith("/rest/v1/rpc/")?"local-other-rpc":"local-supabase";
    }
    if(["127.0.0.1","localhost","[::1]"].includes(url.hostname))return "other-loopback";
    if(/(^|\.)google-analytics\.com$|(^|\.)googletagmanager\.com$/.test(url.hostname))return "google-analytics";
    if(/(^|\.)(vercel-scripts\.com|vercel-insights\.com|vercel-analytics\.com)$/.test(url.hostname))return "vercel-analytics";
    return "other-external";
  };
  const c5Posts=[];const trackC5=r=>{if(r.method()==="POST")c5Posts.push(classifyPost(r));};page.on("request",trackC5);
  try {
    for(const width of [1440,390,320]){
      await page.setViewportSize({width,height:900});
      // Compare rendered timeline at the SAME viewport, and semantic DOM text
      // across all widths. Responsive whitespace is not a commercial mutation.
      const renderedBefore=await thread.innerText();
      await insights.getByRole("button",{name:"Consegna",exact:true}).click();
      assert.equal(await insights.getByRole("button",{name:"Consegna",exact:true}).getAttribute("aria-pressed"),"true");
      await insights.getByRole("button",{name:"Prezzo",exact:true}).click();
      const gap=selectedTotal.cents-Math.min(...totals.map(t=>t.cents));
      assert.ok(gap>0);
      assert.match(await insights.getByTestId("negotiation-opportunities").innerText(),/Scostamento netto osservato/);
      assert.ok((await insights.getByTestId("negotiation-opportunities").innerText()).includes(money(gap)));
      const openScenario=insights.getByRole("button",{name:"Simula controproposta",exact:true});
      // Never allow an unavailable branch to pass the positive scenario fixture.
      if(!await openScenario.isEnabled()){
        const msg=await insights.getByTestId("negotiation-scenario-unavailable").innerText();
        const code=msg.includes("validità")?"validity":msg.includes("coerenti")?"source-parity":msg.includes("completa")?"coverage":msg.includes("attuale")?"revision":"other";
        console.error("C5C POSITIVE SCENARIO BLOCKED",width,code);
        assert.fail("Current complete fixture must support the private scenario");
      }
      await openScenario.click();
      const rowControl=scenario.getByTestId("negotiation-target-row").first();
      const lineId=await rowControl.getAttribute("data-line-id");
      const sourceLine=before.lines.find(l=>l.id===lineId);
      const row=comparison.lines.find(l=>l.line_id===lineId)?.quotes.find(q=>q.quote_id===selectedSupplier.quote_id);
      assert.ok(sourceLine&&row&&row.normalized_eur_t!==null);
      const target=rowControl.getByRole("textbox",{name:"Target riga 1",exact:true});
      await target.fill(String(row.normalized_eur_t));
      await scenario.getByTestId("negotiation-scenario-result").waitFor();
      assert.equal(await scenario.getByTestId("negotiation-proposed-total").innerText(),money(selectedTotal.cents));
      // Cross-check one changed line against independent local PostgreSQL NUMERIC
      // arithmetic. No database writes or production connection.
      const mass=String(sourceLine.line_tonnes),rate="700";
      assert.match(mass,/^\d+(?:\.\d+)?$/);
      assert.ok(Number(row.normalized_eur_t)>Number(rate));
      const proposedLine=materialCents(sql("select round("+rate+"::numeric*"+mass+"::numeric,2)"));
      const expected=selectedTotal.cents-materialCents(row.line_offer_total_eur)+proposedLine;
      await target.fill(rate);
      assert.equal(await scenario.getByTestId("negotiation-proposed-total").innerText(),money(expected));
      await fit(page);
      await scenario.evaluate(el=>el.scrollIntoView({block:"start",behavior:"instant"}));
      await page.screenshot({path:path.join(visual,"buyer-negotiation-scenario-"+width+".png"),animations:"disabled",fullPage:false});
      const reviewButton=scenario.getByRole("button",{name:"Rivedi controproposta",exact:true});
      assert.equal(await reviewButton.isEnabled(),true);
      await reviewButton.click();
      const reviewDialog=page.getByTestId("negotiation-review-dialog");
      await reviewDialog.waitFor({state:"visible"});
      assert.equal(await reviewDialog.evaluate(el=>el.open&&el.matches(":modal")),true);
      assert.match(await reviewDialog.getByTestId("negotiation-review-recipient").innerText(),new RegExp("Rev\\. "+selectedSupplier.revision_no));
      assert.ok(selectedSupplier.supplier_name&&(await reviewDialog.getByTestId("negotiation-review-recipient").innerText()).includes(selectedSupplier.supplier_name));
      assert.equal(await reviewDialog.getByTestId("negotiation-review-original").innerText(),money(selectedTotal.cents));
      assert.equal(await reviewDialog.getByTestId("negotiation-review-proposed").innerText(),money(expected));
      const shared=reviewDialog.getByTestId("negotiation-review-shared");
      assert.equal(await shared.getByTestId("negotiation-review-target").count(),1);
      assert.match(await shared.innerText(),/700,000000 €/);
      assert.match(await shared.innerText(),/Ti chiediamo una revisione dell.offerta secondo i target indicati/);
      assert.equal((await shared.innerText()).includes(money(selectedTotal.cents)),false);
      assert.equal((await shared.innerText()).includes(money(expected)),false);
      assert.equal(await reviewDialog.getByRole("button",{name:"Conferma e invia",exact:true}).isEnabled(),false);
      assert.equal(await reviewDialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.getBoundingClientRect().left>=0&&el.getBoundingClientRect().right<=innerWidth+1),true);
      for(let k=0;k<4;k++){await page.keyboard.press("Tab");assert.equal(await reviewDialog.evaluate(el=>el.contains(document.activeElement)),true);}
      await page.screenshot({path:path.join(visual,"buyer-negotiation-review-"+width+".png"),animations:"disabled",fullPage:false});
      await page.keyboard.press("Escape");await reviewDialog.waitFor({state:"detached"});
      await page.waitForFunction(()=>document.activeElement?.textContent==="Rivedi controproposta");
      assert.equal(await target.inputValue(),rate);
      await reviewButton.click();await reviewDialog.waitFor({state:"visible"});
      await reviewDialog.getByRole("button",{name:"Torna alla simulazione",exact:true}).click();
      await reviewDialog.waitFor({state:"detached"});
      await page.waitForFunction(()=>document.activeElement?.textContent==="Rivedi controproposta");
      assert.equal(await draftInput.inputValue(),originalDraft);
      console.log("C5D3 PRIVATE REVIEW PASS",width,JSON.stringify({recipient:true,revision:true,totals:true,sharedTargets:1,sendDisabled:true,focusRestored:true,manualDraftUnchanged:true}));
      await target.fill("0");
      assert.equal(await scenario.getByTestId("negotiation-scenario-result").count(),0);
      assert.equal(await scenario.getByRole("button",{name:"Rivedi controproposta",exact:true}).count(),0);
      await scenario.getByRole("button",{name:"Annulla",exact:true}).click();
      assert.equal(await scenario.getByTestId("negotiation-scenario-result").count(),0);
      await fit(page);
      await insights.evaluate(el=>el.scrollIntoView({block:"start",behavior:"instant"}));
      await page.screenshot({path:path.join(visual,"buyer-negotiation-"+width+".png"),animations:"disabled",fullPage:false});
      const invariants={
        draftUnchanged:(await draftInput.inputValue())===originalDraft,
        timelineUnchanged:(await thread.textContent())===originalThread&&(await thread.innerText())===renderedBefore,
        urlUnchanged:page.url()===originalURL,
        noConfirmation:(await composer.getByRole("button",{name:"Confermo e invio",exact:true}).count())===0,
        zeroPost:c5Posts.length===0
      };
      console.log("C5C NO-WRITE EVIDENCE",width,JSON.stringify({...invariants,postCategories:Object.fromEntries([...new Set(c5Posts)].map(k=>[k,c5Posts.filter(x=>x===k).length]))}));
      assert.deepEqual(invariants,{draftUnchanged:true,timelineUnchanged:true,urlUnchanged:true,noConfirmation:true,zeroPost:true});
      console.log("C5C SCENARIO PASS",width,JSON.stringify({originalCents:selectedTotal.cents,proposedCents:expected,sqlParity:true}));
    }
    console.log("C5C PRIVATE WORKSPACE PASS",JSON.stringify({viewports:3,zeroPost:true,draftUnchanged:true,timelineUnchanged:true}));
  } finally {page.off("request",trackC5);}
  stage="buyer-service-negotiation-private";
  const scopePicker=insights.getByRole("group",{name:"Ambito negoziazione",exact:true});
  const servicePosts=[],trackService=r=>{if(r.method()==="POST")servicePosts.push(classifyPost(r));};page.on("request",trackService);
  const serviceBefore=await rpc(buyer,"buyer_read",{p_id:request});
  try {
    await scopePicker.getByRole("button",{name:"Lavorazioni",exact:true}).click();
    const picker=insights.getByRole("combobox",{name:"Revisione lavorazione",exact:true});
    assert.equal(await picker.inputValue(),"");
    await picker.selectOption(serviceKey);
    await insights.getByTestId("negotiation-service-selected-label").waitFor();
    assert.match(await insights.getByTestId("negotiation-service-selected-label").innerText(),/Rev\. 1/);
    for(const width of [1440,390,320]){
      await page.setViewportSize({width,height:900});
      const beforeThread=await thread.innerText(),beforeDraft=await draftInput.inputValue(),beforeURL=page.url();
      const open=insights.getByRole("button",{name:"Simula controproposta",exact:true});
      assert.equal(await open.isEnabled(),true);
      await open.click();
      const operation=scenario.getByTestId("negotiation-service-target-row").and(page.locator('[data-line-id="'+cut+'"]'));
      const target=operation.getByRole("textbox");
      await target.fill("3,50");
      assert.equal(await scenario.getByTestId("negotiation-proposed-total").innerText(),money(20000));
      await target.fill("3");
      assert.equal(await scenario.getByTestId("negotiation-proposed-total").innerText(),money(18000));
      assert.equal(await scenario.getByRole("button",{name:"Rivedi controproposta",exact:true}).count(),0,"No material review for service scenario");
      assert.match(await operation.innerText(),/EUR\/pezzo/);
      assert.match(await scenario.getByTestId("negotiation-service-targets").innerText(),/EUR\/lotto/);
      await fit(page);
      await scenario.evaluate(el=>el.scrollIntoView({block:"start",behavior:"instant"}));
      await page.screenshot({path:path.join(visual,"buyer-service-negotiation-"+width+".png"),animations:"disabled",fullPage:false});
      await target.fill("0");assert.equal(await scenario.getByTestId("negotiation-proposed-total").innerText(),money(6000));
      await target.fill("-1");assert.equal(await scenario.getByTestId("negotiation-scenario-result").count(),0);
      await scenario.getByRole("button",{name:"Annulla",exact:true}).click();
      assert.equal(await scenario.getByTestId("negotiation-scenario-result").count(),0);
      if(width<600){
        const nav=workspace.getByRole("navigation",{name:"Navigazione negoziazione mobile",exact:true});
        await nav.getByRole("button",{name:"Trattativa",exact:true}).click();assert.equal(await thread.evaluate(el=>el===document.activeElement),true);
        await nav.getByRole("button",{name:"Analisi",exact:true}).click();assert.equal(await insights.evaluate(el=>el===document.activeElement),true);
      }
      const invariants={draftUnchanged:(await draftInput.inputValue())===beforeDraft,timelineUnchanged:(await thread.innerText())===beforeThread,urlUnchanged:page.url()===beforeURL,noConfirmation:(await composer.getByRole("button",{name:"Confermo e invio",exact:true}).count())===0,zeroPost:servicePosts.length===0};
      console.log("C5C2 SERVICE NO-WRITE EVIDENCE",width,JSON.stringify(invariants));
      assert.deepEqual(invariants,{draftUnchanged:true,timelineUnchanged:true,urlUnchanged:true,noConfirmation:true,zeroPost:true});
      console.log("C5C2 SERVICE SCENARIO PASS",width,JSON.stringify({originalCents:20000,proposedCents:18000}));
    }
    await scopePicker.getByRole("button",{name:"Materiali",exact:true}).click();
    assert.equal(await scenario.getByTestId("negotiation-service-targets").count(),0);
  } finally {page.off("request",trackService);}
  assert.deepEqual(await rpc(buyer,"buyer_read",{p_id:request}),serviceBefore,"Private service scenario must not change service request or revision");
  stage="buyer-two-combinations-desktop-mobile";
  await tab(panel,"Combinazione");
  const material=panel.getByRole("combobox",{name:"Offerta materiali",exact:true}),service=panel.getByRole("combobox",{name:"Offerta lavorazioni",exact:true});
  const confirm=panel.getByRole("checkbox",{name:/Confermo che la richiesta lavorazioni/}),total=panel.getByTestId("commercial-offer-combined-total");
  assert.equal(await material.locator("option").count(),3);assert.equal(await service.locator("option").count(),2);
  for(const [index,width] of [1440,390].entries()) {
    await page.setViewportSize({width,height:900});await material.selectOption(totals[index].key);await service.selectOption(serviceKey);
    assert.equal(await confirm.isChecked(),false);assert.equal(await total.count(),0,"Explicit scope confirmation required");
    await confirm.check();await total.waitFor({state:"visible"});
    await total.getByText(money(totals[index].cents+20000),{exact:true}).waitFor({timeout:10000});
    assert.equal(await total.locator("dd").last().innerText(),money(totals[index].cents+20000));
    assert.ok((await panel.getByTestId("combined-material-selected-label").innerText()).includes(money(totals[index].cents)));
    assert.ok((await panel.getByTestId("combined-service-selected-label").innerText()).includes("200,00 EUR"));
    assert.match(await total.innerText(),/IVA, trasporto e altri oneri esclusi/);await fit(page);
    await total.evaluate(el=>el.scrollIntoView({block:"center",inline:"nearest",behavior:"instant"}));
    await page.screenshot({path:path.join(visual,"buyer-combined-"+width+".png"),animations:"disabled",fullPage:false});
    console.log("C4E COMBINED PASS",JSON.stringify({viewport:width,materialCents:totals[index].cents,serviceCents:20000,totalCents:totals[index].cents+20000}));
  }
  stage="partial-revision-invalidates-selection";
  const offer={currency:"EUR",responses:[{lineId:cut,status:"quoted",unit:"piece",quantity:"20",rateEur:"3,50"},{lineId:setup,status:"quoted",unit:"lot",quantity:"1",rateEur:"60"}]};
  const draft=await rpc(processor,"processor_read",{p_recipient:recipient});
  const saved=await rpc(processor,"save",{p_recipient:recipient,p_expected_version:draft.draftVersion,p_offer:offer});
  assert.equal(saved.offer.quotedSubtotalCents,13000);assert.equal(saved.offer.fullServiceTotalCents,null);
  await rpc(processor,"submit",{p_recipient:recipient,p_expected_version:saved.draftVersion,p_confirmed:true});
  detail=await rpc(buyer,"buyer_read",{p_id:request});const revisions=detail.recipients[0].revisions;
  assert.equal(revisions.length,2);assert.deepEqual(revisions[0],revision);assert.equal(revisions[1].offer.fullServiceTotalCents,null);
  await page.reload({waitUntil:"domcontentloaded"});await panel.waitFor({state:"visible",timeout:60000});await tab(panel,"Lavorazioni");
  const partial=panel.getByTestId("commercial-offer-row").filter({hasText:"Rev. 2"});await partial.waitFor({state:"visible"});
  assert.match(await partial.innerText(),/130,00 EUR/);assert.match(await partial.innerText(),/Subtotale coperto/);
  await scopePicker.getByRole("button",{name:"Lavorazioni",exact:true}).click();
  const partialPicker=insights.getByRole("combobox",{name:"Revisione lavorazione",exact:true});
  assert.equal(await partialPicker.locator("option").count(),2);
  assert.equal(await partialPicker.locator('option[value="'+serviceKey+'"]').count(),0);
  await partialPicker.selectOption(revisions[1].id+":"+revisions[1].revisionNo);
  assert.equal(await insights.getByRole("button",{name:"Simula controproposta",exact:true}).isEnabled(),false);
  assert.equal(await scenario.getByTestId("negotiation-scenario-result").count(),0);
  await scopePicker.getByRole("button",{name:"Materiali",exact:true}).click();
  console.log("C5C2 PARTIAL REVISION DENIED");
  await tab(panel,"Combinazione");await panel.getByText(/Per calcolare una combinazione servono/).waitFor();assert.equal(await total.count(),0,"Historical complete/partial latest cannot form a full total");
  stage="wrong-snapshot-and-revocation";
  await page.goto(origin+"/rfq-hub/"+other.id+"?lavorazioni="+request,{waitUntil:"domcontentloaded"});await panel.waitFor({state:"visible",timeout:60000});await tab(panel,"Lavorazioni");
  await panel.getByText(/Richiesta lavorazioni non disponibile o non verificabile/).waitFor();assert.equal(await panel.getByText("DEMO C4E QA Processor",{exact:true}).count(),0);
  assert.equal(await rpc(buyer,"revoke",{p_request:request,p_recipient:recipient}),true);
  await denied(processor,"processor_read",{p_recipient:recipient});assert.deepEqual(await rpc(processor,"processor_index",{p_org:p.org}),[]);
  detail=await rpc(buyer,"buyer_read",{p_id:request});assert.equal(detail.recipients[0].revoked,true);assert.deepEqual(detail.recipients[0].revisions,revisions);
  await page.goto(origin+rfqPath+"?lavorazioni="+request,{waitUntil:"domcontentloaded"});await panel.waitFor({state:"visible",timeout:60000});await tab(panel,"Lavorazioni");
  const history=panel.locator("details").filter({has:page.getByText(/Storico e offerte escluse/)});await history.locator(":scope > summary").click();
  assert.equal(await history.getByTestId("commercial-offer-row").count(),2);assert.match(await history.innerText(),/Revocata/);
  await scopePicker.getByRole("button",{name:"Lavorazioni",exact:true}).click();
  assert.equal(await insights.getByRole("combobox",{name:"Revisione lavorazione",exact:true}).locator("option").count(),1);
  assert.equal(await scenario.getByTestId("negotiation-scenario-result").count(),0);
  console.log("C5C2 REVOKED REVISION DENIED");
  await tab(panel,"Combinazione");await panel.getByText(/Per calcolare una combinazione servono/).waitFor();assert.equal(await total.count(),0);
  stage="final-readback";
  assert.deepEqual(await materialSnapshot(campaign),before,"Comparison and service must not change materials");assert.deepEqual(await counts(),beforeCounts);assert.deepEqual(providerFiles.map(digest),providerBefore,"No extra provider capture");assert.deepEqual(buyerSession.errors,[]);
  console.log("C4E ACCEPTANCE PASS",JSON.stringify({materialSuppliers:2,processor:1,actualAuthActors:4,fullServiceCents:20000,partialServiceCents:13000,partialFullTotal:null,revoked:true,historyPreserved:true,wrongSnapshotDenied:true,foreignDenied:true,materialMutations:0,additionalProviderCaptures:0,viewports:[1440,390]}));
} catch(e) { console.error("C4E ACCEPTANCE FAIL",stage,e instanceof Error?e.name:"Error");throw new Error("C4E failed at "+stage); }
finally { if(browser)await browser.close();for(const db of clients.values())await db.auth.signOut({scope:"local"}); }
