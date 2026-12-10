/** B2: exact private function package, without test RPCs or legacy rewrites.
 * Generate from the B1 reviewed disposable split, never from hosted data.
 * The review package is NOT a registered migration or runtime admission.
 */
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync,writeFileSync,mkdtempSync,readdirSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {execFileSync} from "node:child_process";
import path from "node:path";

const [candidate]=process.argv.slice(2);
assert.ok(candidate);
const root=path.resolve(candidate), tests=path.join(root,"apps/web/tests");
assert.equal(execFileSync("git",["rev-parse","HEAD"],{cwd:root,encoding:"utf8"}).trim(),"d1fffe3c4df8a6f46f63dc2673fe41c07d8d715f");
const prefix="private.super_ai1_e1b2_";
const sha=s=>createHash("sha256").update(s).digest("hex");
const once=(s,a,b)=>{assert.equal(s.split(a).length,2,"Missing or duplicate exact anchor: "+a.slice(0,100));return s.replace(a,()=>b);};
const splitPath=path.join(tests,".super-ai1-runtime-split.sql");
const source=readFileSync(splitPath,"utf8");
// Only functions required by the accepted confirmation/claim/receipt closure.
// No public/QA/legacy entry point, reader optimization or attached trigger.
const allowed=[
 ["owner_scope_at","uuid,boolean"],["owner_scope","uuid"],
 ["producer_eligible_at","uuid,uuid,uuid,text,boolean"],["producer_eligible","uuid,uuid,uuid,text"],
 ["delivery_allowed","uuid,text"],["delivery_preflight_impl","uuid,text,text,text"],
 ["claim_delivery","uuid,text,text,text,text"],["assert_unresolved_hold","uuid"],
 ["launch_confirmed_core","uuid,timestamptz,text,jsonb"],["mark_confirmed_core","uuid,boolean,text,text"],
 ["hash","text"],["session",""],["material","uuid,boolean"],
 ["prepare_confirmation","uuid,timestamptz,text,jsonb"],["confirm","uuid,text"],
 ["confirmed_attempt","uuid,uuid,text,text,text"],["reserve_confirmed","uuid,uuid,text,text,text"],
 ["authorize_post","uuid,uuid,text,text,text"],["record_result","uuid,uuid,text,text,uuid,text,uuid"],
 ["mark_verified_core","uuid,uuid,text"],["review_projection","uuid"],
 ["prepare_bound","uuid,text,timestamptz,text,jsonb,jsonb"],["reduce_outcome","text[],boolean"],
 ["reconcile_verified","text,text,uuid,text,text,text,text,timestamptz,text,text"]
];
const defs=allowed.map(([name,args])=>{
  const anchor="create function "+prefix+name+"(";
  assert.equal(source.split(anchor).length,2,"Missing or duplicate function: "+name);
  const start=source.indexOf(anchor), open=source.indexOf("$$",start), end=source.indexOf("$$;",open+2);
  assert.ok(start>=0&&open>start&&end>open);
  const text=source.slice(start,end+3);
  assert.equal(text.split("$$").length,3);
  assert.match(text.slice(0,open-start),/security (?:invoker|definer)\s+set search_path=''/i);
  return {name,args,start,text,definer:/security definer/i.test(text.slice(0,open-start))};
}).sort((a,b)=>a.start-b.start);
assert.equal(new Set(defs.map(d=>d.name)).size,24);
const coreNames=new Set(allowed.map(([n])=>n));
for(const d of defs){
  // The only non-function references sharing the prefix are existing tables.
  for(const [,n] of d.text.matchAll(/private\.super_ai1_e1b2_(\w+)\s*\(/g))
    assert.ok(coreNames.has(n)||["confirmations","delivery_claims","result_receipts","verified_intents","verified_events"].includes(n),"Unresolved private closure: "+n);
}
let remainder=source;
for(const d of defs)remainder=once(remainder,d.text,"-- B2 exact private function preinstalled: "+d.name);
const endGate=source.indexOf("END $runtime_storage$;");
assert.ok(endGate>0&&source.startsWith("DO $runtime_storage$"));
const storageGate=source.slice(0,endGate+"END $runtime_storage$;".length);

// Read-only staging inventory on 2026-12-10; must also match canonical
// disposable history. No dynamic adaptation if a dependency differs.
const dependencies=[
 ["private.netpro1b_allowed_for(uuid,text,text)","6cb56d82f27e3164fffc4e23a96dc6b9",true,"s",true,false,false],
 ["private.netpro1b_europe_country(text)","50683aba38557125f6b3d8dd92f60608",false,"i",true,false,false],
 ["private.netpro1b_module_role(text)","38885f6a2f29f379f9aca6467b23733c",false,"i",true,false,false],
 ["private.office_write_denied(uuid,text)","b1bd73878784111df6a852ae9b184cc6",true,"s",true,false,true],
 ["private.pa1_3_network_access_allowed_for(uuid)","55a1fb7056ee7f36826fdb9b2fb4ed03",true,"s",true,false,true],
 ["private.rfqh2_best_network_contact(uuid)","d1f644a79c396f4899cd9b81cd371a32",true,"s",false,false,false],
 ["private.rfqh3_launch_campaign_impl(uuid,timestamptz,text,jsonb)","3319a96ccd636d3e0000eee3e1096bf8",true,"v",true,false,false],
 ["private.rfqh3_log_event(uuid,uuid,uuid,uuid,text,jsonb,uuid)","287ce33850138bb94a49f5145849f215",true,"v",false,false,false],
 ["private.rfqh3_mark_dispatch_result_impl(uuid,boolean,text,text)","cfd0bfb98e5b4a29434aed279d57873e",true,"v",true,false,false],
 ["public.lr5_account_lifecycle_state()","c532788949af08c2dc32a42a4bb3f609",false,"s",true,false,true],
 ["public.lr5_current_legal_acceptance_state()","ddc188b0d8efce1a0e4545e628c5599c",false,"s",true,false,true]
];
const q=s=>"'"+s.replaceAll("'","''")+"'";
// Compare fixed catalog metadata before attempting the positive install.
// This is diagnostic only: a mismatch never modifies the expected values.
const dependencyProbe="SELECT jsonb_agg(jsonb_build_object('signature',v.sig,'actual',"+
 "CASE WHEN p.oid IS NULL THEN NULL ELSE jsonb_build_array(md5(p.prosrc),p.prosecdef,p.provolatile::text,has_function_privilege('authenticated',p.oid,'EXECUTE'),has_function_privilege('anon',p.oid,'EXECUTE'),has_function_privilege('service_role',p.oid,'EXECUTE'),pg_get_userbyid(p.proowner),p.proconfig) END,'expected',v.expected) order by v.sig) "+
 "FROM (VALUES "+dependencies.map(([sig,md5,definer,volatility,auth,anon,service])=>"("+q(sig)+","+q(JSON.stringify([md5,definer,volatility,auth,anon,service,"postgres",['search_path=""']]))+"::jsonb)").join(",")+") v(sig,expected) LEFT JOIN pg_proc p ON p.oid=to_regprocedure(v.sig);";
const ledger=["confirmations","delivery_claims","result_receipts","verified_intents","verified_events"];
const gate=["DO $b2_private_gate$ BEGIN",
 "IF current_database()<>'postgres' OR session_user<>'postgres' OR current_user<>'postgres' OR pg_is_in_recovery() THEN RAISE EXCEPTION 'E1B2_RUNTIME_TARGET' USING ERRCODE='55000'; END IF;",
 "IF (select count(*) from pg_proc p where left(p.proname,15)='super_ai1_e1b2_')<>1 OR to_regprocedure('private.super_ai1_e1b2_stamp_post()') IS NULL THEN RAISE EXCEPTION 'E1B2_RUNTIME_ALREADY_OR_PARTIAL' USING ERRCODE='55000'; END IF;",
 ...ledger.map(n=>"IF EXISTS(select 1 from "+prefix+n+") THEN RAISE EXCEPTION 'E1B2_LEDGER_NOT_EMPTY' USING ERRCODE='55000'; END IF;"),
 ...dependencies.map(([sig,md5,definer,volatility,auth,anon,service])=>
 "IF NOT EXISTS(select 1 from pg_proc p where p.oid=to_regprocedure("+q(sig)+") and md5(p.prosrc)="+q(md5)+" and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef="+definer+" and p.provolatile="+q(volatility)+" and p.proconfig=array['search_path=\"\"']::text[] and has_function_privilege('authenticated',p.oid,'EXECUTE')="+auth+" and has_function_privilege('anon',p.oid,'EXECUTE')="+anon+" and has_function_privilege('service_role',p.oid,'EXECUTE')="+service+") THEN RAISE EXCEPTION 'E1B2_RUNTIME_DEPENDENCY: "+sig+"' USING ERRCODE='55000'; END IF;"),
 "END $b2_private_gate$;"].join("\n");
const safe="pg_get_userbyid(p.proowner)='postgres' and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.grantee<>p.proowner) and not exists(select 1 from unnest(array['anon','authenticated','service_role']) r where has_function_privilege(r,p.oid,'EXECUTE'))";
const signatures=defs.map(d=>prefix+d.name+"("+d.args+")");
const post=["DO $b2_private_post$ BEGIN",
 ...defs.map((d,i)=>"IF NOT EXISTS(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.oid=to_regprocedure("+q(signatures[i])+") and n.nspname='private' and "+safe+" and p.prosecdef="+d.definer+" and 'search_path=\"\"'=any(p.proconfig)) THEN RAISE EXCEPTION 'E1B2_RUNTIME_ACL: "+d.name+"' USING ERRCODE='55000'; END IF;"),
 "IF (select count(*) from pg_proc p where left(p.proname,15)='super_ai1_e1b2_')<>25 THEN RAISE EXCEPTION 'E1B2_RUNTIME_UNEXPECTED_FUNCTION' USING ERRCODE='55000'; END IF;",
 "END $b2_private_post$;"].join("\n");
const pack=["-- SUPER-AI1 E.1.B.2.C.5.2.B2: private runtime review only.",
 "-- No operational migration identity, grants, routes, public/QA RPCs or legacy replacements.",
 storageGate,gate,...defs.flatMap((d,i)=>[d.text,"revoke all on function "+signatures[i]+" from public,anon,authenticated,service_role;"]),post,""].join("\n");
assert.equal((pack.match(/^create function private\.super_ai1_e1b2_/gm)||[]).length,24);
assert.doesNotMatch(pack,/^\s*(grant\s|create\s+(?:or\s+replace\s+)?function\s+public\.|create\s+table\s|alter\s+table\s|create\s+trigger\s|create\s+or\s+replace\s+function\s)/im);
assert.doesNotMatch(pack,/super_ai1_e1b2_\w*_qa\b/);
assert.throws(()=>once("xx","x",""),/duplicate exact anchor/);
const packagePath=path.join(tests,".super-ai1-private-runtime-review.sql");
writeFileSync(packagePath,pack,{flag:"wx"});
writeFileSync(splitPath,remainder);
// Use the CLI to allocate a provisional exact migration identity. Do not
// place the file in the canonical migrations directory or commit from CI.
const cliRoot=mkdtempSync(path.join(tmpdir(),"sss-b2-runtime-"));
try {
  execFileSync("supabase",["migration","new","--help"],{cwd:cliRoot,stdio:"ignore"});
  execFileSync("supabase",["migration","new","super_ai1_e1b2c52_private_runtime"],{cwd:cliRoot,stdio:"ignore",timeout:30000});
  const names=readdirSync(path.join(cliRoot,"supabase/migrations"));
  assert.equal(names.length,1);
  assert.match(names[0],/^\d{14}_super_ai1_e1b2c52_private_runtime\.sql$/);
  console.log("E1B2_PRIVATE_RUNTIME_CLI_IDENTITY="+names[0]+" blob="+createHash("sha1").update("blob "+Buffer.byteLength(pack)+"\0").update(pack).digest("hex")+" sha256="+sha(pack));
} finally {rmSync(cliRoot,{recursive:true,force:true});}


// Reuse the B1 real Auth/browser harness, but install and prove the private
// package in a distinct transaction BEFORE the disposable legacy/QA bridges.
const harnessPath=path.join(tests,"super-ai1-e1b2-runtime-split-local.mjs");
let harness=readFileSync(harnessPath,"utf8");
const inventorySQL="SELECT jsonb_build_object('core',(select coalesce(jsonb_agg(jsonb_build_array(n.nspname,p.proname,oidvectortypes(p.proargtypes),p.oid::text,("+safe+")) order by n.nspname,p.proname,oidvectortypes(p.proargtypes)),'[]'::jsonb) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where left(p.proname,15)='super_ai1_e1b2_'),"+
 "'legacy',(select md5(coalesce(string_agg(n.nspname||'.'||p.proname||':'||pg_get_functiondef(p.oid)||':'||coalesce(p.proacl::text,''),'|' order by n.nspname,p.proname,oidvectortypes(p.proargtypes)),'')) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.prokind='f' and n.nspname in ('private','public','rfqh_secure','rfqh_assisted_private') and left(p.proname,15)<>'super_ai1_e1b2_'),"+
 "'triggers',(select md5(coalesce(string_agg(pg_get_triggerdef(t.oid),'|' order by t.oid),'')) from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname like 'buyer_%' and not t.tgisinternal),"+
 "'counts',jsonb_build_array((select count(*) from public.buyer_rfq_campaigns),(select count(*) from public.buyer_rfq_suppliers),(select count(*) from public.buyer_rfq_dispatches),(select count(*) from public.buyer_rfq_dispatch_messages),(select count(*) from public.buyer_rfq_events)));";
const marker=" console.log('E1B2_SPLIT_STORAGE_PASS: exact separately installed DDL, missing/partial fail closed, no history rewrite');";
harness=once(harness,marker,marker+"\n"+[
 " const runtimePackage=readFileSync(new URL('./.super-ai1-private-runtime-review.sql',import.meta.url),'utf8');",
 " const runtimeInventory=()=>db("+JSON.stringify(inventorySQL)+");",
 " const dependencyRead=()=>db("+JSON.stringify(dependencyProbe)+");",
 " const originalDependencies=dependencyRead();",
 " assert.equal(originalDependencies.length,11);",
 " const fixtureDrift=originalDependencies.filter(x=>JSON.stringify(x.actual)!==JSON.stringify(x.expected));",
 " if(fixtureDrift.length){",
 "   const exact=['private.netpro1b_allowed_for(uuid,text,text)','private.netpro1b_europe_country(text)','private.netpro1b_module_role(text)'];",
 "   assert.deepEqual(fixtureDrift.map(x=>x.signature).sort(),exact);",
 "   for(const x of fixtureDrift){",
 "     assert.ok(Array.isArray(x.actual)&&x.actual[5]===true&&x.expected[5]===false);",
 "     const tightened=x.actual.slice();tightened[5]=false;",
 "     assert.deepEqual(tightened,x.expected,'Unexpected dependency difference; no normalization allowed');",
 "   }",
 "   sql('BEGIN;\\n'+guard+'\\nREVOKE EXECUTE ON FUNCTION '+exact.join(',')+' FROM service_role;\\nCOMMIT;');",
 "   console.log('E1B2_LOCAL_ACL_PARITY_PASS: tightened only three existing disposable-only service_role grants to the verified staging baseline');",
 " }",
 " const observedDependencies=dependencyRead();",
 " assert.equal(observedDependencies.length,11);",
 " const mismatch=observedDependencies.filter(x=>JSON.stringify(x.actual)!==JSON.stringify(x.expected));",
 " if(mismatch.length)console.log('E1B2_PRIVATE_RUNTIME_DEPENDENCY_MISMATCH '+JSON.stringify(mismatch));",
 " assert.equal(mismatch.length,0,'Exact staged dependency catalog differs from disposable catalog');",
 " console.log('E1B2_PRIVATE_RUNTIME_DEPENDENCIES_PASS: eleven exact fingerprints and permissions');",
 " const baselineRuntime=runtimeInventory();",
 " assert.equal(baselineRuntime.core.length,1);",
 " const wrappedPackage='BEGIN;\\n'+guard+'\\n'+runtimePackage;",
 " assert.throws(()=>sql('BEGIN;\\n'+guard+'\\nALTER FUNCTION private.netpro1b_module_role(text) SECURITY DEFINER;\\n'+runtimePackage+'\\nROLLBACK;'),/SQLSTATE=55000/);",
 " assert.deepEqual(runtimeInventory(),baselineRuntime,'Dependency drift rollback');",
 " sql(wrappedPackage+'\\nROLLBACK;');",
 " assert.deepEqual(runtimeInventory(),baselineRuntime,'Whole package rollback');",
 " sql(wrappedPackage+'\\nCOMMIT;');",
 " const installedRuntime=runtimeInventory();",
 " assert.equal(installedRuntime.core.length,25);assert.ok(installedRuntime.core.every(x=>x[0]==='private'&&x[4]===true));",
 " for(const k of ['legacy','triggers','counts'])assert.deepEqual(installedRuntime[k],baselineRuntime[k]);",
 " assert.deepEqual(storageSnapshot(),before,'Private installation altered storage');",
 " assert.throws(()=>sql(wrappedPackage+'\\nROLLBACK;'),/SQLSTATE=55000/);",
 " assert.deepEqual(runtimeInventory(),installedRuntime,'Replay changed runtime');",
 " for(const role of ['anon','authenticated','service_role'])assert.throws(()=>sql('BEGIN; SET LOCAL ROLE '+role+\"; SELECT private.super_ai1_e1b2_hash('synthetic'); ROLLBACK;\"),/SQLSTATE=42501/);",
 " assert.throws(()=>sql('BEGIN; SELECT private.super_ai1_e1b2_session(); ROLLBACK;'),/SQLSTATE=42501/);",
 " assert.equal(db(\"SELECT to_jsonb(private.super_ai1_e1b2_reduce_outcome(ARRAY['delivered','bounced'],false));\"),'conflict');",
 " assert.equal(db(\"SELECT to_jsonb(private.super_ai1_e1b2_reduce_outcome(ARRAY['delivered','delayed'],false));\"),'delivered');",
 " console.log('E1B2_PRIVATE_RUNTIME_INSTALL_PASS: 24 exact functions, 11 canonical fingerprints, owner-only ACL, dependency drift, rollback, replay, unchanged legacy and ledger; no operational admission');"
].join("\n"));
writeFileSync(harnessPath,harness);
// Improve only redacted diagnostics in the disposable checkout. Preserve the
// existing SQLSTATE parser and all assertions, never print raw stderr.
const fixturePath=path.join(tests,"super-ai1-entitlement-evidence-local.mjs");
let fixture=readFileSync(fixturePath,"utf8");
fixture=once(fixture,'"VERBOSITY=sqlstate"','"VERBOSITY=verbose"');
fixture=once(fixture,'(?:\\s|$)/.exec(r.stderr','(?::|\\s|$)/.exec(r.stderr');
fixture=once(fixture,'    throw new Error("Disposable SQL failed:',[
 '    const fixedGate=(r.stderr??"").match(/(?:ERROR|FATAL|PANIC):\\s+[0-9A-Z]{5}:\\s+(E1B2_RUNTIME_(?:TARGET|ALREADY_OR_PARTIAL|DEPENDENCY|ACL|UNEXPECTED_FUNCTION|STORAGE_PREREQUISITE)|E1B2_LEDGER_NOT_EMPTY)\\b/)?.[1];',
 '    if(fixedGate)console.log("E1B2_PRIVATE_RUNTIME_FIXED_GATE "+fixedGate);',
 '    throw new Error("Disposable SQL failed:'
].join("\n"));
writeFileSync(fixturePath,fixture);
console.log("E1B2_PRIVATE_RUNTIME_SOURCE_PASS: functions="+defs.length+" dependency_fingerprints="+dependencies.length+" sha256="+sha(pack)+" bytes="+Buffer.byteLength(pack));
