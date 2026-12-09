/** C.5.D2.A — actual local SQL, separate sessions, never a hosted test.
 * Runs only after C4E read-only acceptance. Existing local RFQH6 persistence
 * is exercised without invoking the application notification sender.
 */
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createHash, createHmac, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { chromium } from "playwright";
import { matchVerifiedDeliveryEvent, deliveryReadback } from "../lib/commercial-negotiation-delivery-evidence.ts";
import { prepareAssistedNegotiationDelivery } from "../lib/commercial-negotiation-delivery-renderer.ts";
import { executeAssistedDelivery } from "../lib/commercial-negotiation-delivery-transport.ts";
import { readFileSync,existsSync } from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { buildOfferDecision } from "../lib/commercial-offer-decision.ts";
import { negotiationReference,simulateMaterialTargets } from "../lib/commercial-negotiation-engine.ts";

const url="http://127.0.0.1:54321",web="http://127.0.0.1:3000";
assert.equal(process.env.CI,"true");assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL,url);
assert.equal(process.env.NEXT_PUBLIC_SITE_URL,web);assert.equal(process.env.FLOW1_LOCAL_PROVIDER,"true");
assert.equal(process.env.RESEND_API_KEY,"flow1-local-synthetic");assert.equal(process.env.PGPASSWORD,"postgres");
assert.ok(!process.env.VERCEL_ENV&&process.env.VERCEL!=="1");
const temp=process.env.RUNNER_TEMP;
assert.ok(temp&&path.isAbsolute(temp));
const people=JSON.parse(readFileSync(path.join(temp,"demotest23-personas.json"),"utf8"));
const owner=people.find(p=>p.id==="buyer"),foreign=people.find(p=>p.id==="processor");
const uuid=v=>typeof v==="string"&&/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v);
assert.ok(owner?.email==="dt23-buyer@example.test"&&foreign?.email==="dt23-processor@example.test"&&uuid(owner.userId)&&uuid(foreign.userId));
assert.equal(owner.org,"00000000-0000-0000-0000-000000023301");
assert.equal(foreign.org,"00000000-0000-0000-0000-000000023304");
const args=["-XAtq","-h","127.0.0.1","-p","54322","-U","postgres","-d","postgres","-v","ON_ERROR_STOP=1","-v","VERBOSITY=verbose"];
const literal=s=>"'"+String(s).replaceAll("'","''")+"'";
const json=x=>literal(JSON.stringify(x))+"::jsonb";
const errCode=e=>String(e?.stderr??"").match(/ERROR:\s+([0-9A-Z]{5}):/)?.[1]??"unknown";
const sql=(query,label="readback")=>{
 try{return execFileSync("psql",args,{input:query+"\n",encoding:"utf8",stdio:["pipe","pipe","pipe"],timeout:20000}).trim();}
 catch(e){throw new Error(label+" SQLSTATE "+errCode(e));}
};
const read=q=>JSON.parse(sql(q));
const auth=p=>"set local role authenticated; set local request.jwt.claim.sub="+literal(p.userId)+"; set local request.jwt.claims="+literal(JSON.stringify({sub:p.userId,role:"authenticated"}))+";";
const statement=p=>"select c5d2_ci.confirm_material("+json(p)+");";
const call=(p,person=owner,before="",finish="commit")=>read("begin; "+before+" "+auth(person)+" "+statement(p)+" "+finish+";");
const expect=(label,query,code,marker)=>{
 let failure;
 try{execFileSync("psql",args,{input:query+"\n",encoding:"utf8",stdio:["pipe","pipe","pipe"],timeout:20000});}
 catch(e){failure=e;}
 assert.ok(failure,label+" must fail");
 assert.equal(errCode(failure),code,label+" SQLSTATE");
 if(marker)assert.ok(String(failure.stderr).includes(marker),label+" rejection");
 console.log("C5D2 DENIED",label,code);
};
const denied=(label,p,code,marker,person=owner,before="")=>expect(label,"begin; "+before+" "+auth(person)+" "+statement(p)+" commit;",code,marker);
// A real second PostgreSQL session is held open until explicit release.
// Never print query output: legacy portal responses can contain private fields.
async function hold(query){
 const child=spawn("psql",args,{stdio:["pipe","pipe","pipe"]});
 let out="",error="",done=false;
 child.stdout.on("data",b=>{out+=b.toString();});child.stderr.on("data",b=>{error+=b.toString();});
 const closed=new Promise(resolve=>child.on("close",code=>{done=true;resolve(code);}));
 try{
  child.stdin.write("begin;\n"+query+"\n\\echo C5D2_LOCK_READY\n");
  const until=Date.now()+15000;
  while(!out.includes("C5D2_LOCK_READY")){if(done||Date.now()>until)throw new Error("Holder failed "+(error.match(/ERROR:\s+([0-9A-Z]{5}):/)?.[1]??"timeout"));await new Promise(r=>setTimeout(r,25));}
  return {async release(commit){child.stdin.end((commit?"commit;":"rollback;")+"\n\\q\n");assert.equal(await closed,0,"holder close");},kill(){if(!done)child.kill();}};
 }catch(e){if(!done)child.kill();await closed;throw e;}
}
const providerFiles=["product-flow1-provider.jsonl","product-flow1-provider-guard-codes.txt"];
const capture=()=>providerFiles.map(name=>{const f=path.join(temp,name);return existsSync(f)?createHash("sha256").update(readFileSync(f)).digest("hex"):null;});
const providerBefore=capture();assert.ok(providerBefore[0]);
const options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const client=createClient(url,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,options);
let stage="login",holder;
try{
 // Actual GoTrue identity verified, then SQL role/claims emulation in psql.
 // Not an HTTP-exposed RPC or a proof of production JWT/session admission.
 const login=await client.auth.signInWithPassword({email:owner.email,password:owner.password});assert.equal(login.error,null);assert.equal(login.data.user.id,owner.userId);
 const check=await client.auth.getUser();assert.equal(check.error,null);assert.equal(check.data.user.id,owner.userId);
 stage="local-acl";
 assert.equal(sql("select (not has_schema_privilege('anon','c5d2_ci','usage') and not has_schema_privilege('service_role','c5d2_ci','usage') and not has_table_privilege('authenticated','c5d2_ci.confirmations','select') and not has_function_privilege('authenticated','c5d2_ci.evidence(uuid,uuid,uuid,uuid)','execute') and has_function_privilege('authenticated','c5d2_ci.confirm_material(jsonb)','execute'))"),"t");
 stage="prepare-from-real-flow1";
 const c=read("select to_jsonb(c) from public.buyer_rfq_campaigns c where c.title='FLOW1 E2E LOCAL 1440' and c.organization_id="+literal(owner.org)+"::uuid and c.owner_user_id="+literal(owner.userId)+"::uuid;");
 assert.ok(uuid(c.id)&&uuid(c.source_distinta_id));
 const suppliers=read("select jsonb_agg(jsonb_build_object('id',id,'status',status) order by id) from public.buyer_rfq_suppliers where rfq_id="+literal(c.id)+"::uuid;");
 const comp=await client.rpc("rfqh5_quote_comparison",{p_rfq_id:c.id});assert.equal(comp.error,null);
 const lines=read("select jsonb_agg(jsonb_build_object('id',id,'lineTonnes',line_tonnes::text,'weightKgM',weight_kg_m::text) order by line_position) from public.buyer_distinta_lines where distinta_id="+literal(c.source_distinta_id)+"::uuid;");
 assert.equal(lines.length,2);
 const scope={rfqId:c.id,snapshotId:c.source_distinta_id,campaignStatus:c.status,sourceLineIds:lines.map(l=>l.id),suppliers};
 const decision=buildOfferDecision(scope,comp.data,null,new Date().toISOString().slice(0,10));
 const offer=decision.material.offers.filter(o=>o.lifecycle==="current"&&o.coverage==="full"&&o.validity==="current"&&o.fullTotalCents!==null).sort((a,b)=>b.fullTotalCents-a.fullTotalCents)[0];
 assert.ok(offer&&uuid(offer.quoteId)&&uuid(offer.supplierId));
 const dispatch=read("select jsonb_build_object('id',id,'attemptCount',attempt_count) from public.buyer_rfq_dispatches where rfq_id="+literal(c.id)+"::uuid and supplier_id="+literal(offer.supplierId)+"::uuid;");
 const targets=[{lineId:lines[0].id,basis:"eur_t",value:"700.000000"},{lineId:lines[1].id,basis:"eur_m",value:"10.000000"}];
 const scenario=simulateMaterialTargets(decision,negotiationReference(decision,offer),{rfqId:c.id,snapshotId:c.source_distinta_id,lines},targets);
 assert.equal(scenario.status,"hypothetical");
 const evidence=()=>sql("select c5d2_ci.evidence("+[c.id,offer.supplierId,dispatch.id,offer.quoteId].map(v=>literal(v)+"::uuid").join(",")+");");
 const p={operationId:randomUUID(),organizationId:owner.org,rfqId:c.id,snapshotId:c.source_distinta_id,supplierId:offer.supplierId,dispatchId:dispatch.id,attemptCount:dispatch.attemptCount,quoteId:offer.quoteId,revisionNo:offer.revisionNo,evidence:evidence(),originalCents:scenario.originalCents,proposedCents:scenario.proposedCents,targets};
 assert.match(p.evidence,/^[a-f0-9]{64}$/);
 const fresh=(patch={})=>({...p,operationId:randomUUID(),...patch});
 const where=" where rfq_id="+literal(c.id)+"::uuid";
 const counts=()=>read("select jsonb_build_array((select count(*) from c5d2_ci.confirmations),(select count(*) from public.buyer_rfq_negotiation_messages"+where+"),(select count(*) from public.buyer_rfq_dispatch_messages"+where+" and message_kind='negotiation'))");
 const base=counts();
 const noWrites=()=>assert.deepEqual(counts(),base,"Rejected or rolled-back operation must leave no confirmation/message/ledger");
 stage="authorization-input";
 denied("foreign-owner",p,"42501","C5D2_AUTH",foreign);
 denied("foreign-rfq",fresh({rfqId:randomUUID()}),"42501","C5D2_SCOPE");
 denied("wrong-supplier",fresh({supplierId:randomUUID()}),"42501","C5D2_SCOPE");
 denied("wrong-dispatch",fresh({dispatchId:randomUUID()}),"42501","C5D2_SCOPE");
 denied("wrong-snapshot",fresh({snapshotId:randomUUID()}),"40001","C5D2_STALE");
 denied("wrong-attempt",fresh({attemptCount:p.attemptCount+1}),"40001","C5D2_STALE");
 denied("wrong-revision",fresh({revisionNo:p.revisionNo+1}),"40001","C5D2_STALE");
 denied("wrong-quote",fresh({quoteId:randomUUID()}),"40001","C5D2_STALE");
 denied("stale-evidence",fresh({evidence:"0".repeat(64)}),"40001","C5D2_STALE");
 denied("tampered-total",fresh({proposedCents:p.proposedCents+1}),"22023","C5D2_PRICE");
 denied("private-extra-field",fresh({competitor:"not-shareable"}),"22023","C5D2_INPUT");
 denied("duplicate-target",fresh({targets:[targets[0],targets[0]]}),"22023","C5D2_TARGET");
 denied("foreign-line",fresh({targets:[{...targets[0],lineId:randomUUID()}]}),"22023","C5D2_TARGET");
 denied("zero-rate",fresh({targets:[{...targets[0],value:"0.000000"}]}),"22023","C5D2_TARGET");
 denied("overprecision",fresh({targets:[{...targets[0],value:"700.0000001"}]}),"22023","C5D2_TARGET");
 const membershipWhere=" where organization_id="+literal(owner.org)+"::uuid and user_id="+literal(owner.userId)+"::uuid;";
 denied("viewer",p,"42501","C5D2_AUTH",owner,"update public.organization_memberships set role='viewer'"+membershipWhere);
 denied("commercial-only",p,"42501","C5D2_AUTH",owner,"update public.organization_memberships set role='member',business_role='salesperson'"+membershipWhere);
 denied("suspended",p,"42501","C5D2_AUTH",owner,"update public.organization_memberships set status='suspended'"+membershipWhere);
 denied("expired",p,"40001","C5D2_STALE",owner,"update public.buyer_rfq_quotes set validity_until=current_date-1 where id="+literal(p.quoteId)+"::uuid;");
 expect("anonymous","begin; set local role anon; "+statement(p)+" commit;","42501");
 noWrites();
 stage="legacy-lock-contention";
 // Campaign-first legacy writer and dispatch-first supplier writer.
 for(const [table,id] of [["buyer_rfq_campaigns",p.rfqId],["buyer_rfq_dispatches",p.dispatchId]]){
  holder=await hold("select id from public."+table+" where id="+literal(id)+"::uuid for update;");
  try{denied("locked-"+table,p,"55P03");}finally{await holder.release(false);holder=undefined;}
  noWrites();
 }
 stage="transaction-rollback";
 const rolled=call(p,owner,"","rollback");assert.equal(rolled.notificationAllowed,false);noWrites();
 stage="concurrent-replay";
 holder=await hold(auth(owner)+" "+statement(p));
 try{denied("concurrent-same-confirmation",p,"55P03");}finally{await holder.release(true);holder=undefined;}
 const result=call(p);
 assert.notEqual(result.messageId,rolled.messageId);assert.equal(result.operationId,p.operationId);
 assert.equal(result.dispatchId,p.dispatchId);assert.equal(result.quoteId,p.quoteId);
 assert.equal(result.revisionNo,p.revisionNo);assert.equal(result.originalCents,scenario.originalCents);
 assert.equal(result.proposedCents,scenario.proposedCents);assert.equal(result.notificationAllowed,false);
 assert.deepEqual(call({...p,targets:[...targets].reverse()}),result,"Order-independent exact replay");
 assert.deepEqual(counts(),base.map(n=>n+1),"Exactly one durable confirmation/message/ledger");
 denied("same-key-different-payload",{...p,targets:[{...targets[0],value:"701.000000"},targets[1]]},"22023","C5D2_REPLAY_MISMATCH");
 denied("suspended-replay",p,"42501","C5D2_AUTH",owner,"update public.organization_memberships set status='suspended'"+membershipWhere);
 const actual=read("select jsonb_agg(jsonb_build_object('lineId',rfq_line_id,'basis',target_basis,'value',target_value::text,'eurT',normalized_eur_t::text,'eurM',normalized_eur_m::text) order by rfq_line_id) from public.buyer_rfq_negotiation_targets where message_id="+literal(result.messageId)+"::uuid;");
 const expected=scenario.lines.map(l=>({lineId:l.lineId,basis:l.basis,value:l.targetValue,eurT:l.normalizedEurT,eurM:l.normalizedEurM})).sort((a,b)=>a.lineId.localeCompare(b.lineId));
 assert.deepEqual(actual,expected,"Persisted RFQH6 target normalization equals C5B TS exactly for EUR/t and EUR/m");
 const ledger=read("select jsonb_build_object('dispatchId',dispatch_id,'status',status,'providerNull',provider_message_id is null) from public.buyer_rfq_dispatch_messages where idempotency_key="+literal("rfqh6-"+result.messageId)+";");
 assert.deepEqual(ledger,{dispatchId:p.dispatchId,status:"queued",providerNull:true});
 stage="real-supplier-revision-race";
 // Invoke the existing supplier capability routine in a separate local SQL
 // session, with the synthetic hash selected server-side (never printed).
 holder=await hold("select public.rfqh4_start_revision((select token_hash from public.buyer_rfq_dispatches where id="+literal(p.dispatchId)+"::uuid));");
 try{denied("revision-in-flight",fresh(),"55P03");}finally{await holder.release(true);holder=undefined;}
 denied("revision-now-stale",fresh(),"40001","C5D2_STALE");
 assert.deepEqual(call(p),result,"Lost-response replay returns the prior receipt after a new revision");
 assert.deepEqual(counts(),base.map(n=>n+1),"No duplicate after revision");
 assert.deepEqual(capture(),providerBefore,"No additional provider calls");
 console.log("C5D2 LOCAL TRANSACTION PASS",JSON.stringify({originalCents:result.originalCents,proposedCents:result.proposedCents,units:["eur_t","eur_m"],roleIsolation:true,rollback:true,lockContention:true,revisionRace:true,replay:true,confirmationRows:1,messageRows:1,ledgerRows:1,additionalProviderCaptures:0,deliveryEnabled:false}));
 stage="d2b-install";
 // A has passed and its direct SQL grant is now removed. B is HTTP-exposed
 // only in the same disposable local database, never in migrations.
 execFileSync("psql",[...args,"-f","../../supabase/ci/c5d2b_confirmation_grant_candidate.sql"],{stdio:["ignore","pipe","pipe"],timeout:20000});
 assert.equal(sql("select (not has_function_privilege('authenticated','c5d2_ci.confirm_material(jsonb)','execute') and not has_function_privilege('authenticated','c5d2_ci.material_operation(jsonb,boolean)','execute') and not has_table_privilege('authenticated','c5d2_ci.review_grants','select') and not has_function_privilege('anon','public.c5d2_ci_prepare_material(jsonb)','execute') and not has_function_privilege('service_role','public.c5d2_ci_confirm_material(uuid)','execute'))"),"t");
 stage="d2b2-install";
 execFileSync("psql",[...args,"-f","../../supabase/ci/c5d2b_delivery_reservation_candidate.sql"],{stdio:["ignore","pipe","pipe"],timeout:20000});
 assert.equal(sql("select (not has_table_privilege('authenticated','c5d2_ci.delivery_reservations','select') and not has_function_privilege('authenticated','c5d2_ci.reserve_delivery(uuid)','execute') and not has_function_privilege('service_role','c5d2_ci.reserve_delivery(uuid)','execute') and not has_function_privilege('anon','c5d2_ci.delivery_projection(uuid,uuid)','execute'))"),"t");
 stage="d2b3-install";
 execFileSync("psql",[...args,"-f","../../supabase/ci/c5d2b3_local_provider_receipts.sql"],{stdio:["ignore","pipe","pipe"],timeout:20000});
 assert.equal(sql("select (not has_table_privilege('authenticated','c5d2_ci.transport_intents','select') and not has_table_privilege('authenticated','c5d2_ci.transport_event_receipts','select') and not has_function_privilege('authenticated','c5d2_ci.reserve_with_intent(uuid,jsonb)','execute') and not has_function_privilege('service_role','c5d2_ci.record_local_observation(uuid,text,jsonb)','execute') and not has_function_privilege('anon','c5d2_ci.record_local_ack(uuid,uuid,text,uuid)','execute'))"),"t");
 stage="d2b-fresh-fixture";
 const bc=read("select to_jsonb(c) from public.buyer_rfq_campaigns c where c.title='FLOW1 E2E LOCAL 390' and c.organization_id="+literal(owner.org)+"::uuid and c.owner_user_id="+literal(owner.userId)+"::uuid;");
 assert.ok(uuid(bc.id)&&uuid(bc.source_distinta_id)&&bc.id!==c.id);
 const bs=read("select jsonb_agg(jsonb_build_object('id',id,'status',status) order by id) from public.buyer_rfq_suppliers where rfq_id="+literal(bc.id)+"::uuid;");
 const bcomp=await client.rpc("rfqh5_quote_comparison",{p_rfq_id:bc.id});assert.equal(bcomp.error,null);
 const blines=read("select jsonb_agg(jsonb_build_object('id',id,'lineTonnes',line_tonnes::text,'weightKgM',weight_kg_m::text) order by line_position) from public.buyer_distinta_lines where distinta_id="+literal(bc.source_distinta_id)+"::uuid;");
 const bd=buildOfferDecision({rfqId:bc.id,snapshotId:bc.source_distinta_id,campaignStatus:bc.status,sourceLineIds:blines.map(l=>l.id),suppliers:bs},bcomp.data,null,new Date().toISOString().slice(0,10));
 const bo=bd.material.offers.find(o=>o.lifecycle==="current"&&o.coverage==="full"&&o.validity==="current"&&o.fullTotalCents!==null);
 assert.ok(bo);
 const bt=[{lineId:blines[0].id,basis:"eur_t",value:"700.000000"}];
 const bscenario=simulateMaterialTargets(bd,negotiationReference(bd,bo),{rfqId:bc.id,snapshotId:bc.source_distinta_id,lines:blines},bt);
 assert.equal(bscenario.status,"hypothetical");
 const review={reviewKey:randomUUID(),rfqId:bc.id,snapshotId:bc.source_distinta_id,supplierId:bo.supplierId,quoteId:bo.quoteId,revisionNo:bo.revisionNo,originalCents:bscenario.originalCents,proposedCents:bscenario.proposedCents,targets:bt};
 const prepare=async (who,payload)=>who.rpc("c5d2_ci_prepare_material",{p_review:payload});
 const consume=async (who,operation)=>who.rpc("c5d2_ci_confirm_material",{p_operation_id:operation});
 const denyHttp=(label,response,code)=>{assert.ok(response.error,label);assert.equal(response.error.code,code,label);console.log("C5D2B HTTP DENIED",label,code);};
 const bwhere=" where rfq_id="+literal(bc.id)+"::uuid";
 const bcounts=()=>read("select jsonb_build_array((select count(*) from c5d2_ci.confirmations),(select count(*) from public.buyer_rfq_negotiation_messages"+bwhere+"),(select count(*) from public.buyer_rfq_dispatch_messages"+bwhere+" and message_kind='negotiation'))");
 const bbase=bcounts();
 // PostgREST schema reload may be asynchronous; retry only a missing function
 // before any successful prepare, never retry unknown mutation results blindly.
 let first;
 for(let i=0;i<20;i++){first=await prepare(client,review);if(first.error?.code!=="PGRST202")break;await new Promise(r=>setTimeout(r,250));}
 assert.equal(first.error,null,"real JWT review admission");const grant=first.data;
 assert.ok(uuid(grant.operationId)&&grant.operationId!==review.reviewKey);
 assert.equal(grant.quoteId,bo.quoteId);assert.equal(grant.revisionNo,bo.revisionNo);
 assert.equal(grant.originalCents,bscenario.originalCents);assert.equal(grant.proposedCents,bscenario.proposedCents);
 assert.equal(grant.notificationAllowed,false);assert.equal(grant.targets.length,1);
 assert.ok(!("evidence" in grant)&&!("organizationId" in grant)&&!("request" in grant));
 assert.deepEqual(bcounts(),bbase,"prepare does not create negotiation messages");
 const repeated=await prepare(client,review);assert.equal(repeated.error,null);assert.deepEqual(repeated.data,grant);
 denyHttp("changed-review-key",await prepare(client,{...review,proposedCents:review.proposedCents+1}),"22023");
 denyHttp("client-operation-injection",await prepare(client,{...review,operationId:randomUUID()}),"22023");
 denyHttp("fresh-tampered-total",await prepare(client,{...review,reviewKey:randomUUID(),proposedCents:review.proposedCents+1}),"22023");
 const other=createClient(url,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,options);
 const second=createClient(url,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,options);
 try{
  assert.equal((await other.auth.signInWithPassword({email:foreign.email,password:foreign.password})).error,null);
  assert.equal((await second.auth.signInWithPassword({email:owner.email,password:owner.password})).error,null);
  denyHttp("foreign-prepare",await prepare(other,{...review,reviewKey:randomUUID()}),"42501");
  denyHttp("foreign-consume",await consume(other,grant.operationId),"42501");
  denyHttp("same-user-other-session",await consume(second,grant.operationId),"42501");
  const expired=await prepare(client,{...review,reviewKey:randomUUID()});assert.equal(expired.error,null);
  sql("update c5d2_ci.review_grants set expires_at=clock_timestamp()-interval '1 second' where operation_id="+literal(expired.data.operationId)+"::uuid;");
  denyHttp("expired-grant",await consume(client,expired.data.operationId),"40001");
  const revoked=await prepare(second,{...review,reviewKey:randomUUID()});assert.equal(revoked.error,null);
  const oldJwt=(await second.auth.getSession()).data.session?.access_token;assert.ok(oldJwt);
  assert.equal((await second.auth.signOut({scope:"local"})).error,null);
  const revokedReply=await fetch(url+"/rest/v1/rpc/c5d2_ci_confirm_material",{method:"POST",headers:{apikey:process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,Authorization:"Bearer "+oldJwt,"Content-Type":"application/json"},body:JSON.stringify({p_operation_id:revoked.data.operationId})});
  assert.equal(revokedReply.ok,false,"revoked JWT cannot confirm");
  assert.ok([401,403].includes(revokedReply.status),"revoked JWT denied by Auth or session guard");
  assert.deepEqual(bcounts(),bbase,"all denials leave no negotiation write");
  const pair=await Promise.all([consume(client,grant.operationId),consume(client,grant.operationId)]);
  assert.ok(pair.some(x=>x.error===null),"at least one concurrent confirmation succeeds");
  for(const x of pair)if(x.error)assert.equal(x.error.code,"55P03");
  const receiptReply=await consume(client,grant.operationId);assert.equal(receiptReply.error,null);
  const br=receiptReply.data;assert.equal(br.operationId,grant.operationId);assert.equal(br.dispatchId,grant.dispatchId);
  assert.equal(br.quoteId,grant.quoteId);assert.equal(br.notificationAllowed,false);
  for(const x of pair)if(!x.error)assert.deepEqual(x.data,br);
  assert.deepEqual(bcounts(),bbase.map(n=>n+1),"one confirmation/message/ledger across duplicate HTTP requests");
  assert.deepEqual(capture(),providerBefore,"B must not call delivery provider");
  console.log("C5D2B HTTP GRANT PASS",JSON.stringify({jwt:true,sessionBinding:true,revokedDenied:true,foreignDenied:true,expiryDenied:true,privateGrant:true,prepareReplay:true,confirmReplay:true,confirmationRows:1,messageRows:1,ledgerRows:1,deliveryEnabled:false}));
  stage="d2b2-delivery-reservation";
  const opLit=literal(br.operationId)+"::uuid",dispatchLit=literal(br.dispatchId)+"::uuid",supplierLit=literal(bo.supplierId)+"::uuid";
  const rq="select c5d2_ci.reserve_delivery("+opLit+");";
  const reservedState=()=>read("select jsonb_build_object('status',status,'leaseNull',lease_id is null,'ledgerId',ledger_id,'exact',projection=c5d2_ci.delivery_projection(operation_id,message_id),'recipientMatches',projection->>'recipient'=(select supplier_email_normalized from public.buyer_rfq_suppliers where id="+supplierLit+"),'noPrivate',not (projection ?| array['originalCents','proposedCents','evidence','token','competitor'])) from c5d2_ci.delivery_reservations where operation_id="+opLit+";");
  const startState=reservedState();assert.equal(startState.status,"held");assert.equal(startState.leaseNull,true);assert.equal(startState.exact,true);assert.equal(startState.recipientMatches,true);assert.equal(startState.noPrivate,true);assert.ok(uuid(startState.ledgerId));
  const noReservation=()=>assert.deepEqual(reservedState(),startState,"Rejected or rolled-back reservation remains held");
  const probe=(label,before,code="40001",marker="C5D2B2_STALE")=>expect(label,"begin; "+before+" "+rq+" commit;",code,marker);
  probe("delivery-recipient-changed","update public.buyer_rfq_suppliers set supplier_email_normalized='c5d2b2-changed@example.test' where id="+supplierLit+";");
  probe("delivery-attempt-changed","update public.buyer_rfq_dispatches set attempt_count=attempt_count+1 where id="+dispatchLit+";");
  probe("delivery-channel-changed","update public.buyer_rfq_suppliers set delivery_channel='platform' where id="+supplierLit+";");
  probe("delivery-offer-evidence-changed","update public.buyer_rfq_quotes set validity_until=validity_until+1 where id="+literal(bo.quoteId)+"::uuid;");
  probe("delivery-awarded","update public.buyer_rfq_campaigns set status='awarded' where id="+literal(bc.id)+"::uuid;");
  probe("delivery-suppressed","insert into public.buyer_rfq_email_suppressions(email_normalized,reason) select supplier_email_normalized,'hard_bounce' from public.buyer_rfq_suppliers where id="+supplierLit+" on conflict (email_normalized) do nothing;");
  probe("delivery-member-revoked","update public.organization_memberships set status='suspended'"+membershipWhere,"42501","C5D2B2_AUTH");
  expect("delivery-unauthorized-role","begin; "+auth(owner)+" "+rq+" commit;","42501");
  const mark="select public.rfqh6_mark_notification("+literal(br.messageId)+"::uuid,'sent','synthetic-c5d2b2-forbidden',null);";
  expect("legacy-assisted-mark","begin; "+auth(owner)+" "+mark+" commit;","42501","C5D2B2_LEGACY_FENCED");
  noReservation();
  holder=await hold("select id from public.buyer_rfq_dispatch_messages where id="+literal(startState.ledgerId)+"::uuid for update;");
  try{expect("delivery-ledger-locked","begin; "+rq+" commit;","55P03");}finally{await holder.release(false);holder=undefined;}
  noReservation();
  const rolledLease=read("begin; "+rq+" rollback;");assert.equal(rolledLease.newReservation,true);assert.equal(rolledLease.notificationAllowed,false);noReservation();
  stage="d2b3-bind-intent";
  const projection=read("select projection from c5d2_ci.delivery_reservations where operation_id="+opLit+";");
  assert.ok(["rfqh14-producer@example.test","rfqh14-trader@example.test"].includes(projection.recipient));
  // Exact decimals survive PostgreSQL -> JSON -> renderer as strings, not
  // JS Number. A deliberately synthetic message has no capability link.
  assert.ok(projection.targets.every(x=>[x.value,x.eurT,x.eurM].every(v=>typeof v==="string"&&/^\d+\.\d{6}$/.test(v))));
  const fixtureSecret="local-only-c5d4-correlation-"+randomUUID();
  const prepared=prepareAssistedNegotiationDelivery(projection,{from:"Smart Steel Sales CI <rfq@example.test>",preparedAt:Date.now(),correlationSecret:fixtureSecret});
  const fixtureMail=JSON.parse(prepared.requestBody);
  const inviteMatch=fixtureMail.text.match(/https?:\/\/[^\s<>"']+\/rfq\/respond\/[A-Za-z0-9_-]+/g)??[];
  assert.equal(inviteMatch.length,1,"exactly one private link");
  const inviteUrl=new URL(inviteMatch[0]);assert.equal(inviteUrl.origin,web);
  const inviteToken=inviteUrl.pathname.split("/").pop();
  const realHash=createHash("sha256").update(inviteToken).digest("hex");
  assert.equal(createHash("sha256").update(realHash).digest("hex"),projection.capabilityFingerprint);
  assert.match(fixtureMail.text,new RegExp("Revisione di riferimento: "+projection.revisionNo));
  assert.ok(projection.targets.every(x=>fixtureMail.text.includes(x.value.replace(".",","))));
  assert.ok(!JSON.stringify(prepared.intent).includes(inviteToken));
  const captures=readFileSync(path.join(temp,"product-flow1-provider.jsonl"),"utf8").trim().split("\n").filter(Boolean).map(JSON.parse);
  assert.ok(captures.some(x=>x.recipient===projection.recipient&&x.invitePath===inviteUrl.pathname),"link matches actual synthetic invitation");
  console.log("C5D4A EXACT RENDERER PASS",JSON.stringify({verifiedCapability:true,existingRenderer:true,exactDecimals:true,recipientBound:true,privateTokenNotPersisted:true}));
  const intentSQL="select c5d2_ci.reserve_with_intent("+opLit+","+json(prepared.intent)+");";
  const wrongIntent={...prepared.intent,identity:{...prepared.intent.identity,recipient:"wrong@example.test"}};
  expect("delivery-intent-wrong-recipient","begin; select c5d2_ci.reserve_with_intent("+opLit+","+json(wrongIntent)+"); commit;","22023","C5D2B3_INTENT");
  const rolledIntent=read("begin; "+intentSQL+" rollback;");
  assert.equal(rolledIntent.intentRecorded,true);noReservation();
  assert.equal(sql("select count(*) from c5d2_ci.transport_intents;"),"0");
  holder=await hold(intentSQL);
  try{expect("delivery-concurrent-reservation","begin; "+rq+" commit;","55P03");}finally{await holder.release(false);holder=undefined;}
  noReservation();
  assert.equal(sql("select count(*) from c5d2_ci.transport_intents;"),"0");
  stage="d2b3-provider-recovery";
  // A separate loopback-only fake provider accepts the exact bytes once and
  // deliberately drops the response. It never uses the real Resend endpoint
  // or changes the existing FLOW1 invite provider capture/whitelist.
  const simulatedProviderId=randomUUID();let acceptedRequests=0;
  const callbackSecret=process.env.RESEND_WEBHOOK_SECRET,dbSecret=process.env.RFQ_WEBHOOK_DB_SECRET;
  assert.ok(callbackSecret?.startsWith("whsec_")&&dbSecret?.length===64);
  const callbackKey=Buffer.from(callbackSecret.slice(6),"base64");
  const mock=createServer(async (req,res)=>{
   try{
    if(req.socket.remoteAddress!=="127.0.0.1"||req.method!=="POST"||req.url!=="/emails"||
       req.headers["idempotency-key"]!==prepared.idempotencyKey){res.writeHead(403).end();return;}
    const chunks=[];let size=0;
    for await(const part of req){size+=part.length;if(size>131072){res.writeHead(413).end();return;}chunks.push(part);}
    const bytes=Buffer.concat(chunks).toString("utf8");
    if(bytes!==prepared.requestBody||createHash("sha256").update(bytes).digest("hex")!==prepared.intent.payloadHash){res.writeHead(422).end();return;}
    acceptedRequests++;
    // Simulate provider acceptance followed by a lost network response.
    req.socket.destroy();
   }catch{res.destroy();}
  });
  await new Promise((resolve,reject)=>{mock.once("error",reject);mock.listen(0,"127.0.0.1",resolve);});
  try{
   const addr=mock.address();assert.ok(addr&&typeof addr==="object"&&addr.address==="127.0.0.1");
   const endpoint="http://127.0.0.1:"+addr.port+"/emails";
   const store={
     reserve:async intent=>read("select c5d2_ci.reserve_with_intent("+opLit+","+json(intent)+");"),
     authorizePost:async(intent,lease)=>sql("select exists(select 1 from c5d2_ci.transport_intents i join c5d2_ci.delivery_reservations r using(operation_id) where i.operation_id="+opLit+" and i.lease_id="+literal(lease)+"::uuid and i.payload_hash="+literal(intent.payloadHash)+" and r.status='reserved_local' and r.lease_until>clock_timestamp());")==="t",
     acknowledge:async()=>{throw Error("The fixture dropped the response");}
   };
   const tampered=await executeAssistedDelivery({...prepared,requestBody:prepared.requestBody+" "},store,endpoint);
   assert.equal(tampered.status,"blocked");assert.equal(acceptedRequests,0);noReservation();
   const attempted=await executeAssistedDelivery(prepared,store,endpoint);
   assert.deepEqual(attempted,{status:"uncertain",automaticRetryAllowed:false});
   assert.equal(acceptedRequests,1);
   const replayed=await executeAssistedDelivery(prepared,store,endpoint);
   assert.equal(replayed.status,"already_reserved");assert.equal(acceptedRequests,1);
  }finally{mock.closeAllConnections();await new Promise(resolve=>mock.close(resolve));}
  const intentReplay=read(intentSQL);assert.equal(intentReplay.intentRecorded,false);assert.equal(intentReplay.newReservation,false);
  const persisted=read("select jsonb_build_object('leaseId',lease_id,'intent',intent) from c5d2_ci.transport_intents where operation_id="+opLit+";");
  assert.deepEqual(persisted.intent,prepared.intent);
  assert.ok(uuid(persisted.leaseId));
  expect("delivery-intent-changed","begin; select c5d2_ci.reserve_with_intent("+opLit+","+json({...prepared.intent,payloadHash:"0".repeat(64)})+"); commit;","22023","C5D2B3_INTENT_MISMATCH");
  const existing=read(rq);assert.deepEqual(existing,{status:"reserved_local",newReservation:false,notificationAllowed:false});
  assert.equal(reservedState().leaseNull,false);
  sql("update c5d2_ci.delivery_reservations set lease_until=clock_timestamp()-interval '1 second' where operation_id="+opLit+";");
  const uncertain=read(rq);assert.deepEqual(uncertain,{status:"uncertain",newReservation:false,notificationAllowed:false});
  assert.deepEqual(read(rq),uncertain,"No blind retry after an ambiguous reservation");
  const finalLedger=read("select jsonb_build_object('status',status,'providerNull',provider_message_id is null) from public.buyer_rfq_dispatch_messages where id="+literal(startState.ledgerId)+"::uuid;");
  assert.deepEqual(finalLedger,{status:"queued",providerNull:true});
  assert.deepEqual(bcounts(),bbase.map(n=>n+1));assert.deepEqual(capture(),providerBefore);
  console.log("C5D2B2 LOCAL DELIVERY RESERVATION PASS",JSON.stringify({recipientBound:true,attemptBound:true,suppressionDenied:true,awardDenied:true,roleDenied:true,legacyFenced:true,concurrentReservation:true,rollback:true,expiredUncertain:true,providerCalls:0,deliveryEnabled:false}));
  assert.equal(deliveryReadback(null,[]).status,"uncertain");
  assert.deepEqual(read(rq),uncertain,"No repeat provider POST after lost response");
  // Send synthetic Svix-compatible raw signed HTTP requests through the
  // actual application webhook, not a bespoke test-only signature verifier.
  // Local config only; never use real webhook or provider credentials.
  sql("update private.rfqh3_config set webhook_db_secret_sha256="+literal(createHash("sha256").update(dbSecret).digest("hex"))+" where singleton;");
  const legacyEventCount=sql("select count(*) from public.buyer_rfq_webhook_events;");
  const makeEvent=(type,patch={})=>({type,created_at:new Date().toISOString(),data:{email_id:simulatedProviderId,
    to:[projection.recipient],from:fixtureMail.from,subject:fixtureMail.subject,
    tags:{sss_negotiation_v1:prepared.intent.correlation},...patch}});
  const signedEvent=(eventId,event)=>{
   const raw=JSON.stringify(event),time=String(Math.floor(Date.now()/1000));
   const signature=createHmac("sha256",callbackKey).update(eventId+"."+time+"."+raw).digest("base64");
   return {eventId,raw,time,signature};
  };
  const eventSQL=(eventId,event)=>"select c5d2_ci.record_local_observation("+opLit+","+literal(eventId)+","+json(event)+");";
  const callback=async packet=>{
    const response=await fetch(web+"/api/webhooks/resend",{method:"POST",redirect:"error",signal:AbortSignal.timeout(20000),
      headers:{"content-type":"application/json","svix-id":packet.eventId,"svix-timestamp":packet.time,"svix-signature":"v1,"+packet.signature},
      body:packet.raw});
    return response.status;
  };
  const eventCount=()=>sql("select count(*) from c5d2_ci.transport_event_receipts where operation_id="+opLit+";");
  const sent=makeEvent("email.sent"),delivered=makeEvent("email.delivered");
  const sentPacket=signedEvent("local-sent-"+randomUUID(),sent),deliveredPacket=signedEvent("local-delivered-"+randomUUID(),delivered);
  assert.equal(await callback({...sentPacket,raw:sentPacket.raw+" "}),400,"Modified raw signed bytes denied");
  const staleTime=String(Math.floor(Date.now()/1000)-600);
  const staleSig=createHmac("sha256",callbackKey).update(sentPacket.eventId+"."+staleTime+"."+sentPacket.raw).digest("base64");
  assert.equal(await callback({...sentPacket,time:staleTime,signature:staleSig}),400);
  const badSecretGuest=createClient(url,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,options);
  const unauthenticatedReceipt=await badSecretGuest.rpc("rfqh6_assisted_ingest_resend_event",{p_db_secret:"wrong-secret",p_event_id:sentPacket.eventId,p_event:sent});
  assert.equal(unauthenticatedReceipt.error?.code,"42501");
  const wrongRecipientEvent=makeEvent("email.sent",{to:["other@example.test"]});
  assert.equal(matchVerifiedDeliveryEvent(prepared.intent,"wrong-recipient",wrongRecipientEvent).kind,"rejected");
  expect("provider-event-wrong-recipient","begin; "+eventSQL("wrong-recipient",wrongRecipientEvent)+" commit;","22023","C5D2B3_EVENT_SCOPE");
  const wrongTag=makeEvent("email.sent",{tags:{sss_negotiation_v1:"0".repeat(64)}});
  expect("provider-event-wrong-correlation","begin; "+eventSQL("wrong-tag",wrongTag)+" commit;","22023","C5D2B3_EVENT_SCOPE");
  assert.equal(await callback(signedEvent("local-wrong-recipient-"+randomUUID(),wrongRecipientEvent)),400);
  assert.equal(await callback(signedEvent("local-unknown-tag-"+randomUUID(),wrongTag)),503);
  assert.equal(await callback(signedEvent("local-malformed-tag-"+randomUUID(),makeEvent("email.sent",{tags:{sss_negotiation_v1:"bad"}}))),400);
  assert.equal(eventCount(),"0");
  // Receive delivered before the older sent event: stable durable readback.
  assert.equal(await callback(deliveredPacket),200);
  assert.equal(await callback(sentPacket),200);
  assert.equal(await callback(sentPacket),200);
  assert.equal(eventCount(),"2");
  assert.equal(sql("select count(*) from public.buyer_rfq_webhook_events;"),legacyEventCount,"Tagged receipts never touch legacy ingestion");
  expect("provider-event-replay-changed","begin; "+eventSQL(sentPacket.eventId,{...sent,type:"email.failed"})+" commit;","22023","C5D2B3_EVENT_REPLAY_MISMATCH");
  assert.equal(await callback(signedEvent(sentPacket.eventId,{...sent,type:"email.failed"})),400);
  const events=read("select jsonb_agg(jsonb_build_object('eventId',event_id,'providerId',provider_id,'event',event_kind,'occurredAt',occurred_at_ms) order by event_id) from c5d2_ci.transport_event_receipts where operation_id="+opLit+";");
  const readback=deliveryReadback(null,events);assert.equal(readback.status,"delivered");assert.equal(readback.providerId,simulatedProviderId);assert.equal(readback.automaticRetryAllowed,false);
  const ack=(hash,provider)=>"select c5d2_ci.record_local_ack("+opLit+","+literal(persisted.leaseId)+"::uuid,"+literal(hash)+","+literal(provider)+"::uuid);";
  expect("provider-ack-wrong-hash","begin; "+ack("0".repeat(64),simulatedProviderId)+" commit;","22023","C5D2B3_ACK_SCOPE");
  assert.equal(read(ack(prepared.intent.payloadHash,simulatedProviderId)).duplicate,false);
  assert.equal(read(ack(prepared.intent.payloadHash,simulatedProviderId)).duplicate,true);
  expect("provider-ack-changed-id","begin; "+ack(prepared.intent.payloadHash,randomUUID())+" commit;","22023","C5D2B3_ACK_MISMATCH");
  assert.equal(eventCount(),"2");
  assert.equal(sql("select count(*) from c5d2_ci.transport_intents where operation_id="+opLit+";"),"1");
  assert.deepEqual(read(rq),uncertain);
  assert.deepEqual(read("select jsonb_build_object('status',status,'providerNull',provider_message_id is null) from public.buyer_rfq_dispatch_messages where id="+literal(startState.ledgerId)+"::uuid;"),finalLedger);
  assert.deepEqual(capture(),providerBefore);
  console.log("C5D2B3 LOCAL RECONCILIATION PASS",JSON.stringify({exactEnvelope:true,syntheticPosts:acceptedRequests,lostResponse:true,intents:1,eventReceipts:2,duplicateEvent:true,lateAck:true,wrongCorrelationDenied:true,signatureFixture:true,actualWebhookRoute:true,transportAdapter:true,outOfOrder:true,automaticRetry:false,realProviderCalls:0,deliveryEnabled:false}));
  stage="c5e1-supplier-browser";
  // The runner installs Google Chrome, not Playwright Chromium headless_shell.
  // Reuse the same browser channel as the buyer acceptance.
  // Use the real recipient capability from the original local invitation.
  // Never print capability URLs, tokens, supplier addresses or browser errors.
  const guest=createClient(url,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,options);
  const scopeHash=realHash;
  const supplierThread=await guest.rpc("rfqh6_supplier_thread",{p_token_hash:scopeHash});
  assert.equal(supplierThread.error,null);assert.equal(supplierThread.data.valid,true);
  const sharedRequest=supplierThread.data.messages.find(x=>x.id===br.messageId);
  assert.ok(sharedRequest);assert.equal(sharedRequest.counter_targets.length,projection.targets.length);
  assert.equal(sharedRequest.round_no,supplierThread.data.round_no);
  assert.equal(supplierThread.data.active_request_type,"counter_target");
  const originalPortal=await guest.rpc("rfqh4_get_portal",{p_token_hash:scopeHash});
  assert.equal(originalPortal.error,null);assert.equal(originalPortal.data.quote.id,projection.quoteId);
  assert.equal(originalPortal.data.quote.revision_no,projection.revisionNo);
  assert.equal(originalPortal.data.can_respond,true);
  const otherHash=sql("select token_hash from public.buyer_rfq_dispatches where rfq_id="+literal(bc.id)+"::uuid and supplier_id<>"+supplierLit+" and status='responded' order by id limit 1;");
  assert.match(otherHash,/^[a-f0-9]{64}$/);
  const otherCapture=captures.find(x=>createHash("sha256").update(x.invitePath.split("/").pop()).digest("hex")===otherHash);
  assert.ok(otherCapture);
  const otherThread=await guest.rpc("rfqh6_supplier_thread",{p_token_hash:otherHash});
  assert.equal(otherThread.error,null);assert.equal(otherThread.data.valid,true);
  assert.ok(!otherThread.data.messages.some(x=>x.id===br.messageId));
  const readQuotes=()=>read("select jsonb_agg(to_jsonb(q) order by q.id) from public.buyer_rfq_quotes q where rfq_id="+literal(bc.id)+"::uuid;");
  const originalQuotes=readQuotes();
  const originalLineRows=read("select jsonb_agg(to_jsonb(l) order by l.id) from public.buyer_rfq_quote_lines l where quote_id="+literal(projection.quoteId)+"::uuid;");
  const n=projection.targets[0],initial=originalPortal.data.quote.lines.find(x=>x.line_id===n.lineId);
  assert.ok(initial);assert.equal(initial.price_basis,"eur_t");
  assert.equal(n.basis,"eur_t");
  const displayed=value=>Number(value).toLocaleString("it-IT",{minimumFractionDigits:6,maximumFractionDigits:6});
  const browser=await chromium.launch({headless:true,channel:"chrome"});
  async function portalAt(width,pathname,run){
    const context=await browser.newContext({viewport:{width,height:900},locale:"it-IT",reducedMotion:"reduce",serviceWorkers:"block"});
    try{
      await context.route("**/*",route=>["127.0.0.1","localhost","[::1]"].includes(new URL(route.request().url()).hostname)?route.continue():route.abort());
      const page=await context.newPage(),errors=[];
      page.on("pageerror",()=>errors.push("page-error"));
      const response=await page.goto(web+pathname,{waitUntil:"domcontentloaded",timeout:60000});
      assert.ok(response&&response.status()===200);
      const panel=page.getByTestId("supplier-negotiation-workspace");
      await page.locator('[data-supplier-negotiation-ready="true"]').waitFor({state:"visible",timeout:60000});
      await page.locator('[data-supplier-response-ready="true"]').waitFor({state:"visible",timeout:60000});
      await run(page,panel);
      assert.equal(errors.length,0,"supplier browser must have no page error");
    }finally{await context.close();}
  }
  try{
    for(const width of [1440,390,320]){
      await portalAt(width,inviteUrl.pathname,async(page,panel)=>{
        const card=panel.getByTestId("supplier-active-request");
        await card.waitFor({state:"visible"});
        assert.equal(await card.getByTestId("supplier-active-target").count(),projection.targets.length);
        const target=card.getByTestId("supplier-active-target").first();
        assert.equal(await target.getByTestId("supplier-target-requested-rate").innerText(),displayed(n.value)+" €/t");
        assert.equal(await target.getByTestId("supplier-target-own-rate").innerText(),displayed(initial.normalized_eur_t)+" €/t");
        assert.match(await panel.getByTestId("supplier-negotiation-own-quote").innerText(),new RegExp("Rev\\. "+projection.revisionNo));
        assert.equal(await card.getByRole("button",{name:"Apri revisione offerta",exact:true}).isEnabled(),true);
        assert.equal(await panel.getByRole("button",{name:"Invia messaggio",exact:true}).isEnabled(),false);
        assert.equal(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.getBoundingClientRect().right<=innerWidth+1),true);
        await panel.scrollIntoViewIfNeeded();
        await page.screenshot({path:path.join(temp,"agents1-c4e-synthetic-visual","supplier-negotiation-"+width+".png"),animations:"disabled",fullPage:false});
        await panel.getByText(/^Cronologia trattativa ·/).click();
        assert.ok(await panel.getByText(sharedRequest.body,{exact:true}).count()>=2);
        console.log("C5E1 SUPPLIER PORTAL PASS",width,JSON.stringify({activeRound:true,ownPrice:true,explicitTarget:true,revisionAction:true,readOnlyView:true}));
      });
    }
    await portalAt(390,otherCapture.invitePath,async(page,panel)=>{
      assert.equal(await panel.getByTestId("supplier-active-target").count(),0);
      assert.equal((await panel.innerText()).includes(sharedRequest.body),false);
      console.log("C5E1 FOREIGN RECIPIENT ISOLATION PASS");
    });
    assert.deepEqual(readQuotes(),originalQuotes,"Opening and viewing cannot mutate quotes");
    assert.deepEqual(bcounts(),bbase.map(n=>n+1),"Supplier read-only preview does not create negotiation messages");
    assert.deepEqual(capture(),providerBefore);
    // One explicit synthetic revision, through existing server actions and
    // normal quote form. Never implicitly apply the buyer target.
    await portalAt(1440,inviteUrl.pathname,async(page,panel)=>{
      await panel.getByRole("button",{name:"Apri revisione offerta",exact:true}).click();
      await panel.getByRole("link",{name:"Continua la revisione",exact:true}).waitFor({state:"visible",timeout:60000});
      assert.match(await panel.getByTestId("supplier-negotiation-own-quote").innerText(),new RegExp("Rev\\. "+(projection.revisionNo+1)));
      await panel.getByRole("link",{name:"Continua la revisione",exact:true}).click();
      const quoteForm=page.locator("#rfq-supplier-offer");
      const prices=quoteForm.locator('input[placeholder="es. 760"]');
      const targetIndex=originalPortal.data.lines.findIndex(x=>x.line_id===n.lineId);
      assert.ok(targetIndex>=0);assert.equal(await prices.count(),originalPortal.data.lines.length);
      assert.equal(Number(await prices.nth(targetIndex).inputValue()),Number(initial.unit_price),"Buyer target has not overwritten supplier price");
      const revisedRate=Number(n.value)+10;
      await prices.nth(targetIndex).fill(String(revisedRate));
      await quoteForm.getByRole("button",{name:"Invia offerta",exact:true}).click();
      await quoteForm.getByRole("heading",{name:"Offerta inviata",exact:true}).waitFor({timeout:60000});
      const latest=await guest.rpc("rfqh4_get_portal",{p_token_hash:scopeHash});
      assert.equal(latest.error,null);assert.equal(latest.data.quote.status,"submitted");
      assert.equal(latest.data.quote.revision_no,projection.revisionNo+1);
      const revised=latest.data.quote.lines.find(x=>x.line_id===n.lineId);
      assert.equal(Number(revised.unit_price),revisedRate);
      const comparison=await client.rpc("rfqh5_quote_comparison",{p_rfq_id:bc.id});
      assert.equal(comparison.error,null);
      const buyerView=comparison.data.suppliers.find(x=>x.supplier_id===projection.supplierId);
      assert.equal(buyerView.revision_no,projection.revisionNo+1);
      assert.equal(buyerView.quote_id,latest.data.quote.id);
      assert.equal(sql("select status from public.buyer_rfq_quotes where id="+literal(projection.quoteId)+"::uuid;"),"superseded");
      assert.deepEqual(read("select jsonb_agg(to_jsonb(l) order by l.id) from public.buyer_rfq_quote_lines l where quote_id="+literal(projection.quoteId)+"::uuid;"),originalLineRows);
      const closedRound=await guest.rpc("rfqh6_supplier_thread",{p_token_hash:scopeHash});
      assert.equal(closedRound.error,null);assert.equal(closedRound.data.active_request_type,null);
      assert.deepEqual(capture(),providerBefore,"Supplier revision must not call delivery provider");
      console.log("C5E1 SUPPLIER REVISION ROUNDTRIP PASS",JSON.stringify({explicitRevision:true,oldLinesPreserved:true,newRevision:projection.revisionNo+1,buyerComparisonUpdated:true,roundClosed:true,providerCalls:0}));
    });
  }finally{await browser.close();}
 }finally{await other.auth.signOut({scope:"local"});await second.auth.signOut({scope:"local"});}
}catch(e){
  const detail=e instanceof Error?e.message:"Error";
  const safeDetail=detail.replace(/(\/rfq\/respond\/)[A-Za-z0-9_-]+/g,"$1[redacted]");
  console.error("C5D2 LOCAL TRANSACTION FAIL",stage,safeDetail);throw new Error("C5D2 failed at "+stage);
}
finally{holder?.kill();await client.auth.signOut({scope:"local"});}
