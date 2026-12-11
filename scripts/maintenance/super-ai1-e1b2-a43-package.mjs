/** A4.3: generate and rehearse a source-pinned, staging-only review package
 * inside the existing disposable runner. Never writes to hosted databases,
 * registers an OPS1 batch, or creates delivery authority.
 */
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync,writeFileSync,copyFileSync} from "node:fs";
import path from "node:path";
import {execFileSync} from "node:child_process";
const [rootArg,applicationArg,packageArg]=process.argv.slice(2);
const root=path.resolve(rootArg),application=path.resolve(applicationArg),target=path.resolve(packageArg);
assert.equal(path.basename(root),"candidate");assert.equal(path.basename(application),"application");
assert.equal(execFileSync("git",["rev-parse","HEAD"],{cwd:root,encoding:"utf8"}).trim(),"d1fffe3c4df8a6f46f63dc2673fe41c07d8d715f");
assert.equal(execFileSync("git",["rev-parse","HEAD"],{cwd:application,encoding:"utf8"}).trim(),"d658834270c188b59e0df1f44254c5098cc53b0d");
assert.equal(process.env.CI,"true");
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL,"http://127.0.0.1:54321");
assert.equal(process.env.NEXT_PUBLIC_SITE_URL,"http://127.0.0.1:3000");
assert.match(path.basename(target),/^\d{14}_super_ai1_e1b2c2_protected_boundary\.sql$/);
assert.equal(path.dirname(target),path.join(process.env.RUNNER_TEMP,"a43-package"));
assert.equal(readFileSync(target,"utf8"),"");
const blob=b=>createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");
const exact=(p,hash)=>{const b=readFileSync(p);assert.equal(blob(b),hash,p);return b.toString("utf8");};
const once=(s,a,b)=>{assert.equal(s.split(a).length,2,"Nonunique anchor "+a.slice(0,100));return s.replace(a,()=>b);};
const oldDir=path.resolve(root,"../supabase/tests");
const sources=[
 ["super_ai1_c2_unified_boundary_candidate.sql","7f4409ae3942c4c1979026e6820b1efa458bd1cf"],
 ["super_ai1_c2a2_transport_preflight_candidate.sql","d5f09c2bb43bf56fd62318b48b2814f40676259b"],
 ["super_ai1_c2a2_typed_bridge_candidate.sql","dbdf720823dffeb0229c31a1b37cd0a7b45a5f1f"],
 ["super_ai1_c2a3_scoped_selection_candidate.sql","932ca0550e056506f99970b80c376bbe116a1297"],
 ["super_ai1_c2a3_supplier_preflight_candidate.sql","abb915a3f3e333a85f244a4ac3039ed756a52274"],
 ["super_ai1_c2a4_order_isolation_candidate.sql","5b1b15fd3508ea2c4f6b15f54668c298866063d2"]
];
const receiptPath=path.join(application,"supabase/tests/super_ai1_c2a43_verified_receipt_candidate.sql");
const receipt=exact(receiptPath,"c963335c948d3f21aab169336bef2c922cb19552");
const parts=sources.map(([name,sha])=>({name,sha,text:exact(path.join(oldDir,name),sha)}));
parts.push({name:path.basename(receiptPath),sha:"c963335c948d3f21aab169336bef2c922cb19552",text:receipt});
const noQa=s=>assert.doesNotMatch(s,/^\s*(?:create|alter|drop|grant|revoke)\b[^\n]*\b[a-z0-9_]*_qa(?:_|\b)/im);
for(const p of parts){noQa(p.text);assert.doesNotMatch(p.text,/^\s*(?:commit|rollback|begin);/im);}
const header="-- CLI-generated A4.3 STAGING-ONLY REVIEW package. NOT registered for APPLY.\n-- Exact reviewed sections follow, preserving each source/ACL gate and installation order.\n-- Historical installed assisted and core migrations must not be replayed.\n-- Only promote after isolated rehearsal, exact integrated application acceptance and OPS1 registration.\n";
const sql=header+parts.map(p=>"\n-- SOURCE "+p.name+" GIT BLOB "+p.sha+"\n"+p.text).join("\n");
noQa(sql);writeFileSync(target,sql);
const manifest={schema:1,target:"staging",status:"review_only",file:path.basename(target),sha256:createHash("sha256").update(sql).digest("hex"),blob:blob(Buffer.from(sql)),application:"d658834270c188b59e0df1f44254c5098cc53b0d",sources:parts.map(({name,sha})=>({name,blob:sha})),no_qa_ddl:true};
writeFileSync(path.join(path.dirname(target),"manifest.json"),JSON.stringify(manifest,null,2)+"\n");
console.log("E1B2_A43_CLI_PACKAGE_GENERATED",JSON.stringify(manifest));

// Rehearse the full candidate within one rollback BEFORE the accepted A1
// tests install anything. Reuse the exact existing disposable DB/fixture gate.
const unified=path.join(root,"apps/web/tests/super-ai1-e1b2-unified-local.mjs");
let u=exact(unified,"145254e18619a2db54dbecdc20d6dadda50c6bf5");
u=once(u,'assert.equal(Object.keys(before.core).length,25);',[
 'assert.equal(Object.keys(before.core).length,25);',
 'const full=readFileSync(process.env.A43_PACKAGE_PATH,"utf8");',
 'assert.ok(full.startsWith("-- CLI-generated A4.3 STAGING-ONLY REVIEW package."));',
 'assert.equal(sha(full),process.env.A43_PACKAGE_SHA256);',
 'const check="DO $a43_check$ BEGIN IF to_regclass(\'private.super_ai1_c1_admissions\') IS NULL OR NOT has_function_privilege(\'anon\',\'public.super_ai1_e1b2_ingest_verified_receipt(text,text,text,uuid,text,text,text,text,timestamptz,text,text)\',\'execute\') OR has_function_privilege(\'service_role\',\'public.super_ai1_e1b2_ingest_verified_receipt(text,text,text,uuid,text,text,text,text,timestamptz,text,text)\',\'execute\') OR (select count(*) from pg_trigger where tgname=\'super_ai1_c2_order_row_guard\' and not tgisinternal and tgenabled=\'O\')<>8 THEN RAISE EXCEPTION \'A43_PACKAGE_GATE\'; END IF; END $a43_check$;";',
 'sql("BEGIN;\\n"+guard+"\\n"+full+"\\n"+check+"\\nROLLBACK;");',
 'assert.deepEqual(db(catalogSQL),before.legacy);assert.deepEqual(db(coreSQL),before.core);',
 'assert.deepEqual(db(businessSQL),before.business);assert.deepEqual(db(rlsSQL),before.rls);assert.deepEqual(db(historySQL),before.history);',
 'assert.equal(db("select to_jsonb(to_regclass(\'private.super_ai1_c1_admissions\') is null and to_regprocedure(\'public.super_ai1_e1b2_ingest_verified_receipt(text,text,text,uuid,text,text,text,text,timestamptz,text,text)\') is null and not exists(select 1 from pg_trigger where tgname=\'super_ai1_c2_order_row_guard\' and not tgisinternal));"),true);',
 'console.log("E1B2_A43_ATOMIC_PACKAGE_ROLLBACK_PASS: seven exact source-gated sections; catalog, core, ACL, RLS, ledger and history preserved");'
].join("\n"));
writeFileSync(unified,u);

// Use the exact actual reconciled application webhook, not the QA webhook.
// Preserve the previously accepted positive browser setup and claim fixture.
const route="apps/web/app/api/webhooks/resend/route.ts";
exact(path.join(application,route),"2f4589080f0623332c3783cf0f301e28c7b3ebda");
copyFileSync(path.join(application,route),path.join(root,route));
const bridge=path.join(root,"supabase/tests/super_ai1_e1b2_bound_review_qa_bridge.sql");
let b=readFileSync(bridge,"utf8");
const first=b.indexOf("create function rfqh_secure.super_ai1_e1b2_receipt_qa_impl("),last=b.indexOf("notify pgrst,'reload schema';",first);
assert.ok(first>0&&last>first);b=b.slice(0,first)+b.slice(last);
assert.doesNotMatch(b,/\b(super_ai1_e1b2_receipt_qa_impl|super_ai1_e1b2_receipt_qa)\b/);
writeFileSync(bridge,b);
const testPath=path.join(root,"apps/web/tests/super-ai1-e1b2-a41-positive-local.mjs");
let s=readFileSync(testPath,"utf8");
const qa=s.split("\n").find(x=>x.startsWith("const qaExpected="));assert.ok(qa);
const expected=JSON.parse(qa.slice("const qaExpected=".length,-1));assert.equal(expected.length,4);
const narrowed=expected.filter(x=>!x[1].includes("receipt_qa"));assert.equal(narrowed.length,2);
s=once(s,qa,"const qaExpected="+JSON.stringify(narrowed)+";");
s=once(s,'assert.equal(Object.keys(qaFingerprint()).length,4);','assert.equal(Object.keys(qaFingerprint()).length,2);');
s=once(s,'console.log("E1B2_A42_QA_CATALOG_PASS: four exact disposable wrappers, scoped ACL; all 25 operational routines unchanged");','console.log("E1B2_A43_QA_CLAIM_ONLY_PASS: two disposable claim wrappers, no QA receipt writer");');
s=once(s,'async function browser(){',[
 'async function installReceipt(){',
 ' const source=readFileSync(process.env.A43_RECEIPT_SQL_PATH,"utf8");',
 ' assert.equal(createHash("sha1").update("blob "+Buffer.byteLength(source)+"\\0").update(source).digest("hex"),"c963335c948d3f21aab169336bef2c922cb19552");',
 ' const signature="public.super_ai1_e1b2_ingest_verified_receipt(text,text,text,uuid,text,text,text,text,timestamptz,text,text)";',
 ' const absent=()=>db("select to_jsonb(to_regprocedure("+q(signature)+") is null);");',
 ' const beforeCore=core(),beforeHistory=history(),beforeQa=qaFingerprint(),prior=oldPin();',
 ' assert.equal(absent(),true);assert.equal(Object.keys(beforeCore).length,25);',
 ' sql("BEGIN;\\n"+guard+"\\n"+source+"\\nROLLBACK;");assert.equal(absent(),true);',
 ' sql("BEGIN;\\n"+guard+"\\nUPDATE private.rfqh3_config SET webhook_db_secret_sha256="+q(sha(receiptSecret))+" WHERE singleton;\\n"+source+"\\nCOMMIT;");',
 ' assert.equal(absent(),false);',
 ' assert.throws(()=>sql("BEGIN;\\n"+guard+"\\n"+source+"\\nCOMMIT;"),/SQLSTATE=55000/);',
 ' assert.deepEqual(db("select jsonb_build_array(has_function_privilege(\'anon\',"+q(signature)+",\'execute\'),has_function_privilege(\'authenticated\',"+q(signature)+",\'execute\'),has_function_privilege(\'service_role\',"+q(signature)+",\'execute\'),to_regprocedure(\'public.super_ai1_e1b2_receipt_qa(text,jsonb)\') is null,to_regprocedure(\'rfqh_secure.super_ai1_e1b2_receipt_qa_impl(text,jsonb)\') is null);"),[true,false,false,true,true]);',
 ' const {createClient}=await import("@supabase/supabase-js");',
 ' const anon=createClient(origin,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});',
 ' const args={p_db_secret:receiptSecret,p_event:"synthetic-a43-unknown",p_event_hash:sha("event"),p_provider:randomUUID(),p_correlation:sha("unknown"),p_sender_hash:sha("sender"),p_recipient_hash:sha(mail),p_subject_hash:sha("subject"),p_occurred:new Date().toISOString(),p_kind:"accepted",p_recipient:mail};',
 ' const bad=await anon.rpc("super_ai1_e1b2_ingest_verified_receipt",{...args,p_db_secret:"invalid-synthetic-secret"});assert.equal(bad.error?.code,"42501");',
 ' const unknown=await anon.rpc("super_ai1_e1b2_ingest_verified_receipt",args);assert.ok(!unknown.error,unknown.error?.code);assert.equal(unknown.data,"unmatched");',
 ' const invalid=await anon.rpc("super_ai1_e1b2_ingest_verified_receipt",{...args,p_recipient:"no-real-send@example.com",p_recipient_hash:sha("no-real-send@example.com")});assert.equal(invalid.error?.code,"22023");',
 ' assert.equal(eventCount(),0);assert.deepEqual(core(),beforeCore);assert.deepEqual(history(),beforeHistory);assert.deepEqual(qaFingerprint(),beforeQa);assert.deepEqual(oldPin(),prior);',
 ' console.log("E1B2_A43_RECEIPT_WRITER_CATALOG_PASS: exact typed anon RPC, wrong secret/non-synthetic denied, unknown intent no write, no QA receipt wrapper, rollback/replay passed");',
 '}',
 'async function browser(){'
].join("\n"));
s=once(s,'await (process.argv[2]==="prepare"?prepare:browser)();','if(process.argv[2]==="prepare"){await prepare();await installReceipt();}else await browser();');
s=once(s,'assert.equal((await webhook({...e,data:{...e.data,to:["other@example.test"]}})).code,409);','assert.equal((await webhook({...e,data:{...e.data,to:["other@qa.example.test"]}})).code,409);\n   assert.equal((await webhook({...e,data:{...e.data,to:["no-real-send@example.com"]}})).code,400);');
s=once(s,'   phase="accept signed receipt without buyer session";',[
 '   phase="accept signed receipt after irreversible revocation and logout";',
 '   sql("BEGIN;\\n"+guard+"\\nUPDATE private.super_ai1_c1_admissions SET revoked_at=clock_timestamp() WHERE rfq_id="+id(rfq)+";\\nCOMMIT;");',
 '   assert.equal((await raw(client,"project",{rfq})).error?.code,"42501");'
].join("\n"));
s=once(s,'WHERE rfq_id="+id(rfq)+" AND revoked_at IS NULL;"),1);','WHERE rfq_id="+id(rfq)+" AND revoked_at IS NOT NULL;"),1);');
s=once(s,'console.log("E1B2_A41_TRUSTED_INTEGRATION_PASS:', 'console.log("E1B2_A43_OPERATIONAL_RECEIPT_PASS: exact reconciled application webhook, typed SQL, revoked pin and logout, no QA receipt writer, no external POST");\n   console.log("E1B2_A41_TRUSTED_INTEGRATION_PASS:');
writeFileSync(testPath,s);
console.log("E1B2_A43_OVERLAY_PASS: exact actual webhook + local claim fixture, generated migration remains review-only");
