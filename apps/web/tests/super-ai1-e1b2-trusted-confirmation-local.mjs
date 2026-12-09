/** Real disposable GoTrue + PostgreSQL transaction rehearsal.
 * No hosted writes, real rendering, provider, webhooks, or commercial sends.
 */
import assert from "node:assert/strict";
import {createHash,randomBytes,randomUUID} from "node:crypto";
import {sql,login,people,IT,RO,access,uuid,origin,app} from "./super-ai1-entitlement-evidence-local.mjs";
import {generateExecutionBoundaryCandidate} from "./super-ai1-e1b2-execution-boundary-patch.mjs";
assert.equal(process.env.SUPER_AI1_E1B2_TRUSTED_TEST,"1");
assert.equal(process.env.RFQ_INVITE_SECRET??"","");
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL,origin);
assert.equal(process.env.DEMOTEST23_WEB_URL,app);
const q=s=>"'"+String(s).replaceAll("'","''")+"'";
const id=s=>{assert.match(s,uuid);return q(s)+"::uuid";};
const hash=s=>createHash("sha256").update(s).digest("hex");
const secret=randomBytes(32).toString("hex");
const buyerRfq="00000000-0000-0000-0000-000000023321",euRfq="00000000-0000-0000-0000-000000023323";
const itContact="00000000-0000-4000-8000-000000096341",roContact="00000000-0000-4000-8000-000000096342";
const mail="sales@"+IT.domain,roMail="sales@"+RO.domain;
const guard="DO $g$ BEGIN IF (SELECT count(*) FROM auth.users)<>5 OR (SELECT count(*) FROM public.organizations WHERE slug LIKE 'dt23-%')<>4 OR (SELECT count(*) FROM public.network_companies WHERE publication_status='published' AND archived_at IS NULL)<>2 OR EXISTS(SELECT 1 FROM cron.job WHERE active) OR NOT EXISTS(SELECT 1 FROM public.network_companies WHERE id="+id(IT.id)+" AND website_domain="+q(IT.domain)+") OR NOT EXISTS(SELECT 1 FROM public.network_companies WHERE id="+id(RO.id)+" AND website_domain="+q(RO.domain)+") OR to_regprocedure('private.super_ai1_e1b2_owner_scope(uuid)') IS NOT NULL THEN RAISE EXCEPTION 'Not exact fresh disposable fixture'; END IF; END $g$;";
const contact=(p,c,e)=>"INSERT INTO public.network_contacts(id,company_id,contact_type,display_name,email,publication_status,verification_status,privacy_classification,privacy_legal_basis,lia_status,art14_status,privacy_reviewed_at,privacy_reviewed_by,privacy_review_expires_at) VALUES ("+[id(c),id(p.id),"'sales'","'Synthetic confirmation QA'",q(e),"'published'","'verified'","'company_channel'","'not_applicable_company_data'","'not_required'","'not_required'","now()",id(people.buyer.userId),"now()+interval '1 hour'"].join(",")+");";
// Only in the disposable harness. Deliberately remove earlier permissive QA
// claim bridge; the private production-review source contains NO grant.
const bridge=String.raw`
drop function public.super_ai1_e1b2_claim_qa(uuid,text,text,text,text);
drop function private.super_ai1_e1b2_claim_qa_impl(uuid,text,text,text,text);
create function private.super_ai1_e1b2_trusted_qa_impl(p_secret text,p_action text,p_args jsonb)
returns jsonb language plpgsql volatile security definer set search_path='' set lock_timeout='1500ms' as $$
begin
  if auth.uid() is null or private.super_ai1_e1b2_hash(p_secret) is distinct from '@@SECRET_HASH@@'
  then raise exception 'DISPOSABLE_SERVER_ONLY' using errcode='42501'; end if;
  case p_action
  when 'prepare' then return private.super_ai1_e1b2_prepare_confirmation((p_args->>'rfq')::uuid,(p_args->>'due')::timestamptz,p_args->>'message',p_args->'plan');
  when 'confirm' then return to_jsonb(private.super_ai1_e1b2_confirm((p_args->>'operation')::uuid,p_args->>'revision'));
  when 'reserve' then return to_jsonb(private.super_ai1_e1b2_reserve_confirmed((p_args->>'operation')::uuid,(p_args->>'dispatch')::uuid,p_args->>'recipient',p_args->>'key',p_args->>'payload'));
  when 'post' then return to_jsonb(private.super_ai1_e1b2_authorize_post((p_args->>'operation')::uuid,(p_args->>'dispatch')::uuid,p_args->>'recipient',p_args->>'key',p_args->>'payload'));
  when 'result' then return to_jsonb(private.super_ai1_e1b2_record_result((p_args->>'operation')::uuid,(p_args->>'dispatch')::uuid,p_args->>'key',p_args->>'payload',(p_args->>'event')::uuid,p_args->>'outcome',(p_args->>'provider')::uuid));
  else raise exception 'DISPOSABLE_ACTION' using errcode='22023';
  end case;
end;
$$;
revoke all on function private.super_ai1_e1b2_trusted_qa_impl(text,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function private.super_ai1_e1b2_trusted_qa_impl(text,text,jsonb) to authenticated;
create function public.super_ai1_e1b2_trusted_qa(p_secret text,p_action text,p_args jsonb)
returns jsonb language sql volatile security invoker set search_path=''
as $$ select private.super_ai1_e1b2_trusted_qa_impl(p_secret,p_action,p_args); $$;
revoke all on function public.super_ai1_e1b2_trusted_qa(text,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.super_ai1_e1b2_trusted_qa(text,text,jsonb) to authenticated;
notify pgrst,'reload schema';
`.replace("@@SECRET_HASH@@",hash(secret));
const sessions={};
let phase="install candidate";
const raw=(c,a,args,key=secret)=>c.rpc("super_ai1_e1b2_trusted_qa",{p_secret:key,p_action:a,p_args:args});
async function call(c,a,args){const r=await raw(c,a,args);assert.ok(!r.error,a+" SQLSTATE="+(r.error?.code??"unknown"));return r.data;}
async function deny(c,a,args,code,key=secret){const r=await raw(c,a,args,key);assert.equal(r.error?.code,code,a+" expected denial");}
async function denyPost(c,args){const r=await raw(c,"post",args);assert.ok(r.error?.code==="42501"||!r.error&&r.data===false,"revoked post must fail closed");}
async function add(c,r,p,contact,e){const a=await c.rpc("rfqh2_add_supplier",{p_rfq_id:r,p_identity_source:"network_contact",p_supplier_network_company_id:p.id,p_supplier_network_contact_id:contact,p_supplier_email:e});assert.ok(!a.error,"add "+(a.error?.code??"unknown"));return a.data;}
const planned=(supplier,recipient)=>{const d=randomUUID();return {dispatch_id:d,supplier_id:supplier,token_hash:hash("synthetic QA token:"+d),idempotency_key:"rfqh3-"+d+"-invite-v1",recipient_sha256:hash(recipient),payload_sha256:hash("synthetic QA envelope:"+d+":"+recipient)};};
const prepare=(c,rfq,plan)=>call(c,"prepare",{rfq,plan,message:"Synthetic reviewed initial RFQ only",due:null});
const review=x=>({operation:x.operation_id,revision:x.review_sha256});
const attempt=(x,p,recipient)=>({operation:x.operation_id,dispatch:p.dispatch_id,recipient,key:p.idempotency_key,payload:p.payload_sha256});
const result=(a,outcome,provider=null,event=randomUUID())=>({operation:a.operation,dispatch:a.dispatch,key:a.key,payload:a.payload,event,outcome,provider});
const db=statement=>JSON.parse(sql("BEGIN READ ONLY; "+statement+" ROLLBACK;"));
const dispatchCount=()=>db("SELECT to_jsonb(count(*)) FROM public.buyer_rfq_dispatches;");
const claimRead=a=>db("SELECT to_jsonb(c) FROM private.super_ai1_e1b2_delivery_claims c WHERE dispatch_id="+id(a.dispatch)+";");
const ledger=a=>db("SELECT jsonb_build_array(status,attempt_count,provider_message_id) FROM public.buyer_rfq_dispatches WHERE id="+id(a.dispatch)+";");
try{
  sql("BEGIN;\n"+guard+"\n"+generateExecutionBoundaryCandidate()+"\n"+bridge+"\n"+contact(IT,itContact,mail)+"\n"+contact(RO,roContact,roMail)+"\nCOMMIT;");
  phase="private ACL and genuine sessions";
  const acl=db("SELECT jsonb_build_array(has_table_privilege('authenticated','private.super_ai1_e1b2_confirmations','SELECT'),has_table_privilege('service_role','private.super_ai1_e1b2_result_receipts','INSERT'),has_function_privilege('authenticated','private.super_ai1_e1b2_confirm(uuid,text)','EXECUTE'),has_function_privilege('authenticated','private.super_ai1_e1b2_record_result(uuid,uuid,text,text,uuid,text,uuid)','EXECUTE'),has_function_privilege('anon','public.super_ai1_e1b2_trusted_qa(text,text,jsonb)','EXECUTE'));");
  assert.deepEqual(acl,[false,false,false,false,false]);
  const privateACL=db("SELECT jsonb_build_array(has_function_privilege('authenticated','private.super_ai1_e1b2_launch_confirmed_core(uuid,timestamptz,text,jsonb)','EXECUTE'),has_function_privilege('authenticated','private.super_ai1_e1b2_mark_confirmed_core(uuid,boolean,text,text)','EXECUTE'),has_function_privilege('authenticated','private.super_ai1_e1b2_delivery_preflight_impl(uuid,text,text,text)','EXECUTE'),has_function_privilege('anon','private.super_ai1_e1b2_legacy_preflight(uuid,text,text,text)','EXECUTE'));");
  assert.deepEqual(privateACL,[false,false,false,false]);
  for(const k of ["buyer","trader","buyerViewer","processor"])sessions[k]=await login(people[k]);
  sessions.otherBuyerSession=await login(people.buyer);
  const b=sessions.buyer,e=sessions.trader;
  await access(b,people.buyer,true,false);await access(e,people.trader,true,true);
  const before=dispatchCount();
  const bi=await add(b,buyerRfq,IT,itContact,mail);
  const ei=await add(e,euRfq,IT,itContact,mail),er=await add(e,euRfq,RO,roContact,roMail);
  const bp=planned(bi,mail),ip=planned(ei,mail),rp=planned(er,roMail);
  phase="direct legacy launch cannot bypass trusted review";
  const oldLaunch=await b.rpc("rfqh3_launch_campaign",{p_rfq_id:buyerRfq,p_due_at:null,p_buyer_message:"QA only",p_dispatches:[{dispatch_id:bp.dispatch_id,supplier_id:bi,token_hash:bp.token_hash,idempotency_key:bp.idempotency_key}]});
  assert.equal(oldLaunch.error?.code,"42501");assert.equal(oldLaunch.error?.message,"E1B2_TRUSTED_EXECUTION_REQUIRED");
  assert.equal(dispatchCount(),before);
  phase="server-only review and recipient-set equality";
  await deny(b,"prepare",{rfq:buyerRfq,plan:[bp]},"42501","invalid-test-secret");
  await deny(e,"prepare",{rfq:buyerRfq,plan:[bp]},"42501");
  await deny(sessions.buyerViewer,"prepare",{rfq:buyerRfq,plan:[bp]},"42501");
  await deny(b,"prepare",{rfq:buyerRfq,plan:[{...bp,recipient_sha256:hash(roMail)}]},"42501");
  await deny(e,"prepare",{rfq:euRfq,plan:[ip]},"22023");
  let r=await prepare(b,buyerRfq,[bp]);assert.match(r.operation_id,uuid);assert.match(r.review_sha256,/^[a-f0-9]{64}$/);
  assert.equal(dispatchCount(),before);
  await deny(b,"confirm",{...review(r),revision:hash("altered")},"42501");
  await deny(sessions.otherBuyerSession,"confirm",review(r),"42501");
  await deny(e,"confirm",review(r),"42501");
  assert.equal(await call(b,"reserve",attempt(r,bp,mail)),false);
  phase="expired and changed material invalidate review";
  sql("UPDATE private.super_ai1_e1b2_confirmations SET expires_at=now()-interval '1 second' WHERE operation_id="+id(r.operation_id)+";");
  await deny(b,"confirm",review(r),"42501");
  r=await prepare(b,buyerRfq,[bp]);
  sql("UPDATE public.buyer_distinta_lines SET description='Synthetic updated line for exact revision QA' WHERE id='00000000-0000-0000-0000-000000023331';");
  await deny(b,"confirm",review(r),"40001");
  assert.equal(dispatchCount(),before);
  r=await prepare(b,buyerRfq,[bp]);
  const eu=await prepare(e,euRfq,[rp,ip]);
  phase="confirmation and queue atomic, replay does not queue";
  assert.equal(await call(b,"confirm",review(r)),"confirmed_queued");
  assert.equal(await call(b,"confirm",review(r)),"already_confirmed");
  assert.equal(await call(e,"confirm",review(eu)),"confirmed_queued");
  assert.equal(dispatchCount(),before+3);
  assert.equal(db("SELECT to_jsonb(count(*)) FROM private.super_ai1_e1b2_confirmations WHERE confirmed_at IS NOT NULL;"),2);
  phase="exact confirmation, one reservation and one post authorization";
  const a=attempt(r,bp,mail);
  phase="legacy send/result/retry/reminder denied for confirmed campaign";
  const legacyPreflight=await b.rpc("rfqh3_delivery_preflight",{p_dispatch_id:a.dispatch,p_recipient_email:mail,p_idempotency_key:a.key,p_kind:"invite"});
  assert.ok(!legacyPreflight.error);assert.equal(legacyPreflight.data,false);
  for(const [name,args] of [
    ["rfqh3_mark_dispatch_result",{p_dispatch_id:a.dispatch,p_success:true,p_provider_message_id:randomUUID(),p_error:null}],
    ["rfqh3_prepare_retry",{p_dispatch_id:a.dispatch,p_token_hash:hash("qa-retry"),p_idempotency_key:"rfqh3-"+a.dispatch+"-invite-v2"}],
    ["rfqh3_prepare_reminder",{p_dispatch_id:a.dispatch,p_idempotency_key:"rfqh3-"+a.dispatch+"-reminder-v1"}],
    ["rfqh3_mark_reminder_result",{p_dispatch_id:a.dispatch,p_idempotency_key:"rfqh3-"+a.dispatch+"-reminder-v1",p_success:true,p_provider_message_id:randomUUID(),p_error:null}]
  ]){
    const denied=await b.rpc(name,args);
    assert.equal(denied.error?.code,"42501",name);assert.equal(denied.error?.message,"E1B2_TRUSTED_EXECUTION_REQUIRED",name);
  }
  assert.deepEqual(ledger(a),["queued",0,null]);
  phase="exact confirmation, one reservation and one post authorization";
  assert.equal(await call(b,"reserve",{...a,payload:hash("changed bytes")}),false);
  assert.equal(await call(sessions.otherBuyerSession,"reserve",a),false);
  const race=await Promise.all([raw(b,"reserve",a),raw(b,"reserve",a)]);
  assert.equal(race.filter(x=>!x.error&&x.data===true).length,1);
  assert.ok(race.every(x=>!x.error||x.error.code==="55P03"));
  assert.equal(claimRead(a).confirmation_id,r.operation_id);
  await deny(b,"result",result(a,"uncertain"),"42501");
  assert.equal(await call(b,"post",a),true);
  assert.equal(await call(b,"post",a),false);
  phase="uncertain response is durable; later trusted receipt reconciles exactly once";
  const unknown=result(a,"uncertain");
  assert.equal(await call(b,"result",unknown),"uncertain");
  assert.equal(await call(b,"result",unknown),"duplicate");
  assert.equal(await call(b,"post",a),false);
  assert.deepEqual(ledger(a),["queued",0,null]);
  const syntheticProvider=randomUUID();
  const accepted=result(a,"accepted",syntheticProvider);
  await deny(e,"result",accepted,"42501");
  await deny(b,"result",{...accepted,payload:hash("altered")},"42501");
  assert.equal(await call(b,"result",accepted),"accepted");
  assert.equal(await call(b,"result",accepted),"duplicate");
  assert.equal(await call(b,"result",result(a,"accepted",syntheticProvider)),"accepted");
  assert.deepEqual(ledger(a),["sent",1,syntheticProvider]);
  assert.equal(await call(b,"result",result(a,"accepted",randomUUID())),"conflict");
  assert.equal(claimRead(a).execution_state,"conflict");
  assert.deepEqual(ledger(a),["sent",1,syntheticProvider]);
  phase="revocation after reserve prevents external post";
  const ia=attempt(eu,ip,mail),ra=attempt(eu,rp,roMail);
  assert.equal(await call(e,"reserve",ia),true);
  assert.equal(await call(e,"reserve",ra),true);
  sql("INSERT INTO public.organization_product_entitlement_events(organization_id,product_key,event_type,source_kind,source_reference,idempotency_key,actor_authority_type,metadata) VALUES ("+id(people.trader.org)+",'network_pro_producers_eu','revoked','pilot','super-ai1-disposable-qa','super-ai1.qa.eu.trusted.revoke.v1','system','{}'::jsonb);");
  await access(e,people.trader,false,false);
  await denyPost(e,ia);await denyPost(e,ra);
  assert.equal(claimRead(ia).execution_state,"reserved");assert.equal(claimRead(ra).execution_state,"reserved");
  assert.deepEqual(ledger(ia),["queued",0,null]);assert.deepEqual(ledger(ra),["queued",0,null]);
  phase="legacy private-only RFQ remains functional";
  const legacy=sessions.processor,legacyRfq="00000000-0000-0000-0000-000000023324";
  const manual=await legacy.rpc("rfqh2_add_supplier",{p_rfq_id:legacyRfq,p_identity_source:"manual",p_supplier_name:"Synthetic private supplier",p_supplier_email:"private@example.test"});
  assert.ok(!manual.error);
  const lp=planned(manual.data,"private@example.test");
  const queued=await legacy.rpc("rfqh3_launch_campaign",{p_rfq_id:legacyRfq,p_due_at:null,p_buyer_message:"Synthetic legacy QA",p_dispatches:[{dispatch_id:lp.dispatch_id,supplier_id:manual.data,token_hash:lp.token_hash,idempotency_key:lp.idempotency_key}]});
  assert.ok(!queued.error);
  const allowed=await legacy.rpc("rfqh3_delivery_preflight",{p_dispatch_id:lp.dispatch_id,p_recipient_email:"private@example.test",p_idempotency_key:lp.idempotency_key,p_kind:"invite"});
  assert.ok(!allowed.error);assert.equal(allowed.data,true);
  const fakeId=randomUUID();
  const marked=await legacy.rpc("rfqh3_mark_dispatch_result",{p_dispatch_id:lp.dispatch_id,p_success:true,p_provider_message_id:fakeId,p_error:null});
  assert.ok(!marked.error);
  assert.deepEqual(ledger({dispatch:lp.dispatch_id}),["sent",1,fakeId]);
  console.log("SUPER_AI1_E1B2_LEGACY_BOUNDARY_PASS: scoped launch, preflight, mark, retry, reminder direct bypass denied; private core ACL and legacy private flow preserved; no real provider");
  console.log("SUPER_AI1_E1B2_TRUSTED_CONFIRMATION_PASS: private ACL, exact revision and recipient set, same session, expiry, stale material, atomic queue, one claim/post, uncertain and receipt CAS, replay/conflict, revocation after reservation; synthetic acknowledgement only, no provider calls");
}catch(e){console.log("SUPER_AI1_E1B2_TRUSTED_FAILURE_PHASE",phase);throw e;}
finally{for(const c of Object.values(sessions))await c.auth.signOut({scope:"local"});}
