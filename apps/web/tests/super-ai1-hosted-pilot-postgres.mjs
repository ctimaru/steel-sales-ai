// Real disposable PostgreSQL only. No Gateway call, no hosted connection.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
import postgres from "postgres";
if(process.env.SUPER_AI1_ISOLATED_PG!=="1"||process.env.PGHOST!=="127.0.0.1"||
 !/^\d{1,5}$/.test(process.env.PGPORT??"")||process.env.VERCEL_ENV==="production")throw Error("ISOLATED_PG_REQUIRED");
const lib=n=>ts.transpileModule(readFileSync(new URL("../lib/"+n+".ts",import.meta.url),"utf8"),
 {compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText.replace('import "server-only";',"");
const url=s=>"data:text/javascript;base64,"+Buffer.from(s).toString("base64");
const ledgerURL=url(lib("super-ai1-committed-planner-ledger"));
const {createCommittedPlannerLedger,PLANNER_SQL}=await import(ledgerURL);
const {committedPlannerPostgresQuery}=await import(url(lib("super-ai1-postgres-driver")
 .replace('"postgres"',JSON.stringify(import.meta.resolve("postgres")))
 .replace('"./super-ai1-committed-planner-ledger"',JSON.stringify(ledgerURL))));
const common={host:"127.0.0.1",port:Number(process.env.PGPORT),database:"postgres",ssl:false,prepare:false,max:1,connect_timeout:3,onnotice:()=>{}};
const owner=postgres({...common,username:"postgres",password:"synthetic-local-only"});
const runtimePassword="isolated-synthetic-runtime-password-000000000";
const runtime=()=>postgres({...common,username:"sss_super_ai1_runtime",password:runtimePassword});
const uid=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const scope={organizationId:uid(1),userId:uid(2)},binding="b".repeat(64),packet="c".repeat(64);
const q=committedPlannerPostgresQuery(runtime),ledger=createCommittedPlannerLedger(q);
const request=(id,digest)=>({id,scope,digest,packetDigest:packet,credentialBinding:binding});
try{
 const before=await owner.unsafe("select rolcanlogin, rolsuper, rolbypassrls from pg_roles where rolname='sss_super_ai1_runtime'");
 assert.equal(before.length,1);assert.equal(before[0].rolcanlogin,false);assert.equal(before[0].rolsuper,false);assert.equal(before[0].rolbypassrls,false);
 // Test-only LOGIN/password; the review candidate must always remain NOLOGIN.
 await owner.unsafe("alter role sss_super_ai1_runtime login password 'isolated-synthetic-runtime-password-000000000'");
 const blocked=await ledger.reserve(request(uid(10),"d".repeat(64)));assert.equal(blocked,null);
 const auth=await owner.unsafe("select sss_super_ai1_pilot.authorize_trial($1,$2,$3,$4,$5,$6,$7,$8,$9,clock_timestamp()+interval '1 day',clock_timestamp()+interval '1 hour',5000000) as value",
  ["lwrrrphakpbjhbzljqhn",uid(3),uid(4),scope.organizationId,scope.userId,binding,packet,"a".repeat(64),"f".repeat(64)]);
 assert.equal(auth[0].value,true);
 const reserveResults=await Promise.all([ledger.reserve(request(uid(10),"d".repeat(64))),ledger.reserve(request(uid(11),"e".repeat(64)))]);
 assert.equal(reserveResults.filter(Boolean).length,1);const permit=reserveResults.find(Boolean);
 const claimToken=uid(20);assert.equal(await ledger.claim(permit,claimToken),true);assert.equal(await ledger.claim(permit,claimToken),false);
 const committed=await owner.unsafe("select state,claim_token from sss_super_ai1_pilot.attempts where id=$1",[permit.id]);
 assert.equal(committed[0].state,"sending");assert.equal(committed[0].claim_token,claimToken);
 const planDigest="9".repeat(64);
 const receipt={id:permit.id,digest:permit.digest,claimToken,outcome:"response_received",generationId:"synthetic-transport-receipt",usage:{inputTokens:900,outputTokens:180,totalTokens:1080},accepted:true,planDigest};
 assert.equal(await ledger.record(receipt),true);
 assert.equal(await ledger.consumeReview({scope:{...scope,userId:uid(99)},id:permit.id,planDigest,credentialBinding:binding}),false);
 assert.equal(await ledger.consumeReview({scope,id:permit.id,planDigest,credentialBinding:binding}),true);
 assert.equal(await ledger.consumeReview({scope,id:permit.id,planDigest,credentialBinding:binding}),false);
 const actual=await owner.unsafe("select state,actual_microusd,consumed_at is not null as consumed from sss_super_ai1_pilot.attempts where id=$1",[permit.id]);
 assert.equal(actual[0].state,"response_received");assert.equal(actual[0].actual_microusd,null);assert.equal(actual[0].consumed,true);
 assert.equal(await ledger.reserve(request(uid(12),"1".repeat(64))),null);
 const restricted=runtime();
 try{
  await assert.rejects(restricted.unsafe("select * from sss_super_ai1_pilot.attempts"),/permission denied/i);
  await assert.rejects(restricted.unsafe("select sss_super_ai1_pilot.pause_trial()"),/permission denied/i);
  await assert.rejects(restricted.unsafe("select sss_super_ai1_pilot.reconcile($1,$2,$3,$4,$5)",[permit.id,binding,"synthetic-transport-receipt",0,"1".repeat(64)]),/permission denied/i);
 }finally{await restricted.end({timeout:1});}
 // The runtime's effective privileges are rechecked every transaction.
 await owner.unsafe("create table public.synthetic_forbidden_data(id integer)");
 await owner.unsafe("grant select on public.synthetic_forbidden_data to sss_super_ai1_runtime");
 await assert.rejects(q(PLANNER_SQL.consume,[permit.id,scope.organizationId,scope.userId,planDigest,binding]),/planner_database_unavailable/);
 await owner.unsafe("revoke select on public.synthetic_forbidden_data from sss_super_ai1_runtime");
 assert.equal(await ledger.consumeReview({scope,id:permit.id,planDigest,credentialBinding:binding}),false);
 // Owner/maintenance credentials must never pass the runtime identity guard.
 const ownerQuery=committedPlannerPostgresQuery(()=>postgres({...common,username:"postgres",password:"synthetic-local-only"}));
 await assert.rejects(ownerQuery(PLANNER_SQL.consume,[permit.id,scope.organizationId,scope.userId,planDigest,binding]),/planner_database_unavailable/);
 // Reconciliation is an owner operation. These amounts are synthetic fixtures.
 const reconcile=async(bindingValue,generation,cost)=>owner.unsafe("select sss_super_ai1_pilot.reconcile($1,$2,$3,$4,$5) as value",[permit.id,bindingValue,generation,cost,"2".repeat(64)]);
 assert.equal((await reconcile("0".repeat(64),"synthetic-transport-receipt",0.03))[0].value,false);
 assert.equal((await reconcile(binding,"foreign-receipt",0.03))[0].value,false);
 assert.equal((await reconcile(binding,"synthetic-transport-receipt",0.03))[0].value,true);
 assert.equal((await reconcile(binding,"synthetic-transport-receipt",0.03))[0].value,false);
 const summary=await owner.unsafe("select organization_id,user_id,count(*)::int as attempts,sum(input_tokens)::int as input,sum(output_tokens)::int as output,sum(actual_microusd)::int as cost from sss_super_ai1_pilot.attempts group by organization_id,user_id");
 assert.equal(summary.length,1);
 assert.deepEqual(summary[0],{organization_id:scope.organizationId,user_id:scope.userId,attempts:1,input:900,output:180,cost:30000});
 const policy=await owner.unsafe("select enabled,overrun from sss_super_ai1_pilot.policy");
 assert.deepEqual(policy[0],{enabled:false,overrun:true});
 assert.equal(await ledger.reserve(request(uid(30),"3".repeat(64))),null);
 console.log("SUPER_AI1_SYNTHETIC_COST_RECONCILIATION_PASS: attributed usage, duplicate receipt denied, overrun pauses admission");
 console.log("SUPER_AI1_D4C2B_REAL_COMMITTED_PG_PASS");
}finally{
 // Never leave the fixture role enabled, even on assertion failure.
 await owner.unsafe("alter role sss_super_ai1_runtime nologin password null").catch(()=>{});
 await owner.end({timeout:1});
}
