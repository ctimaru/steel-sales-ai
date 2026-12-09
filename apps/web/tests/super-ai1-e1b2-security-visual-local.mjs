/** Real local Auth, scoped picker/review and delivery revalidation. Synthetic
 * records only. No provider, send button, external requests or hosted DB.
 */
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {chromium} from "playwright";
import {generatePerformanceSwitch} from "./super-ai1-e1b2-performance-patch.mjs";
import {app,origin,sql,login,people,IT,RO,access,businessSnapshot,uuid} from "./super-ai1-entitlement-evidence-local.mjs";
assert.equal(process.env.SUPER_AI1_E1B2_SECURITY_TEST,"1");
const mode=process.argv[2];assert.ok(["browser","benchmark","delivery","optimize"].includes(mode));
const q=s=>"'"+String(s).replaceAll("'","''")+"'";
const id=s=>{assert.match(s,uuid);return q(s)+"::uuid";};
const itRfq="00000000-0000-0000-0000-000000023321",euRfq="00000000-0000-0000-0000-000000023323",freeRfq="00000000-0000-0000-0000-000000023324",expiredRfq="00000000-0000-0000-0000-000000023322";
const qaRfq="00000000-0000-4000-8000-000000096351",dispatch="00000000-0000-4000-8000-000000096352",deliveryRfq="00000000-0000-4000-8000-000000096353";
const email="sales@"+IT.domain,roEmail="sales@"+RO.domain;
const actor=people.trader;
const guard="DO $g$ BEGIN IF (SELECT count(*) FROM auth.users)<>5 OR (SELECT count(*) FROM public.organizations WHERE slug LIKE 'dt23-%')<>4 OR EXISTS(SELECT 1 FROM cron.job WHERE active) OR NOT EXISTS(SELECT 1 FROM public.network_companies WHERE id="+id(IT.id)+" AND website_domain="+q(IT.domain)+") OR NOT EXISTS(SELECT 1 FROM public.network_companies WHERE id="+id(RO.id)+" AND website_domain="+q(RO.domain)+") THEN RAISE EXCEPTION 'Not disposable fixture'; END IF; END $g$;";
sql("BEGIN READ ONLY; "+guard+" ROLLBACK;");
const rpc=async(c,name,args)=>{const r=await c.rpc(name,args);assert.ok(!r.error,name+" SQLSTATE="+(r.error?.code??"unknown"));return r.data;};
const denied=async(c,name,args)=>{const r=await c.rpc(name,args);assert.equal(r.error?.code,"42501");assert.equal(r.error.message,"RFQ recipient no longer eligible for delivery");};
const rows=async(c,rfq)=>{const r=await c.from("buyer_rfq_suppliers").select("*").eq("rfq_id",rfq);assert.ok(!r.error);return r.data;};
const counters=()=>JSON.parse(sql("BEGIN READ ONLY; SELECT jsonb_build_object('dispatches',(select count(*) from public.buyer_rfq_dispatches),'messages',(select count(*) from public.buyer_rfq_dispatch_messages)); ROLLBACK;"));
let phase="startup";
async function visual(){
 const before=counters();
 // Dedicated draft references the existing synthetic tenant's original bill.
 // This fixture is not a new production workflow or a real commercial request.
 sql("BEGIN; "+guard+" INSERT INTO public.buyer_rfq_campaigns(id,owner_user_id,organization_id,source_distinta_id,title,status,due_at) SELECT "+id(qaRfq)+",owner_user_id,organization_id,source_distinta_id,'SUPER-AI1 Scoped RFQ QA','draft',now()+interval '14 days' FROM public.buyer_rfq_campaigns WHERE id="+id(euRfq)+" AND owner_user_id="+id(actor.userId)+" AND organization_id="+id(actor.org)+"; COMMIT;");
 const b=await chromium.launch({channel:"chrome",headless:true});
 const c=await login(actor);
 async function open(p,rfq,width=1440,pinned=null){
   const ctx=await b.newContext({locale:"it-IT",viewport:{width,height:900},reducedMotion:"reduce"});
   await ctx.route("**/*",route=>{const u=new URL(route.request().url());return u.origin===app||u.origin===origin?route.continue():route.abort();});
   const page=await ctx.newPage();await page.goto(app+"/login",{waitUntil:"domcontentloaded",timeout:90000});
   await page.locator('input[name="email"]').fill(p.email);await page.locator('input[name="password"]').fill(p.password);
   await page.getByRole("button",{name:"Accedi",exact:true}).click();
   await page.waitForURL(u=>u.pathname==="/dashboard",{timeout:90000});
   await page.goto(app+"/rfq-hub/"+rfq+(pinned?"?dal="+pinned:""),{waitUntil:"domcontentloaded",timeout:90000});
   const cookie=page.getByTestId("mobile-cookie-consent");
   if(await cookie.isVisible())await cookie.getByRole("button",{name:"Accetta necessari"}).click();
   const picker=page.getByTestId("rfq-supplier-picker");await picker.waitFor({timeout:60000});
   await page.getByTestId("rfq-picker-network-scope").waitFor({timeout:60000});
   return {page,ctx,picker};
 }
 async function captures(page,target,label,widths=[1440,390,320,768]){
   for(const width of widths){
     await page.setViewportSize({width,height:900});
     await target.evaluate(el=>window.scrollTo({top:Math.max(0,window.scrollY+el.getBoundingClientRect().top-135),left:0,behavior:"instant"}));
     assert.ok(await target.evaluate(el=>{
       const r=el.getBoundingClientRect(),hit=document.elementFromPoint(r.left+r.width/2,Math.min(r.top+20,r.bottom-1));
       return r.width>0&&r.top>=0&&r.top<window.innerHeight&&hit!==null&&el.contains(hit)&&
         document.documentElement.scrollWidth<=document.documentElement.clientWidth+12;
     }),"Responsive target clipped or obscured");
     const bytes=await page.screenshot();
     assert.equal(bytes.subarray(0,8).toString("hex"),"89504e470d0a1a0a");
     assert.equal(bytes.readUInt32BE(16),width);
     console.log("SUPER_AI1_E1B2_VISUAL_CAPTURE",label,width,createHash("sha256").update(bytes).digest("hex"));
   }
 }
 const choice=(p,name)=>p.getByRole("checkbox",{name:"Seleziona "+name,exact:true});
 try{
   phase="Italy scoped pinned, keyboard and search";
   const a=await open(people.buyer,itRfq,1440,IT.id);
   assert.match(await a.picker.getByTestId("rfq-picker-network-scope").innerText(),/Produttori\s*·\s*Italia/);
   const pin=a.picker.getByTestId("rfq-picker-pinned");await pin.waitFor();
   const it=choice(pin,IT.name);await it.waitFor();assert.equal(await it.isChecked(),false);
   await it.focus();await it.press("Space");assert.equal(await it.isChecked(),true);
   await it.press("Space");assert.equal(await it.isChecked(),false);
   await captures(a.page,pin,"IT-pinned");
   const search=a.picker.getByLabel("Cerca un fornitore",{exact:true});
   await search.fill("SUPER-AI1 QA Romania");await a.picker.getByText(/Nessun risultato/).waitFor({timeout:60000});
   assert.equal(await choice(a.picker,RO.name).count(),0);
   await a.page.goto(app+"/rfq-hub/"+itRfq+"?dal="+RO.id,{waitUntil:"domcontentloaded"});
   await a.page.getByTestId("rfq-picker-network-scope").waitFor();
   assert.equal(await a.page.getByTestId("rfq-picker-pinned").count(),0);
   await a.ctx.close();
   phase="Europe scoped pinned and explicit saved selection";
   const eu=await open(actor,qaRfq,390,RO.id);
   const euScope=eu.picker.getByTestId("rfq-picker-network-scope");
   assert.match(await euScope.innerText(),/Produttori\s*·\s*Europa/);
   const ro=choice(eu.picker.getByTestId("rfq-picker-pinned"),RO.name);await ro.waitFor();
   assert.equal(await ro.isChecked(),false);
   assert.equal((await rows(c,qaRfq)).length,0);
   await captures(eu.page,euScope,"EU-scope");
   // Exact real search, not just a pre-seeded checkbox.
   await eu.picker.getByLabel("Cerca un fornitore",{exact:true}).fill("SUPER-AI1 QA Italia");
   await eu.picker.getByText(/Risultati della ricerca/).waitFor({timeout:60000});
   const found=choice(eu.picker,IT.name);await found.waitFor({timeout:60000});
   assert.equal(await found.isChecked(),false);await found.check();
   await eu.picker.getByRole("button",{name:"Aggiungi 1 alla RFQ",exact:true}).click();
   await eu.picker.getByText(/1 fornitore aggiunto alla RFQ/).waitFor({timeout:60000});
   const selected=await rows(c,qaRfq);assert.equal(selected.length,1);
   assert.equal(selected[0].supplier_network_company_id,IT.id);assert.equal(selected[0].supplier_email_normalized,email);
   assert.equal(selected[0].status,"draft");
   await eu.page.reload({waitUntil:"domcontentloaded"});
   await eu.page.getByTestId("rfq-step2-continue").waitFor();
   assert.equal((await rows(c,qaRfq)).length,1);
   await eu.page.getByTestId("rfq-step2-continue").click();
   const step=eu.page.getByTestId("rfq-step3");await step.waitFor();
   const openReview=step.getByRole("button",{name:/Controlla 1 destinatario/});await openReview.click();
   const review=step.getByRole("region",{name:"Conferma finale invio RFQ"});await review.waitFor();
   assert.ok((await review.innerText()).includes(email));
   assert.ok(!(await review.innerText()).includes(roEmail));
   assert.equal(await review.getByRole("button",{name:/Conferma e invia a 1 fornitore/}).isEnabled(),false);
   await captures(eu.page,review,"EU-review");
   await review.getByRole("button",{name:"Annulla, modifica la RFQ",exact:true}).click();
   await openReview.click();await review.waitFor();
   assert.equal(await review.getByRole("button",{name:/Conferma e invia a 1 fornitore/}).isEnabled(),false);
   await review.getByRole("button",{name:"Annulla, modifica la RFQ",exact:true}).click();
   await eu.ctx.close();
   phase="Free and expired UI";
   for(const [p,rfq,label] of [[people.processor,freeRfq,"Free"],[people.producer,expiredRfq,"Expired"]]){
     const x=await open(p,rfq,390,IT.id);
     const state=x.picker.getByTestId("rfq-picker-network-scope");
     assert.match(await state.innerText(),/La selezione dal Network non è abilitata/);
     assert.equal(await x.picker.getByTestId("rfq-picker-pinned").count(),0);
     assert.equal(await choice(x.picker,IT.name).count(),0);
     await captures(x.page,state,label,[390]);await x.ctx.close();
   }
   assert.deepEqual(counters(),before);
   console.log("SUPER_AI1_E1B2_SCOPED_BROWSER_PASS: scoped IT/EU, exact pinned, keyboard, search, one explicit draft recipient, review cancel, Free/expired, no dispatch");
 }finally{await b.close();await c.auth.signOut({scope:"local"});}
}
function switchReader(target){
 assert.equal(process.env.SUPER_AI1_E1B2_PERFORMANCE_TEST,"1");
 sql("BEGIN;\n"+guard+"\n"+generatePerformanceSwitch(target)+"\nCOMMIT;");
}
async function benchmark(){
 const c=await login(actor);
 const before=businessSnapshot();
 const sizes=()=>JSON.parse(sql("BEGIN READ ONLY; SELECT count(*) FROM public.network_companies WHERE publication_status='published' AND archived_at IS NULL; ROLLBACK;"));
 async function sample(size,name,args,expectedMin,expectedMax,label,implementation){
   const first=await rpc(c,name,args);
   const elapsed=[],counts=[];
   for(let i=0;i<5;i++){
     const start=performance.now(),x=await rpc(c,name,args);
     elapsed.push(performance.now()-start);counts.push(x.candidates.length);
     assert.deepEqual(x,first,"Unstable candidate response");
     assert.equal(x.network_enabled,true);assert.ok(x.candidates.length>=expectedMin&&x.candidates.length<=expectedMax);
     assert.ok(x.candidates.filter(r=>r.supplier_network_company_id).every(r=>r.email?.endsWith(".example.test")));
   }
   elapsed.sort((a,b)=>a-b);
   console.log("SUPER_AI1_E1B2_PERF_SAMPLE",JSON.stringify({published:size,rpc:name,scenario:label,implementation,query:args.p_query??null,n:5,p50_ms:Math.round(elapsed[2]),max_ms:Math.round(elapsed[4]),count:counts[0]}));
   return first;
 }
 async function compare(size,name,args,min,max,label){
   switchReader("baseline");
   const before=await sample(size,name,args,min,max,label,"baseline");
   switchReader("optimized");
   const after=await sample(size,name,args,min,max,label,"optimized");
   assert.deepEqual(after,before,"Optimized reader changed the exact ranked result");
   console.log("SUPER_AI1_E1B2_PERF_PARITY",JSON.stringify({published:size,rpc:name,scenario:label,count:after.candidates.length}));
 }
 try{
   phase="two producer baseline";
   assert.equal(sizes(),2);
   await compare(2,"distinta2_supplier_picker",{p_rfq_id:euRfq},1,114,"grouped_saved");
   await compare(2,"rfqh2_supplier_candidates",{p_rfq_id:euRfq,p_query:"SUPER-AI1 QA Italia",p_limit:40},1,40,"specific_name");
   phase="synthetic 1000 producer scale";
   // Only the disposable dataset; each company has its own synthetic source
   // assertion, active role, family and reviewed corporate email.
   sql("BEGIN; "+guard+" INSERT INTO public.network_companies(legal_name,country_code,website_url,website_domain,description,publication_status,claimed_status,verification_status) SELECT 'SSS BENCH QA '||g,CASE WHEN g%2=0 THEN 'IT' ELSE 'RO' END,'https://bench-'||g||'.example.test','bench-'||g||'.example.test','Synthetic benchmark only','published','unclaimed','unverified' FROM generate_series(1,1000) g; "+
   "INSERT INTO public.network_data_assertions(entity_type,entity_id,field_path,asserted_value,source_type,source_reference,ownership_type,review_state) SELECT 'company',id,'qa_benchmark','{\"synthetic\":true}'::jsonb,'public_web',website_url||'/qa','platform_curated','accepted' FROM public.network_companies WHERE website_domain LIKE 'bench-%.example.test'; "+
   "INSERT INTO public.network_company_role_assignments(company_id,role_id,is_primary,source_assertion_id) SELECT a.entity_id,r.id,true,a.id FROM public.network_data_assertions a JOIN public.network_companies c ON c.id=a.entity_id CROSS JOIN public.network_company_roles r WHERE c.website_domain LIKE 'bench-%.example.test' AND a.field_path='qa_benchmark' AND r.canonical_key='producer' AND r.status='active'; "+
   "INSERT INTO public.network_company_products(company_id,product_family_id,relationship_type,source_assertion_id) SELECT a.entity_id,f.id,'produces',a.id FROM public.network_data_assertions a JOIN public.network_companies c ON c.id=a.entity_id CROSS JOIN public.network_product_families f WHERE c.website_domain LIKE 'bench-%.example.test' AND a.field_path='qa_benchmark' AND f.canonical_key='tubes_pipes' AND f.status='active'; "+
   "INSERT INTO public.network_contacts(company_id,contact_type,display_name,email,publication_status,verification_status,privacy_classification,privacy_legal_basis,lia_status,art14_status,privacy_reviewed_at,privacy_reviewed_by,privacy_review_expires_at) SELECT id,'sales','Synthetic benchmark office','sales@'||website_domain,'published','verified','company_channel','not_applicable_company_data','not_required','not_required',now(),"+id(actor.userId)+",now()+interval '1 hour' FROM public.network_companies WHERE website_domain LIKE 'bench-%.example.test'; COMMIT;");
   assert.equal(sizes(),1002);
   await compare(1002,"distinta2_supplier_picker",{p_rfq_id:euRfq},1,114,"grouped_saved");
   await compare(1002,"rfqh2_supplier_candidates",{p_rfq_id:euRfq,p_query:"SUPER-AI1 QA Italia",p_limit:40},1,40,"specific_name");
   await compare(1002,"rfqh2_supplier_candidates",{p_rfq_id:euRfq,p_query:"SSS BENCH QA",p_limit:40},40,40,"broad_name");
   await compare(1002,"rfqh2_supplier_candidates",{p_rfq_id:euRfq,p_query:"sales@bench-999.example.test",p_limit:40},1,1,"contact_email");
   // Exercise actual recommended group with a recognized material family.
   const line="00000000-0000-0000-0000-000000023334";
   const old=JSON.parse(sql("BEGIN READ ONLY; SELECT to_jsonb(description) FROM public.buyer_distinta_lines WHERE id="+id(line)+"; ROLLBACK;"));
   sql("UPDATE public.buyer_distinta_lines SET description='RHS 200x100x6' WHERE id="+id(line)+";");
   try{
     await compare(1002,"distinta2_supplier_picker",{p_rfq_id:euRfq},24,114,"grouped_recommended");
     const grouped=await rpc(c,"distinta2_supplier_picker",{p_rfq_id:euRfq});
     assert.ok(grouped.candidates.some(x=>x.group==="recommended"),"Recommended group missing");
   }finally{sql("UPDATE public.buyer_distinta_lines SET description="+q(old)+" WHERE id="+id(line)+";");}
   assert.deepEqual(businessSnapshot(),before);
   console.log("SUPER_AI1_E1B2_PERFORMANCE_PASS: exact baseline/optimized parity on 7 scenarios, 5 warmed measurements each, no production SLA claim");
 }finally{await c.auth.signOut({scope:"local"});}
}
async function delivery(){
 const c=await login(actor),foreign=await login(people.buyer);
 const key="rfqh3-"+dispatch+"-invite-v1",retryKey="rfqh3-"+dispatch+"-invite-v2",reminderKey="rfqh3-"+dispatch+"-reminder-v1";
 const tokenHash=tag=>createHash("sha256").update("disposable-qa-"+tag).digest("hex");
 const pre=async(client,kind,k,expected,addr=email)=>assert.equal(await rpc(client,"rfqh3_delivery_preflight",{p_dispatch_id:dispatch,p_recipient_email:addr,p_idempotency_key:k,p_kind:kind}),expected);
 const retry={p_dispatch_id:dispatch,p_token_hash:tokenHash("retry"),p_idempotency_key:retryKey};
 const reminder={p_dispatch_id:dispatch,p_idempotency_key:reminderKey};
 const snap=()=>sql("BEGIN READ ONLY; SELECT md5(jsonb_build_array((select to_jsonb(d) from public.buyer_rfq_dispatches d where d.id="+id(dispatch)+"),(select jsonb_agg(to_jsonb(s) order by s.id) from public.buyer_rfq_suppliers s where s.rfq_id="+id(deliveryRfq)+"),(select jsonb_agg(to_jsonb(m) order by m.id) from public.buyer_rfq_dispatch_messages m where m.rfq_id="+id(deliveryRfq)+"),(select count(*) from public.buyer_rfq_events where rfq_id="+id(deliveryRfq)+"))::text); ROLLBACK;");
 const setState=(state)=>sql("BEGIN; UPDATE public.buyer_rfq_dispatches SET status="+q(state)+",sent_at=now()-interval '25 hours',attempt_count=2 WHERE id="+id(dispatch)+" AND rfq_id="+id(deliveryRfq)+"; UPDATE public.buyer_rfq_suppliers SET status="+q(state)+" WHERE rfq_id="+id(deliveryRfq)+"; COMMIT;");
 async function blocked(kind,k,name,args){
   const before=snap();await pre(c,kind,k,false);await denied(c,name,args);assert.equal(snap(),before,"Denied preparation changed ledger");
 }
 try{
   phase="positive queue only in disposable ledger";
   await access(c,actor,true,true);
   // Independent synthetic draft, even if the responsive test failed.
   sql("BEGIN; "+guard+" INSERT INTO public.buyer_rfq_campaigns(id,owner_user_id,organization_id,source_distinta_id,title,status,due_at) SELECT "+id(deliveryRfq)+",owner_user_id,organization_id,source_distinta_id,'SUPER-AI1 Delivery QA','draft',now()+interval '14 days' FROM public.buyer_rfq_campaigns WHERE id="+id(euRfq)+" AND owner_user_id="+id(actor.userId)+" AND organization_id="+id(actor.org)+"; COMMIT;");
   await rpc(c,"rfqh2_add_supplier",{p_rfq_id:deliveryRfq,p_identity_source:"network_contact",p_supplier_network_company_id:IT.id,p_supplier_network_contact_id:"00000000-0000-4000-8000-000000096341",p_supplier_email:email});
   const s=await rows(c,deliveryRfq);assert.equal(s.length,1);assert.equal(s[0].supplier_email_normalized,email);
   // No application send action or provider call. The actual launch RPC only
   // creates a synthetic queue under the disabled-provider/zero-cron fixture.
   await rpc(c,"rfqh3_launch_campaign",{p_rfq_id:deliveryRfq,p_due_at:null,p_buyer_message:"QA only",p_dispatches:[{dispatch_id:dispatch,supplier_id:s[0].id,token_hash:tokenHash("first"),idempotency_key:key}]});
   await pre(c,"invite",key,true);await pre(c,"invite",retryKey,false);await pre(c,"invite",key,false,"other@example.test");
   await pre(foreign,"invite",key,false);
   phase="positive retry preparation";
   await rpc(c,"rfqh3_mark_dispatch_result",{p_dispatch_id:dispatch,p_success:false,p_provider_message_id:null,p_error:"Synthetic provider failure (no call)"});
   await rpc(c,"rfqh3_prepare_retry",retry);await pre(c,"invite",retryKey,true);
   phase="changed address blocks queued attempt";
   sql("UPDATE public.network_contacts SET email="+q("changed@"+IT.domain)+" WHERE company_id="+id(IT.id)+";");
   await pre(c,"invite",retryKey,false);
   setState("failed");await blocked("invite",retryKey,"rfqh3_prepare_retry",retry);
   sql("UPDATE public.network_contacts SET email="+q(email)+" WHERE company_id="+id(IT.id)+";");
   phase="historical sent-state fixture, not a real send";
   setState("sent");
   await rpc(c,"rfqh3_prepare_reminder",reminder);await pre(c,"reminder",reminderKey,true);
   await pre(c,"reminder",reminderKey+"-wrong",false);
   phase="same-session EU revocation after queue";
   sql("INSERT INTO public.organization_product_entitlement_events(organization_id,product_key,event_type,source_kind,source_reference,idempotency_key,actor_authority_type,metadata) VALUES ("+id(actor.org)+",'network_pro_producers_eu','revoked','pilot','super-ai1-disposable-qa','super-ai1.qa.eu.delivery.revoke.v1','system','{}'::jsonb);");
   await access(c,actor,false,false);
   await blocked("reminder",reminderKey,"rfqh3_prepare_reminder",reminder);
   setState("failed");await blocked("invite",retryKey,"rfqh3_prepare_retry",retry);
   phase="independent opt-out after synthetic reactivation";
   sql("INSERT INTO public.organization_product_entitlement_events(organization_id,product_key,event_type,source_kind,source_reference,idempotency_key,expires_at,actor_authority_type,metadata) VALUES ("+id(actor.org)+",'network_pro_producers_eu','granted','pilot','super-ai1-disposable-qa','super-ai1.qa.eu.delivery.reactivate.v1',now()+interval '15 minutes','system','{}'::jsonb);");
   await access(c,actor,true,true);setState("sent");await pre(c,"reminder",reminderKey,true);
   sql("INSERT INTO public.buyer_rfq_email_suppressions(email_normalized,reason,provider) VALUES ("+q(email)+",'opt_out','recipient');");
   await blocked("reminder",reminderKey,"rfqh3_prepare_reminder",reminder);
   setState("failed");await blocked("invite",retryKey,"rfqh3_prepare_retry",retry);
   assert.equal(sql("BEGIN READ ONLY; SELECT count(*) FROM public.buyer_rfq_dispatches WHERE rfq_id="+id(deliveryRfq)+" AND provider_message_id IS NOT NULL; ROLLBACK;"),"0");
   assert.equal(sql("BEGIN READ ONLY; SELECT count(*) FROM public.buyer_rfq_dispatch_messages WHERE rfq_id="+id(deliveryRfq)+" AND provider_message_id IS NOT NULL; ROLLBACK;"),"0");
   console.log("SUPER_AI1_E1B2_DELIVERY_PASS: exact queued attempt, retry/reminder positive setup, changed address, foreign actor, revocation and active-plan opt-out deny, unchanged denied ledger, zero provider IDs or calls");
 }finally{await c.auth.signOut({scope:"local"});await foreign.auth.signOut({scope:"local"});}
}
try{await ({browser:visual,benchmark,delivery,optimize:()=>switchReader("optimized")})[mode]();}catch(e){console.log("SUPER_AI1_E1B2_SECURITY_FAILURE_PHASE",mode,phase);throw e;}
