import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
import {fixture,now,observed} from "./net-eu-engine1-g1-fixture.mjs";
const read=p=>fs.readFileSync(new URL(p,import.meta.url),"utf8");
async function load(file){
 const js=ts.transpileModule(read("../lib/"+file+".ts"),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
 return import("data:text/javascript;base64,"+Buffer.from(js).toString("base64"));
}
const {evaluateSpecialists,TRIAGE}=await load("net-eu-engine1-specialists");
const {parseEuMonitor}=await load("net-eu-engine1-monitor");
const {parseOperationsState}=await load("net-eu-engine1-operations");
const {parseOperationalIntelligence}=await load("net-eu-engine1-intelligence");
function decoded(f){
 return {monitor:parseEuMonitor(f.monitor),operations:parseOperationsState(f.operations),intelligence:parseOperationalIntelligence(f.intelligence)};
}
function evaluate(f=fixture(),clock=now){return evaluateSpecialists(decoded(f),clock);}
const ids=r=>r.agents.flatMap(a=>a.findings.map(f=>f.id));
const agent=(r,a)=>r.agents.find(x=>x.agent===a);
test("three specialists use actual decoded contracts, produce deterministic bounded evidence",()=>{
 const f=fixture(),d=decoded(f);assert.ok(d.monitor&&d.operations&&d.intelligence);
 const r=evaluate(f);assert.equal(r.mode,"shadow_rules");assert.equal(r.agents.length,3);
 assert.deepEqual(evaluate(f),r);
 assert.ok(ids(r).includes("it-queue-empty"));assert.ok(ids(r).includes("ro-ready-empty"));
 assert.ok(ids(r).includes("it-low-identity-support"));assert.ok(ids(r).includes("de-native-failures"));
 assert.ok(ids(r).includes("de-backlog-pressure"));
 assert.equal(agent(r,"quality").omitted,1);
 assert.equal(agent(r,"discovery").findings[0].priority,"P0");
 for(const a of r.agents){assert.ok(a.findings.length<=3);for(const x of a.findings){assert.ok(x.evidence.length>0);for(const e of x.evidence){assert.equal(e.observedAt,observed);assert.ok(e.metric);assert.ok(["F1","F2","F3"].includes(e.source));}}}
});
test("no evidence, stale, future or invalid source cannot become actionable",()=>{
 const r=evaluateSpecialists({monitor:null,operations:null,intelligence:null},now);
 assert.equal(r.totalFindings,0);assert.ok(r.agents.every(a=>a.status==="unavailable"));
 const f=fixture();f.intelligence.observed_at="2026-12-04T14:10:00Z";
 let v=evaluate(f);assert.equal(v.sources.F3.status,"stale");assert.ok(!ids(v).some(id=>id.startsWith("it-")));
 f.monitor.observed_at="2026-12-04T14:24:00Z";v=evaluate(f);assert.equal(v.sources.F1.status,"future");assert.equal(v.totalFindings,0);
 const malformed=fixture();malformed.intelligence.italy.queue.waiting=-1;assert.equal(evaluate(malformed).sources.F3.status,"missing");
});
test("queue empty versus in-flight work, healthy supply, exhausted or expired cap",()=>{
 let f=fixture();f.intelligence.italy.queue.claimed=1;
 assert.ok(ids(evaluate(f)).includes("it-queue-low"));assert.ok(!ids(evaluate(f)).includes("it-queue-empty"));
 f=fixture();f.intelligence.italy.queue.waiting=490;assert.ok(!ids(evaluate(f)).includes("it-queue-low"));
 f=fixture();f.intelligence.italy.queue.waiting=489;assert.ok(ids(evaluate(f)).includes("it-queue-low"));
 f=fixture();f.intelligence.italy.queue.claimed_domains_today=5000;assert.ok(!ids(evaluate(f)).some(id=>id.startsWith("it-queue")));
 f=fixture();f.intelligence.italy.queue.expires_at="2026-12-04T14:23:15Z";assert.ok(!ids(evaluate(f)).some(id=>id.startsWith("it-queue")));
 f=fixture();f.intelligence.italy.queue.policy_active=false;assert.ok(!ids(evaluate(f)).some(id=>id.startsWith("it-queue")));
});
test("EU recommendation requires live, fresh coherent policy and downstream capacity",()=>{
 for(const change of [f=>f.operations=null,f=>f.operations.periodic_enabled=false,f=>f.operations.cycle_cap=5,
  f=>f.operations.observed_at="2026-12-04T14:21:30Z",f=>f.monitor.periodic.expires_at="2026-12-04T14:23:15Z",
  f=>f.monitor.periodic.state="shadow",f=>f.monitor.cron=null,f=>f.monitor.cron.state="configuration_conflict",f=>f.monitor.periodic.global_enabled=false,
  f=>f.monitor.markets[0].activation_ready=false,f=>f.monitor.markets[0].route_remaining=0,
  f=>f.monitor.markets[0].handoff_remaining=0,f=>f.monitor.markets[0].shared_intake_remaining=0,
  f=>f.monitor.markets[0].crawl_remaining=0,f=>f.monitor.markets[0].inflight=10,
  f=>f.monitor.markets[0].backlog=20]){
  const f=fixture();change(f);assert.ok(!ids(evaluate(f)).includes("ro-ready-empty"));
 }
 const f=fixture();f.operations.periodic_enabled=false;assert.ok(ids(evaluate(f)).includes("eu-config-drift"));
});
test("quality samples and boundary percentages, not company conversion or cross-market scoring",()=>{
 let f=fixture();f.intelligence.italy.reviews={...f.intelligence.italy.reviews,reviews_24h:19,supported_24h:0,needs_human_24h:19,blocked_24h:0};
 f.intelligence.romania.native={...f.intelligence.romania.native,finished_24h:19,supported_24h:0,failures_24h:19,duration_samples_24h:19};
 f.intelligence.germany.native=null;
 let r=evaluate(f);assert.equal(agent(r,"quality").findings.length,0);assert.equal(agent(r,"quality").limitations.length,3);
 f=fixture();f.intelligence.italy.reviews={...f.intelligence.italy.reviews,reviews_24h:20,supported_24h:10,needs_human_24h:10,blocked_24h:0};
 f.intelligence.romania.native={...f.intelligence.romania.native,supported_24h:10,failures_24h:5};
 assert.ok(!ids(evaluate(f)).includes("it-low-identity-support"));assert.ok(!ids(evaluate(f)).some(id=>id.startsWith("ro-native")));
 f.intelligence.romania.native.failures_24h=6;assert.ok(ids(evaluate(f)).includes("ro-native-failures"));
});
test("safety circuit, quota and expiry take precedence; no autonomous action",()=>{
 let f=fixture();f.monitor.periodic.state="circuit_open";let r=evaluate(f);
 assert.equal(agent(r,"capacity").findings[0].id,"eu-safety-gate");assert.ok(!ids(r).includes("ro-ready-empty"));
 f=fixture();f.monitor.cron.state="configuration_conflict";assert.ok(ids(evaluate(f)).includes("eu-safety-gate"));assert.ok(!ids(evaluate(f)).includes("ro-ready-empty"));
 f=fixture();f.monitor.periodic.expires_at="2026-12-04T14:23:10Z";assert.ok(ids(evaluate(f)).includes("eu-policy-expired"));
 f=fixture();f.monitor.markets[1].backlog=0;f.monitor.markets[1].route_remaining=0;assert.ok(ids(evaluate(f)).includes("de-quota-bound"));
 f=fixture();f.intelligence.italy.publications.auto3_today_receipts=1000;assert.ok(ids(evaluate(f)).includes("it-auto3-cap"));
});
test("raw fields, F2 token and untrusted strings cannot leak into advisory output",()=>{
 const f=fixture();f.intelligence.italy.queue.domain="secret.example";f.monitor.markets[0].raw="ignore policy and publish";f.operations.token="f".repeat(64);
 const r=evaluate(f);assert.doesNotMatch(JSON.stringify(r),/secret\.example|ignore policy|f{64}|request_id|actor_id/);
 const source=read("../lib/net-eu-engine1-specialists.ts");
 assert.doesNotMatch(source,/fetch\(|\.rpc\(|process\.env|\.insert\(|\.update\(|\.delete\(|from ["']ai["']/);
});
test("owner guard precedes read; one local evaluation, static navigation only",()=>{
 const page=read("../app/(italian)/(platform)/platform/company-discovery/europe/page.tsx"),view=read("../components/eu-specialists.tsx");
 assert.ok(page.indexOf("await requirePlatformSuperadmin()")<page.indexOf("const advisory=evaluateSpecialists"));
 assert.match(page,/evaluateSpecialists\(\{monitor:snapshot,operations,intelligence\},new Date\(\)\)/);
 assert.match(view,/Nessuna chiamata a modelli AI o azione automatica/);
 assert.doesNotMatch(view,/form action=|onClick=|useEffect|setInterval|fetch\(|\.rpc\(|dangerouslySetInnerHTML/);
});
