import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
const read=(path)=>fs.readFileSync(new URL(path,import.meta.url),"utf8");
const source=read("../lib/net-eu-engine1-monitor.ts");
const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {parseEuMonitor}=await import("data:text/javascript;base64,"+Buffer.from(js).toString("base64"));
const page=read("../app/(italian)/(platform)/platform/company-discovery/europe/page.tsx");
const view=read("../components/eu-discovery-control-center.tsx");
const home=read("../app/(italian)/(platform)/platform/company-discovery/page.tsx");
const ia=read("../lib/platform-ia-contract.ts");
function payload(){
  const market=country=>({country,published:1,ready:2,held:1,backlog:3,backlog_cap:20,inflight:0,inflight_cap:10,weight:1,
    activation_ready:false,route_active:false,handoff_active:false,native_active:false,
    route_remaining:0,handoff_remaining:0,shared_intake_remaining:0,crawl_remaining:0,plan_allocation:0,
    handoffs_24h:0,windows_24h:0,observations_24h:0,pointers_24h:0,crawl_attempts_24h:0});
  return {contract:"net-eu-owner-monitor-v1",scope:"owner_aggregate_read_only",observed_at:"2026-12-04T13:00:00+00:00",
    network:{total_published:4,it_published:1,other_published:1},periodic:{state:"disabled",mode:"shadow",expires_at:null,
      interval_seconds:900,cycle_cap:6,consecutive_errors:0,max_consecutive_errors:3,last_completed_at:null,
      global_route_remaining:0,global_enabled:false,next_country:"RO",plan_total:0},
    cron:null,markets:[market("DE"),market("RO")],history:Array.from({length:7},(_,i)=>({day:new Date(Date.UTC(2026,11,4-6+i)).toISOString().slice(0,10),ro:0,de:0})),
    runs:[],runs_24h:0,errors_24h:0};
}
test("F1 distinguishes zero measured values from unavailable telemetry",()=>{
  assert.equal(parseEuMonitor(null),null);
  assert.equal(parseEuMonitor({}),null);
  const x=parseEuMonitor(payload());assert.equal(x.network.total_published,4);assert.equal(x.periodic.plan_total,0);
  assert.equal(x.cron,null);assert.equal(x.runs.length,0);
  for(const key of ["ready","backlog","published","crawl_remaining"]){const v=payload();delete v.markets[0][key];assert.equal(parseEuMonitor(v),null);}
});
test("F1 rejects inconsistent or malformed market, timeline and policy values",()=>{
  const changes=[
    v=>v.markets[1].country="DE",v=>v.markets[0].ready=-1,v=>v.markets[0].weight=4,
    v=>v.network.total_published=5,v=>v.periodic.plan_total=7,v=>v.history.pop(),
    v=>v.history[0].day="2025-01-01",v=>v.errors_24h=1,v=>v.observed_at="yesterday",
    v=>v.cron={state:"unknown",last_run_at:null,failures_24h:null},v=>v.runs=Array(13).fill({})
  ];
  for(const mutate of changes){const v=payload();mutate(v);assert.equal(parseEuMonitor(v),null);}
});
test("F1 decoder projects documented fields only",()=>{
  const v=payload();v.fingerprint="private";v.periodic.token="private";v.markets[0].domain="secret.example";
  assert.doesNotMatch(JSON.stringify(parseEuMonitor(v)),/fingerprint|token|secret\.example/);
});
test("F1 route is owner guarded, dynamic and read-only; discovery link owner-only",()=>{
  assert.match(page,/await requirePlatformSuperadmin\(\)/);
  assert.ok(page.indexOf("await requirePlatformSuperadmin()")<page.indexOf('client.rpc("net_eu_engine1_owner_monitor")'));
  assert.match(page,/dynamic = "force-dynamic"/);
  assert.match(view,/Telemetria europea non disponibile/);
  assert.doesNotMatch(page+view,/service_role|SUPABASE_SERVICE|\.insert\(|\.update\(|\.delete\(|useEffect|setInterval|periodic_tick|dispatch_commit/);
  assert.match(home,/access\?\.is_platform_owner \? \(\s*<Link href="\/platform\/company-discovery\/europe"/);
  assert.match(ia,/path: "\/platform\/company-discovery\/europe", module: "discovery"/);
});
