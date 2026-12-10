/** B2.C2.A2: genuine local Auth, two DB transactions, loopback-only transport.
 * Invoked only after A1 acceptance in the same disposable database.
 */
import assert from "node:assert/strict";
import {createHash,randomBytes,randomUUID} from "node:crypto";
import {readFileSync} from "node:fs";
import {spawn} from "node:child_process";
import {createServer} from "node:http";
import {createClient} from "@supabase/supabase-js";
import {sql,login,people,IT,RO,uuid,origin,access} from "./super-ai1-entitlement-evidence-local.mjs";
import {assertCommercialEgress,postCommercialEmail} from "../lib/super-ai1-e1b2-commercial-egress.ts";
const [preflightPath,bridgePath,selectionPath,supplierPath,orderPath]=process.argv.slice(2);
const sha=b=>createHash("sha256").update(b).digest("hex");
const blob=b=>createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");
const read=(p,h)=>{const b=readFileSync(p);assert.equal(blob(b),h);return b.toString("utf8");};
const preflight=read(preflightPath,"d5f09c2bb43bf56fd62318b48b2814f40676259b");
const bridge=read(bridgePath,"dbdf720823dffeb0229c31a1b37cd0a7b45a5f1f");
const selection=read(selectionPath,"932ca0550e056506f99970b80c376bbe116a1297");
const supplierPreflight=read(supplierPath,"abb915a3f3e333a85f244a4ac3039ed756a52274");
const order=read(orderPath,"5b1b15fd3508ea2c4f6b15f54668c298866063d2");
const q=v=>"'"+String(v).replaceAll("'","''")+"'";
const id=v=>{assert.match(v,uuid);return q(v)+"::uuid";};
const guard="DO $g$ BEGIN IF (SELECT count(*) FROM auth.users)<>5 OR (SELECT count(*) FROM public.organizations WHERE slug LIKE 'dt23-%')<>4 OR (SELECT count(*) FROM public.network_companies WHERE publication_status='published' AND archived_at IS NULL)<>2 OR EXISTS(SELECT 1 FROM cron.job WHERE active) OR NOT EXISTS(SELECT 1 FROM public.network_companies WHERE id="+id(IT.id)+" AND website_domain="+q(IT.domain)+") OR NOT EXISTS(SELECT 1 FROM public.network_companies WHERE id="+id(RO.id)+" AND website_domain="+q(RO.domain)+") THEN RAISE EXCEPTION 'Not exact disposable fixture'; END IF; END $g$;";
const db=s=>JSON.parse(sql("BEGIN READ ONLY;\n"+s+"\nROLLBACK;"));
const tx=s=>sql("BEGIN;\n"+guard+"\n"+s+"\nCOMMIT;");
const refuse=(s,code)=>assert.throws(()=>tx(s),new RegExp("SQLSTATE="+code));
const historySQL="select jsonb_object_agg(version,name) from supabase_migrations.schema_migrations;";
const coreSQL="select jsonb_object_agg(n.nspname||'.'||p.proname||'('||oidvectortypes(p.proargtypes)||')',jsonb_build_array(p.oid::text,md5(pg_get_functiondef(p.oid)),p.proacl::text,pg_get_userbyid(p.proowner))) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='private' and left(p.proname,15)='super_ai1_e1b2_';";
const before={history:db(historySQL),core:db(coreSQL)};
assert.equal(Object.keys(before.core).length,25);
assert.equal(db("select to_jsonb(count(*)) from private.super_ai1_c1_admissions;"),2);
const selectionCatalog="select jsonb_build_array(p.oid::text,p.proacl::text,pg_get_userbyid(p.proowner),p.prosecdef,p.proconfig,md5(p.prosrc)) from pg_proc p where p.oid=to_regprocedure('private.rfqh2_add_supplier_impl(uuid,text,text,text,uuid,uuid,uuid,uuid,uuid)');";
const initialSelection=db(selectionCatalog);
assert.equal(initialSelection[5],"168493878d6b9b160980c814b675dfe6");
sql("BEGIN;\n"+guard+"\n"+selection+"\nROLLBACK;");
assert.deepEqual(db(selectionCatalog),initialSelection);
tx(preflight+"\n"+bridge+"\n"+selection+"\n"+supplierPreflight);
const orderSigs=[...order.matchAll(/p\.oid=to_regprocedure\('((?:private|rfqh_secure)\.rfqh(?:7|9|13)_[^']+)'\)/g)].map(m=>m[1]);
assert.equal(orderSigs.length,8);assert.equal(new Set(orderSigs).size,8);
const orderCatalog="select jsonb_object_agg(v.sig,jsonb_build_array(p.oid::text,p.proacl::text,pg_get_userbyid(p.proowner),p.prosecdef,p.proconfig,p.provolatile::text,md5(p.prosrc))) from unnest(array["+orderSigs.map(q).join(",")+"]) v(sig) join pg_proc p on p.oid=to_regprocedure(v.sig);";
const orderTables=["buyer_procurement_approvals","buyer_purchase_order_drafts","buyer_purchase_order_lines","buyer_purchase_order_supplier_responses","buyer_purchase_order_version_lines","buyer_purchase_order_versions","buyer_rfq_award_allocations","buyer_rfq_awards"];
const orderPolicies="select jsonb_agg(to_jsonb(p) order by tablename,policyname) from pg_policies p where schemaname='public' and tablename in ("+orderTables.map(q).join(",")+");";
const orderCounts="select jsonb_build_array("+orderTables.map(n=>"(select count(*) from public."+n+")").join(",")+");";
const guardCount="select to_jsonb(count(*)) from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname in ("+orderTables.map(q).join(",")+") and t.tgname='super_ai1_c2_order_row_guard' and not t.tgisinternal and t.tgenabled='O';";
const orderBefore={catalog:db(orderCatalog),policies:db(orderPolicies),counts:db(orderCounts)};
assert.equal(Object.keys(orderBefore.catalog).length,8);
assert.equal(db(guardCount),0);
sql("BEGIN;\n"+guard+"\n"+order+"\nROLLBACK;");
assert.deepEqual(db(orderCatalog),orderBefore.catalog);assert.equal(db(guardCount),0);
tx(order);
const orderAfter=db(orderCatalog);
for(const sig of orderSigs){assert.deepEqual(orderAfter[sig].slice(0,6),orderBefore.catalog[sig].slice(0,6));assert.notEqual(orderAfter[sig][6],orderBefore.catalog[sig][6]);}
assert.equal(db(guardCount),8);
assert.deepEqual(db(orderPolicies),orderBefore.policies);
assert.deepEqual(db(orderCounts),orderBefore.counts);
assert.deepEqual(db(coreSQL),before.core);
assert.deepEqual(db("select jsonb_build_array(has_function_privilege('authenticated','public.rfqh9_delivery_preflight(uuid,text,text,text)','execute'),has_function_privilege('anon','public.rfqh9_delivery_preflight(uuid,text,text,text)','execute'),has_function_privilege('service_role','public.rfqh9_delivery_preflight(uuid,text,text,text)','execute'),has_function_privilege('service_role','private.super_ai1_c2_order_row_guard()','execute'));"),[true,false,false,false]);
refuse(order,"55000");assert.deepEqual(db(orderCatalog),orderAfter);
console.log("E1B2_C2A4_CATALOG_PASS: eight source-bound routines, eight order table triggers, rollback/replay, ACL/RLS and 25 core preserved");
const changedSelection=db(selectionCatalog);
assert.deepEqual(changedSelection.slice(0,5),initialSelection.slice(0,5));
assert.notEqual(changedSelection[5],initialSelection[5]);
assert.deepEqual(db(coreSQL),before.core);
assert.deepEqual(db("select jsonb_build_array(has_function_privilege('anon','public.rfqh6_supplier_delivery_preflight(text,uuid,text,text,text)','execute'),has_function_privilege('authenticated','public.rfqh6_supplier_delivery_preflight(text,uuid,text,text,text)','execute'),has_function_privilege('service_role','public.rfqh6_supplier_delivery_preflight(text,uuid,text,text,text)','execute'));"),[true,true,false]);
const grants=db("select jsonb_build_array(has_function_privilege('authenticated','public.rfqh3_delivery_preflight(uuid,text,text,text)','EXECUTE'),has_function_privilege('authenticated','public.rfqh6_delivery_preflight(uuid,uuid,text,text)','EXECUTE'),has_function_privilege('anon','public.rfqh3_delivery_preflight(uuid,text,text,text)','EXECUTE'),has_function_privilege('service_role','public.rfqh6_delivery_preflight(uuid,uuid,text,text)','EXECUTE'),has_function_privilege('authenticated','private.super_ai1_e1b2_delivery_preflight_impl(uuid,text,text,text)','EXECUTE'));");
assert.deepEqual(grants,[true,true,false,false,false]);

const oldBuyer="00000000-0000-0000-0000-000000023321";
const pinned=randomUUID(),legacy=randomUUID(),contact=randomUUID();
const pinnedEmail="sales@"+IT.domain,legacyEmail="c2a2-supplier@qa.example.test";
const secret=randomBytes(32).toString("hex"),receiptSecret=randomBytes(32).toString("hex");
const pin=rfq=>"INSERT INTO private.super_ai1_c1_admissions(rfq_id,organization_id,actor_id,secret_sha256,expires_at) VALUES ("+[id(rfq),id(people.buyer.org),id(people.buyer.userId),q(sha(secret)),"clock_timestamp()+interval '20 minutes'"].join(",")+");";
const campaigns=[pinned,legacy].map(rfq=>"INSERT INTO public.buyer_rfq_campaigns(id,owner_user_id,organization_id,source_distinta_id,title,status,due_at) SELECT "+id(rfq)+",owner_user_id,organization_id,source_distinta_id,'Synthetic C2A2 RFQ','draft',now()+interval '14 days' FROM public.buyer_rfq_campaigns WHERE id="+id(oldBuyer)+";").join("\n");
tx(campaigns+"\nINSERT INTO public.network_contacts(id,company_id,contact_type,display_name,email,publication_status,verification_status,privacy_classification,privacy_legal_basis,lia_status,art14_status,privacy_reviewed_at,privacy_reviewed_by,privacy_review_expires_at) VALUES ("+[id(contact),id(IT.id),"'sales'","'Synthetic C2A2 contact'",q(pinnedEmail),"'published'","'verified'","'company_channel'","'not_applicable_company_data'","'not_required'","'not_required'","now()",id(people.buyer.userId),"now()+interval '1 hour'"].join(",")+");\nUPDATE private.rfqh3_config SET webhook_db_secret_sha256="+q(sha(receiptSecret))+" WHERE singleton;");
const buyer=await login(people.buyer),foreign=await login(people.trader),viewer=await login(people.buyerViewer);
const anon=createClient(origin,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
async function rpc(c,name,args){
  const r=await c.rpc(name,args);
  assert.ok(!r.error,name+" SQLSTATE="+(r.error?.code??"unknown"));
  return r.data;
}
async function deny(c,name,args){
 const r=await c.rpc(name,args);assert.equal(r.error?.code,"42501",name);
}
async function bool(c,name,args,want){assert.equal(await rpc(c,name,args),want,name);}
const dispatch=(rfq,supplier)=>{const d=randomUUID();return {dispatch_id:d,supplier_id:supplier,token_hash:sha(randomBytes(32)),idempotency_key:"rfqh3-"+d+"-invite-v1"};};
const launch=(rfq,d)=>({p_rfq_id:rfq,p_due_at:null,p_buyer_message:"Local synthetic only",p_dispatches:[d]});
// Deterministic two-connection synchronization, no guessed sleep to hold a lock.
async function hold(statement){
 const env={PATH:process.env.PATH,HOME:process.env.HOME,LC_ALL:"C",PGHOST:"127.0.0.1",PGPORT:"54322",PGUSER:"postgres",PGPASSWORD:"postgres",PGDATABASE:"postgres",PGSSLMODE:"disable",PGCONNECT_TIMEOUT:"5",PGOPTIONS:"-c lock_timeout=1500ms -c statement_timeout=30000 -c idle_in_transaction_session_timeout=15000"};
 const child=spawn("psql",["-X","-qAt","-w","-v","ON_ERROR_STOP=1","-v","VERBOSITY=sqlstate"],{env,stdio:["pipe","pipe","pipe"]});
 let out="",ended=false;
 const done=new Promise(resolve=>{child.on("exit",code=>{ended=true;resolve(code);});child.on("error",()=>{ended=true;resolve(-1);});});
 // Consume stderr without printing any fixture SQL.
 child.stderr.resume();child.stdin.on("error",()=>{});
 try{
   await new Promise((resolve,reject)=>{
     const timer=setTimeout(()=>reject(Error("C2A2 lock barrier timeout")),8000);
     child.stdout.on("data",chunk=>{out+=chunk.toString();if(out.includes("C2A2_LOCK_HELD")){clearTimeout(timer);resolve();}});
     done.then(()=>{clearTimeout(timer);if(!out.includes("C2A2_LOCK_HELD"))reject(Error("C2A2 lock session ended"));});
     child.stdin.write("BEGIN;\n"+guard+"\n"+statement+"\n\\echo C2A2_LOCK_HELD\n");
   });
 }catch(e){if(!ended)child.kill();await done;throw e;}
 return async commit=>{if(ended)throw Error("C2A2 lock session disappeared");child.stdin.end(commit?"COMMIT;\n":"ROLLBACK;\n");assert.equal(await done,0);};
}
let server;
let posts=[];
const endpoint="http://127.0.0.1:38081/emails";
const localKey="flow1-local-synthetic";
let failNext=false;
const envelope=(recipient,key)=>({endpoint,apiKey:localKey,recipient,idempotencyKey:key,body:JSON.stringify({from:"QA <qa@sender.example.test>",to:[recipient],subject:"Synthetic RFQ",html:"<p>Local test</p>",text:"Local test"})});
const inviteArgs=(d,recipient,key=d.idempotency_key,kind="invite")=>({p_dispatch_id:d.dispatch_id,p_recipient_email:recipient,p_idempotency_key:key,p_kind:kind});
const check3=(c,d,recipient,key=d.idempotency_key,kind="invite")=>rpc(c,"rfqh3_delivery_preflight",inviteArgs(d,recipient,key,kind));
try{
 await access(buyer,people.buyer,true,false);
 const scopedArgs={p_rfq_id:pinned,p_identity_source:"network_contact",p_supplier_network_company_id:IT.id,p_supplier_network_contact_id:contact,p_supplier_email:pinnedEmail};
 await deny(foreign,"rfqh2_add_supplier",scopedArgs);
 await deny(viewer,"rfqh2_add_supplier",scopedArgs);
 await deny(buyer,"rfqh2_add_supplier",{...scopedArgs,p_supplier_email:"wrong@qa.example.test"});
 const raw=await buyer.from("buyer_rfq_suppliers").insert({rfq_id:pinned,owner_user_id:people.buyer.userId,supplier_network_company_id:IT.id,supplier_network_contact_id:contact,supplier_name:"Direct insert denied",supplier_email:pinnedEmail,supplier_email_normalized:pinnedEmail,identity_source:"network_contact",identity_key:"network_company:"+IT.id,resolution_status:"network_identity",delivery_channel:"email"});
 assert.equal(raw.error?.code,"42501","Scoped direct insert");
 const ps=await rpc(buyer,"rfqh2_add_supplier",scopedArgs);
 const ls=await rpc(buyer,"rfqh2_add_supplier",{p_rfq_id:legacy,p_identity_source:"manual",p_supplier_name:"Synthetic C2A2 Supplier",p_supplier_email:legacyEmail});
 assert.match(ps,uuid);assert.match(ls,uuid);
 const pd=dispatch(pinned,ps),ld=dispatch(legacy,ls);
 // Scoped Network RFQ cannot use legacy even before enrollment.
 await deny(buyer,"rfqh3_launch_campaign",launch(pinned,pd));
 console.log("E1B2_C2A3_SELECTION_PASS: exact scoped PRO selection, wrong address/foreign/viewer/direct insert denied, no pre-pin legacy fallback");
 // Enrollment wins: a separate legacy guard cannot pass while pin is uncommitted.
 const releasePin=await hold(pin(pinned));
 try{refuse("select private.super_ai1_c2_require_legacy("+id(pinned)+");","55P03");}finally{await releasePin(true);}
 await deny(buyer,"rfqh3_launch_campaign",launch(pinned,pd));
 // Legacy wins the row lock: enrollment fails, then real launch succeeds.
 const releaseLegacy=await hold("select private.super_ai1_c2_require_legacy("+id(legacy)+");");
 try{refuse(pin(legacy),"55P03");}finally{await releaseLegacy(false);}
 await rpc(buyer,"rfqh3_launch_campaign",launch(legacy,ld));
 refuse(pin(legacy),"42501");
 // Test actual repeatable-read rejection in a new transaction before any query.
 assert.throws(()=>sql("BEGIN ISOLATION LEVEL REPEATABLE READ;\n"+guard+"\nselect private.super_ai1_c2_require_legacy("+id(legacy)+");\nROLLBACK;"),/SQLSTATE=40001/);
 console.log("E1B2_C2A2_CONCURRENCY_PASS: two independent transactions; pin-first and legacy-first NOWAIT exclusion, committed launch prevents later pin");
 const projection=await rpc(buyer,"super_ai1_c1_project",{p_secret:secret,p_rfq:pinned});
 assert.equal(projection.rfqId,pinned);assert.equal(projection.recipients[0].email,pinnedEmail);
 await deny(foreign,"super_ai1_c1_project",{p_secret:secret,p_rfq:pinned});
 tx("UPDATE private.super_ai1_c1_admissions SET revoked_at=clock_timestamp() WHERE rfq_id="+id(pinned)+";");
 await deny(buyer,"super_ai1_c1_project",{p_secret:secret,p_rfq:pinned});
 await deny(buyer,"rfqh3_launch_campaign",launch(pinned,pd));
 // Privileged adversarial fixture: a queued row inserted despite the route pin.
 // Owner-only setup in isolated DB; not a new caller grant or hosted mutation.
 tx("INSERT INTO public.buyer_rfq_dispatches(id,rfq_id,supplier_id,owner_user_id,organization_id,token_hash,idempotency_key,status) VALUES ("+[id(pd.dispatch_id),id(pinned),id(ps),id(people.buyer.userId),id(people.buyer.org),q(pd.token_hash),q(pd.idempotency_key),"'queued'"].join(",")+"); UPDATE public.buyer_rfq_suppliers SET status='queued',queued_at=now() WHERE id="+id(ps)+"; UPDATE public.buyer_rfq_campaigns SET status='launched',launched_at=now() WHERE id="+id(pinned)+";");
 assert.equal(await check3(buyer,pd,pinnedEmail),false);
 await deny(buyer,"rfqh3_prepare_retry",{p_dispatch_id:pd.dispatch_id,p_token_hash:sha(randomBytes(32)),p_idempotency_key:pd.idempotency_key+"-forged"});
 await deny(buyer,"rfqh3_prepare_reminder",{p_dispatch_id:pd.dispatch_id,p_idempotency_key:"rfqh3-"+pd.dispatch_id+"-reminder-v1"});
 await deny(buyer,"rfqh3_mark_dispatch_result",{p_dispatch_id:pd.dispatch_id,p_success:true,p_provider_message_id:randomUUID(),p_error:null});
 await deny(buyer,"rfqh3_mark_reminder_result",{p_dispatch_id:pd.dispatch_id,p_idempotency_key:"forged",p_success:true,p_provider_message_id:randomUUID(),p_error:null});
 await deny(buyer,"rfqh6_buyer_post",{p_rfq_id:pinned,p_supplier_id:ps,p_message_type:"message",p_body:"Local denied",p_due_at:null,p_counter_targets:[]});
 assert.equal(await check3(buyer,ld,legacyEmail),true);
 assert.equal(await check3(buyer,ld,pinnedEmail),false);
 assert.equal(await check3(buyer,ld,legacyEmail,"wrong-key"),false);
 assert.equal(await check3(buyer,ld,legacyEmail,ld.idempotency_key,"reminder"),false);
 assert.equal(await check3(foreign,ld,legacyEmail),false);
 assert.equal(await check3(viewer,ld,legacyEmail),false);
 // Only a fixed loopback receiver. No real provider credentials.
 process.env.RESEND_API_KEY=localKey;process.env.FLOW1_LOCAL_PROVIDER="true";
 server=createServer(async(req,res)=>{
   try{
     assert.equal(req.method,"POST");assert.equal(req.url,"/emails");
     assert.equal(req.headers.authorization,"Bearer "+localKey);
     const chunks=[];for await(const chunk of req)chunks.push(chunk);
     const b=JSON.parse(Buffer.concat(chunks).toString("utf8"));
     const key=req.headers["idempotency-key"];assert.equal(typeof key,"string");
     assert.deepEqual(b.to,[key.startsWith("rfqh6-supplier-")?people.buyer.email:legacyEmail]);assert.ok(!("cc" in b)&&!("bcc" in b));
     assert.ok(!posts.some(p=>p.key===key),"Duplicate POST in acceptance fixture");
     const provider=randomUUID();posts.push({key,provider});
     res.writeHead(failNext?503:200,{"Content-Type":"application/json"});
     const failed=failNext;failNext=false;res.end(JSON.stringify(failed?{message:"synthetic failure"}:{id:provider}));
   }catch{res.writeHead(400);res.end("{}");}
 });
 await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(38081,"127.0.0.1",resolve);});
 const original=globalThis.fetch;
 let external=0;
 globalThis.fetch=(input,init)=>{const url=String(input);if(url!==endpoint&&!url.startsWith(origin+"/")){external++;throw Error("Egress test blocked non-loopback");}return original(input,init);};
 try{
   const valid=envelope(legacyEmail,ld.idempotency_key);
   const live={...valid,endpoint:"https://api.resend.com/emails"};
   assert.throws(()=>assertCommercialEgress(live),/COMMERCIAL_EGRESS_BLOCKED/);
   for(const bad of [{...valid,endpoint:"http://127.0.0.1:38081/emails?x=1"},{...valid,recipient:"wrong@qa.example.test"},{...valid,body:JSON.stringify({to:[legacyEmail,pinnedEmail]})},{...valid,body:JSON.stringify({to:[legacyEmail],bcc:[pinnedEmail]})},{...valid,apiKey:"wrong"}]){
     await assert.rejects(postCommercialEmail(bad,async()=>true),/COMMERCIAL_EGRESS_BLOCKED/);
   }
   for(const authorize of [async()=>false,async()=>1,async()=>{throw Error("RPC unavailable");}]){
     await assert.rejects(postCommercialEmail(valid,authorize));
   }
   await assert.rejects(postCommercialEmail(envelope(pinnedEmail,pd.idempotency_key),()=>check3(buyer,pd,pinnedEmail)),/COMMERCIAL_EGRESS_BLOCKED/);
   assert.equal(posts.length,0);
   failNext=true;let response=await postCommercialEmail(valid,()=>check3(buyer,ld,legacyEmail));assert.equal(response.status,503);
   await rpc(buyer,"rfqh3_mark_dispatch_result",{p_dispatch_id:ld.dispatch_id,p_success:false,p_provider_message_id:null,p_error:"Synthetic provider failure"});
   assert.equal(await check3(buyer,ld,legacyEmail),false);
   const retryKey="rfqh3-"+ld.dispatch_id+"-invite-v2";
   const retryToken=sha(randomBytes(32));
   await rpc(buyer,"rfqh3_prepare_retry",{p_dispatch_id:ld.dispatch_id,p_token_hash:retryToken,p_idempotency_key:retryKey});
   assert.equal(await check3(buyer,ld,legacyEmail),false);
   response=await postCommercialEmail(envelope(legacyEmail,retryKey),()=>check3(buyer,ld,legacyEmail,retryKey));assert.ok(response.ok);
   const inviteProvider=(await response.json()).id;
   await rpc(buyer,"rfqh3_mark_dispatch_result",{p_dispatch_id:ld.dispatch_id,p_success:true,p_provider_message_id:inviteProvider,p_error:null});
   assert.equal(await check3(buyer,ld,legacyEmail,retryKey),false);
   // Test DB receipt ingress for ordinary legacy mail (upstream signature was
   // independently exercised in the earlier B2 browser suite).
   const receipt={p_db_secret:receiptSecret,p_event_id:"local-"+randomUUID(),p_event_type:"email.delivered",p_provider_message_id:inviteProvider,p_payload:{}};
   await deny(anon,"rfqh3_ingest_resend_event",{...receipt,p_db_secret:"bad"});
   const ack=await rpc(anon,"rfqh3_ingest_resend_event",receipt);assert.equal(ack.matched,true);
   const duplicate=await rpc(anon,"rfqh3_ingest_resend_event",receipt);assert.equal(duplicate.duplicate,true);
   tx("UPDATE public.buyer_rfq_dispatches SET sent_at=now()-interval '25 hours' WHERE id="+id(ld.dispatch_id)+";");
   const reminderKey="rfqh3-"+ld.dispatch_id+"-reminder-v1";
   await rpc(buyer,"rfqh3_prepare_reminder",{p_dispatch_id:ld.dispatch_id,p_idempotency_key:reminderKey});
   assert.equal(await check3(buyer,ld,legacyEmail,reminderKey,"invite"),false);
   response=await postCommercialEmail(envelope(legacyEmail,reminderKey),()=>check3(buyer,ld,legacyEmail,reminderKey,"reminder"));assert.ok(response.ok);
   await rpc(buyer,"rfqh3_mark_reminder_result",{p_dispatch_id:ld.dispatch_id,p_idempotency_key:reminderKey,p_success:true,p_provider_message_id:(await response.json()).id,p_error:null});
   assert.equal(await check3(buyer,ld,legacyEmail,reminderKey,"reminder"),false);
   const negotiation=await rpc(buyer,"rfqh6_buyer_post",{p_rfq_id:legacy,p_supplier_id:ls,p_message_type:"message",p_body:"Synthetic negotiation",p_due_at:null,p_counter_targets:[]});
   const mid=negotiation.message_id,key6="rfqh6-"+mid;assert.match(mid,uuid);
   const args6={p_message_id:mid,p_dispatch_id:ld.dispatch_id,p_recipient_email:legacyEmail,p_idempotency_key:key6};
   await bool(foreign,"rfqh6_delivery_preflight",args6,false);
   await bool(buyer,"rfqh6_delivery_preflight",{...args6,p_dispatch_id:pd.dispatch_id},false);
   await bool(buyer,"rfqh6_delivery_preflight",{...args6,p_idempotency_key:"wrong"},false);
   response=await postCommercialEmail(envelope(legacyEmail,key6),()=>rpc(buyer,"rfqh6_delivery_preflight",args6));assert.ok(response.ok);
   await rpc(buyer,"rfqh6_mark_notification",{p_message_id:mid,p_status:"sent",p_provider_message_id:(await response.json()).id,p_error:null});
   await bool(buyer,"rfqh6_delivery_preflight",args6,false);
   assert.equal(posts.length,4);assert.equal(external,0);
   // Guest bearer capability stays confined to its own stored supplier message.
   const message="Local synthetic supplier response";
   await deny(anon,"rfqh6_supplier_post",{p_token_hash:pd.token_hash,p_body:message});
   const reply=await rpc(anon,"rfqh6_supplier_post",{p_token_hash:retryToken,p_body:message});
   const sid=reply.message_id,skey="rfqh6-supplier-"+sid;
   assert.match(sid,uuid);
   const supplierArgs={p_token_hash:retryToken,p_message_id:sid,p_recipient_email:people.buyer.email,p_idempotency_key:skey,p_body:message};
   await bool(anon,"rfqh6_supplier_delivery_preflight",supplierArgs,true);
   for(const bad of [{...supplierArgs,p_token_hash:pd.token_hash},{...supplierArgs,p_token_hash:sha(randomBytes(32))},{...supplierArgs,p_message_id:mid,p_idempotency_key:"rfqh6-supplier-"+mid},{...supplierArgs,p_recipient_email:legacyEmail},{...supplierArgs,p_body:"Altered message"},{...supplierArgs,p_idempotency_key:"wrong"}])await bool(anon,"rfqh6_supplier_delivery_preflight",bad,false);
   response=await postCommercialEmail(envelope(people.buyer.email,skey),()=>rpc(anon,"rfqh6_supplier_delivery_preflight",supplierArgs));assert.ok(response.ok);
   await response.json();
   tx("UPDATE public.buyer_rfq_negotiation_messages SET created_at=now()-interval '6 minutes' WHERE id="+id(sid)+";");
   await bool(anon,"rfqh6_supplier_delivery_preflight",supplierArgs,false);
   assert.equal(posts.length,5);assert.equal(external,0);
   console.log("E1B2_C2A3_SUPPLIER_PASS: genuine guest token, exact stored message/body/recipient, pinned and stale capability denied; one synthetic loopback notification");
   assert.deepEqual(db("select jsonb_build_array(status,attempt_count,reminder_count) from public.buyer_rfq_dispatches where id="+id(ld.dispatch_id)+";"),["delivered",2,1]);
   assert.deepEqual(db("select jsonb_agg(jsonb_build_array(message_kind,status) order by created_at,id) from public.buyer_rfq_dispatch_messages where dispatch_id="+id(ld.dispatch_id)+";"),[["invite","failed"],["invite","delivered"],["reminder","sent"],["negotiation","sent"]]);
   console.log("E1B2_C2A2_TRANSPORT_PASS: pinned injected queue blocked; four ordinary buyer loopback POSTs plus one supplier notification, failed invite/retry/reminder/negotiation, wrong recipient/key/tenant denied, receipt and replay verified, zero external requests");
   // Orders are a separate human-confirmed ordinary flow. All fixtures and
   // transport here remain isolated; the trusted campaign never gains PO authority.
   const sourceLines=db("select jsonb_agg(jsonb_build_object('line_id',l.id,'tonnes',l.line_tonnes) order by l.line_position) from public.buyer_distinta_lines l join public.buyer_rfq_campaigns r on r.source_distinta_id=l.distinta_id where r.id="+id(legacy)+";");
   assert.ok(sourceLines.length>0&&sourceLines.every(l=>Number(l.tonnes)>0));
   const alloc=supplier=>sourceLines.map(l=>({line_id:l.line_id,supplier_id:supplier,awarded_tonnes:l.tonnes}));
   const approvalArgs=rfq=>({p_rfq_id:rfq,p_action_type:"award",p_po_draft_id:null,p_reason:"Local synthetic award",p_context:{allocations:alloc(rfq===pinned?ps:ls)}});
   const awardArgs=rfq=>({p_rfq_id:rfq,p_reason:"Local synthetic award",p_allocations:alloc(rfq===pinned?ps:ls)});
   for(const c of [buyer,foreign,viewer]){
     await deny(c,"rfqh7_confirm_award",awardArgs(pinned));
     await deny(c,"rfqh13_request_approval",approvalArgs(pinned));
   }
   // Explicit service-role adversarial INSERT, not impersonation of a buyer.
   // The role already has write privilege; the trigger must deny the pinned RFQ.
   assert.equal(db("select to_jsonb(has_table_privilege('service_role','public.buyer_rfq_awards','INSERT'));"),true);
   refuse("SET LOCAL ROLE service_role; INSERT INTO public.buyer_rfq_awards(rfq_id,owner_user_id,organization_id,award_mode,reason,line_count,supplier_count,total_tonnes,total_eur) VALUES ("+[id(pinned),id(people.buyer.userId),id(people.buyer.org),"'full'","'Synthetic blocked order'","1","1","1","900"].join(",")+");","42501");
   assert.deepEqual(db(orderCounts),orderBefore.counts);
   // Ordinary valid quote and existing canonical approval/award/issue APIs.
   const quoted=sourceLines.map(l=>({line_id:l.line_id,response_status:"quoted",price_basis:"eur_t",unit_price:900,offered_quantity:l.tonnes,offered_quantity_mode:"tonnes"}));
   await rpc(anon,"rfqh4_save_quote",{p_token_hash:retryToken,p_header:{incoterm:"EXW",payment_terms:"Local fixture",lead_time_days:10},p_lines:quoted});
   const submitted=await rpc(anon,"rfqh4_submit_quote",{p_token_hash:retryToken});assert.equal(submitted.status,"submitted");
   const approval=await rpc(buyer,"rfqh13_request_approval",approvalArgs(legacy));
   assert.equal(approval.required,false,"Disposable fixture must retain ordinary no-extra-approval policy");
   const award=await rpc(buyer,"rfqh7_confirm_award",awardArgs(legacy));assert.match(award.award_id,uuid);assert.equal(award.po_drafts.length,1);
   const po=award.po_drafts[0].po_draft_id;assert.match(po,uuid);
   await rpc(buyer,"rfqh9_update_po_terms",{p_po_draft_id:po,p_incoterm:"EXW",p_payment_terms:"Local fixture",p_delivery_date:null,p_lead_time_days:10,p_notes:"Synthetic order only"});
   const poApproval=await rpc(buyer,"rfqh13_request_approval",{p_rfq_id:legacy,p_action_type:"po_issue",p_po_draft_id:po,p_reason:"Local PO issue",p_context:{buyer_message:"Synthetic order only",confirmation_due_at:null}});
   assert.equal(poApproval.required,false);
   const token=sha(randomBytes(32)),poKey="rfqh9-"+po+"-issue-v1";
   const issue={p_po_draft_id:po,p_token_hash:token,p_idempotency_key:poKey,p_buyer_message:"Synthetic order only",p_confirmation_due_at:null};
   await deny(foreign,"rfqh9_prepare_issue",issue);await deny(viewer,"rfqh9_prepare_issue",issue);
   const prepared=await rpc(buyer,"rfqh9_prepare_issue",issue);
   assert.match(prepared.po_version_id,uuid);assert.equal(prepared.version_no,1);assert.equal(prepared.supplier_email,legacyEmail);
   const check={p_po_version_id:prepared.po_version_id,p_token_hash:token,p_recipient_email:legacyEmail,p_idempotency_key:poKey};
   await bool(buyer,"rfqh9_delivery_preflight",check,true);
   await bool(foreign,"rfqh9_delivery_preflight",check,false);
   await bool(viewer,"rfqh9_delivery_preflight",check,false);
   for(const bad of [{...check,p_token_hash:sha(randomBytes(32))},{...check,p_recipient_email:pinnedEmail},{...check,p_idempotency_key:"wrong"},{...check,p_po_version_id:randomUUID()}])await bool(buyer,"rfqh9_delivery_preflight",bad,false);
   // Direct relabeling of an ordinary award/version into the governed RFQ must fail.
   refuse("SET LOCAL ROLE service_role; UPDATE public.buyer_rfq_awards SET rfq_id="+id(pinned)+" WHERE id="+id(award.award_id)+";","42501");
   refuse("SET LOCAL ROLE service_role; UPDATE public.buyer_purchase_order_versions SET rfq_id="+id(pinned)+" WHERE id="+id(prepared.po_version_id)+";","42501");
   response=await postCommercialEmail(envelope(legacyEmail,poKey),()=>rpc(buyer,"rfqh9_delivery_preflight",check));assert.ok(response.ok);
   await rpc(buyer,"rfqh9_mark_issue_delivery",{p_po_version_id:prepared.po_version_id,p_status:"sent",p_provider:"resend",p_provider_message_id:(await response.json()).id,p_error:null});
   await bool(buyer,"rfqh9_delivery_preflight",check,false);
   const decision={p_token_hash:token,p_decision:"confirmed",p_message:"Local only",p_confirmed_delivery_date:null,p_supplier_reference:"SYNTHETIC"};
   const confirmed=await rpc(anon,"rfqh9_supplier_decide",decision);assert.equal(confirmed.decision,"confirmed");assert.equal(confirmed.already_responded,false);
   assert.equal((await rpc(anon,"rfqh9_supplier_decide",decision)).already_responded,true);
   assert.equal(db("select to_jsonb(count(*)) from public.buyer_rfq_awards where rfq_id="+id(pinned)+";"),0);
   assert.equal(db("select to_jsonb(count(*)) from public.buyer_purchase_order_drafts where rfq_id="+id(pinned)+";"),0);
   assert.equal(db("select to_jsonb(count(*)) from public.buyer_purchase_order_versions where rfq_id="+id(pinned)+";"),0);
   assert.equal(db("select to_jsonb(count(*)) from public.buyer_procurement_approvals where rfq_id="+id(pinned)+";"),0);
   assert.equal(posts.length,6);assert.equal(external,0);
   assert.deepEqual(db(orderPolicies),orderBefore.policies);assert.deepEqual(db(orderCatalog),orderAfter);
   console.log("E1B2_C2A4_ORDER_PASS: governed award/approval and direct service-role insert/relabel denied; ordinary quote/award/version/preflight/loopback/confirm/replay succeeded, zero external requests");
 }finally{globalThis.fetch=original;}
 assert.deepEqual(db(coreSQL),before.core);assert.deepEqual(db(historySQL),before.history);
 assert.equal(db("select to_jsonb(count(*)) from private.super_ai1_e1b2_confirmations;"),0);
 console.log("E1B2_C2A2_CORE_PRESERVED: 25 exact core routines, migration history and trusted ledger unchanged");
}finally{
 if(server)await new Promise(resolve=>server.close(resolve));
 delete process.env.RESEND_API_KEY;delete process.env.FLOW1_LOCAL_PROVIDER;
 for(const c of [buyer,foreign,viewer])await c.auth.signOut({scope:"local"});
}
