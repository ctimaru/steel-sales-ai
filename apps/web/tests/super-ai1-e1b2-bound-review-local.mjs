/** Real disposable Auth + compiled Next.js + signed loopback receipts.
 * Only synthetic records. No external transport or hosted credentials.
 */
import assert from "node:assert/strict";
import {createHash,createHmac,randomUUID} from "node:crypto";
import {readFileSync} from "node:fs";
import {createServerClient} from "@supabase/ssr";
import {chromium} from "playwright";
import {app,origin,sql,login,people,IT,RO,access,uuid} from "./super-ai1-entitlement-evidence-local.mjs";
import {generateBoundReviewCandidate} from "./super-ai1-e1b2-bound-review-patch.mjs";
assert.equal(process.env.SUPER_AI1_E1B2_LOCAL_REVIEW,"1");
assert.equal(process.env.RESEND_API_KEY??"","");
const secret=process.env.SUPER_AI1_E1B2_REVIEW_QA_SECRET,receiptSecret=process.env.RFQ_WEBHOOK_DB_SECRET;
const sha=v=>createHash("sha256").update(v).digest("hex");
for(const v of [secret,receiptSecret,process.env.RFQ_INVITE_SECRET])assert.match(v,/^[0-9a-f]{64}$/);
assert.notEqual(secret,receiptSecret);
const q=v=>"'"+String(v).replaceAll("'","''")+"'";
const id=v=>{assert.match(v,uuid);return q(v)+"::uuid";};
const rfq="00000000-0000-0000-0000-000000023321",line="00000000-0000-0000-0000-000000023331";
const contact="00000000-0000-4000-8000-000000096341",mail="sales@"+IT.domain;
const guard="DO $g$ BEGIN IF (SELECT count(*) FROM auth.users)<>5 OR (SELECT count(*) FROM public.organizations WHERE slug LIKE 'dt23-%')<>4 OR (SELECT count(*) FROM public.network_companies WHERE publication_status='published' AND archived_at IS NULL)<>2 OR EXISTS(SELECT 1 FROM cron.job WHERE active) OR NOT EXISTS(SELECT 1 FROM public.network_companies WHERE id="+id(IT.id)+" AND website_domain="+q(IT.domain)+") OR NOT EXISTS(SELECT 1 FROM public.network_companies WHERE id="+id(RO.id)+" AND website_domain="+q(RO.domain)+") THEN RAISE EXCEPTION 'Not exact disposable fixture'; END IF; END $g$;";
const db=statement=>JSON.parse(sql("BEGIN READ ONLY; "+statement+" ROLLBACK;"));
const dispatchCount=()=>db("SELECT to_jsonb(count(*)) FROM public.buyer_rfq_dispatches WHERE rfq_id="+id(rfq)+";");
const eventCount=()=>db("SELECT to_jsonb(count(*)) FROM private.super_ai1_e1b2_verified_events;");
const raw=(c,a,args,key=secret)=>c.rpc("super_ai1_e1b2_review_qa",{p_secret:key,p_action:a,p_args:args});
async function call(c,a,args){const r=await raw(c,a,args);assert.ok(!r.error,a+" SQLSTATE="+(r.error?.code??"unknown"));return r.data;}
async function prepare(){
 const bridge=readFileSync(new URL("../../../supabase/tests/super_ai1_e1b2_bound_review_qa_bridge.sql",import.meta.url),"utf8").replace("@@REVIEW@@",sha(secret)).replace("@@RECEIPT@@",sha(receiptSecret));
 sql("BEGIN;\n"+guard+"\n"+generateBoundReviewCandidate()+"\n"+bridge+"\n"+
 "INSERT INTO public.network_contacts(id,company_id,contact_type,display_name,email,publication_status,verification_status,privacy_classification,privacy_legal_basis,lia_status,art14_status,privacy_reviewed_at,privacy_reviewed_by,privacy_review_expires_at) VALUES ("+
 [id(contact),id(IT.id),"'sales'","'Synthetic reviewed office'",q(mail),"'published'","'verified'","'company_channel'","'not_applicable_company_data'","'not_required'","'not_required'","now()",id(people.buyer.userId),"now()+interval '1 hour'"].join(",")+"); COMMIT;");
 const b=await login(people.buyer),foreign=await login(people.trader);
 try{
   await access(b,people.buyer,true,false);
   const s=await b.rpc("rfqh2_add_supplier",{p_rfq_id:rfq,p_identity_source:"network_contact",p_supplier_network_company_id:IT.id,p_supplier_network_contact_id:contact,p_supplier_email:mail});
   assert.ok(!s.error,"setup add "+s.error?.code);
   const projection=await call(b,"project",{rfq});
   assert.equal(projection.recipients.length,1);assert.equal(projection.recipients[0].email,mail);
   assert.ok(projection.lines.some(x=>x.description==="RHS 200x100x6"));
   assert.ok(!JSON.stringify(projection).includes("target_eur"));
   assert.equal((await raw(foreign,"project",{rfq})).error?.code,"42501");
   assert.equal((await raw(b,"project",{rfq},"invalid-qa-secret")).error?.code,"42501");
   sql("UPDATE public.buyer_distinta_lines SET description='Synthetic stale projection' WHERE id="+id(line)+";");
   assert.equal((await raw(b,"prepare",{rfq,material:projection.materialSha256,plan:[],intents:[]})).error?.code,"40001");
   sql("UPDATE public.buyer_distinta_lines SET description='RHS 200x100x6' WHERE id="+id(line)+";");
   assert.equal(dispatchCount(),0);
   const acl=db("SELECT jsonb_build_array(has_table_privilege('authenticated','private.super_ai1_e1b2_verified_intents','SELECT'),has_table_privilege('anon','private.super_ai1_e1b2_verified_events','INSERT'),has_function_privilege('authenticated','private.super_ai1_e1b2_prepare_bound(uuid,text,timestamptz,text,jsonb,jsonb)','EXECUTE'),has_function_privilege('anon','private.super_ai1_e1b2_reconcile_verified(text,text,uuid,text,text,text,text,timestamptz,text,text)','EXECUTE'),has_function_privilege('authenticated','private.super_ai1_e1b2_mark_verified_core(uuid,uuid,text)','EXECUTE'));");
   assert.deepEqual(acl,[false,false,false,false,false]);
   console.log("E1B2_BOUND_PROJECTION_PASS: material drift, tenant/secret denial, private ACL, zero queue");
 }finally{await b.auth.signOut({scope:"local"});await foreign.auth.signOut({scope:"local"});}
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
   const subject=await ui.review.locator("details p").first().innerText();
   for(const width of [1440,768,390,320]){
     await page.setViewportSize({width,height:900});
     await ui.review.scrollIntoViewIfNeeded();
     assert.ok(await ui.review.evaluate(el=>el.getBoundingClientRect().width>0&&document.documentElement.scrollWidth<=document.documentElement.clientWidth+12));
     const bytes=await page.screenshot();
     assert.equal(bytes.readUInt32BE(16),width);
     console.log("E1B2_BOUND_REVIEW_CAPTURE",width,sha(bytes));
   }
   await ui.region.getByRole("button",{name:"Annulla, modifica la RFQ",exact:true}).click();
   assert.equal(dispatchCount(),0);
   ui=await open();await ui.region.getByRole("checkbox").check();
   await ui.region.getByRole("button",{name:"Conferma e accoda (collaudo)",exact:true}).click();
   await page.getByText(/nessuna trasmissione esterna attiva|RFQ accodata per il collaudo/).first().waitFor({timeout:60000});
   assert.equal(dispatchCount(),1);
   const intent=db("SELECT to_jsonb(i) FROM private.super_ai1_e1b2_verified_intents i JOIN private.super_ai1_e1b2_confirmations c ON c.operation_id=i.operation_id WHERE c.rfq_id="+id(rfq)+" AND c.confirmed_at IS NOT NULL;");
   const key=db("SELECT to_jsonb(idempotency_key) FROM public.buyer_rfq_dispatches WHERE id="+id(intent.dispatch_id)+";");
   // Reuse the actual synthetic browser session. Never print its cookies.
   const jar=await ctx.cookies();
   const client=createServerClient(origin,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,{cookies:{
     getAll:()=>jar.map(({name,value})=>({name,value})),
     setAll:values=>{for(const x of values){const j=jar.findIndex(v=>v.name===x.name);if(j>=0)jar[j].value=x.value;else jar.push(x);}}
   }});
   assert.equal((await client.auth.getUser()).data.user?.id,people.buyer.userId);
   const a={operation:intent.operation_id,dispatch:intent.dispatch_id,recipient:mail,key,payload:intent.payload_sha256};
   const ledger=()=>db("SELECT jsonb_build_array(status,attempt_count,provider_message_id) FROM public.buyer_rfq_dispatches WHERE id="+id(a.dispatch)+";");
   const provider=randomUUID();
   const event=()=>({type:"email.sent",created_at:new Date().toISOString(),data:{email_id:provider,to:[mail],from:"Smart Steel Sales CI <rfq@qa.example.test>",subject,tags:{sss_rfq_invite_v1:intent.correlation}}});
   async function webhook(e,eventId="msg_"+randomUUID(),invalid=false){
     const payload=JSON.stringify(e),timestamp=String(Math.floor(Date.now()/1000));
     const signature=createHmac("sha256",Buffer.from(process.env.RESEND_WEBHOOK_SECRET.replace(/^whsec_/,""),"base64")).update(eventId+"."+timestamp+"."+payload).digest("base64");
     const res=await fetch(app+"/api/webhooks/resend",{method:"POST",headers:{"Content-Type":"application/json","svix-id":eventId,"svix-timestamp":timestamp,"svix-signature":"v1,"+(invalid?"invalid":signature)},body:payload});
     return {code:res.status,body:await res.json()};
   }
   phase="signed events cannot authorize a post";
   assert.equal((await webhook(event())).code,409);
   assert.equal(await call(client,"reserve",a),true);
   assert.equal((await webhook(event())).code,409);
   assert.equal(await call(client,"post",a),true);assert.equal(await call(client,"post",a),false);
   assert.equal(await call(client,"uncertain",{...a,event:randomUUID()}),"uncertain");
   assert.deepEqual(ledger(),["queued",0,null]);
   const e=event(),eventId="msg_"+randomUUID();
   assert.equal((await webhook(e,eventId,true)).code,400);
   assert.equal((await webhook({...e,data:{...e.data,to:["other@example.test"]}})).code,409);
   assert.equal(eventCount(),0);
   phase="accept signed receipt without buyer session";
   const sid=db("SELECT to_jsonb(session_id) FROM private.super_ai1_e1b2_confirmations WHERE operation_id="+id(a.operation)+";");
   await client.auth.signOut({scope:"local"});
   assert.equal(db("SELECT to_jsonb(count(*)) FROM auth.sessions WHERE id="+id(sid)+";"),0);
   assert.deepEqual(await webhook(e,eventId),{code:200,body:{ok:true,status:"accepted"}});
   assert.deepEqual(await webhook(e,eventId),{code:200,body:{ok:true,status:"duplicate"}});
   assert.deepEqual(ledger(),["sent",1,provider]);assert.equal(eventCount(),1);
   // Delivery before the delayed and duplicate sent callbacks: no regression
   // of the authoritative attempt/message status and no second send.
   const delivered={...e,type:"email.delivered",created_at:new Date().toISOString()};
   assert.deepEqual(await webhook(delivered),{code:200,body:{ok:true,status:"delivered"}});
   assert.deepEqual(ledger(),["delivered",1,provider]);
   assert.deepEqual(await webhook({...e,type:"email.delivery_delayed"}),{code:200,body:{ok:true,status:"delivered"}});
   assert.deepEqual(await webhook(e),{code:200,body:{ok:true,status:"delivered"}});
   assert.deepEqual(ledger(),["delivered",1,provider]);
   assert.equal(db("SELECT to_jsonb(status) FROM public.buyer_rfq_dispatch_messages WHERE dispatch_id="+id(a.dispatch)+" AND message_kind='invite';"),"delivered");
   assert.equal(eventCount(),4);
   // All seven event kinds, including failure-before-sent and complaint after
   // delivery, must reduce from the set rather than arrival order.
   const reduce=k=>db("SELECT to_jsonb(private.super_ai1_e1b2_reduce_outcome(ARRAY["+k.map(q).join(",")+"]::text[],false));");
   for(const [kinds,outcome] of [
     [["accepted"],"accepted"],[["delayed","accepted"],"delayed"],
     [["delivered","accepted","delayed"],"delivered"],[["bounced","accepted"],"bounced"],
     [["delivered","complained"],"complained"],[["failed"],"failed"],[["suppressed","accepted"],"suppressed"],
     [["delivered","bounced"],"conflict"],[["failed","suppressed"],"conflict"]
   ]){
     assert.equal(reduce(kinds),outcome);assert.equal(reduce(kinds.slice().reverse()),outcome);
   }
   console.log("E1B2_LIFECYCLE_REDUCER_PASS: seven event kinds, terminal precedence, contradictory terminals, arrival order independent");

   assert.equal(db("SELECT to_jsonb(count(*)) FROM public.buyer_rfq_events WHERE rfq_id="+id(rfq)+" AND event_type='email_sent' AND actor_user_id IS NULL AND metadata->>'source'='verified_provider_receipt';"),1);
   assert.equal((await webhook({...e,data:{...e.data,email_id:randomUUID()}},eventId)).code,500);
   assert.deepEqual(await webhook({...e,data:{...e.data,email_id:randomUUID()}}),{code:200,body:{ok:true,status:"conflict"}});
   assert.deepEqual(ledger(),["delivered",1,provider]);assert.equal(eventCount(),5);
   console.log("E1B2_BOUND_BROWSER_RECEIPT_PASS: exact real render, stale denial, four widths, explicit queue, authorized attempt only, signature/mismatch/replay/conflict, logout and system actor; delivered and late callbacks preserve state; zero provider calls");
 }catch(e){console.log("E1B2_BOUND_FAILURE_PHASE",phase);throw e;}
 finally{await ctx.close();await b.close();}
}
assert.ok(["prepare","browser"].includes(process.argv[2]));
await (process.argv[2]==="prepare"?prepare:browser)();
