/** TCI.E.2.C.2 genuine disposable GoTrue + PostgREST + browser.
 * All company names, source URLs and mailboxes are synthetic; no hosted keys.
 */
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import * as crypto from "node:crypto";
import {appendFileSync,readFileSync} from "node:fs";
import {createRequire} from "node:module";
import vm from "node:vm";
import {chromium} from "playwright";
import {createClient} from "@supabase/supabase-js";
import {app,origin,sql,login,people,IT,access,uuid,revokeItaly} from "./super-ai1-entitlement-evidence-local.mjs";
assert.equal(process.env.SUPER_AI1_TCI_COMMERCIAL_PREVIEW,"1");
assert.equal(process.env.SUPER_AI1_E1B2_STAGING_REVIEW,"1");
assert.equal(process.env.RESEND_API_KEY??"","");
const secret=process.env.SUPER_AI1_E1B2_REVIEW_SECRET;
assert.match(secret,/^[0-9a-f]{64}$/);
assert.notEqual(secret,process.env.RFQ_INVITE_SECRET);
const q=v=>"'"+String(v).replaceAll("'","''")+"'";
const id=v=>{assert.match(v,uuid);return q(v)+"::uuid";};
const sha=v=>createHash("sha256").update(v).digest("hex");
const second="00000000-0000-4000-8000-000000023325";
let rfq="00000000-0000-0000-0000-000000023321";
const company="00000000-0000-4000-8000-0000000963c2";
const domain="tci-preview-official.invalid",email="sales@"+domain;
const db=s=>JSON.parse(sql("BEGIN READ ONLY; "+s+" ROLLBACK;"));
const guarded="DO $g$ BEGIN IF (SELECT count(*) FROM auth.users)<>5 OR (SELECT count(*) FROM public.organizations WHERE slug LIKE 'dt23-%')<>4 OR EXISTS(SELECT 1 FROM cron.job WHERE active) OR NOT EXISTS(SELECT 1 FROM public.network_companies WHERE id="+id(IT.id)+" AND website_domain="+q(IT.domain)+") THEN RAISE EXCEPTION 'Not disposable TCI fixture'; END IF; END $g$;";
const counts=()=>db("SELECT jsonb_build_object('campaign',(SELECT to_jsonb(c) FROM public.buyer_rfq_campaigns c WHERE id="+id(rfq)+"),'suppliers',(SELECT jsonb_agg(to_jsonb(s) ORDER BY s.id) FROM public.buyer_rfq_suppliers s WHERE rfq_id="+id(rfq)+"),'dispatches',(SELECT count(*) FROM public.buyer_rfq_dispatches),'messages',(SELECT count(*) FROM public.buyer_rfq_dispatch_messages),'events',(SELECT count(*) FROM private.super_ai1_e1b2_verified_events),'confirmations',(SELECT count(*) FROM private.super_ai1_e1b2_confirmations),'intents',(SELECT count(*) FROM rfqh_assisted_private.transport_intents));");
const supplier=()=>db("SELECT to_jsonb(s.id) FROM public.buyer_rfq_suppliers s WHERE rfq_id="+id(rfq)+" AND supplier_network_company_id="+id(company)+";");
const raw=(client,ids=[supplier()],key=secret)=>client.rpc("super_ai1_tci_commercial_preview",{p_secret:key,p_rfq:rfq,p_expected_supplier_ids:ids});
async function deny(p){const r=await p;assert.ok(r.error&&r.data===null,"Expected denial");}
// Execute the actual server adapter and canonical renderer using the real
// authenticated local RPC client. Only the Next cookies/workspace adapter is
// substituted here; the subsequent Chrome test covers the actual server action.
const require=createRequire(import.meta.url),ts=require("typescript");
function load(path,modules={}){
 const source=readFileSync(new URL("../"+path,import.meta.url),"utf8");
 const out=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,strict:true},reportDiagnostics:true});
 assert.equal((out.diagnostics??[]).filter(d=>d.category===ts.DiagnosticCategory.Error).length,0);
 const m={exports:{}};
 vm.runInNewContext(out.outputText,{module:m,exports:m.exports,process:{env:process.env},Buffer,Date,JSON,Uint8Array,AbortSignal,
   fetch:()=>{throw Error("NETWORK_FORBIDDEN");},require:name=>{if(name==="node:crypto")return crypto;if(Object.hasOwn(modules,name))return modules[name];throw Error("Unexpected module: "+name);}});
 return m.exports;
}
async function adapterCheck(client,rawProjection){
 const mode=load("lib/super-ai1-e1b2-staging-mode.ts");
 const site=load("lib/site.ts"),legal=load("lib/legal.ts");
 const renderer=load("lib/rfqh3-dispatch.ts",{"./site.ts":site,"./legal.ts":legal});
 const calls=[];
 const wrapped={auth:client.auth,rpc:async(name,args)=>{
   calls.push(name);assert.equal(name,"super_ai1_tci_commercial_preview");
   return client.rpc(name,args);
 }};
 const modules={"@/lib/supabase/server":{createClient:async()=>wrapped},
   "@/lib/office-profile-guard":{officeWriteDenied:async area=>{assert.equal(area,"purchasing");return null;}},
   "@/lib/super-ai1-e1b2-staging-mode":mode,"@/lib/rfqh3-dispatch":renderer};
 const adapter=load("lib/rfqh3-commercial-preview.server.ts",modules);
 const input={rfqId:rfq,dueAt:new Date(Date.now()+86400000).toISOString(),buyerMessage:"Synthetic adapter check",expectedSupplierIds:[supplier()]};
 const p=await adapter.prepareStagingCommercialPreview(input);
 assert.equal(p.mode,"read_only_preview");assert.equal(p.sendAllowed,false);assert.equal(p.confirmationAllowed,false);
 assert.equal(p.recipients.length,1);assert.equal(p.recipients[0].email,email);
 assert.match(p.recipients[0].text,/RHS 200x100x6/);assert.match(p.recipients[0].text,/Synthetic adapter check/);
 assert.match(p.recipients[0].text,/link personale non generato/);
 assert.equal(calls.join(","),"super_ai1_tci_commercial_preview");
 // SQL permits empty optional strings; preserve that exact contract, not
 // caller addresses or additional output fields. Test renderer on that shape.
 const variant=JSON.parse(JSON.stringify(rawProjection));
 variant.lines[0].finishCode="";variant.lines[0].note="";
 const variantAdapter=load("lib/rfqh3-commercial-preview.server.ts",{...modules,
   "@/lib/supabase/server":{createClient:async()=>({auth:client.auth,rpc:async name=>{
     assert.equal(name,"super_ai1_tci_commercial_preview");return {data:variant,error:null};
   }})}});
 const v=await variantAdapter.prepareStagingCommercialPreview(input);
 assert.equal(v.recipients[0].email,email);
 console.log("TCI_E2C_ADAPTER_PASS: actual renderer, real authenticated RPC, exact read-only payload, optional empty text");
}
async function prepare(){
 assert.equal(db("SELECT to_jsonb(count(*)) FROM private.super_ai1_c1_admissions;"),0);
 assert.equal(db("SELECT to_jsonb(count(*)) FROM public.buyer_rfq_dispatches WHERE rfq_id="+id(rfq)+";"),0);
 sql("BEGIN;\n"+guarded+"\n"+
 "INSERT INTO public.network_companies(id,legal_name,country_code,website_domain,website_url,publication_status) VALUES ("+
 [id(company),"'Synthetic TCI C2 official producer'","'IT'",q(domain),q("https://"+domain),"'published'"].join(",")+");\n"+
 "INSERT INTO public.network_company_role_assignments(company_id,role_id,is_primary,source_assertion_id) SELECT "+id(company)+",role_id,is_primary,source_assertion_id FROM public.network_company_role_assignments WHERE company_id="+id(IT.id)+";\n"+
 "DO $f$ DECLARE v jsonb;s jsonb;a jsonb;cid uuid; BEGIN v:=private.netcontact1_verify_company_mailbox("+id(company)+","+q(email)+","+q("https://"+domain+"/contact")+"); s:=private.netcontact1_stage_verified_company_mailbox("+id(company)+","+q(email)+"); IF v->>'status' IS DISTINCT FROM 'verified' OR s->>'status' IS DISTINCT FROM 'staged' THEN RAISE EXCEPTION 'contact fixture mismatch'; END IF; cid:=(s->>'contact_id')::uuid; a:=private.super_ai1_tci_review_company_contacts(ARRAY[cid],true); IF a->>'published' IS DISTINCT FROM '1' OR NOT private.super_ai1_tci_auto_company_contact("+id(company)+",cid,"+q(email)+") THEN RAISE EXCEPTION 'TCI official fixture not qualified'; END IF; END $f$; COMMIT;");
 const cid=db("SELECT to_jsonb(id) FROM public.network_contacts WHERE company_id="+id(company)+" AND email="+q(email)+";");
 const b=await login(people.buyer),f=await login(people.trader),v=await login(people.buyerViewer),free=await login(people.processor),expired=await login(people.producer);
 try{
  await access(b,people.buyer,true,false);
  const added=await b.rpc("rfqh2_add_supplier",{p_rfq_id:rfq,p_identity_source:"network_contact",p_supplier_network_company_id:company,p_supplier_network_contact_id:cid,p_supplier_email:email});
  assert.ok(!added.error,"canonical add rejected "+added.error?.code);assert.match(supplier(),uuid);
  await deny(raw(b));
  sql("BEGIN;\n"+guarded+"\nINSERT INTO private.super_ai1_c1_admissions(rfq_id,organization_id,actor_id,secret_sha256,expires_at) VALUES ("+
   [id(rfq),id(people.buyer.org),id(people.buyer.userId),q(sha(secret)),"clock_timestamp()+interval '40 minutes'"].join(",")+"); COMMIT;");
  const before=counts();
  const p=await raw(b);
  assert.ok(!p.error,"authorized preview failed "+p.error?.code);
  assert.equal(p.data.contract,"tci-commercial-preview-v1");assert.equal(p.data.mode,"read_only_preview");
  assert.equal(p.data.sendAllowed,false);assert.equal(p.data.confirmationAllowed,false);
  assert.equal(p.data.recipients.length,1);assert.equal(p.data.recipients[0].email,email);
  assert.ok(p.data.lines.some(x=>x.description==="RHS 200x100x6"));
  for(const k of ["operationId","revision","materialSha256","token","intents"])assert.ok(!Object.hasOwn(p.data,k));
  assert.ok(!JSON.stringify(p.data).includes("target_eur"));
  await adapterCheck(b,p.data);
  for(const c of [f,v,free,expired])await deny(raw(c));
  await deny(raw(b,[supplier()],"0".repeat(64)));
  await deny(raw(b,[]));await deny(raw(b,[supplier(),supplier()]));
  await deny(raw(b,["00000000-0000-4000-8000-000000000001"]));
  const anon=createClient(origin,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
  await deny(raw(anon));
  // Original C1 must still reject non-example.test addresses even with valid pin.
  await deny(b.rpc("super_ai1_c1_project",{p_secret:secret,p_rfq:rfq}));
  sql("BEGIN;\n"+guarded+"\nINSERT INTO public.buyer_rfq_email_suppressions(email_normalized,reason) VALUES ("+q(email)+",'hard_bounce'); COMMIT;");
  await deny(raw(b));
  sql("BEGIN;\n"+guarded+"\nDELETE FROM public.buyer_rfq_email_suppressions WHERE email_normalized="+q(email)+"; COMMIT;");
  assert.ok(!(await raw(b)).error);
  assert.deepEqual(counts(),before);
  console.log("TCI_E2C_AUTH_PASS: real GoTrue, official system-reviewed non-example.test contact, exact selection, absent/wrong pin, other tenant, viewer, Free, expired, anon, suppression and old C1 denial; no writes");
 }finally{for(const c of [b,f,v,free,expired])await c.auth.signOut({scope:"local"});}
}

// Separate campaign, owner, bill and line. Keep the original viewer
// denial tests above before activating this disposable purchasing member.
async function twoBuyers(){
 const admin=people.buyer, member=people.buyerViewer, first=rfq;
 const org=id(admin.org), uid=id(member.userId);
 assert.equal(admin.org,member.org);assert.notEqual(admin.userId,member.userId);
 const bill=id("00000000-0000-4000-8000-000000023315");
 sql(`BEGIN;
 ${guarded}
 UPDATE public.organization_memberships SET business_role='purchasing'
 WHERE organization_id=${org} AND user_id=${id(admin.userId)} AND role='admin' AND status='active';
 UPDATE public.organization_memberships SET role='member',business_role='purchasing'
 WHERE organization_id=${org} AND user_id=${uid} AND role='viewer' AND status='active';
 INSERT INTO public.buyer_distintas(id,owner_user_id,organization_id,title,line_count,total_meters,total_tonnes)
 VALUES (${bill},${uid},${org},'QA member purchasing',1,120,3);
 INSERT INTO public.buyer_distinta_lines(id,distinta_id,line_position,description,standard_code,grade_code,quantity_mode,quantity,bar_length_m,weight_kg_m,line_meters,line_tonnes)
 VALUES (gen_random_uuid(),${bill},1,'QA-B RHS 200x100x6','EN 10219','S235JRH','bars',40,3,25,120,3);
 INSERT INTO public.buyer_rfq_campaigns(id,owner_user_id,organization_id,source_distinta_id,title,status,due_at)
 VALUES (${id(second)},${uid},${org},${bill},'QA member purchasing','draft',now()+interval '14 days');
 COMMIT;`);
 const a=await login(admin),m=await login(member);
 try{
  for(const [client,person,role] of [[a,admin,"admin"],[m,member,"member"]]){
   const {data,error}=await client.from("organization_memberships").select("role,business_role").eq("user_id",person.userId).eq("organization_id",admin.org).single();
   assert.ok(!error&&data.role===role&&data.business_role==="purchasing","purchasing membership mismatch");
  }
  rfq=second;
  const cid=db("SELECT to_jsonb(id) FROM public.network_contacts WHERE company_id="+id(company)+" AND email="+q(email)+";");
  const added=await m.rpc("rfqh2_add_supplier",{p_rfq_id:second,p_identity_source:"network_contact",p_supplier_network_company_id:company,p_supplier_network_contact_id:cid,p_supplier_email:email});
  assert.ok(!added.error,"member supplier rejected "+added.error?.code);
  await deny(raw(m));
  sql(`BEGIN; ${guarded}
  INSERT INTO private.super_ai1_c1_admissions(rfq_id,organization_id,actor_id,secret_sha256,expires_at)
  VALUES (${id(second)},${org},${uid},${q(sha(secret))},clock_timestamp()+interval '40 minutes'); COMMIT;`);
  for(const [key,owner,other] of [[first,a,m],[second,m,a]]){
   rfq=key;
   const before=counts(), result=await raw(owner);
   assert.ok(!result.error&&result.data.rfqId===key,"owner preview refused "+result.error?.code);
   assert.equal(result.data.sendAllowed,false);
   assert.equal(result.data.confirmationAllowed,false);
   await deny(raw(other));assert.deepEqual(counts(),before);
  }
  console.log("DUAL_RPC_PASS: two purchasing owners, both cross-reads rejected");
 }finally{rfq=first;await Promise.all([a,m].map(c=>c.auth.signOut({scope:"local"})));}
}

// Real UI creates new private bills and campaigns after the original checks.
// No shared fixture, delegation or external provider.
async function bill(page){
  await page.locator('[data-private-calculator-page][data-buyer-draft-ready="true"]').waitFor({state:"visible",timeout:90000});
  const cookie=page.getByTestId("mobile-cookie-consent");
  if(await cookie.isVisible())await cookie.getByRole("button",{name:"Accetta necessari"}).click();
  assert.equal(await page.getByTestId("distinta-one-screen").getAttribute("data-industrial-chat-layout"),"pilot");
  const box=page.getByTestId("distinta-smart-box"),search=box.locator("textarea");
  await box.waitFor({state:"visible",timeout:90000});
  assert.equal(await page.getByTestId("industrial-coverage-panel").count(),1);
  // Reuse the canonical quick-add interaction from BD15, not test injection.
  for(const [measure,n] of [["quadro 100x100x5","40"],["rettangolare 200x100x6","10"]]){
    await search.fill(measure);
    await box.getByRole("option").first().waitFor({state:"visible",timeout:30000});
    await search.press("Enter");
    await page.waitForFunction(()=>document.activeElement?.getAttribute("placeholder")==="Quantità");
    const options=box.getByTestId("distinta-smart-options-toggle");
    if(await options.getAttribute("aria-expanded")!=="true")await options.click();
    await box.getByLabel("Norma",{exact:true}).selectOption("EN 10219");
    await box.getByLabel("Grado",{exact:true}).fill("S355J2H");
    const qty=box.getByLabel("Quantità",{exact:true});
    await qty.fill(n);await qty.press("Enter");
    await page.waitForFunction(()=>document.activeElement?.id==="distinta-smart-box");
  }
  await page.waitForFunction(()=>document.querySelectorAll('[data-testid="distinta-sheet-lines"] > li').length===2);
  assert.equal(await page.getByTestId("distinta-smart-box").count(),1);
  const sheet=page.getByTestId("distinta-sheet");
  assert.equal(await sheet.count(),1);
  const text=await sheet.innerText();
  assert.match(text,/600(?:[,.]0+)? m/);
  assert.match(text,/100\s*[×x]\s*100\s*[×x]\s*5/);
  assert.match(text,/200\s*[×x]\s*100\s*[×x]\s*6/);
  return text;
}
async function turn(page,message,expected){
  const composer=page.getByTestId("distinta-smart-box").locator("textarea");
  await composer.fill(message);await composer.press("Enter");
  await page.getByTestId("commercial-rfq-assistant-message").last().filter({hasText:expected}).waitFor({state:"visible",timeout:60000});
}

const matchedEmail="sales@"+IT.domain;
async function journey(page,person){
 await page.goto(app+"/rfq-hub/distinta",{waitUntil:"domcontentloaded"});
 await bill(page);
 await turn(page,"cerca produttori in Italia",/Consulta il pannello/);
 const result=page.getByTestId("industrial-coverage-result");
 await result.waitFor({state:"visible",timeout:60000});
 const cards=result.getByRole("list",{name:"Evidenze industriali"});
 assert.equal(await cards.getByText(IT.name,{exact:true}).count(),1);
 console.log("BILL_COVERAGE_PASS: two lines, 600m, IT evidence");
 await turn(page,"prepara RFQ",/Nessuna RFQ/);
 const choose=page.getByTestId("distinta-choose-suppliers");
 assert.ok(await choose.evaluate(el=>document.activeElement===el));
 await choose.click();
 await page.waitForURL(u=>/^\/rfq-hub\/[0-9a-f-]{36}$/.test(u.pathname),{timeout:60000,waitUntil:"domcontentloaded"});
 const key=new URL(page.url()).pathname.split("/").at(-1);
 assert.match(key,uuid);
 assert.equal(db(`SELECT to_jsonb(count(*)) FROM public.buyer_rfq_campaigns c JOIN public.buyer_distintas d ON d.id=c.source_distinta_id
 WHERE c.id=${id(key)} AND c.organization_id=${id(person.org)} AND c.owner_user_id=${id(person.userId)}
 AND d.owner_user_id=c.owner_user_id AND c.status='draft' AND d.total_meters=600 AND d.line_count=2;`),1);
 console.log("BILL_CAMPAIGN_PASS: saved private bill and same-owner campaign");
 const client=await login(person);
 try{
  const picker=page.getByTestId("rfq-supplier-picker");
  await picker.waitFor({timeout:45000});
  await picker.getByRole("searchbox").fill(IT.name);
  const choice=picker.getByRole("checkbox",{name:"Seleziona "+IT.name,exact:true});
  try {
   await choice.check({timeout:20000});
   await picker.getByRole("button",{name:"Aggiungi 1 alla RFQ",exact:true}).click();
   await picker.getByRole("button",{name:"Togli "+IT.name,exact:true}).waitFor({timeout:25000});
  } catch(e) {
   console.log("PICKER_DIAGNOSTIC", (await picker.innerText()).slice(0,1200));
   throw e;
  }
  console.log("PICKER_UI_PASS: producer selected and added by browser");
  const target=db("SELECT to_jsonb(id) FROM public.buyer_rfq_suppliers WHERE rfq_id="+id(key)+" AND supplier_network_company_id="+id(IT.id)+";");
  assert.match(target,uuid);
  sql(`BEGIN; ${guarded}
  INSERT INTO private.super_ai1_c1_admissions(rfq_id,organization_id,actor_id,secret_sha256,expires_at)
  VALUES (${id(key)},${id(person.org)},${id(person.userId)},${q(sha(secret))},clock_timestamp()+interval '10 minutes'); COMMIT;`);
  const previous=rfq;rfq=key;
  try{
   const before=counts();
   const preview=await raw(client,[target]);
   assert.ok(!preview.error&&preview.data.rfqId===key,"bill preview rejected "+preview.error?.code);
   assert.equal(preview.data.lines.length,2);
   assert.equal(preview.data.recipients[0].email,matchedEmail);
   assert.equal(preview.data.sendAllowed,false);
   assert.equal(preview.data.confirmationAllowed,false);
   await picker.getByTestId("rfq-step2-continue").click();
   const step=page.getByTestId("rfq-step3");
   await step.getByRole("button",{name:"Apri anteprima commerciale",exact:true}).click({timeout:45000});
   const view=step.getByTestId("rfq-commercial-preview");
   await view.waitFor({state:"visible",timeout:45000});
   assert.ok((await view.innerText()).includes(matchedEmail));
   assert.equal(await view.locator("a").count(),0);
   assert.deepEqual(counts(),before);
   console.log("BILL_TO_PREVIEW_PASS",person.id);
  }finally{
   sql("BEGIN; "+guarded+" UPDATE private.super_ai1_c1_admissions SET revoked_at=clock_timestamp() WHERE rfq_id="+id(key)+"; COMMIT;");
   rfq=previous;
  }
 }finally{await client.auth.signOut({scope:"local"});}
}

async function browser(person){
 const before=counts(),b=await chromium.launch({channel:"chrome",headless:true});
 const ctx=await b.newContext({locale:"it-IT",viewport:{width:1440,height:900},reducedMotion:"reduce"});
 await ctx.route("**/*",route=>{const u=new URL(route.request().url());return u.origin===app||u.origin===origin?route.continue():route.abort();});
 const page=await ctx.newPage();
 const actionStatuses=[];let pageErrors=0;
 page.on("pageerror",()=>{pageErrors++;});
 page.on("response",response=>{if(response.request().method()==="POST"&&new URL(response.url()).origin===app&&new URL(response.url()).pathname.includes("/rfq-hub/"))actionStatuses.push(response.status());});
 try{
  await page.goto(app+"/login",{waitUntil:"domcontentloaded"});
  await page.locator('input[name="email"]').fill(person.email);
  await page.locator('input[name="password"]').fill(person.password);
  await page.getByRole("button",{name:"Accedi",exact:true}).click();
  await page.waitForURL(u=>u.pathname==="/dashboard",{timeout:90000});
  await page.goto(app+"/rfq-hub/"+rfq+"?passo=invia",{waitUntil:"domcontentloaded"});
  const cookie=page.getByTestId("mobile-cookie-consent");
  if(await cookie.isVisible())await cookie.getByRole("button",{name:"Accetta necessari"}).click();
  const step=page.getByTestId("rfq-step3");await step.waitFor({timeout:60000});
  const previewButton=step.getByRole("button",{name:"Apri anteprima commerciale",exact:true});
  await previewButton.waitFor({timeout:60000});
  await page.waitForFunction(()=>{const b=Array.from(document.querySelectorAll("button")).find(x=>x.textContent?.trim()==="Apri anteprima commerciale");return b&&!b.disabled;},{},{timeout:60000});
  const message=step.getByLabel("Messaggio ai fornitori",{exact:true});
  await message.fill("Richiesta sintetica C2: nessun invio esterno.");
  await step.getByRole("button",{name:"Apri anteprima commerciale",exact:true}).click();
  const view=step.getByTestId("rfq-commercial-preview"),failure=step.getByText(/Anteprima non disponibile/);
  const waitPreview=async()=>{
    try{await view.or(failure).first().waitFor({timeout:60000});}
    catch{throw Error("TCI_E2C_BROWSER_NO_RESULT action_statuses="+actionStatuses.join(",")+" page_errors="+pageErrors);}
    if(await failure.isVisible()){
      const detail=await failure.innerText(),code=detail.match(/\bTCI_PREVIEW_[A-Z_]+\b/)?.[0]??"unknown";
      throw Error("TCI_E2C_BROWSER_REJECTED "+code+" action_statuses="+actionStatuses.join(",")+" page_errors="+pageErrors);
    }
    assert.ok(await view.isVisible(),"Preview not visible");
  };
  await waitPreview();
  const text=await view.innerText();assert.ok(text.includes(email));assert.match(text,/RHS 200x100x6/);assert.equal(text.includes("QA-B RHS"),rfq===second);
  assert.match(text,/Richiesta sintetica C2/);assert.match(text,/link personale non generato/);
  assert.equal(await step.getByRole("button",{name:/Conferma e (accoda|invia)/}).count(),0);
  assert.equal(await view.locator("a").count(),0);
  for(const width of [1440,768,390,320]){
   await page.setViewportSize({width,height:900});await view.scrollIntoViewIfNeeded();
   assert.ok(await view.evaluate(el=>el.getBoundingClientRect().width>0&&document.documentElement.scrollWidth<=document.documentElement.clientWidth+12));
  }
  await message.fill("Modifica anteprima");
  await view.waitFor({state:"detached"});
  await step.getByRole("button",{name:"Apri anteprima commerciale",exact:true}).click();
  await waitPreview();assert.match(await view.innerText(),/Modifica anteprima/);
  await view.getByRole("button",{name:"Chiudi anteprima",exact:true}).click();
  await view.waitFor({state:"detached"});
  assert.deepEqual(counts(),before);
  // Revocation and expiry are not renewal. The immutable pin remains.
  sql("BEGIN;\n"+guarded+"\nUPDATE private.super_ai1_c1_admissions SET revoked_at=clock_timestamp() WHERE rfq_id="+id(rfq)+"; COMMIT;");
  const buyer=await login(person);
  try{await deny(raw(buyer));}finally{await buyer.auth.signOut({scope:"local"});}
  await page.reload({waitUntil:"domcontentloaded"});
  await step.getByRole("button",{name:"Apri anteprima commerciale",exact:true}).click();
  await step.getByText(/Anteprima non disponibile/).waitFor({timeout:60000});
  assert.equal(await view.count(),0);assert.deepEqual(counts(),before);
  await journey(page,person);
  console.log("TCI_E2C_BROWSER_PASS: four widths, rendered message, no confirm or links, edit/close invalidation, revoked admission denial, zero commercial delta");
 }finally{await ctx.close();await b.close();}
}
if(process.argv[2]==="prepare"){await prepare();await twoBuyers();
 appendFileSync(process.env.GITHUB_ENV,"SUPER_AI1_INDUSTRIAL_CHAT_ACTORS="+[people.buyer,people.buyerViewer].map(p=>p.org+":"+p.userId).join(",")+"\n");
 sql("BEGIN; "+guarded+" "+
 "DO $f$ DECLARE v jsonb;s jsonb;a jsonb;cid uuid; BEGIN v:=private.netcontact1_verify_company_mailbox("+id(IT.id)+","+q(matchedEmail)+","+q("https://"+IT.domain+"/contact")+"); s:=private.netcontact1_stage_verified_company_mailbox("+id(IT.id)+","+q(matchedEmail)+"); IF v->>'status' IS DISTINCT FROM 'verified' OR s->>'status' IS DISTINCT FROM 'staged' THEN RAISE EXCEPTION 'contact fixture mismatch'; END IF; cid:=(s->>'contact_id')::uuid; a:=private.super_ai1_tci_review_company_contacts(ARRAY[cid],true); IF a->>'published' IS DISTINCT FROM '1' OR NOT private.super_ai1_tci_auto_company_contact("+id(IT.id)+",cid,"+q(matchedEmail)+") THEN RAISE EXCEPTION 'TCI official fixture not qualified'; END IF; END $f$; COMMIT;");
}
else if(process.argv[2]==="browser"){
 await browser(people.buyer);
 rfq=second;await browser(people.buyerViewer);
 assert.equal(db("SELECT to_jsonb(count(*)) FROM private.super_ai1_c1_admissions WHERE revoked_at IS NOT NULL;"),4);
 console.log("DUAL_CHROME_PASS: two accounts, distinct campaigns, all four local pins revoked");
}
else throw Error("Explicit disposable test phase required");
