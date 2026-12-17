/** A.6.8.B.1.B — real local GoTrue + PostgREST + installed TCI DDL.
 * Synthetic identities, company and mailbox only; no provider/send/hosted DB.
 * Reuses the existing five-persona entitlement fixture, then seeds a sixth
 * disposable Platform Owner for the root-only LR4 action, separate from all buyers.
 */
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { origin, sql, login, people, IT, access, uuid } from "./super-ai1-entitlement-evidence-local.mjs";

assert.equal(process.env.SUPER_AI1_TCI_EXISTING_LOCAL_REHEARSAL,"1");
assert.equal(process.env.CI,"true");
assert.equal(origin,"http://127.0.0.1:54321");
assert.equal(process.env.RESEND_API_KEY??"","");
const q=v=>"'"+String(v).replaceAll("'","''")+"'";
const id=v=>{assert.match(v,uuid);return q(v)+"::uuid";};
const db=s=>JSON.parse(sql("BEGIN READ ONLY;\n"+s+"\nROLLBACK;"));
const company=IT.id, domain=IT.domain, email="sales@"+domain;
const source="https://"+domain+"/contact/";
const rfq=people.buyer.rfq;
assert.equal(rfq,"00000000-0000-0000-0000-000000023321");
assert.match(domain,/^[a-z0-9.-]+\.example\.test$/);
const contact="00000000-0000-4000-8000-0000000963d1";
const historical="00000000-0000-4000-8000-0000000963d2";
const reviewerEmail="dt23-tci-existing-reviewer@example.test";
const guard=(users,reviewerId=null,bootstrap=false)=>"DO $g$ BEGIN IF (SELECT count(*) FROM auth.users)<>"+users+
 " OR (SELECT count(*) FROM public.organizations WHERE slug LIKE 'dt23-%')<>4"+
 " OR EXISTS(SELECT 1 FROM cron.job WHERE active)"+
 " OR NOT EXISTS(SELECT 1 FROM public.network_companies WHERE id="+id(company)+" AND website_domain="+q(domain)+")"+
 (reviewerId?" OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id="+id(reviewerId)+" AND email="+q(reviewerEmail)+")"+
   " OR EXISTS(SELECT 1 FROM public.organization_memberships WHERE user_id="+id(reviewerId)+")"+
   " OR EXISTS(SELECT 1 FROM public.platform_staff WHERE user_id="+id(reviewerId)+")"+
   (bootstrap?" OR EXISTS(SELECT 1 FROM public.platform_user_roles WHERE role='platform_superadmin' AND status='active')":
     " OR (SELECT count(*) FROM public.platform_user_roles WHERE role='platform_superadmin' AND status='active')<>1"+
     " OR NOT EXISTS(SELECT 1 FROM public.platform_user_roles WHERE user_id="+id(reviewerId)+" AND role='platform_superadmin' AND status='active')"):"")+
 " THEN RAISE EXCEPTION 'Not disposable TCI existing-contact fixture'; END IF; END $g$;";
const counts=()=>db("SELECT jsonb_build_object('suppliers',(SELECT count(*) FROM public.buyer_rfq_suppliers),'dispatches',(SELECT count(*) FROM public.buyer_rfq_dispatches),'messages',(SELECT count(*) FROM public.buyer_rfq_dispatch_messages),'confirmations',(SELECT count(*) FROM private.super_ai1_e1b2_confirmations),'events',(SELECT count(*) FROM private.super_ai1_e1b2_verified_events),'intents',(SELECT count(*) FROM rfqh_assisted_private.transport_intents),'admissions',(SELECT count(*) FROM private.super_ai1_c1_admissions));");
const facts=()=>db("SELECT jsonb_build_object('contact',to_jsonb(c)-'display_name','new_path',private.super_ai1_tci_existing_reviewed_company_contact(c.company_id,c.id,c.email),'system_path',private.super_ai1_tci_auto_company_contact(c.company_id,c.id,c.email),'current_path',private.super_ai1_tci_company_contact_current(c.company_id,c.id,c.email),'canonical',EXISTS(SELECT 1 FROM private.rfqh2_best_network_contact(c.company_id) b WHERE b.network_contact_id=c.id AND b.email=c.email),'assertion',v.source_assertion_id,'reviews',(SELECT count(*) FROM public.network_data_governance_events g WHERE g.subject_type='network_contact' AND g.subject_id=c.id AND g.action='contact_privacy_reviewed')) FROM public.network_contacts c LEFT JOIN private.netcontact1_verified_company_mailboxes v ON v.company_id=c.company_id AND v.email=c.email WHERE c.id="+id(contact)+";");
const key=process.env.DEMOTEST23_LOCAL_SERVICE_ROLE_KEY;
assert.ok(typeof key==="string"&&key.length>20);
const localFetch=(input,init)=>{const u=new URL(typeof input==="string"?input:input instanceof URL?input.href:input.url);assert.equal(u.origin,origin);return fetch(input,{...init,redirect:"error",signal:AbortSignal.timeout(15000)});};
const admin=createClient(origin,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:localFetch}});
const password=randomBytes(24).toString("base64url")+"Aa1!";
assert.equal(db("SELECT to_jsonb((SELECT count(*) FROM auth.users)=5 AND NOT EXISTS(SELECT 1 FROM public.network_contacts WHERE company_id="+id(company)+") AND NOT EXISTS(SELECT 1 FROM public.platform_user_roles WHERE role='platform_superadmin' AND status='active') AND EXISTS(SELECT 1 FROM public.platform_permissions WHERE permission_key='network.privacy_governance_review' AND is_root_only) AND NOT EXISTS(SELECT 1 FROM public.platform_role_permissions WHERE permission_key='network.privacy_governance_review'));"),true);
const {data:created,error:createError}=await admin.auth.admin.createUser({email:reviewerEmail,password,email_confirm:true});
assert.ok(!createError&&uuid.test(created?.user?.id??""),"Local reviewer fixture creation failed");
const reviewerId=created.user.id;
// LR4 is deliberately root-only (SA2 rejects staff assignment with 42501).
// Bootstrap exactly one synthetic owner in the fresh loopback database; the
// actual review uses this actor's genuine GoTrue session, not the SQL role.
// No buyer becomes an owner; no production grants or ACL changes.
const tx=(s,bootstrap=false)=>sql("BEGIN;\n"+guard(6,reviewerId,bootstrap)+"\n"+s+"\nCOMMIT;");
tx("INSERT INTO public.platform_user_roles(user_id,role,status,reason) VALUES ("+id(reviewerId)+",'platform_superadmin','active','Disposable LR4 owner acceptance');\n"+
 "INSERT INTO public.network_data_assertions(id,entity_type,entity_id,field_path,asserted_value,source_type,source_reference,ownership_type,review_state) VALUES ("+id(historical)+",'company',"+id(company)+",'tci_fixture_legacy_contact',jsonb_build_object('synthetic',true,'email',"+q(email)+"),'public_web',"+q(source)+",'platform_curated','accepted');\n"+
 "INSERT INTO public.network_contacts(id,company_id,contact_type,email,publication_status,source_reference,source_assertion_id,source_obtained_at) VALUES ("+id(contact)+","+id(company)+",'sales',"+q(email)+",'pending_review',"+q(source)+","+id(historical)+",now());",true);
assert.equal(db("SELECT to_jsonb(count(*)) FROM public.platform_user_roles WHERE role='platform_superadmin' AND status='active' AND user_id="+id(reviewerId)+";"),1);
assert.equal(db("SELECT to_jsonb(count(*)) FROM public.platform_role_permissions WHERE permission_key='network.privacy_governance_review';"),0);
const clients=[];
async function session(p){const c=await login(p);clients.push(c);return c;}
async function rpc(c,name,args){const r=await c.rpc(name,args);assert.ok(!r.error,name+" SQLSTATE="+(r.error?.code??"unknown"));return r.data;}
async function deny(c,name,args){const r=await c.rpc(name,args);assert.ok(r.error&&r.data===null,name+" unexpectedly admitted");assert.equal(r.error.code,"42501");}
const reviewArgs=note=>({p_contact_id:contact,p_classification:"company_channel",p_note:note,p_publish_company_channel:true});
const addArgs=(patch={})=>({p_rfq_id:rfq,p_identity_source:"network_contact",p_supplier_network_company_id:company,p_supplier_network_contact_id:contact,p_supplier_email:email,...patch});
const hasCompany=x=>x.candidates.some(r=>r.supplier_network_company_id===company);
const pickerArgs={p_rfq_id:rfq};
const searchArgs={p_rfq_id:rfq,p_query:IT.name,p_limit:30};
// The private verifier writes in a local transaction, not in db() READ ONLY.
const register=()=>{
 const result=sql("BEGIN;\n"+guard(6,reviewerId)+"\nSELECT private.netcontact1_verify_company_mailbox("+id(company)+","+q(email)+","+q(source)+");\nCOMMIT;");
 const r=JSON.parse(result);assert.equal(r.status,"verified");assert.equal(r.evidence_scope,"first_party_exact");assert.match(r.assertion_id,uuid);return r.assertion_id;
};
const revoke=()=>{
 const result=sql("BEGIN;\n"+guard(6,reviewerId)+"\nSELECT private.netcontact1_revoke_company_mailbox("+id(company)+","+q(email)+",'Disposable revocation');\nCOMMIT;");
 assert.equal(JSON.parse(result).status,"revoked");
};
const noteFor=v=>"TCI.E2.EXISTING source_assertion="+v;
try{
 const reviewer=await session({email:reviewerEmail,password,userId:reviewerId});
 const buyer=await session(people.buyer), other=await session(people.trader);
 const viewer=await session(people.buyerViewer), free=await session(people.processor), expired=await session(people.producer);
 await access(buyer,people.buyer,true,false);
 assert.equal(await rpc(reviewer,"is_platform_superadmin",{}),true);
 assert.equal(await rpc(reviewer,"has_platform_permission",{p_permission_key:"network.privacy_governance_review"}),true);
 for(const c of [buyer,other,viewer,free,expired]){
  assert.equal(await rpc(c,"is_platform_superadmin",{}),false);
  assert.equal(await rpc(c,"has_platform_permission",{p_permission_key:"network.privacy_governance_review"}),false);
  await deny(c,"lr4_review_contact_privacy",reviewArgs("Unauthorized review"));
 }
 const before=counts();
 for(const k of ["dispatches","messages","confirmations","events","intents","admissions"])assert.equal(before[k],0,k+" must be empty");
 const originalReview=await rpc(reviewer,"lr4_review_contact_privacy",reviewArgs("Synthetic legacy company channel"));
 assert.equal(originalReview.publication_status,"published");
 assert.equal(facts().contact.privacy_reviewed_by,reviewerId);
 assert.equal(facts().contact.verification_status,"unverified");
 assert.equal(facts().current_path,false);
 const first=register();
 assert.equal(facts().current_path,false,"Registry alone cannot authorize");
 const blocked=async()=>{
  assert.equal(hasCompany(await rpc(buyer,"distinta2_supplier_picker",pickerArgs)),false);
  assert.equal(hasCompany(await rpc(buyer,"rfqh2_supplier_candidates",searchArgs)),false);
  await deny(buyer,"rfqh2_add_supplier",addArgs());
 };
 await blocked();
 await rpc(reviewer,"lr4_review_contact_privacy",reviewArgs("Incorrect assertion receipt"));
 assert.equal(facts().current_path,false);
 await blocked();
 await rpc(reviewer,"lr4_review_contact_privacy",reviewArgs(noteFor(first)));
 let f=facts();
 assert.equal(f.new_path,true);assert.equal(f.system_path,false);assert.equal(f.current_path,true);assert.equal(f.canonical,true);
 assert.equal(f.contact.source_assertion_id,historical);assert.equal(f.contact.verification_status,"unverified");
 assert.equal(f.contact.privacy_reviewed_by,reviewerId);
 assert.equal(f.contact.privacy_review_actor_type,"platform");
 assert.equal(f.reviews,3);
 const visible=async()=>{
  for(const [name,args] of [["distinta2_supplier_picker",pickerArgs],["rfqh2_supplier_candidates",searchArgs]]){
   const result=await rpc(buyer,name,args);
   const hits=result.candidates.filter(x=>x.supplier_network_company_id===company);
   assert.equal(hits.length,1,name+" exact company not unique");
   assert.equal(hits[0].supplier_network_contact_id,contact);
   assert.equal(hits[0].email,email);
   assert.equal(hits[0].identity_key,"network_company:"+company);
  }
 };
 await visible();
 for(const c of [other,viewer,free,expired,reviewer]){
  await deny(c,"distinta2_supplier_picker",pickerArgs);
  await deny(c,"rfqh2_supplier_candidates",searchArgs);
  await deny(c,"rfqh2_add_supplier",addArgs());
 }
 await deny(buyer,"rfqh2_add_supplier",addArgs({p_supplier_email:"other@"+domain}));
 await deny(buyer,"rfqh2_add_supplier",addArgs({p_supplier_network_contact_id:historical}));
 const second=register();
 assert.notEqual(second,first);assert.equal(facts().current_path,false);
 await blocked();
 await rpc(reviewer,"lr4_review_contact_privacy",reviewArgs(noteFor(second)));
 assert.equal(facts().current_path,true);
 tx("INSERT INTO public.buyer_rfq_email_suppressions(email_normalized,reason) VALUES ("+q(email)+",'hard_bounce');");
 assert.equal(facts().current_path,false);await blocked();
 tx("DELETE FROM public.buyer_rfq_email_suppressions WHERE email_normalized="+q(email)+";");
 assert.equal(facts().current_path,true);
 revoke();assert.equal(facts().current_path,false);
 assert.equal(facts().contact.publication_status,"published"); // historical source is not an auto-staged mailbox
 await blocked();
 const third=register();assert.notEqual(third,second);assert.equal(facts().current_path,false);
 await rpc(reviewer,"lr4_review_contact_privacy",reviewArgs(noteFor(third)));
 await visible();
 const selected=await rpc(buyer,"rfqh2_add_supplier",addArgs());assert.match(selected,uuid);
 const selectedRow=db("SELECT to_jsonb(s) FROM public.buyer_rfq_suppliers s WHERE id="+id(selected)+" AND rfq_id="+id(rfq)+";");
 assert.equal(selectedRow.supplier_network_company_id,company);assert.equal(selectedRow.supplier_network_contact_id,contact);
 assert.equal(selectedRow.supplier_email_normalized,email);assert.equal(selectedRow.owner_user_id,people.buyer.userId);
 assert.equal(counts().suppliers,before.suppliers+1);
 // Verify the exact selected contact in the protected, display-only E2.C
 // reader. The admission is for this disposable fixture and only this owner.
 const secret=randomBytes(32).toString("hex");
 const fingerprint=createHash("sha256").update(secret).digest("hex");
 const previewArgs={p_rfq:rfq,p_expected_supplier_ids:[selected],p_secret:secret};
 await deny(buyer,"super_ai1_tci_commercial_preview",previewArgs);
 tx("INSERT INTO private.super_ai1_c1_admissions(rfq_id,organization_id,actor_id,secret_sha256,expires_at) VALUES ("+
   [id(rfq),id(people.buyer.org),id(people.buyer.userId),q(fingerprint),"clock_timestamp()+interval '10 minutes'"].join(",")+");");
 const previewBaseline={...before,suppliers:before.suppliers+1,admissions:1};
 assert.deepEqual(counts(),previewBaseline);
 const preview=await rpc(buyer,"super_ai1_tci_commercial_preview",previewArgs);
 assert.equal(preview.contract,"tci-commercial-preview-v1");
 assert.equal(preview.mode,"read_only_preview");
 assert.equal(preview.sendAllowed,false);
 assert.equal(preview.confirmationAllowed,false);
 assert.equal(preview.rfqId,rfq);
 assert.deepEqual(preview.recipients.map(r=>[r.id,r.email]),[[selected,email]]);
 assert.ok(preview.lines.some(line=>line.description==="RHS 200x100x6"));
 for(const field of ["operationId","materialSha256","token","intents"])assert.ok(!Object.hasOwn(preview,field));
 assert.ok(!JSON.stringify(preview).includes("target_eur"));
 for(const c of [other,viewer,free,expired,reviewer])await deny(c,"super_ai1_tci_commercial_preview",previewArgs);
 await deny(buyer,"super_ai1_tci_commercial_preview",{...previewArgs,p_expected_supplier_ids:[historical]});
 await deny(buyer,"super_ai1_tci_commercial_preview",{...previewArgs,p_secret:"0".repeat(64)});
 assert.deepEqual(counts(),previewBaseline,"display-only preview must not change commercial state");
 const replacement=register();
 assert.notEqual(replacement,third);
 await deny(buyer,"super_ai1_tci_commercial_preview",previewArgs);
 await rpc(reviewer,"lr4_review_contact_privacy",reviewArgs(noteFor(replacement)));
 assert.deepEqual((await rpc(buyer,"super_ai1_tci_commercial_preview",previewArgs)).recipients,preview.recipients);
 revoke();
 assert.equal(facts().current_path,false);
 await deny(buyer,"rfqh2_add_supplier",addArgs());
 await deny(buyer,"super_ai1_tci_commercial_preview",previewArgs);
 assert.deepEqual(counts(),previewBaseline,"revocation must not mutate the RFQ or open transport");
 console.log("TCI_EXISTING_AUTH_RFQ_PASS: current LR4 assertion, exact selected contact in read-only preview, actor/tenant/recipient denial, revocation invalidates preview, zero confirmation or transport");
}finally{
 for(const c of clients){const r=await c.auth.signOut({scope:"local"});assert.ok(!r.error,"Disposable sign-out failed");}
}
