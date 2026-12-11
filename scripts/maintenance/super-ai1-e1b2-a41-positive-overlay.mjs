/** A4.1: extend the exact A4 disposable rehearsal with a positive trusted
 * review, claim and signed synthetic receipt test on a fresh RFQ.
 * Never deploy the generated checkout or install its QA bridge hosted.
 * All A4 negative tests run first, and irreversible pins remain untouched.
 */
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync,writeFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
import path from "node:path";
const root=path.resolve(process.argv[2]??"");
assert.equal(path.basename(root),"candidate");
assert.equal(execFileSync("git",["rev-parse","HEAD"],{cwd:root,encoding:"utf8"}).trim(),"d1fffe3c4df8a6f46f63dc2673fe41c07d8d715f");
const blob=b=>createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");
function once(s,a,b){assert.equal(s.split(a).length,2,"Nonunique exact anchor: "+a.slice(0,100));return s.replace(a,()=>b);}
function edit(file,expected,fn){
 const p=path.join(root,file),bytes=readFileSync(p);
 assert.equal(blob(bytes),expected,"Source drift: "+file);
 const old=bytes.toString("utf8"),next=fn(old);
 assert.notEqual(next,old);writeFileSync(p,next);
}
// The A4 installation contains the typed admission RPCs already. Retain the
// existing local-only receipt/claim bridge, not its obsolete generic review
// entry points. No grant, function body or migration of the installed core changes.
edit("supabase/tests/super_ai1_e1b2_bound_review_qa_bridge.sql","726cc39669891ff70c36e11a90090267c26e86fc",s=>{
 s=once(s,"drop function public.super_ai1_e1b2_claim_qa(uuid,text,text,text,text);\ndrop function private.super_ai1_e1b2_claim_qa_impl(uuid,text,text,text,text);\n","");
 for(const action of ["project","prepare","confirm"]){
   const line=s.split("\n").find(l=>l.trimStart().startsWith("when '"+action+"' then "));
   assert.ok(line);s=once(s,line+"\n","");
 }
 return once(s,"  case p_action\n",[
  "  -- Existing C1 authority check, disposable bridge only.",
  "  if p_action in ('reserve','post') then",
  "    perform private.super_ai1_c1_require_admission((select rfq_id from private.super_ai1_e1b2_confirmations",
  "      where operation_id=(p_args->>'operation')::uuid and actor_id=auth.uid()),p_secret,true);",
  "  end if;",
  "  case p_action",""
 ].join("\n"));
});
edit("apps/web/lib/rfqh3-local-review.server.ts","b6576c13aefc00032468d54e556543e136845ec9",s=>once(s,[
 '  const {data,error}=await supabase.rpc("super_ai1_e1b2_review_qa",{',
 '    p_secret:process.env.SUPER_AI1_E1B2_REVIEW_QA_SECRET!,p_action:action,p_args:args',
 '  });'
].join("\n"),[
 '  const p_secret=process.env.SUPER_AI1_E1B2_REVIEW_QA_SECRET!;',
 '  const typed=action==="project"?{name:"super_ai1_c1_project",params:{p_secret,p_rfq:args.rfq}}:',
 '    action==="prepare"?{name:"super_ai1_c1_prepare",params:{p_secret,p_rfq:args.rfq,p_material:args.material,p_due:args.due??null,p_message:args.message??null,p_plan:args.plan,p_intents:args.intents}}:',
 '    action==="confirm"?{name:"super_ai1_c1_confirm",params:{p_secret,p_operation:args.operation,p_revision:args.revision}}:null;',
 '  if(!typed)throw Error("RFQ_REVIEW_ACTION");',
 '  const {data,error}=await supabase.rpc(typed.name,typed.params);'
].join("\n")));
const rel="apps/web/tests/super-ai1-e1b2-bound-review-local.mjs";
const bytes=readFileSync(path.join(root,rel));
assert.equal(blob(bytes),"406c52fd3fb85cb81cbb00fe28222406770b3170");
let s=bytes.toString("utf8");
s=once(s,'import {generateBoundReviewCandidate} from "./super-ai1-e1b2-bound-review-patch.mjs";\n',"");
s=once(s,'const rfq="00000000-0000-0000-0000-000000023321",line="00000000-0000-0000-0000-000000023331";',
 'const oldRfq="00000000-0000-0000-0000-000000023321",rfq="00000000-0000-4000-8000-000000096351",line="00000000-0000-0000-0000-000000023331";');
s=once(s,'const contact="00000000-0000-4000-8000-000000096341",mail="sales@"+IT.domain;',
 'let contact;const mail="sales@"+IT.domain;');
s=once(s,'const raw=(c,a,args,key=secret)=>c.rpc("super_ai1_e1b2_review_qa",{p_secret:key,p_action:a,p_args:args});',[
 'const oldRaw=(c,a,args,key=secret)=>c.rpc("super_ai1_e1b2_review_qa",{p_secret:key,p_action:a,p_args:args});',
 'const raw=(c,a,args,key=secret)=>{',
 ' if(a==="project")return c.rpc("super_ai1_c1_project",{p_secret:key,p_rfq:args.rfq});',
 ' if(a==="prepare")return c.rpc("super_ai1_c1_prepare",{p_secret:key,p_rfq:args.rfq,p_material:args.material,p_due:args.due??null,p_message:args.message??null,p_plan:args.plan,p_intents:args.intents});',
 ' if(a==="confirm")return c.rpc("super_ai1_c1_confirm",{p_secret:key,p_operation:args.operation,p_revision:args.revision});',
 ' return oldRaw(c,a,args,key);',
 '};',
 'const oldPin=()=>db("SELECT to_jsonb(a) FROM private.super_ai1_c1_admissions a WHERE rfq_id="+id(oldRfq)+";");',
 'const core=()=>db("SELECT jsonb_object_agg(p.oid::text,jsonb_build_array(md5(pg_get_functiondef(p.oid)),p.proacl::text,pg_get_userbyid(p.proowner))) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname=\'private\' AND left(p.proname,15)=\'super_ai1_e1b2_\' AND p.proname<>\'super_ai1_e1b2_review_qa_impl\';");',
 "const qaCatalog=()=>db(\"SELECT coalesce(jsonb_agg(jsonb_build_array(n.nspname,p.proname,oidvectortypes(p.proargtypes),p.prosecdef,pg_get_userbyid(p.proowner),has_function_privilege('authenticated',p.oid,'execute'),has_function_privilege('anon',p.oid,'execute'),has_function_privilege('service_role',p.oid,'execute')) ORDER BY n.nspname,p.proname),'[]'::jsonb) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE p.proname IN ('super_ai1_e1b2_review_qa_impl','super_ai1_e1b2_review_qa','super_ai1_e1b2_receipt_qa_impl','super_ai1_e1b2_receipt_qa');\");",
 "const qaExpected=[[\"private\",\"super_ai1_e1b2_review_qa_impl\",\"text, text, jsonb\",true,\"postgres\",true,false,false],[\"public\",\"super_ai1_e1b2_receipt_qa\",\"text, jsonb\",false,\"postgres\",false,true,false],[\"public\",\"super_ai1_e1b2_review_qa\",\"text, text, jsonb\",false,\"postgres\",true,false,false],[\"rfqh_secure\",\"super_ai1_e1b2_receipt_qa_impl\",\"text, jsonb\",true,\"postgres\",false,true,false]];",
 "const qaFingerprint=()=>db(\"SELECT coalesce(jsonb_object_agg(n.nspname||'.'||p.proname,jsonb_build_array(p.oid::text,md5(pg_get_functiondef(p.oid)),p.proacl::text)),'{}'::jsonb) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE p.proname IN ('super_ai1_e1b2_review_qa_impl','super_ai1_e1b2_review_qa','super_ai1_e1b2_receipt_qa_impl','super_ai1_e1b2_receipt_qa');\");",
 'const history=()=>db("SELECT jsonb_object_agg(version,name) FROM supabase_migrations.schema_migrations;");'
].join("\n"));
s=once(s,' sql("BEGIN;\\n"+guard+"\\n"+generateBoundReviewCandidate()+"\\n"+bridge+"\\n"+',[
 ' const prior=oldPin(),beforeCore=core(),beforeHistory=history();',
 ' assert.ok(prior.revoked_at,"A4 revoked fixture must stay revoked");',
 ' assert.equal(Object.keys(beforeCore).length,25);',
 ' assert.deepEqual(qaCatalog(),[]);',
 " const canonical=db(\"SELECT jsonb_build_object('id',b.network_contact_id,'email',b.email,'label',c.display_name,'verified',c.verification_status='verified','suppressed',exists(select 1 from public.buyer_rfq_email_suppressions x where x.email_normalized=b.email)) FROM private.rfqh2_best_network_contact(\"+id(IT.id)+\") b JOIN public.network_contacts c ON c.id=b.network_contact_id;\");",
 " assert.ok(canonical,\"A4 existing canonical synthetic contact required\");",
 " assert.equal(canonical.label,\"Synthetic C2A2 contact\");",
 " assert.equal(canonical.email,mail);assert.equal(canonical.verified,true);assert.equal(canonical.suppressed,false);",
 " assert.match(canonical.id,uuid);contact=canonical.id;",
 " console.log(\"E1B2_A42_CANONICAL_RECIPIENT_PASS: prior verified synthetic contact reused; no competing contact inserted\");",
 ' assert.equal(eventCount(),0);',
 ' assert.equal(db("SELECT to_jsonb(count(*)) FROM private.super_ai1_e1b2_confirmations;"),0);',
 ' assert.equal(db("SELECT to_jsonb(count(*)) FROM pg_trigger WHERE tgname=\'super_ai1_c2_order_row_guard\' AND NOT tgisinternal AND tgenabled=\'O\';"),8);',
 ' assert.equal(db("SELECT to_jsonb(to_regprocedure(\'public.super_ai1_e1b2_claim_qa(uuid,text,text,text,text)\') IS NULL AND to_regprocedure(\'private.super_ai1_e1b2_claim_qa_impl(uuid,text,text,text,text)\') IS NULL);"),true);',
 ' sql("BEGIN;\\n"+guard+"\\n"+bridge+"\\n"+',
 ' "INSERT INTO public.buyer_rfq_campaigns(id,owner_user_id,organization_id,source_distinta_id,title,status,due_at) SELECT "+id(rfq)+",owner_user_id,organization_id,source_distinta_id,\'Synthetic A4.1 trusted RFQ\',\'draft\',now()+interval \'14 days\' FROM public.buyer_rfq_campaigns WHERE id="+id(oldRfq)+";\\n"+'
].join("\n"));
// Reuse the A4 canonical fixture rather than creating a second ranked contact.
s=once(s," \"INSERT INTO public.network_contacts(id,company_id,contact_type,display_name,email,publication_status,verification_status,privacy_classification,privacy_legal_basis,lia_status,art14_status,privacy_reviewed_at,privacy_reviewed_by,privacy_review_expires_at) VALUES (\"+\n [id(contact),id(IT.id),\"'sales'\",\"'Synthetic reviewed office'\",q(mail),\"'published'\",\"'verified'\",\"'company_channel'\",\"'not_applicable_company_data'\",\"'not_required'\",\"'not_required'\",\"now()\",id(people.buyer.userId),\"now()+interval '1 hour'\"].join(\",\")+\"); COMMIT;\");"," \"COMMIT;\");");
s=once(s,'   const projection=await call(b,"project",{rfq});',[
 '   assert.equal((await raw(b,"project",{rfq})).error?.code,"42501","Unadmitted fresh RFQ");',
 '   sql("BEGIN;\\n"+guard+"\\nINSERT INTO private.super_ai1_c1_admissions(rfq_id,organization_id,actor_id,secret_sha256,expires_at) VALUES ("+[id(rfq),id(people.buyer.org),id(people.buyer.userId),q(sha(secret)),"clock_timestamp()+interval \'20 minutes\'"].join(",")+");\\nCOMMIT;");',
 '   assert.equal((await raw(b,"project",{rfq:oldRfq})).error?.code,"42501");',
 '   assert.equal((await oldRaw(b,"project",{rfq})).error?.code,"22023");',
 '   const legacy=await b.rpc("rfqh3_launch_campaign",{p_rfq_id:rfq,p_due_at:null,p_buyer_message:null,p_dispatches:[]});',
 '   assert.equal(legacy.error?.code,"42501");assert.match(legacy.error?.message??"",/C2_TRUSTED_ROUTE_REQUIRED/);',
 '   const viewer=await login(people.buyerViewer);try{assert.equal((await raw(viewer,"project",{rfq})).error?.code,"42501");}finally{await viewer.auth.signOut({scope:"local"});}',
 '   const projection=await call(b,"project",{rfq});'
].join("\n"));
s=once(s,'   console.log("E1B2_BOUND_PROJECTION_PASS: material drift, tenant/secret denial, private ACL, zero queue");',[
 '   assert.deepEqual(oldPin(),prior);assert.deepEqual(core(),beforeCore);assert.deepEqual(history(),beforeHistory);',
 '   assert.deepEqual(qaCatalog(),qaExpected);',
 '   assert.equal(Object.keys(qaFingerprint()).length,4);',
 '   console.log("E1B2_A42_QA_CATALOG_PASS: four exact disposable wrappers, scoped ACL; all 25 operational routines unchanged");',
 '   console.log("E1B2_A41_FRESH_PIN_PASS: new RFQ, old revoked pin unchanged, typed projection, scoped supplier, zero queue");',
 '   console.log("E1B2_BOUND_PROJECTION_PASS: material drift, tenant/secret denial, private ACL, zero queue");'
].join("\n"));
s=once(s,'async function browser(){\n const b=', 'async function browser(){\n const prior=oldPin(),beforeCore=core(),beforeHistory=history(),beforeQa=qaFingerprint();\n assert.equal(Object.keys(beforeCore).length,25);assert.deepEqual(qaCatalog(),qaExpected);\n const b=');
s=once(s,'   const provider=randomUUID();',[
 '   const revision=db("SELECT to_jsonb(review_sha256) FROM private.super_ai1_e1b2_confirmations WHERE operation_id="+id(a.operation)+";");',
 '   assert.equal(await call(client,"confirm",{operation:a.operation,revision}),"already_confirmed");',
 '   assert.equal(dispatchCount(),1);',
 '   const another=await login(people.buyer);try{assert.equal((await raw(another,"confirm",{operation:a.operation,revision})).error?.code,"42501");}finally{await another.auth.signOut({scope:"local"});}',
 '   const legacy=await client.rpc("rfqh3_delivery_preflight",{p_dispatch_id:a.dispatch,p_recipient_email:mail,p_idempotency_key:key,p_kind:"invite"});',
 '   assert.ok(!legacy.error);assert.equal(legacy.data,false);',
 '   const mark=await client.rpc("rfqh3_mark_dispatch_result",{p_dispatch_id:a.dispatch,p_success:true,p_provider_message_id:randomUUID(),p_error:null});',
 '   assert.equal(mark.error?.code,"42501");assert.deepEqual(ledger(),["queued",0,null]);',
 '   const provider=randomUUID();'
].join("\n"));
s=once(s,'   console.log("E1B2_BOUND_BROWSER_RECEIPT_PASS:',[
 '   assert.deepEqual(oldPin(),prior);assert.deepEqual(core(),beforeCore);assert.deepEqual(history(),beforeHistory);',
 '   assert.deepEqual(qaCatalog(),qaExpected);assert.deepEqual(qaFingerprint(),beforeQa);',
 '   assert.equal(db("SELECT to_jsonb(count(*)) FROM public.buyer_rfq_awards WHERE rfq_id="+id(rfq)+";"),0);',
 '   assert.equal(db("SELECT to_jsonb(count(*)) FROM private.super_ai1_c1_admissions WHERE rfq_id="+id(rfq)+" AND revoked_at IS NULL;"),1);',
 '   console.log("E1B2_A41_TRUSTED_INTEGRATION_PASS: A4 fence, fresh permanent pin, browser confirmation, claims and signed synthetic receipts; no provider call or order");',
 '   console.log("E1B2_BOUND_BROWSER_RECEIPT_PASS:'
].join("\n"));
writeFileSync(path.join(root,"apps/web/tests/super-ai1-e1b2-a41-positive-local.mjs"),s);
console.log("E1B2_A41_OVERLAY_PASS: exact A4 core retained; positive fixture uses new permanent pin and existing renderer, no restore or operational migration");
