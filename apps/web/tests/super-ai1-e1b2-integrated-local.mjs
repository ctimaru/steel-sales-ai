/** Real authenticated eligibility rehearsal in the existing disposable DB.
 * No runtime migration, production credentials, recipient write or send.
 */
import assert from "node:assert/strict";
import {generateIntegratedCandidate} from "./super-ai1-e1b2-integrated-patch.mjs";
import {generateSecurityCandidate} from "./super-ai1-e1b2-delivery-patch.mjs";
import {sql,login,people,IT,RO,access,businessSnapshot,revokeItaly,uuid} from "./super-ai1-entitlement-evidence-local.mjs";

assert.equal(process.env.SUPER_AI1_E1B2_INTEGRATED_TEST,"1");
const q=s=>"'"+String(s).replaceAll("'","''")+"'";
const id=s=>{assert.match(s,uuid);return q(s)+"::uuid";};
const rfqs={buyer:"00000000-0000-0000-0000-000000023321",producer:"00000000-0000-0000-0000-000000023322",trader:"00000000-0000-0000-0000-000000023323",processor:"00000000-0000-0000-0000-000000023324"};
const itId="00000000-0000-4000-8000-000000096341",roId="00000000-0000-4000-8000-000000096342";
const itMail="sales@"+IT.domain,roMail="sales@"+RO.domain;
const before=businessSnapshot();
const snapshot=()=>JSON.parse(sql("BEGIN READ ONLY; SELECT jsonb_build_object('suppliers',(select count(*) from public.buyer_rfq_suppliers),'messages',(select count(*) from public.buyer_rfq_dispatch_messages),'events',(select count(*) from public.buyer_rfq_events)); ROLLBACK;"));
const ledger=snapshot();
const guard="DO $guard$ BEGIN IF (SELECT count(*) FROM auth.users)<>5 OR (SELECT count(*) FROM public.organizations WHERE slug LIKE 'dt23-%')<>4 OR (SELECT count(*) FROM public.network_companies WHERE publication_status='published' AND archived_at IS NULL)<>2 OR NOT EXISTS(SELECT 1 FROM public.network_companies WHERE id="+id(IT.id)+" AND website_domain="+q(IT.domain)+") OR NOT EXISTS(SELECT 1 FROM public.network_companies WHERE id="+id(RO.id)+" AND website_domain="+q(RO.domain)+") OR EXISTS(SELECT 1 FROM cron.job WHERE active) THEN RAISE EXCEPTION 'Not exact disposable fixture'; END IF; END $guard$;";
const security=process.env.SUPER_AI1_E1B2_SECURITY_TEST==="1";
const mode=process.argv[2]??"full";
assert.ok(mode==="full"||security&&["prepare","installed"].includes(mode));
const ddl=security?generateSecurityCandidate():generateIntegratedCandidate();
const add=(company,contact,email)=>"INSERT INTO public.network_contacts(id,company_id,contact_type,display_name,email,publication_status,verification_status,privacy_classification,privacy_legal_basis,lia_status,art14_status,privacy_reviewed_at,privacy_reviewed_by,privacy_review_expires_at) VALUES ("+
[id(contact),id(company.id),"'sales'","'Synthetic QA office'",q(email),"'published'","'verified'","'company_channel'","'not_applicable_company_data'","'not_required'","'not_required'","now()",id(people.buyer.userId),"now()+interval '1 hour'"].join(",")+");";

const sessions={};
let stage="source/ACL gate and local installation";
const rpc=async(c,name,args)=>{
  const r=await c.rpc(name,args);
  assert.ok(!r.error,name+" failed: "+(r.error?.code??"unknown"));
  return r.data;
};
const deny=async(c,name,args,message)=>{
  const r=await c.rpc(name,args);
  assert.equal(r.error?.code,"42501",name+" must deny");
  if(message)assert.equal(r.error.message,message);
};
const refArgs=(rfq,company,contact,email)=>({p_rfq_id:rfq,p_identity_source:"network_contact",
  p_supplier_network_company_id:company,p_supplier_network_contact_id:contact,p_supplier_email:email});
const networkIds=x=>[...new Set(x.candidates.filter(c=>c.supplier_network_company_id).map(c=>c.supplier_network_company_id))].sort();
const verifyReaders=async(actor,expected,legacy=false)=>{
  const c=sessions[actor],id=rfqs[actor];
  const p=await rpc(c,"distinta2_supplier_picker",{p_rfq_id:id});
  const s=await rpc(c,"rfqh2_supplier_candidates",{p_rfq_id:id,p_query:"SUPER-AI1 QA",p_limit:40});
  for(const x of [p,s]){
    assert.equal(x.legacy_full_network,legacy);
    assert.deepEqual(networkIds(x),expected.slice().sort());
    assert.equal(x.network_enabled,legacy||["buyer","trader"].includes(actor));
    for(const row of x.candidates.filter(c=>c.supplier_network_company_id)){
      assert.equal(row.supplier_organization_id,null);
      assert.equal(row.email,row.supplier_network_company_id===IT.id?itMail:roMail);
      assert.equal(row.supplier_network_contact_id,row.supplier_network_company_id===IT.id?itId:roId);
    }
  }
};
const actualRows=async(c,rfq)=>{
  const r=await c.from("buyer_rfq_suppliers").select("*").eq("rfq_id",rfq);
  assert.ok(!r.error,"Authenticated supplier read failed");
  return r.data;
};
try{
  // Saved synthetic candidates let the grouped picker exercise both countries
  // even where the pre-existing demo bill has no recognized product family.
  if(mode!=="installed"){
  const saved=["buyer","trader","processor"].flatMap(k=>[IT,RO].map(p=>
    "("+id(people[k].org)+","+id(people[k].userId)+","+id(p.id)+")")).join(",");
  sql("BEGIN;\n"+guard+"\n"+ddl+"\n"+add(IT,itId,itMail)+"\n"+add(RO,roId,roMail)+
    "\nINSERT INTO public.network_saved_companies(organization_id,user_id,network_company_id) VALUES "+saved+";\nCOMMIT;");
  }else{
    sql("BEGIN READ ONLY; "+guard+" SELECT to_regprocedure('public.rfqh3_delivery_preflight(uuid,text,text,text)') IS NOT NULL; ROLLBACK;");
    assert.equal(sql("BEGIN READ ONLY; SELECT to_regprocedure('public.rfqh3_delivery_preflight(uuid,text,text,text)') IS NOT NULL; ROLLBACK;"),"t");
  }
  if(mode==="prepare"){console.log("SUPER_AI1_E1B2_SECURITY_FIXTURE_READY");process.exit(0);}
  stage="new private ACL and existing RPC ACL";
  assert.deepEqual(JSON.parse(sql("BEGIN READ ONLY; SELECT jsonb_build_array(has_function_privilege('authenticated','private.super_ai1_e1b2_producer_eligible(uuid,uuid,uuid,text)','EXECUTE'),has_function_privilege('authenticated','private.super_ai1_e1b2_owner_scope(uuid)','EXECUTE'),has_function_privilege('anon','public.rfqh2_add_supplier(uuid,text,text,text,uuid,uuid,uuid,uuid,uuid)','EXECUTE'),has_function_privilege('authenticated','public.rfqh2_add_supplier(uuid,text,text,text,uuid,uuid,uuid,uuid,uuid)','EXECUTE')); ROLLBACK;")),[false,false,false,true]);
  stage="five genuine Auth sessions";
  for(const [k,p] of Object.entries(people))sessions[k]=await login(p);
  await access(sessions.buyer,people.buyer,true,false);
  await access(sessions.trader,people.trader,true,true);
  stage="scoped grouped and search readers";
  await verifyReaders("buyer",[IT.id]);
  await verifyReaders("trader",[IT.id,RO.id]);
  await verifyReaders("processor",[]);
  await verifyReaders("producer",[]);
  for(const c of [sessions.buyerViewer,sessions.processor]){
    await deny(c,"distinta2_supplier_picker",{p_rfq_id:rfqs.buyer});
    await deny(c,"rfqh2_supplier_candidates",{p_rfq_id:rfqs.buyer,p_query:"QA",p_limit:40});
  }
  stage="negative direct RPC and mixed identity";
  const itArgs=refArgs(rfqs.buyer,IT.id,itId,itMail);
  const roArgs=refArgs(rfqs.trader,RO.id,roId,roMail);
  for(const [c,args] of [[sessions.buyer,refArgs(rfqs.buyer,RO.id,roId,roMail)],
    [sessions.buyer,{...itArgs,p_supplier_email:"different@example.test"}],
    [sessions.buyer,{...itArgs,p_supplier_network_contact_id:roId}],
    [sessions.buyer,{...itArgs,p_supplier_network_contact_id:null}],
    [sessions.buyer,{...itArgs,p_supplier_organization_id:people.trader.org}],
    [sessions.processor,refArgs(rfqs.processor,IT.id,itId,itMail)],
    [sessions.producer,refArgs(rfqs.producer,IT.id,itId,itMail)],
    [sessions.buyerViewer,itArgs],[sessions.trader,itArgs]]){
    await deny(c,"rfqh2_add_supplier",args);
  }
  stage="wrong role absent from both readers";
  const role=(key)=>"(SELECT id FROM public.network_company_roles WHERE canonical_key="+q(key)+" AND status='active')";
  sql("UPDATE public.network_company_role_assignments SET role_id="+role("trader_distributor")+" WHERE company_id="+id(RO.id)+";");
  await verifyReaders("trader",[IT.id]);
  await deny(sessions.trader,"rfqh2_add_supplier",roArgs);
  sql("UPDATE public.network_company_role_assignments SET role_id="+role("producer")+" WHERE company_id="+id(RO.id)+";");
  stage="direct table bypass rejected";
  const direct=await sessions.buyer.from("buyer_rfq_suppliers").insert({
    rfq_id:rfqs.buyer,owner_user_id:people.buyer.userId,identity_key:"network_company:"+IT.id,
    identity_source:"network_contact",supplier_name:IT.name,supplier_email:itMail,supplier_email_normalized:itMail,
    supplier_network_company_id:IT.id,supplier_network_contact_id:itId,resolution_status:"network_identity",delivery_channel:"email"
  });
  assert.equal(direct.error?.code,"42501");assert.equal(direct.error.message,"Use canonical supplier selection");
  assert.deepEqual(snapshot(),ledger);
  stage="explicit scoped recipient persistence";
  const addedIt=await rpc(sessions.buyer,"rfqh2_add_supplier",{...itArgs,p_supplier_name:"UNTRUSTED NAME"});
  const addedRo=await rpc(sessions.trader,"rfqh2_add_supplier",roArgs);
  for(const [actor,supplierId,company,contact,email] of [["buyer",addedIt,IT,itId,itMail],["trader",addedRo,RO,roId,roMail]]){
    assert.match(supplierId,uuid);
    const rows=await actualRows(sessions[actor],rfqs[actor]);assert.equal(rows.length,1);
    const row=rows[0];assert.equal(row.id,supplierId);assert.equal(row.supplier_name,company.name);
    assert.equal(row.supplier_network_company_id,company.id);assert.equal(row.supplier_network_contact_id,contact);
    assert.equal(row.supplier_email_normalized,email);assert.equal(row.status,"draft");
    assert.equal(row.delivery_channel,"email");assert.equal(row.supplier_organization_id,null);
  }
  await verifyReaders("buyer",[]);
  await verifyReaders("trader",[IT.id]);
  const duplicate=await sessions.buyer.rpc("rfqh2_add_supplier",itArgs);
  assert.ok(duplicate.error?.message.includes("already added"));
  stage="existing free manual path and legacy Network";
  await rpc(sessions.processor,"rfqh2_add_supplier",{p_rfq_id:rfqs.processor,p_identity_source:"manual",p_supplier_name:"QA Private",p_supplier_email:"private@example.test"});
  sql("INSERT INTO public.organization_product_entitlement_events(organization_id,product_key,event_type,source_kind,source_reference,idempotency_key,actor_authority_type,metadata) VALUES ("+id(people.processor.org)+",'network_access','granted','pilot','super-ai1-disposable-qa','super-ai1.qa.legacy.fixture.v1','system','{}'::jsonb);");
  await verifyReaders("processor",[IT.id,RO.id],true);
  await rpc(sessions.processor,"rfqh2_add_supplier",{p_rfq_id:rfqs.processor,p_identity_source:"network_company",p_supplier_network_company_id:IT.id});
  stage="stale recipient revalidation before queue";
  // Empty dispatch list cannot queue anything even if the guard is missing.
  // Require exact eligibility denial, not generic invalid dispatch payload.
  const prelaunch=(actor)=>deny(sessions[actor],"rfqh3_launch_campaign",{p_rfq_id:rfqs[actor],p_due_at:null,p_buyer_message:null,p_dispatches:[]},"Scoped Network recipient is no longer eligible");
  sql("UPDATE public.network_contacts SET email="+q("changed@"+RO.domain)+" WHERE id="+id(roId)+" AND company_id="+id(RO.id)+";");
  await prelaunch("trader");
  sql("UPDATE public.network_contacts SET email="+q(roMail)+" WHERE id="+id(roId)+" AND company_id="+id(RO.id)+";");
  stage="same-session revocation blocks selection and queue";
  revokeItaly();
  await deny(sessions.buyer,"rfqh2_add_supplier",itArgs);
  const revoked=await rpc(sessions.buyer,"rfqh2_supplier_candidates",{p_rfq_id:rfqs.buyer,p_query:"SUPER-AI1 QA"});
  assert.equal(revoked.network_enabled,false);assert.deepEqual(networkIds(revoked),[]);
  await prelaunch("buyer");
  stage="opt-out blocks queue";
  sql("INSERT INTO public.buyer_rfq_email_suppressions(email_normalized,reason,provider) VALUES ("+q(roMail)+",'opt_out','recipient');");
  await prelaunch("trader");
  stage="zero queue or message persistence";
  assert.deepEqual(businessSnapshot(),before);
  const after=snapshot();assert.equal(after.suppliers,ledger.suppliers+4);assert.equal(after.messages,ledger.messages);
  for(const actor of ["buyer","trader","processor"]){
    const c=await sessions[actor].from("buyer_rfq_campaigns").select("status").eq("id",rfqs[actor]).single();
    assert.ok(!c.error);assert.equal(c.data.status,"draft");
  }
  console.log("SUPER_AI1_E1B2_INTEGRATED_PASS: actual grouped/search/add RPC, exact scoped identity, direct insert denial, legacy/private preservation, stale/revoked/opted-out prelaunch denial, zero queue and messages");
}catch(e){
  console.log("SUPER_AI1_E1B2_INTEGRATED_FAILURE_STAGE: "+stage);
  throw e;
}finally{
  for(const c of Object.values(sessions))await c.auth.signOut({scope:"local"});
}
