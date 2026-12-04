// G2.B2 initial pilot: actual PostgreSQL, actual PREPARE/COMMIT transport,
// synthetic owner RPCs and Gateway HTTP only. Never connect to hosted DB.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {randomUUID,createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import ts from "typescript";
import {fixture} from "./net-eu-engine1-g1-fixture.mjs";
import {prepareSql,privateQuery} from "../scripts/net-eu-engine1-g2b2-pilot.mjs";
assert.equal(process.env.EU_G2B2_LOCAL_SQL,"1");assert.equal(process.env.PGHOST,"127.0.0.1");
assert.equal(process.env.PGDATABASE,"eu_g2b2_test");assert.equal(process.env.PGUSER,"postgres");
assert.notEqual(process.env.G2B2_PROTECTED_LAUNCH,"1");
const require=createRequire(import.meta.url),modules=new Map();
function load(name){
 if(modules.has(name))return modules.get(name);
 const src=fs.readFileSync(new URL("../lib/"+name+".ts",import.meta.url),"utf8");
 const js=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
 const mod={exports:{}};
 new Function("require","module","exports",js)(id=>id.startsWith("./net-eu-engine1-")?load(path.basename(id)):require(id),mod,mod.exports);
 modules.set(name,mod.exports);return mod.exports;
}
const {parsePilotAttestation,readPilotOwner,planPilot,executePilot,PILOT_SQL,STAGING_REF}=load("net-eu-engine1-reasoning-pilot");
const {REASONING_VERSION,MODEL_CANDIDATE}=load("net-eu-engine1-reasoning");
const hash=x=>createHash("sha256").update(x).digest("hex");
const key="synthetic-key-not-real",owner="00000000-0000-4000-8000-000000000101",binding=hash(key);
const pub="sb_publishable_synthetic000000",token="synthetic.owner.session";
function attestation(){
 const n=Date.now();
 return {contract:"net-eu-g2b2-provider-attestation-v1",team:"team_UOHjmeMwmplUldDocZfjBmns",keyId:"synthetic-key-id",keySha256:binding,
  budgetUsd:"5.00",period:"monthly",byok:false,zdr:true,noTraining:true,noRewrite:true,model:MODEL_CANDIDATE,provider:"openai",
  checkedAt:new Date(n-1000).toISOString(),attestedUntil:new Date(n+3600000).toISOString(),trialExpiresAt:new Date(n+86400000).toISOString(),
  evidenceSha256:hash("synthetic provider attestation"),approvalId:randomUUID(),requestId:randomUUID()};
}
function sql(s){
 return execFileSync("psql",["-X","-qAt","-w","-v","ON_ERROR_STOP=1"],{input:s,encoding:"utf8",timeout:18000}).trim();
}
function reset(){
 sql("TRUNCATE private.net_eu_engine1_ai_reservations,private.net_eu_engine1_ai_policy_events,private.net_eu_engine1_ai_policy,private.net_eu_engine1_ai_trials; INSERT INTO private.net_eu_engine1_ai_policy DEFAULT VALUES;");
}
function budget(){
 return JSON.parse(sql("BEGIN READ ONLY; SET LOCAL ROLE authenticated; SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000101'; SELECT public.net_eu_engine1_owner_ai_budget(); ROLLBACK;"));
}
function state(){return JSON.parse(sql("SELECT jsonb_build_object('enabled',enabled,'revision',revision,'trials',(SELECT count(*) FROM private.net_eu_engine1_ai_trials),'reservations',(SELECT count(*) FROM private.net_eu_engine1_ai_reservations)) FROM private.net_eu_engine1_ai_policy WHERE singleton;"));}
function setup({alter,query=privateQuery,gatewayFailure=false}={}){
 const a=attestation(),expire=new Date(Date.now()+3600000).toISOString();
 let calls=0,reads=0;
 const options={query,attestation:a,gatewayKey:key,publishableKey:pub,accessToken:token,toolingSha:"b".repeat(40),
 ownerTransport:async (url,init)=>{
  reads++;assert.ok(url.startsWith("https://"+STAGING_REF+".supabase.co/"));assert.equal(init.redirect,"error");assert.equal(init.headers.apikey,pub);assert.equal(init.headers.Authorization,"Bearer "+token);
  const f=fixture(),n=new Date(),stamp=n.toISOString();
  f.monitor.observed_at=stamp;f.operations.observed_at=stamp;f.intelligence.observed_at=stamp;
  f.monitor.periodic.expires_at=expire;f.intelligence.italy.queue.expires_at=expire;f.intelligence.italy.publications.auto3_expires_at=expire;
  for(let i=0;i<7;i++)f.monitor.history[i].day=new Date(n.getTime()-(6-i)*86400000).toISOString().slice(0,10);
  const d=Date.parse(new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Rome",year:"numeric",month:"2-digit",day:"2-digit"}).format(n)+"T00:00:00Z");
  for(let i=0;i<7;i++){const day=new Date(d-(6-i)*86400000).toISOString().slice(0,10);f.intelligence.italy.publications.history[i].day=day;f.intelligence.romania.publications.history[i].day=day;}
  const values={"/auth/v1/user":{id:owner},"is_platform_superadmin":true,"net_eu_engine1_owner_monitor":f.monitor,
    "net_eu_engine1_owner_operations":f.operations,"net_eu_engine1_owner_intelligence":f.intelligence};
  const name=url.endsWith("/auth/v1/user")?"/auth/v1/user":url.split("/").at(-1);
  let v=name==="net_eu_engine1_owner_ai_budget"?budget():values[name];
  assert.notEqual(v,undefined);v=alter?alter(name,v):v;
  return new Response(JSON.stringify(v));
 },
 gatewayTransport:async(url,init)=>{
  calls++;assert.equal(url,"https://ai-gateway.vercel.sh/v1/chat/completions");assert.equal(init.redirect,"error");
  assert.equal(sql("SELECT state FROM private.net_eu_engine1_ai_reservations"),"sending");
  if(gatewayFailure)throw Error("synthetic timeout");
  const b=JSON.parse(init.body),p=JSON.parse(b.messages[1].content);assert.equal(b.model,MODEL_CANDIDATE);assert.equal(b.tools,undefined);
  assert.doesNotMatch(JSON.stringify(p),/synthetic.owner.session|synthetic-key-not-real/);
  const result={contract:REASONING_VERSION,digest:p.digest,order:p.packet.entries.map(e=>e.id),relations:p.packet.relations.slice(0,2).map(r=>r.id)};
  return new Response(JSON.stringify({id:"synthetic-generation-"+a.requestId,model:MODEL_CANDIDATE,choices:[{finish_reason:"stop",message:{role:"assistant",content:JSON.stringify(result)}}],usage:{prompt_tokens:800,completion_tokens:100,total_tokens:900}}));
 }};
 return {options,a,calls:()=>calls,reads:()=>reads};
}
test("G2B2 attestation binds dedicated key, exact scope and short expiry; invalid evidence fails closed",()=>{
 const a=attestation();assert.equal(parsePilotAttestation(a,key,new Date()).approvalId,a.approvalId);
 for(const mutate of [x=>x.team="wrong",x=>x.keySha256="a".repeat(64),x=>x.budgetUsd="10.00",x=>x.byok=true,x=>x.zdr=false,
  x=>x.noTraining=false,x=>x.noRewrite=false,x=>x.provider="azure",x=>x.model="other/model",x=>x.extra="secret",
  x=>x.attestedUntil=new Date(Date.now()-1000).toISOString(),x=>x.checkedAt=new Date(Date.now()+10000).toISOString(),
  x=>x.trialExpiresAt=new Date(Date.now()+8*86400000).toISOString(),x=>x.requestId=x.approvalId]){
  const v=structuredClone(a);mutate(v);assert.throws(()=>parsePilotAttestation(v,key,new Date()));
 }
 assert.throws(()=>parsePilotAttestation(a,"different-key",new Date()),/CREDENTIAL_BINDING/);
});
test("G2B2 fixed PREPARE transport rejects arbitrary SQL and encodes values; real catalog unchanged",async()=>{
 assert.throws(()=>prepareSql("SELECT 1",[]),/SQL_NOT_ALLOWED/);
 assert.throws(()=>prepareSql(PILOT_SQL.pause,[]),/SQL_NOT_ALLOWED/);
 const malicious="'; DROP TABLE private.net_eu_engine1_ai_policy; --";
 const prepared=prepareSql(PILOT_SQL.receipt,[malicious]);
 assert.match(prepared,/PREPARE g2b_pilot\(uuid\)/);assert.doesNotMatch(prepared,/DROP TABLE/);
 assert.match(prepared,/BEGIN READ ONLY/);assert.match(prepared,/COMMIT;/);
 assert.throws(()=>privateQuery(PILOT_SQL.receipt,[malicious]),/PRIVATE_LEDGER_QUERY_FAILED/);
 assert.equal(state().revision,0);
});
test("G2B2 PLAN reads real ledger, no paid calls; rejects stale owner budget, wrong owner, missing evidence and changed manifest",async()=>{
 reset();
 const {options,calls}=setup();
 const p=await planPilot(options);
 assert.match(p.manifest,/^[a-f0-9]{64}$/);assert.equal(calls(),0);assert.equal(state().trials,0);
 await assert.rejects(executePilot(options,"0".repeat(64)),/PLAN_CHANGED/);
 assert.equal(state().trials,0);
 for(const alter of [
  (n,v)=>n==="is_platform_superadmin"?false:v,
  (n,v)=>n==="net_eu_engine1_owner_ai_budget"?{...v,observed_at:"2020-01-01T00:00:00Z"}:v,
  (n,v)=>n==="net_eu_engine1_owner_monitor"?null:v
 ]){const x=setup({alter});await assert.rejects(planPilot(x.options));assert.equal(x.calls(),0);}
 const x=setup();await assert.rejects(readPilotOwner({...x.options,publishableKey:"sb_secret_wrong"}),/OWNER_SESSION_REQUIRED/);
 assert.equal(state().trials,0);
 console.log("EU_G2B2_PLAN_PASS: read-only plan, target and attestation, fresh owner evidence, changed manifest denied");
});
test("G2B2 one-shot executes real committed authorize/reserve/claim/record/pause with mock provider only",async()=>{
 reset();const {options,a,calls}=setup(),p=await planPilot(options);
 const result=await executePilot(options,p.manifest);
 assert.equal(result.mode,"model");assert.equal(result.accepted,true);assert.equal(result.pauseConfirmed,true);assert.equal(result.receiptState,"response_received");
 assert.equal(result.actualCost,"not_reconciled");assert.equal(result.requiresMaintenance,true);assert.equal(calls(),1);
 assert.deepEqual(state(),{enabled:false,revision:2,trials:1,reservations:1});
 assert.equal(budget().unresolved,1);assert.equal(budget().month_confirmed_microusd,0);
 await assert.rejects(executePilot(options,p.manifest),/LEDGER_NOT_PRISTINE/);
 const newer=setup();await assert.rejects(planPilot(newer.options),/LEDGER_NOT_PRISTINE/);assert.equal(newer.calls(),0);
 assert.equal(calls(),1);
 const id=sql("SELECT id FROM private.net_eu_engine1_ai_reservations"),gen="synthetic-generation-"+a.requestId;
 assert.match(id,/^[a-f0-9-]{36}$/);assert.match(gen,/^[a-z0-9-]+$/);
 // Fixture-only manual authoritative-cost stand-in. Not a real provider charge.
 assert.equal(sql("SELECT private.net_eu_engine1_ai_reconcile('"+id+"','"+gen+"','"+binding+"',0.0042,'"+hash("synthetic cost evidence")+"');"),"t");
 assert.equal(budget().month_confirmed_microusd,4200);assert.equal(budget().state,"paused");
 await assert.rejects(planPilot(options),/LEDGER_NOT_PRISTINE/);
 console.log("EU_G2B2_ONESHOT_PASS: commit-before-send, one accepted result, pause, no replay even after reconciliation");
});
test("G2B2 uncertain network result leaves reserve held and pauses, no second send",async()=>{
 reset();const {options,calls}=setup({gatewayFailure:true}),p=await planPilot(options);
 const result=await executePilot(options,p.manifest);
 assert.equal(result.mode,"rules");assert.equal(result.receiptState,"uncertain");assert.equal(result.pauseConfirmed,true);assert.equal(result.accepted,false);
 assert.equal(calls(),1);assert.equal(budget().unresolved,1);assert.equal(budget().month_confirmed_microusd,0);
 await assert.rejects(executePilot(options,p.manifest),/LEDGER_NOT_PRISTINE/);
 console.log("EU_G2B2_UNCERTAIN_PASS: mock timeout held and paused, no replay");
});
test("G2B2 lost authorization acknowledgement cannot trigger any provider call or fresh trial",async()=>{
 reset();const q=async(s,p)=>{const r=await privateQuery(s,p);if(s===PILOT_SQL.authorize)throw Error("synthetic lost commit response");return r;};
 const {options,calls}=setup({query:q}),p=await planPilot(options);
 await assert.rejects(executePilot(options,p.manifest),/synthetic lost commit response/);
 assert.equal(calls(),0);assert.equal(state().trials,1);assert.equal(state().reservations,0);
 await assert.rejects(planPilot(options),/LEDGER_NOT_PRISTINE/);
 // Explicit isolated maintenance pause, no automatic authorization retry.
 assert.equal((await privateQuery(PILOT_SQL.pause,[1])).rows[0].value,true);
 console.log("EU_G2B2_LOST_AUTH_PASS: committed authorization loss blocks all retries");
});
