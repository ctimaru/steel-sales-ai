/** Actual disposable Supabase claim transaction. No provider or send. */
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {sql,login,people,IT,RO,access,uuid,origin,app,revokeItaly} from "./super-ai1-entitlement-evidence-local.mjs";
import {generateDurableCandidate} from "./super-ai1-e1b2-durable-claim-patch.mjs";
assert.equal(process.env.SUPER_AI1_E1B2_DURABLE_TEST,"1");
assert.equal(process.env.RFQ_INVITE_SECRET??"","");
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL,origin);
assert.equal(process.env.DEMOTEST23_WEB_URL,app);
const q=s=>"'"+String(s).replaceAll("'","''")+"'";
const id=s=>{assert.match(s,uuid);return q(s)+"::uuid";};
const hash=s=>createHash("sha256").update(s).digest("hex");
const buyerRfq="00000000-0000-0000-0000-000000023321",euRfq="00000000-0000-0000-0000-000000023323";
const bDispatch="00000000-0000-4000-8000-000000096361",itDispatch="00000000-0000-4000-8000-000000096362",roDispatch="00000000-0000-4000-8000-000000096363";
const itContact="00000000-0000-4000-8000-000000096341",roContact="00000000-0000-4000-8000-000000096342";
const mail="sales@"+IT.domain,roMail="sales@"+RO.domain;
const key=(d,k,n=1)=>"rfqh3-"+d+"-"+k+"-v"+n;
const guard="DO $g$ BEGIN IF (SELECT count(*) FROM auth.users)<>5 OR (SELECT count(*) FROM public.organizations WHERE slug LIKE 'dt23-%')<>4 OR (SELECT count(*) FROM public.network_companies WHERE publication_status='published' AND archived_at IS NULL)<>2 OR EXISTS(SELECT 1 FROM cron.job WHERE active) OR NOT EXISTS(SELECT 1 FROM public.network_companies WHERE id="+id(IT.id)+" AND website_domain="+q(IT.domain)+") OR NOT EXISTS(SELECT 1 FROM public.network_companies WHERE id="+id(RO.id)+" AND website_domain="+q(RO.domain)+") OR to_regprocedure('private.super_ai1_e1b2_owner_scope(uuid)') IS NOT NULL THEN RAISE EXCEPTION 'Not exact fresh disposable fixture'; END IF; END $g$;";
const contact=(p,c,e)=>"INSERT INTO public.network_contacts(id,company_id,contact_type,display_name,email,publication_status,verification_status,privacy_classification,privacy_legal_basis,lia_status,art14_status,privacy_reviewed_at,privacy_reviewed_by,privacy_review_expires_at) VALUES ("+[id(c),id(p.id),"'sales'","'Synthetic claim QA'",q(e),"'published'","'verified'","'company_channel'","'not_applicable_company_data'","'not_required'","'not_required'","now()",id(people.buyer.userId),"now()+interval '1 hour'"].join(",")+");";
const sessions={};
let phase="install local candidate";
async function rpc(c,n,a){const r=await c.rpc(n,a);assert.ok(!r.error,n+" SQLSTATE="+(r.error?.code??"unknown"));return r.data;}
async function deny(c,n,a,code){const r=await c.rpc(n,a);assert.equal(r.error?.code,code,n+" expected denial");}
async function add(c,r,p,contact,e){return rpc(c,"rfqh2_add_supplier",{p_rfq_id:r,p_identity_source:"network_contact",p_supplier_network_company_id:p.id,p_supplier_network_contact_id:contact,p_supplier_email:e});}
async function launch(c,r,ids){
 return rpc(c,"rfqh3_launch_campaign",{p_rfq_id:r,p_due_at:null,p_buyer_message:"Synthetic durable claim QA only",p_dispatches:ids.map(([d,s])=>({dispatch_id:d,supplier_id:s,token_hash:hash(d+"-qa-token"),idempotency_key:key(d,"invite")}))});
}
const args=(d,k,e,seq=1,digest=hash("synthetic QA reviewed bytes"))=>({p_dispatch_id:d,p_recipient_email:e,p_idempotency_key:key(d,k,seq),p_kind:k,p_payload_sha256:digest});
const claim=(c,a)=>rpc(c,"super_ai1_e1b2_claim_qa",a);
const claims=()=>JSON.parse(sql("BEGIN READ ONLY; SELECT coalesce(jsonb_agg(to_jsonb(c) order by dispatch_id),'[]'::jsonb) FROM private.super_ai1_e1b2_delivery_claims c; ROLLBACK;"));
const setState=(d,s)=>sql("BEGIN; UPDATE public.buyer_rfq_dispatches SET status="+q(s)+",attempt_count=1,sent_at=now()-interval '25 hours' WHERE id="+id(d)+"; UPDATE public.buyer_rfq_suppliers SET status="+q(s)+" WHERE id=(SELECT supplier_id FROM public.buyer_rfq_dispatches WHERE id="+id(d)+"); COMMIT;");
try{
 sql("BEGIN;\n"+guard+"\n"+generateDurableCandidate()+"\n"+contact(IT,itContact,mail)+"\n"+contact(RO,roContact,roMail)+"\nCOMMIT;");
 phase="ACL and real Auth";
 const acl=JSON.parse(sql("BEGIN READ ONLY; SELECT jsonb_build_array(has_table_privilege('authenticated','private.super_ai1_e1b2_delivery_claims','SELECT'),has_table_privilege('authenticated','private.super_ai1_e1b2_delivery_claims','INSERT'),has_function_privilege('authenticated','private.super_ai1_e1b2_claim_delivery(uuid,text,text,text,text)','EXECUTE'),has_function_privilege('anon','public.super_ai1_e1b2_claim_qa(uuid,text,text,text,text)','EXECUTE'),has_function_privilege('authenticated','public.super_ai1_e1b2_claim_qa(uuid,text,text,text,text)','EXECUTE')); ROLLBACK;"));
 assert.deepEqual(acl,[false,false,false,false,true]);
 for(const k of ["buyer","trader","buyerViewer","processor"])sessions[k]=await login(people[k]);
 sessions.concurrent=await login(people.buyer);
 await access(sessions.buyer,people.buyer,true,false);await access(sessions.trader,people.trader,true,true);
 phase="canonical synthetic launch queues";
 const bi=await add(sessions.buyer,buyerRfq,IT,itContact,mail);
 const ei=await add(sessions.trader,euRfq,IT,itContact,mail),er=await add(sessions.trader,euRfq,RO,roContact,roMail);
 await launch(sessions.buyer,buyerRfq,[[bDispatch,bi]]);
 await launch(sessions.trader,euRfq,[[itDispatch,ei],[roDispatch,er]]);
 assert.deepEqual(claims(),[]);
 phase="wrong tenant viewer address key and invalid digest";
 const invite=args(bDispatch,"invite",mail);
 for(const actor of ["trader","buyerViewer","processor"])assert.equal(await claim(sessions[actor],invite),false);
 assert.equal(await claim(sessions.buyer,{...invite,p_recipient_email:"other@example.test"}),false);
 assert.equal(await claim(sessions.buyer,{...invite,p_idempotency_key:key(bDispatch,"invite",2)}),false);
 assert.equal(await claim(sessions.buyer,{...invite,p_payload_sha256:"not-a-digest"}),false);
 assert.deepEqual(claims(),[]);
 phase="two concurrent sessions exact same attempt";
 const race=await Promise.all([claim(sessions.buyer,invite),claim(sessions.concurrent,invite)]);
 assert.deepEqual(race.sort(),[false,true]);
 assert.equal(await claim(sessions.buyer,invite),false);
 assert.equal(await claim(sessions.concurrent,{...invite,p_payload_sha256:hash("different bytes")}),false);
 let c=claims();assert.equal(c.length,1);
 assert.equal(c[0].dispatch_id,bDispatch);assert.equal(c[0].owner_user_id,people.buyer.userId);
 assert.equal(c[0].organization_id,people.buyer.org);assert.equal(c[0].supplier_id,bi);
 assert.equal(c[0].recipient_sha256,hash(mail));assert.equal(c[0].payload_sha256,invite.p_payload_sha256);
 assert.equal(c[0].sequence,1);assert.equal(c[0].message_kind,"invite");
 phase="unresolved invite hold blocks retry even after synthetic failure";
 setState(bDispatch,"failed");
 const retry={p_dispatch_id:bDispatch,p_token_hash:hash("qa-retry"),p_idempotency_key:key(bDispatch,"invite",2)};
 await deny(sessions.buyer,"rfqh3_prepare_retry",retry,"55000");
 assert.equal(claims().length,1);
 phase="independent reminder claim from synthetic historical sent fixture";
 setState(itDispatch,"sent");
 const rem={p_dispatch_id:itDispatch,p_idempotency_key:key(itDispatch,"reminder")};
 await rpc(sessions.trader,"rfqh3_prepare_reminder",rem);
 const reminder=args(itDispatch,"reminder",mail);
 assert.equal(await claim(sessions.trader,reminder),true);
 assert.equal(await claim(sessions.trader,reminder),false);
 await deny(sessions.trader,"rfqh3_prepare_reminder",rem,"55000");
 c=claims();assert.equal(c.length,2);
 assert.equal(c.find(x=>x.dispatch_id===itDispatch).message_kind,"reminder");
 phase="unclaimed queued attempt revalidates changed contact and revocation";
 const ro=args(roDispatch,"invite",roMail);
 sql("UPDATE public.network_contacts SET email="+q("changed@"+RO.domain)+" WHERE id="+id(roContact)+" AND company_id="+id(RO.id)+";");
 assert.equal(await claim(sessions.trader,ro),false);
 sql("UPDATE public.network_contacts SET email="+q(roMail)+" WHERE id="+id(roContact)+" AND company_id="+id(RO.id)+";");
 revokeItaly();await access(sessions.buyer,people.buyer,false,false);
 sql("INSERT INTO public.organization_product_entitlement_events(organization_id,product_key,event_type,source_kind,source_reference,idempotency_key,actor_authority_type,metadata) VALUES ("+id(people.trader.org)+",'network_pro_producers_eu','revoked','pilot','super-ai1-disposable-qa','super-ai1.qa.eu.claim.revoke.v1','system','{}'::jsonb);");
 await access(sessions.trader,people.trader,false,false);
 assert.equal(await claim(sessions.trader,ro),false);
 assert.deepEqual(claims(),c);
 phase="active entitlement independent opt-out";
 sql("INSERT INTO public.organization_product_entitlement_events(organization_id,product_key,event_type,source_kind,source_reference,idempotency_key,expires_at,actor_authority_type,metadata) VALUES ("+id(people.trader.org)+",'network_pro_producers_eu','granted','pilot','super-ai1-disposable-qa','super-ai1.qa.eu.claim.reactivate.v1',now()+interval '15 minutes','system','{}'::jsonb);");
 await access(sessions.trader,people.trader,true,true);
 sql("INSERT INTO public.buyer_rfq_email_suppressions(email_normalized,reason,provider) VALUES ("+q(roMail)+",'opt_out','recipient');");
 assert.equal(await claim(sessions.trader,ro),false);assert.deepEqual(claims(),c);
 phase="no provider result, durable readback";
 const sent=JSON.parse(sql("BEGIN READ ONLY; SELECT jsonb_build_array((SELECT count(*) FROM public.buyer_rfq_dispatches WHERE id IN ("+[bDispatch,itDispatch,roDispatch].map(id).join(",")+") AND provider_message_id IS NOT NULL),(SELECT count(*) FROM public.buyer_rfq_dispatch_messages WHERE dispatch_id IN ("+[bDispatch,itDispatch,roDispatch].map(id).join(",")+") AND provider_message_id IS NOT NULL)); ROLLBACK;"));
 assert.deepEqual(sent,[0,0]);assert.equal(claims().length,2);
 console.log("SUPER_AI1_E1B2_DURABLE_CLAIM_PASS: real Auth, concurrent winner 1/2, exact immutable binding, duplicate denial, unresolved retry/reminder holds, stale address/revocation/opt-out, zero provider IDs");
}catch(e){console.log("SUPER_AI1_E1B2_DURABLE_FAILURE_PHASE",phase);throw e;}
finally{for(const c of Object.values(sessions))await c.auth.signOut({scope:"local"});}
