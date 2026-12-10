/** B2.C1: source-bound local admission/legacy integration.
 * The generated checkout is disposable and MUST NOT be deployed or applied
 * to hosted staging. Installed core bytes are identical to B2.B.
 */
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync,writeFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
import path from "node:path";
const [candidate,frozenPath,admissionPath]=process.argv.slice(2);
assert.ok(candidate&&frozenPath&&admissionPath);
const root=path.resolve(candidate), tests=path.join(root,"apps/web/tests");
assert.equal(execFileSync("git",["rev-parse","HEAD"],{cwd:root,encoding:"utf8"}).trim(),"d1fffe3c4df8a6f46f63dc2673fe41c07d8d715f");
const sha=b=>createHash("sha256").update(b).digest("hex");
const blob=b=>createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");
const once=(s,a,b)=>{assert.equal(s.split(a).length,2,"Nonunique exact anchor: "+a.slice(0,100));return s.replace(a,()=>b);};
const load=(relative,expected)=>{const bytes=readFileSync(path.join(root,relative));assert.equal(blob(bytes),expected,"Source drift: "+relative);return bytes.toString("utf8");};
const frozen=readFileSync(frozenPath);
assert.equal(frozen.length,82981);
assert.equal(blob(frozen),"6d3def54c55cd6a2a541bda1d01c21882d1c5ad2");
assert.equal(sha(frozen),"1360ce1ef34c40e7adfbb3958b458fff592a8df5d3b2222c1498613d204e3044");
assert.deepEqual(readFileSync(path.join(tests,".super-ai1-private-runtime-review.sql")),frozen,"Installed core differs from exact B2.B migration");
const admission=readFileSync(admissionPath,"utf8");
assert.match(admission,/^-- B2.C1: DISPOSABLE review\/confirmation admission candidate only\./);
assert.doesNotMatch(admission,/\b(?:insert into|update|delete from)\s+private\.super_ai1_c1_admissions/i);
assert.equal((admission.match(/^create function public\.super_ai1_c1_/gm)||[]).length,3);
assert.doesNotMatch(admission,/create (?:or replace )?function (?:public|private)\.super_ai1_e1b2_/i);
const splitPath=path.join(tests,".super-ai1-runtime-split.sql");
let remainder=readFileSync(splitPath,"utf8");
const gate="create function private.super_ai1_e1b2_requires_trusted_rfq(p_rfq uuid)";
remainder=once(remainder,gate,admission+"\n"+gate);
const anchor="  select exists(select 1 from private.super_ai1_e1b2_confirmations c";
remainder=once(remainder,anchor,"  select exists(select 1 from private.super_ai1_c1_admissions a where a.rfq_id=p_rfq)\n    or exists(select 1 from private.super_ai1_e1b2_confirmations c");
// Presence, not active expiry, blocks legacy. Revocation cannot restore the old route.
assert.match(remainder,/select exists\(select 1 from private\.super_ai1_c1_admissions a where a\.rfq_id=p_rfq\)/);
writeFileSync(splitPath,remainder);

const bridgeRel="supabase/tests/super_ai1_e1b2_bound_review_qa_bridge.sql";
let bridge=load(bridgeRel,"726cc39669891ff70c36e11a90090267c26e86fc");
for(const action of ["project","prepare","confirm"]){
  const line=bridge.split("\n").find(l=>l.trimStart().startsWith("when '"+action+"' then "));
  assert.ok(line);bridge=once(bridge,line+"\n","");
}
bridge=once(bridge,"  case p_action\n",[
 "  -- Test-only execution controls are still not an operational transport.",
 "  if p_action in ('reserve','post') then",
 "    perform private.super_ai1_c1_require_admission((select rfq_id from private.super_ai1_e1b2_confirmations",
 "      where operation_id=(p_args->>'operation')::uuid and actor_id=auth.uid()),p_secret,true);",
 "  end if;",
 "  case p_action",""
].join("\n"));
writeFileSync(path.join(root,bridgeRel),bridge);

const serverRel="apps/web/lib/rfqh3-local-review.server.ts";
let server=load(serverRel,"b6576c13aefc00032468d54e556543e136845ec9");
server=once(server,[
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
].join("\n"));
assert.ok(!server.includes('rpc("super_ai1_e1b2_review_qa"'));
writeFileSync(path.join(root,serverRel),server);

const harnessPath=path.join(tests,"super-ai1-e1b2-runtime-split-local.mjs");
let harness=readFileSync(harnessPath,"utf8");
harness=once(harness,'const raw=(c,a,args,key=secret)=>c.rpc("super_ai1_e1b2_review_qa",{p_secret:key,p_action:a,p_args:args});',[
 'const oldRaw=(c,a,args,key=secret)=>c.rpc("super_ai1_e1b2_review_qa",{p_secret:key,p_action:a,p_args:args});',
 'const raw=(c,a,args,key=secret)=>{',
 ' if(a==="project")return c.rpc("super_ai1_c1_project",{p_secret:key,p_rfq:args.rfq});',
 ' if(a==="prepare")return c.rpc("super_ai1_c1_prepare",{p_secret:key,p_rfq:args.rfq,p_material:args.material,p_due:args.due??null,p_message:args.message??null,p_plan:args.plan,p_intents:args.intents});',
 ' if(a==="confirm")return c.rpc("super_ai1_c1_confirm",{p_secret:key,p_operation:args.operation,p_revision:args.revision});',
 ' return oldRaw(c,a,args,key);',
 '};',
 'const admissionWhere=" WHERE rfq_id="+id(rfq)+" AND organization_id="+id(people.buyer.org)+" AND actor_id="+id(people.buyer.userId);',
 'const setAdmission=(changes)=>sql("BEGIN;\\n"+guard+"\\nUPDATE private.super_ai1_c1_admissions SET "+changes+admissionWhere+";\\nCOMMIT;");',
 'const revoke=()=>setAdmission("revoked_at=clock_timestamp()");',
 'const restore=()=>setAdmission("revoked_at=null,granted_at=clock_timestamp()-interval \'1 second\',expires_at=clock_timestamp()+interval \'20 minutes\'");'
].join("\n"));
harness=once(harness,'   const projection=await call(b,"project",{rfq});',[
 '   assert.equal((await raw(b,"project",{rfq})).error?.code,"42501","Empty admission denies");',
 '   sql("BEGIN;\\n"+guard+"\\nINSERT INTO private.super_ai1_c1_admissions(rfq_id,organization_id,actor_id,secret_sha256,expires_at) VALUES ("+[id(rfq),id(people.buyer.org),id(people.buyer.userId),q(sha(secret)),"clock_timestamp()+interval \'20 minutes\'"].join(",")+");\\nCOMMIT;");',
 '   const legacyLaunch=()=>b.rpc("rfqh3_launch_campaign",{p_rfq_id:rfq,p_due_at:null,p_buyer_message:null,p_dispatches:[]});',
 '   let denial=await legacyLaunch();assert.equal(denial.error?.code,"42501");assert.match(denial.error?.message??"",/E1B2_TRUSTED_EXECUTION_REQUIRED/);',
 '   revoke();assert.equal((await raw(b,"project",{rfq})).error?.code,"42501");',
 '   denial=await legacyLaunch();assert.equal(denial.error?.code,"42501");assert.match(denial.error?.message??"",/E1B2_TRUSTED_EXECUTION_REQUIRED/);',
 '   setAdmission("revoked_at=null,granted_at=clock_timestamp()-interval \'2 minutes\',expires_at=clock_timestamp()-interval \'1 minute\'");',
 '   assert.equal((await raw(b,"project",{rfq})).error?.code,"42501");',
 '   denial=await legacyLaunch();assert.equal(denial.error?.code,"42501");assert.match(denial.error?.message??"",/E1B2_TRUSTED_EXECUTION_REQUIRED/);',
 '   restore();',
 '   assert.equal((await oldRaw(b,"project",{rfq})).error?.code,"22023","Old generic review entry is disabled");',
 '   assert.equal((await raw(b,"project",{rfq:randomUUID()})).error?.code,"42501");',
 '   const viewer=await login(people.buyerViewer);try{assert.equal((await raw(viewer,"project",{rfq})).error?.code,"42501");}finally{await viewer.auth.signOut({scope:"local"});}',
 '   const boundaryAcl=db("SELECT jsonb_build_array(has_table_privilege(\'authenticated\',\'private.super_ai1_c1_admissions\',\'SELECT\'),has_table_privilege(\'service_role\',\'private.super_ai1_c1_admissions\',\'INSERT\'),has_function_privilege(\'anon\',\'public.super_ai1_c1_project(text,uuid)\',\'EXECUTE\'),has_function_privilege(\'service_role\',\'public.super_ai1_c1_confirm(text,uuid,text)\',\'EXECUTE\'),has_function_privilege(\'authenticated\',\'private.super_ai1_c1_require_admission(uuid,text,boolean)\',\'EXECUTE\'));");',
 '   assert.deepEqual(boundaryAcl,[false,false,false,false,false]);',
 '   const projection=await call(b,"project",{rfq});',
 '   console.log("E1B2_C1_ADMISSION_PASS: exact real actor/org/RFQ, empty/wrong/revoked/expired and viewer denied, old generic review and legacy launch denied, owner-only admission");'
].join("\n"));
harness=once(harness,'   phase="stale review cannot queue";\n   let ui=await open();',[
 '   phase="revoked admission cannot queue reviewed payload";',
 '   let ui=await open();',
 '   revoke();await ui.region.getByRole("checkbox").check();',
 '   await ui.region.getByRole("button",{name:"Conferma e accoda (collaudo)",exact:true}).click();',
 '   await page.getByText(/La conferma non è più valida/).waitFor({timeout:60000});',
 '   assert.equal(dispatchCount(),0);restore();',
 '   phase="stale review cannot queue";',
 '   ui=await open();'
].join("\n"));
harness=once(harness,'   const provider=randomUUID();',[
 '   const revision=db("SELECT to_jsonb(review_sha256) FROM private.super_ai1_e1b2_confirmations WHERE operation_id="+id(a.operation)+";");',
 '   assert.equal(await call(client,"confirm",{operation:a.operation,revision}),"already_confirmed");',
 '   assert.equal(dispatchCount(),1);',
 '   const another=await login(people.buyer);try{assert.equal((await raw(another,"confirm",{operation:a.operation,revision})).error?.code,"42501");}finally{await another.auth.signOut({scope:"local"});}',
 '   const legacy=await client.rpc("rfqh3_delivery_preflight",{p_dispatch_id:a.dispatch,p_recipient_email:mail,p_idempotency_key:key,p_kind:"invite"});',
 '   assert.ok(!legacy.error);assert.equal(legacy.data,false);',
 '   const mark=await client.rpc("rfqh3_mark_dispatch_result",{p_dispatch_id:a.dispatch,p_success:true,p_provider_message_id:randomUUID(),p_error:null});',
 '   assert.equal(mark.error?.code,"42501");',
 '   assert.deepEqual(ledger(),["queued",0,null]);',
 '   revoke();assert.equal((await raw(client,"reserve",a)).error?.code,"42501");restore();',
 '   const provider=randomUUID();'
].join("\n"));
harness=once(harness,'   assert.equal(await call(client,"post",a),true);assert.equal(await call(client,"post",a),false);',[
 '   revoke();assert.equal((await raw(client,"post",a)).error?.code,"42501");',
 '   assert.deepEqual(ledger(),["queued",0,null]);restore();',
 '   assert.equal(await call(client,"post",a),true);assert.equal(await call(client,"post",a),false);',
 '   console.log("E1B2_C1_BROWSER_AUTHORITY_PASS: revocation before confirm/reserve/post, session mismatch, exact replay, legacy preflight and mark denied");'
].join("\n"));
writeFileSync(harnessPath,harness);
console.log("E1B2_C1_SOURCE_PASS: frozen B2.B SQL unchanged, three typed operations, admission-aware legacy guard, original server renderer and isolated browser fixture reused; no hosted authority");
