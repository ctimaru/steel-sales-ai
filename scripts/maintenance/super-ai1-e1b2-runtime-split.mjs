/** C.5.2.B1: separate the accepted disposable runtime from already-installed
 * storage. This generates LOCAL QA SQL only (including the old QA bridges).
 * It must never be treated as an operational migration or sent to hosted DBs.
 */
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync,writeFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
import path from "node:path";
import {pathToFileURL} from "node:url";

const SOURCE="d1fffe3c4df8a6f46f63dc2673fe41c07d8d715f";
const STORAGE="5e0951a172c493a1e2456d8dd6821c76ead20fc526195af69b95fd4840eba11e";
const blob=b=>createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");
const sha=b=>createHash("sha256").update(b).digest("hex");
const once=(s,a,b)=>{assert.equal(s.split(a).length,2,"Missing or duplicate exact anchor: "+a.slice(0,100));return s.replace(a,()=>b);};
const [candidate,storagePath]=process.argv.slice(2);
assert.ok(candidate&&storagePath,"Usage: node script candidate-root pinned-storage.sql");
const root=path.resolve(candidate), tests=path.join(root,"apps/web/tests");
assert.equal(execFileSync("git",["rev-parse","HEAD"],{cwd:root,encoding:"utf8"}).trim(),SOURCE);
const pinned=(rel,expected)=>{
  const data=readFileSync(path.join(root,rel));
  assert.equal(blob(data),expected,"Source blob drift: "+rel);
  return data.toString("utf8");
};
const specs=[
 ["supabase/tests/super_ai1_e1b2_durable_claim_candidate.sql","7203344b4630467ae5b5fe75e4e50d00a57d3bff",
  "create table private.super_ai1_e1b2_delivery_claims (","\ncreate function private.super_ai1_e1b2_claim_delivery("],
 ["supabase/tests/super_ai1_e1b2_trusted_confirmation_candidate.sql","4cd8094943ded001913fdd44f09700439b4d0f4b",
  "create table private.super_ai1_e1b2_confirmations (","\ncreate function private.super_ai1_e1b2_hash("],
 ["supabase/tests/super_ai1_e1b2_bound_review_candidate.sql","c395ffd9653eec8114b622a7db4486f2ea525d9b",
  "create table private.super_ai1_e1b2_verified_intents (","\n-- The same transaction"]
];
const sections=specs.map(([rel,hash,start,end])=>{
  const s=pinned(rel,hash);
  assert.equal(s.split(start).length,2);assert.equal(s.split(end).length,2);
  const a=s.indexOf(start),b=s.indexOf(end,a);
  assert.ok(a>=0&&b>a);
  return s.slice(a,b).trim();
});
const storageBytes=readFileSync(storagePath);
assert.equal(sha(storageBytes),STORAGE,"Storage migration SHA-256 drift");
assert.equal(blob(storageBytes),"54717ba9aaf1339314b66ea5086b2fb980d678b9");
const storage=storageBytes.toString("utf8");
assert.equal(storage.slice(storage.indexOf(specs[0][2])),sections.map(s=>s+"\n").join("\n"),
  "Reviewed storage is not the exact three source slices");
const {generateBoundReviewCandidate}=await import(pathToFileURL(path.join(tests,"super-ai1-e1b2-bound-review-patch.mjs")).href);
const full=generateBoundReviewCandidate();
let split=full;
for(const section of sections)split=once(split,section,"-- Exact storage already installed by separate C.5.2 package.");
assert.throws(()=>once("xyxy","xy",""),/duplicate exact anchor/);
assert.throws(()=>once("xy","zz",""),/duplicate exact anchor/);
assert.doesNotMatch(split,/\b(?:create\s+table|alter\s+table)\s+private\.super_ai1_e1b2_/i);
assert.doesNotMatch(split,/\bcreate\s+(?:or\s+replace\s+)?function\s+private\.super_ai1_e1b2_stamp_post\s*\(/i);
assert.doesNotMatch(split,/\bcreate\s+trigger\s+super_ai1_e1b2_stamp_post\b/i);
assert.doesNotMatch(split,/\bcreate\s+(?:unique\s+)?index\s+super_ai1_e1b2_(?:claim_one_unresolved|provider_identity)\b/i);
for(const n of ["prepare_bound","confirm","reserve_confirmed","authorize_post","record_result","reconcile_verified","reduce_outcome"])
  assert.ok(split.includes("create function private.super_ai1_e1b2_"+n+"("),"Missing runtime "+n);

const names=["delivery_claims","confirmations","result_receipts","verified_intents","verified_events"].map(n=>"super_ai1_e1b2_"+n);
const namesSQL=names.map(n=>"'"+n+"'").join(",");
const tableFilter="n.nspname='private' and c.relname in ("+namesSQL+")";
const safeTable="c.relkind='r' and c.relrowsecurity and pg_get_userbyid(c.relowner)='postgres' "+
 "and not exists(select 1 from pg_policy x where x.polrelid=c.oid) "+
 "and not exists(select 1 from aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) x where x.grantee<>c.relowner) "+
 "and not exists(select 1 from pg_attribute a cross join lateral aclexplode(a.attacl) x where a.attrelid=c.oid and a.attnum>0 and x.grantee<>c.relowner) "+
 "and not exists(select 1 from unnest(array['anon','authenticated','service_role']) r where has_table_privilege(r,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') or has_any_column_privilege(r,c.oid,'SELECT,INSERT,UPDATE,REFERENCES'))";
const stampFilter="n.nspname='private' and p.proname='super_ai1_e1b2_stamp_post' and p.pronargs=0";
const safeStamp="pg_get_userbyid(p.proowner)='postgres' and not p.prosecdef "+
 "and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.grantee<>p.proowner) "+
 "and not exists(select 1 from unnest(array['anon','authenticated','service_role']) r where has_function_privilege(r,p.oid,'EXECUTE'))";
const gate="DO $runtime_storage$ BEGIN IF NOT ("+
 "(select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where "+tableFilter+" and "+safeTable+")=5 "+
 "AND (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where "+stampFilter+" and "+safeStamp+")=1 "+
 "AND (select count(*) from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace join pg_proc p on p.oid=t.tgfoid where "+tableFilter+
 " and c.relname='super_ai1_e1b2_delivery_claims' and t.tgname='super_ai1_e1b2_stamp_post' and p.proname='super_ai1_e1b2_stamp_post' and not t.tgisinternal and t.tgenabled='O')=1"+
 ") THEN RAISE EXCEPTION 'E1B2_RUNTIME_STORAGE_PREREQUISITE' USING ERRCODE='55000'; END IF; END $runtime_storage$;";
const snapshotSQL="SELECT jsonb_build_object("+
 "'tables',(select coalesce(jsonb_agg(jsonb_build_object('name',c.relname,'oid',c.oid::text,'safe',("+safeTable+"),'acl',c.relacl::text,"+
 "'columns',(select jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,pg_get_expr(d.adbin,d.adrelid),a.attacl::text) order by a.attnum) from pg_attribute a left join pg_attrdef d on d.adrelid=c.oid and d.adnum=a.attnum where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),"+
 "'constraints',(select jsonb_agg(jsonb_build_array(x.oid::text,x.conname,pg_get_constraintdef(x.oid)) order by x.conname) from pg_constraint x where x.conrelid=c.oid),"+
 "'indexes',(select jsonb_agg(jsonb_build_array(i.indexrelid::text,pg_get_indexdef(i.indexrelid)) order by i.indexrelid) from pg_index i where i.indrelid=c.oid),"+
 "'triggers',(select coalesce(jsonb_agg(jsonb_build_array(t.oid::text,pg_get_triggerdef(t.oid),t.tgenabled) order by t.tgname),'[]'::jsonb) from pg_trigger t where t.tgrelid=c.oid and not t.tgisinternal)) order by c.relname),'[]'::jsonb) from pg_class c join pg_namespace n on n.oid=c.relnamespace where "+tableFilter+"),"+
 "'stamp',(select coalesce(jsonb_agg(jsonb_build_array(p.oid::text,pg_get_functiondef(p.oid),p.proacl::text,("+safeStamp+")) order by p.oid),'[]'::jsonb) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where "+stampFilter+"),"+
 "'history',(select count(*) from supabase_migrations.schema_migrations));";
const emptySQL="SELECT jsonb_build_array("+names.map(n=>"(select count(*) from private."+n+")").join(",")+");";

const harnessSource=pinned("apps/web/tests/super-ai1-e1b2-bound-review-local.mjs","406c52fd3fb85cb81cbb00fe28222406770b3170");
let harness=once(harnessSource,'import {generateBoundReviewCandidate} from "./super-ai1-e1b2-bound-review-patch.mjs";',
 'const generateBoundReviewCandidate=()=>readFileSync(new URL("./.super-ai1-runtime-split.sql",import.meta.url),"utf8");');
const prelude=[
 "async function prepare(){",
 " const storageSnapshot=()=>db("+JSON.stringify(snapshotSQL)+");",
 " const storageDDL=readFileSync(new URL('./.super-ai1-storage-split.sql',import.meta.url),'utf8');",
 " const storageGate="+JSON.stringify(gate)+";",
 " const initial=storageSnapshot();",
 " assert.deepEqual(initial.tables,[]);assert.deepEqual(initial.stamp,[]);",
 " assert.throws(()=>sql('BEGIN;\\n'+guard+'\\n'+storageGate+'\\nROLLBACK;'),/SQLSTATE=55000/);",
 " assert.deepEqual(storageSnapshot(),initial);",
 " sql('BEGIN;\\n'+guard+'\\n'+storageDDL+'\\nCOMMIT;');",
 " const before=storageSnapshot();",
 " assert.equal(before.tables.length,5);assert.ok(before.tables.every(t=>t.safe===true));",
 " assert.equal(before.stamp.length,1);assert.equal(before.stamp[0][3],true);",
 " assert.equal(before.history,initial.history);",
 " assert.deepEqual(db("+JSON.stringify(emptySQL)+"),[0,0,0,0,0]);",
 " assert.throws(()=>sql('BEGIN;\\n'+guard+'\\nALTER TABLE private.super_ai1_e1b2_delivery_claims RENAME TO super_ai1_e1b2_split_partial;\\n'+storageGate+'\\nROLLBACK;'),/SQLSTATE=55000/);",
 " assert.deepEqual(storageSnapshot(),before);",
 " console.log('E1B2_SPLIT_STORAGE_PASS: exact separately installed DDL, missing/partial fail closed, no history rewrite');"
].join("\n");
harness=once(harness,"async function prepare(){",prelude);
harness=once(harness," const b=await login(people.buyer),foreign=await login(people.trader);",
 [" assert.deepEqual(storageSnapshot(),before,'Runtime recreated or altered installed storage');",
 " assert.deepEqual(db("+JSON.stringify(emptySQL)+"),[0,0,0,0,0]);",
 " console.log('E1B2_SPLIT_RUNTIME_PASS: same five table OIDs, stamp, columns, indexes, constraints, ACL and history');",
 " const b=await login(people.buyer),foreign=await login(people.trader);"].join("\n"));
writeFileSync(path.join(tests,".super-ai1-storage-split.sql"),storageBytes,{flag:"wx"});
writeFileSync(path.join(tests,".super-ai1-runtime-split.sql"),gate+"\n"+split,{flag:"wx"});
writeFileSync(path.join(tests,"super-ai1-e1b2-runtime-split-local.mjs"),harness,{flag:"wx"});
console.log("E1B2_RUNTIME_SPLIT_SOURCE_PASS: three exact slices removed, storage pinned, trusted runtime preserved; local QA only");
