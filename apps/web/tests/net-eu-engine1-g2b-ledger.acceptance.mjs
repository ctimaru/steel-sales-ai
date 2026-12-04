// Real disposable PostgreSQL ledger + mock HTTP provider. Never use hosted DB.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {randomUUID,createHash} from "node:crypto";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import ts from "typescript";
import {fixture} from "./net-eu-engine1-g1-fixture.mjs";
const require=createRequire(import.meta.url),exec=promisify(execFile);
assert.equal(process.env.EU_G2B_LOCAL_SQL,"1");
assert.equal(process.env.PGHOST,"127.0.0.1");assert.equal(process.env.PGDATABASE,"eu_g2b_test");
assert.equal(process.env.PGUSER,"postgres");
const modules=new Map();
function load(name){
 if(modules.has(name))return modules.get(name);
 const src=fs.readFileSync(new URL("../lib/"+name+".ts",import.meta.url),"utf8");
 const js=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
 const mod={exports:{}};
 const resolve=id=>id.startsWith("./net-eu-engine1-")?load(path.basename(id)):require(id);
 new Function("require","module","exports",js)(resolve,mod,mod.exports);modules.set(name,mod.exports);return mod.exports;
}
const {evaluateSpecialists}=load("net-eu-engine1-specialists");
const {prepareReasoning,semanticDigest,REASONING_VERSION,MODEL_CANDIDATE}=load("net-eu-engine1-reasoning");
const {runControlledReasoning}=load("net-eu-engine1-reasoning-ledger");
const {parseAiBudget}=load("net-eu-engine1-ai-budget");
const hash=x=>createHash("sha256").update(x).digest("hex");
const binding="c".repeat(64),evidence="e".repeat(64);
async function sql(statement){
 const {stdout}=await exec("psql",["-X","-qAt","-v","ON_ERROR_STOP=1","-c",statement],{maxBuffer:128*1024});
 return stdout.trim();
}
const literal=v=>v===null?"NULL":"convert_from(decode('"+Buffer.from(String(v),"utf8").toString("hex")+"','hex'),'UTF8')";
async function query(statement,params){
 // Test-only safe parameterization via UTF-8 hex; the production boundary
 // requires a real parameterized owner connection. No raw user SQL.
 const expanded=statement.replace(/\$(\d+)/g,(_,n)=>{assert.ok(+n<=params.length);return literal(params[+n-1]);});
 const out=await sql("SELECT to_jsonb(q.value)::text FROM ("+expanded+") q");
 return {rows:[{value:out?JSON.parse(out):null}]};
}
async function scalar(statement,parameters=[]){return (await query(statement,parameters)).rows[0].value;}
async function ownerRead(){
 const out=await sql("BEGIN READ ONLY; SET LOCAL ROLE authenticated; SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000101'; SELECT public.net_eu_engine1_owner_ai_budget(); ROLLBACK;");
 const parsed=parseAiBudget(JSON.parse(out));assert.ok(parsed);return parsed;
}
const reserveSql="SELECT private.net_eu_engine1_ai_reserve($1::uuid,$2::text,$3::text,$4::timestamptz,$5::text) AS value";
const claimSql="SELECT private.net_eu_engine1_ai_claim($1::uuid,$2::text,$3::text) AS value";
const recordSql="SELECT private.net_eu_engine1_ai_record($1::uuid,$2::text,$3::uuid,$4::text,$5::text,$6::bigint,$7::bigint,$8::boolean) AS value";
const reconcileSql="SELECT private.net_eu_engine1_ai_reconcile($1::uuid,$2::text,$3::text,$4::numeric,$5::text) AS value";
const validUntil=()=>new Date(Date.now()+240000).toISOString();
function freshReport(change=0,t=new Date()){
 const f=fixture(),stamp=t.toISOString(),expiry=new Date(t.getTime()+3600000).toISOString();
 f.monitor.observed_at=stamp;f.operations.observed_at=stamp;f.intelligence.observed_at=stamp;
 f.monitor.periodic.expires_at=expiry;f.intelligence.italy.queue.expires_at=expiry;
 f.intelligence.italy.publications.auto3_expires_at=expiry;
 f.intelligence.italy.queue.claimed_domains_today+=change;
 return evaluateSpecialists(f,t);
}
function response(init,id){
 const b=JSON.parse(init.body),p=JSON.parse(b.messages[1].content);
 assert.equal(b.model,MODEL_CANDIDATE);assert.equal(b.tools,undefined);assert.equal(b.stream,false);
 return new Response(JSON.stringify({id,model:MODEL_CANDIDATE,choices:[{finish_reason:"stop",message:{role:"assistant",
  content:JSON.stringify({contract:REASONING_VERSION,digest:p.digest,order:p.packet.entries.map(e=>e.id),relations:p.packet.relations.slice(0,2).map(r=>r.id)})}}],
  usage:{prompt_tokens:800,completion_tokens:100,total_tokens:900}}));
}
const reset=()=>sql("TRUNCATE private.net_eu_engine1_ai_reservations"); // isolated only
const row=()=>sql("SELECT to_jsonb(r) FROM private.net_eu_engine1_ai_reservations r ORDER BY reserved_at DESC LIMIT 1").then(JSON.parse);
test("G2.B real concurrent reserve and claim serialize one send across sessions",async()=>{
 const permits=await Promise.all([0,1].map(i=>scalar(reserveSql,[randomUUID(),hash("digest"+i),hash("semantic"+i),validUntil(),binding])));
 assert.equal(permits.filter(Boolean).length,1);const p=permits.find(Boolean);
 const tokens=await Promise.all([0,1].map(()=>scalar(claimSql,[p.id,p.digest,binding])));
 assert.equal(tokens.filter(Boolean).length,1);
 assert.equal(await scalar(recordSql,[p.id,p.digest,tokens.find(Boolean),"uncertain",null,null,null,false]),true);
 assert.equal(await scalar(reserveSql,[randomUUID(),hash("next"),hash("next"),validUntil(),binding]),null);
 assert.equal(await scalar(reconcileSql,[p.id,"gen-concurrent",binding,"0.001",evidence]),true);
 assert.equal(await sql("SELECT count(*) FROM private.net_eu_engine1_ai_reservations"),"1");
 await reset();
 console.log("EU_G2B_CONCURRENCY_PASS: independent sessions one reservation, one claim, no unresolved bypass");
});
test("G2.B durable bridge records response before model result; actual cost stays unknown until reconciliation",async()=>{
 const report=freshReport(),p=prepareReasoning(report,new Date());assert.ok(p);
 const a=prepareReasoning(freshReport(0,new Date(Date.now()-1000)),new Date());assert.ok(a);
 assert.notEqual(a.digest,p.digest);assert.equal(semanticDigest(a),semanticDigest(p));
 const changed=prepareReasoning(freshReport(1),new Date());assert.notEqual(semanticDigest(changed),semanticDigest(p));
 let sent=0;const requestId=randomUUID();
 const agenda=await runControlledReasoning(report,{query,requestId,credentialBinding:binding,gatewayKey:"synthetic-key-not-real",
  transport:async (url,init)=>{sent++;assert.equal(url,"https://ai-gateway.vercel.sh/v1/chat/completions");const r=await row();assert.equal(r.state,"sending");assert.ok(r.claim_token);return response(init,"gen-bridge");}});
 assert.equal(sent,1);assert.equal(agenda.mode,"model");
 let r=await row();assert.equal(r.state,"response_received");assert.equal(r.accepted,true);assert.equal(r.actual_cost_usd,null);
 const held=await ownerRead();assert.equal(held.state,"held");assert.equal(held.unresolved,1);assert.equal(held.month_confirmed_microusd,0);
 fs.writeFileSync(path.join(process.env.RUNNER_TEMP,"eu-g2b-held.json"),JSON.stringify(held));
 const deny=async f=>runControlledReasoning(f,{query,requestId:randomUUID(),credentialBinding:binding,gatewayKey:"synthetic-key-not-real",transport:async()=>{sent++;throw Error("unexpected send");}});
 assert.equal((await deny(freshReport(2))).mode,"rules");assert.equal(sent,1);
 assert.equal(await scalar(reconcileSql,[r.id,"gen-bridge",binding,"0.00323456789",evidence]),true);
 const confirmed=await ownerRead();assert.equal(confirmed.month_confirmed_microusd,3235);assert.equal(confirmed.unresolved,0);assert.equal(confirmed.state,"authorized");
 fs.writeFileSync(path.join(process.env.RUNNER_TEMP,"eu-g2b-confirmed.json"),JSON.stringify(confirmed));
 assert.equal((await deny(freshReport())).state,"reservation_unavailable");assert.equal(sent,1);
 assert.equal(await sql("SELECT count(*) FROM private.net_eu_engine1_ai_reservations"),"1");
 assert.doesNotMatch(JSON.stringify(r),/synthetic-key-not-real|messages|response_format|raw_response/);
 console.log("EU_G2B_DURABLE_BRIDGE_PASS: actual SQL reserve, commit-before-send, receipt, verified reconciliation, stable semantic dedup");
 await reset();
});
test("G2.B ambiguous committed claim and network failure keep cost held; no repeat send",async()=>{
 let sent=0;
 const ambiguousQuery=async (statement,params)=>{
  const result=await query(statement,params);
  if(statement.includes("ai_claim("))throw new Error("synthetic lost database response");
  return result;
 };
 const a=await runControlledReasoning(freshReport(),{query:ambiguousQuery,requestId:randomUUID(),credentialBinding:binding,
  gatewayKey:"synthetic-key-not-real",transport:async()=>{sent++;throw Error("unexpected send");}});
 assert.equal(a.state,"settlement_unverified");assert.equal(sent,0);
 assert.equal((await row()).state,"sending");assert.equal((await ownerRead()).unresolved,1);
 await reset(); // isolated only
 const b=await runControlledReasoning(freshReport(),{query,requestId:randomUUID(),credentialBinding:binding,
  gatewayKey:"synthetic-key-not-real",transport:async()=>{sent++;throw Error("synthetic network timeout");}});
 assert.equal(b.state,"provider_unavailable");assert.equal(sent,1);
 assert.equal((await row()).state,"uncertain");assert.equal((await ownerRead()).unresolved,1);
 const c=await runControlledReasoning(freshReport(1),{query,requestId:randomUUID(),credentialBinding:binding,
  gatewayKey:"synthetic-key-not-real",transport:async()=>{sent++;throw Error("unexpected send");}});
 assert.equal(c.state,"reservation_unavailable");assert.equal(sent,1);
 await reset();
 console.log("EU_G2B_UNCERTAIN_PASS: committed claim response loss and timeout retain budget, no retry");
});
test("G2.B owner aggregate parser rejects invented zero, malformed caps and raw identifiers",async()=>{
 const v=await ownerRead();assert.equal(v.state,"authorized");
 for(const mutation of [x=>x.unresolved=2,x=>x.monthly_cap_microusd=10000000,x=>x.daily_cap=6,x=>x.month_confirmed_microusd=-1,
  x=>x.unresolved_microusd=25000,x=>x.enabled=false,x=>x.actual_cost_basis="estimate",x=>delete x.month_confirmed_microusd]){
  const x=structuredClone(v);mutation(x);assert.equal(parseAiBudget(x),null);
 }
 const x={...v,credential_binding:"private",generation_id:"secret"};
 assert.doesNotMatch(JSON.stringify(parseAiBudget(x)),/private|secret/);
 const page=fs.readFileSync(new URL("../app/(italian)/(platform)/platform/company-discovery/europe/page.tsx",import.meta.url),"utf8");
 assert.ok(page.indexOf("await requirePlatformSuperadmin()")<page.indexOf('client.rpc("net_eu_engine1_owner_ai_budget")'));
 assert.match(page,/Promise.allSettled/);assert.doesNotMatch(page,/runControlledReasoning|reasoning-ledger|reasoning-gateway|AI_GATEWAY_API_KEY|ai_reserve|ai_claim/);
});
