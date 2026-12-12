/** A4.5 actual integrated local application; no QA ingress/claim, no provider. */
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {chromium} from "playwright";
import {app,origin,sql,login,people,IT,RO,access,uuid} from "./super-ai1-entitlement-evidence-local.mjs";
assert.equal(process.env.SUPER_AI1_E1B2_STAGING_REVIEW,"1");
assert.equal(process.env.RESEND_API_KEY??"","");
const secret=process.env.SUPER_AI1_E1B2_REVIEW_SECRET;
const sha=v=>createHash("sha256").update(v).digest("hex");
for(const v of [secret,process.env.RFQ_INVITE_SECRET])assert.match(v,/^[0-9a-f]{64}$/);
assert.notEqual(secret,process.env.RFQ_INVITE_SECRET);
const q=v=>"'"+String(v).replaceAll("'","''")+"'";
const id=v=>{assert.match(v,uuid);return q(v)+"::uuid";};
const rfq="00000000-0000-0000-0000-000000023321",line="00000000-0000-0000-0000-000000023331";
const contact="00000000-0000-4000-8000-000000096341",mail="sales@"+IT.domain;
const guard="DO $g$ BEGIN IF (SELECT count(*) FROM auth.users)<>5 OR (SELECT count(*) FROM public.organizations WHERE slug LIKE 'dt23-%')<>4 OR (SELECT count(*) FROM public.network_companies WHERE publication_status='published' AND archived_at IS NULL)<>2 OR EXISTS(SELECT 1 FROM cron.job WHERE active) OR NOT EXISTS(SELECT 1 FROM public.network_companies WHERE id="+id(IT.id)+" AND website_domain="+q(IT.domain)+") OR NOT EXISTS(SELECT 1 FROM public.network_companies WHERE id="+id(RO.id)+" AND website_domain="+q(RO.domain)+") THEN RAISE EXCEPTION 'Not exact disposable fixture'; END IF; END $g$;";
const db=statement=>JSON.parse(sql("BEGIN READ ONLY; "+statement+" ROLLBACK;"));
const dispatchCount=()=>db("SELECT to_jsonb(count(*)) FROM public.buyer_rfq_dispatches WHERE rfq_id="+id(rfq)+";");
const eventCount=()=>db("SELECT to_jsonb(count(*)) FROM private.super_ai1_e1b2_verified_events;");

const raw=(c,key=secret)=>c.rpc("super_ai1_c1_project",{p_secret:key,p_rfq:rfq});
async function prepare(){
 assert.equal(db("SELECT to_jsonb(count(*)) FROM supabase_migrations.schema_migrations WHERE version='20261211092222' AND name='super_ai1_e1b2c2_protected_boundary';"),1);
 assert.equal(db("SELECT to_jsonb(count(*)) FROM pg_proc WHERE proname ~ '^super_ai1_.*_qa(_impl)?$';"),0);
 assert.equal(db("SELECT to_jsonb(count(*)) FROM private.super_ai1_c1_admissions;"),0);
 sql("BEGIN;\n"+guard+"\n"+
 "INSERT INTO public.network_contacts(id,company_id,contact_type,display_name,email,publication_status,verification_status,privacy_classification,privacy_legal_basis,lia_status,art14_status,privacy_reviewed_at,privacy_reviewed_by,privacy_review_expires_at) VALUES ("+
 [id(contact),id(IT.id),"'sales'","'Synthetic A4.5 verified office'",q(mail),"'published'","'verified'","'company_channel'","'not_applicable_company_data'","'not_required'","'not_required'","now()",id(people.buyer.userId),"now()+interval '1 hour'"].join(",")+
 "); COMMIT;");
 const b=await login(people.buyer),foreign=await login(people.trader),viewer=await login(people.buyerViewer);
 try{
  await access(b,people.buyer,true,false);await access(foreign,people.trader,true,true);
  const added=await b.rpc("rfqh2_add_supplier",{p_rfq_id:rfq,p_identity_source:"network_contact",p_supplier_network_company_id:IT.id,p_supplier_network_contact_id:contact,p_supplier_email:mail});
  assert.ok(!added.error,"setup add "+added.error?.code);
  assert.equal((await raw(b)).error?.code,"42501");
  sql("BEGIN;\n"+guard+"\nINSERT INTO private.super_ai1_c1_admissions(rfq_id,organization_id,actor_id,secret_sha256,expires_at) VALUES ("+
   [id(rfq),id(people.buyer.org),id(people.buyer.userId),q(sha(secret)),"clock_timestamp()+interval '40 minutes'"].join(",")+");\nCOMMIT;");
  const p=await raw(b);assert.ok(!p.error,p.error?.code);assert.equal(p.data.recipients.length,1);assert.equal(p.data.recipients[0].email,mail);
  assert.ok(p.data.lines.some(x=>x.description==="RHS 200x100x6"));
  for(const client of [foreign,viewer])assert.equal((await raw(client)).error?.code,"42501");
  assert.equal((await raw(b,"invalid-synthetic-secret")).error?.code,"42501");
  assert.equal(dispatchCount(),0);assert.equal(eventCount(),0);
  console.log("E1B2_A45_REAL_AUTH_PREPARE_PASS: installed exact boundary; fresh synthetic pin; IT scope; foreign/viewer/invalid secret denied; no QA authority");
 }finally{for(const c of [b,foreign,viewer])await c.auth.signOut({scope:"local"});}
}
async function browser(){
 const b=await chromium.launch({channel:"chrome",headless:true});
 const ctx=await b.newContext({locale:"it-IT",viewport:{width:1440,height:900},reducedMotion:"reduce"});
 await ctx.route("**/*",route=>{const u=new URL(route.request().url());return u.origin===app||u.origin===origin?route.continue():route.abort();});
 const page=await ctx.newPage();
 let phase="login";
 try{
   await page.goto(app+"/login",{waitUntil:"domcontentloaded"});
   await page.locator('input[name="email"]').fill(people.buyer.email);
   await page.locator('input[name="password"]').fill(people.buyer.password);
   await page.getByRole("button",{name:"Accedi",exact:true}).click();
   await page.waitForURL(u=>u.pathname==="/dashboard",{timeout:90000});
   const open=async()=>{
     await page.goto(app+"/rfq-hub/"+rfq+"?passo=invia",{waitUntil:"domcontentloaded"});
     const cookie=page.getByTestId("mobile-cookie-consent");
     if(await cookie.isVisible())await cookie.getByRole("button",{name:"Accetta necessari"}).click();
     const step=page.getByTestId("rfq-step3");await step.waitFor({timeout:60000});
     await step.getByLabel("Messaggio ai fornitori",{exact:true}).fill("Richiesta sintetica C4: 20 barre, nessun invio esterno.");
     await step.getByRole("button",{name:/Controlla 1 destinatario/}).click();
     const review=page.getByTestId("rfq-verified-review");
     await review.waitFor({timeout:60000});
     assert.ok((await review.innerText()).includes(mail));
     assert.match(await review.innerText(),/RHS 200x100x6/);
     assert.match(await review.innerText(),/Richiesta sintetica C4/);
     assert.match(await review.innerText(),/link personale/);
     return {step,review,region:step.getByRole("region",{name:"Conferma finale invio RFQ"})};
   };
   phase="stale review cannot queue";
   let ui=await open();
   assert.equal(await ui.region.getByRole("button",{name:"Conferma e accoda (collaudo)",exact:true}).isEnabled(),false);
   assert.equal(dispatchCount(),0);
   sql("UPDATE public.buyer_distinta_lines SET description='Synthetic changed after review' WHERE id="+id(line)+";");
   await ui.region.getByRole("checkbox").check();
   await ui.region.getByRole("button",{name:"Conferma e accoda (collaudo)",exact:true}).click();
   await page.getByText(/La conferma non è più valida/).waitFor({timeout:60000});
   assert.equal(dispatchCount(),0);
   sql("UPDATE public.buyer_distinta_lines SET description='RHS 200x100x6' WHERE id="+id(line)+";");
   phase="responsive exact server review and explicit confirmation";
   ui=await open();
   assert.ok((await ui.review.locator("details p").first().innerText()).length>0);
   for(const width of [1440,768,390,320]){
     await page.setViewportSize({width,height:900});
     await ui.review.scrollIntoViewIfNeeded();
     assert.ok(await ui.review.evaluate(el=>el.getBoundingClientRect().width>0&&document.documentElement.scrollWidth<=document.documentElement.clientWidth+12));
     const bytes=await page.screenshot();
     assert.equal(bytes.readUInt32BE(16),width);
     console.log("E1B2_A45_REVIEW_CAPTURE",width,sha(bytes));
   }
   await ui.region.getByRole("button",{name:"Annulla, modifica la RFQ",exact:true}).click();
   assert.equal(dispatchCount(),0);
   ui=await open();await ui.region.getByRole("checkbox").check();
   await ui.region.getByRole("button",{name:"Conferma e accoda (collaudo)",exact:true}).click();
   await page.getByText(/nessuna trasmissione esterna attiva|RFQ accodata per il collaudo/).first().waitFor({timeout:60000});
   assert.equal(dispatchCount(),1);

   const counts=db("SELECT jsonb_build_array((select count(*) from private.super_ai1_e1b2_confirmations where rfq_id="+id(rfq)+" and confirmed_at is not null),(select count(*) from private.super_ai1_e1b2_verified_intents i join private.super_ai1_e1b2_confirmations c on c.operation_id=i.operation_id where c.rfq_id="+id(rfq)+" and c.confirmed_at is not null),(select count(*) from private.super_ai1_e1b2_delivery_claims),(select count(*) from private.super_ai1_e1b2_verified_events),(select count(*) from public.buyer_rfq_dispatches where rfq_id="+id(rfq)+" and status='queued' and attempt_count=0 and provider_message_id is null));");
   assert.deepEqual(counts,[1,1,0,0,1]);
   assert.equal(db("SELECT to_jsonb(count(*)) FROM pg_proc WHERE proname ~ '^super_ai1_.*_qa(_impl)?$';"),0);
   console.log("E1B2_A45_ACTUAL_BROWSER_PASS: exact integrated app, real local Auth, stale revision rejected, four viewports, explicit synthetic queue, zero claims/receipts/transmission");
 }catch(e){console.error("E1B2_A45_PHASE",phase);throw e;}finally{await ctx.close();await b.close();}
}
if(process.argv[2]==="prepare")await prepare();else if(process.argv[2]==="browser")await browser();else throw Error("Unsupported A4.5 mode");
