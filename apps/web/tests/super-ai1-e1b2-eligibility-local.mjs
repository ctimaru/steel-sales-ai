/** Real authenticated eligibility rehearsal in the existing disposable DB.
 * No runtime migration, production credentials, recipient write or send.
 */
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {sql,login,people,IT,RO,access,businessSnapshot,revokeItaly,uuid} from "./super-ai1-entitlement-evidence-local.mjs";

assert.equal(process.env.SUPER_AI1_E1B2_ELIGIBILITY_TEST,"1");
const q=s=>"'"+String(s).replaceAll("'","''")+"'";
const id=s=>{assert.match(s,uuid);return q(s)+"::uuid";};
const rfqs={buyer:"00000000-0000-0000-0000-000000023321",producer:"00000000-0000-0000-0000-000000023322",trader:"00000000-0000-0000-0000-000000023323",processor:"00000000-0000-0000-0000-000000023324"};
const itId="00000000-0000-4000-8000-000000096341",roId="00000000-0000-4000-8000-000000096342";
const itMail="sales@"+IT.domain,roMail="sales@"+RO.domain;
const before=businessSnapshot();
const snapshot=()=>JSON.parse(sql("BEGIN READ ONLY; SELECT jsonb_build_object('suppliers',(select count(*) from public.buyer_rfq_suppliers),'messages',(select count(*) from public.buyer_rfq_dispatch_messages),'events',(select count(*) from public.buyer_rfq_events)); ROLLBACK;"));
const ledger=snapshot();
const guard="DO $guard$ BEGIN IF (SELECT count(*) FROM auth.users)<>5 OR (SELECT count(*) FROM public.organizations WHERE slug LIKE 'dt23-%')<>4 OR (SELECT count(*) FROM public.network_companies WHERE publication_status='published' AND archived_at IS NULL)<>2 OR NOT EXISTS(SELECT 1 FROM public.network_companies WHERE id="+id(IT.id)+" AND website_domain="+q(IT.domain)+") OR NOT EXISTS(SELECT 1 FROM public.network_companies WHERE id="+id(RO.id)+" AND website_domain="+q(RO.domain)+") OR EXISTS(SELECT 1 FROM cron.job WHERE active) THEN RAISE EXCEPTION 'Not exact disposable fixture'; END IF; END $guard$;";
const ddl=readFileSync(new URL("../../../supabase/tests/super_ai1_e1b2_scoped_eligibility_candidate.sql",import.meta.url),"utf8");
// A disposable-only public invoker entry point permits testing with genuine
// GoTrue sessions; the private production candidate itself has no client grant.
const bridge=String.raw`
create function private.super_ai1_e1b2_qa_impl(p_rfq_id uuid,p_company_id uuid,p_contact_id uuid,p_email text)
returns boolean language sql stable security definer set search_path=''
as $$ select private.super_ai1_e1b2_producer_eligible(p_rfq_id,p_company_id,p_contact_id,p_email); $$;
revoke all on function private.super_ai1_e1b2_qa_impl(uuid,uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function private.super_ai1_e1b2_qa_impl(uuid,uuid,uuid,text) to authenticated;
create function public.super_ai1_e1b2_qa_eligible(p_rfq_id uuid,p_company_id uuid,p_contact_id uuid default null,p_email text default null)
returns boolean language sql stable security invoker set search_path=''
as $$ select private.super_ai1_e1b2_qa_impl(p_rfq_id,p_company_id,p_contact_id,p_email); $$;
revoke all on function public.super_ai1_e1b2_qa_eligible(uuid,uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.super_ai1_e1b2_qa_eligible(uuid,uuid,uuid,text) to authenticated;
notify pgrst,'reload schema';
`;
const add=(company,contact,email)=>"INSERT INTO public.network_contacts(id,company_id,contact_type,display_name,email,publication_status,verification_status,privacy_classification,privacy_legal_basis,lia_status,art14_status,privacy_reviewed_at,privacy_reviewed_by,privacy_review_expires_at) VALUES ("+
[id(contact),id(company.id),"'sales'","'Synthetic QA office'",q(email),"'published'","'verified'","'company_channel'","'not_applicable_company_data'","'not_required'","'not_required'","now()",id(people.buyer.userId),"now()+interval '1 hour'"].join(",")+");";
const sessions={};
let stage="install candidate in disposable DB";
try {
  sql("BEGIN;\n"+guard+"\n"+ddl+"\n"+bridge+"\n"+add(IT,itId,itMail)+"\n"+add(RO,roId,roMail)+"\nCOMMIT;");
  stage="verify function ACL";
  const acl=sql("BEGIN READ ONLY; SELECT jsonb_build_array(has_function_privilege('authenticated','private.super_ai1_e1b2_producer_eligible(uuid,uuid,uuid,text)','EXECUTE'),has_function_privilege('anon','public.super_ai1_e1b2_qa_eligible(uuid,uuid,uuid,text)','EXECUTE'),has_function_privilege('authenticated','public.super_ai1_e1b2_qa_eligible(uuid,uuid,uuid,text)','EXECUTE')); ROLLBACK;");
  assert.deepEqual(JSON.parse(acl),[false,false,true]);
  stage="real sessions";
  for(const [k,p] of Object.entries(people))sessions[k]=await login(p);
  await access(sessions.buyer,people.buyer,true,false);
  await access(sessions.trader,people.trader,true,true);
  async function check(actor,rfq,company,expected,contact=null,email=null){
    const args={p_rfq_id:rfq,p_company_id:company,p_contact_id:contact,p_email:email};
    const r=await sessions[actor].rpc("super_ai1_e1b2_qa_eligible",args);
    assert.ok(!r.error,"QA eligibility RPC failed: "+(r.error?.code??"unknown"));
    assert.equal(r.data,expected,"Eligibility mismatch: "+stage);
  }
  // Wait only for the local schema cache, not for external credentials.
  stage="local schema reload";
  for(let i=0;i<20;i++){
    const r=await sessions.buyer.rpc("super_ai1_e1b2_qa_eligible",{p_rfq_id:rfqs.buyer,p_company_id:IT.id});
    if(!r.error)break;
    assert.equal(r.error.code,"PGRST202");
    if(i===19)throw Error("Local schema cache did not refresh");
    await new Promise(r=>setTimeout(r,500));
  }
  stage="IT/EU scope and exact identity";
  await check("buyer",rfqs.buyer,IT.id,true,itId,itMail);
  await check("buyer",rfqs.buyer,RO.id,false);
  await check("trader",rfqs.trader,IT.id,true);
  await check("trader",rfqs.trader,RO.id,true,roId,roMail);
  await check("trader",rfqs.trader,IT.id,false,roId,roMail);
  await check("trader",rfqs.trader,IT.id,false,itId,"unreviewed@example.test");
  await check("trader",rfqs.trader,IT.id,false,itId,null);
  await check("trader",rfqs.trader,"00000000-0000-4000-8000-000000096399",false);
  stage="Free expired foreign tenant viewer";
  await check("producer",rfqs.producer,IT.id,false);
  await check("processor",rfqs.processor,IT.id,false);
  await check("buyer",rfqs.trader,IT.id,false);
  await check("buyerViewer",rfqs.buyer,IT.id,false);
  stage="unchanged private and legacy boundary";
  const picker=await sessions.trader.rpc("distinta2_supplier_picker",{p_rfq_id:rfqs.trader});
  assert.ok(!picker.error);assert.equal(picker.data.network_enabled,false);
  assert.ok(picker.data.candidates.every(x=>!x.supplier_network_company_id));
  stage="wrong company role";
  sql("BEGIN; UPDATE public.network_company_role_assignments SET role_id=(SELECT id FROM public.network_company_roles WHERE canonical_key='trader_distributor' AND status='active') WHERE company_id="+id(RO.id)+"; COMMIT;");
  await check("trader",rfqs.trader,RO.id,false);
  sql("BEGIN; UPDATE public.network_company_role_assignments SET role_id=(SELECT id FROM public.network_company_roles WHERE canonical_key='producer' AND status='active') WHERE company_id="+id(RO.id)+"; COMMIT;");
  await check("trader",rfqs.trader,RO.id,true);
  stage="contact changed since review";
  const changed="updated@"+RO.domain;
  sql("UPDATE public.network_contacts SET email="+q(changed)+" WHERE id="+id(roId)+" AND company_id="+id(RO.id)+";");
  await check("trader",rfqs.trader,RO.id,false,roId,roMail);
  await check("trader",rfqs.trader,RO.id,true,roId,changed);
  stage="publication guard rejects an already expired review";
  const roWhere=" WHERE id="+id(roId)+" AND company_id="+id(RO.id)+";";
  assert.throws(()=>sql("UPDATE public.network_contacts SET privacy_review_expires_at=now()-interval '1 second'"+roWhere),/SQLSTATE=42501/);
  stage="contact expires naturally";
  // A published reviewed channel may naturally expire without an UPDATE.
  // Never disable the publication guard to manufacture an impossible state.
  sql("UPDATE public.network_contacts SET privacy_review_expires_at=now()+interval '4 seconds'"+roWhere);
  let expired=false;
  for(let i=0;i<20;i++){
    expired=JSON.parse(sql("BEGIN READ ONLY; SELECT to_jsonb(privacy_review_expires_at<=clock_timestamp() AND publication_status='published') FROM public.network_contacts"+roWhere+" ROLLBACK;"));
    if(expired)break;
    await new Promise(r=>setTimeout(r,350));
  }
  assert.equal(expired,true,"Published fixture did not naturally expire");
  await check("trader",rfqs.trader,RO.id,false);
  stage="same-session revocation";
  revokeItaly();
  await check("buyer",rfqs.buyer,IT.id,false,itId,itMail);
  await check("trader",rfqs.trader,IT.id,true,itId,itMail);
  stage="recipient opt-out";
  sql("INSERT INTO public.buyer_rfq_email_suppressions(email_normalized,reason,provider) VALUES ("+q(itMail)+",'opt_out','recipient');");
  await check("trader",rfqs.trader,IT.id,false,itId,itMail);
  stage="no commercial side effects";
  assert.deepEqual(businessSnapshot(),before);assert.deepEqual(snapshot(),ledger);
  console.log("SUPER_AI1_E1B2_ELIGIBILITY_CORE_PASS: real IT/EU scope, exact contact, Free/expired/viewer/foreign tenant, wrong role, stale contact, expired review, same-session revocation, opt-out, zero commercial mutations");
} catch(e) {
  console.log("SUPER_AI1_E1B2_FAILURE_STAGE: "+stage);
  throw e;
} finally {
  for(const c of Object.values(sessions))await c.auth.signOut({scope:"local"});
}
