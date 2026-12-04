import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
const read=p=>fs.readFileSync(new URL(p,import.meta.url),"utf8");
const js=ts.transpileModule(read("../lib/net-eu-engine1-intelligence.ts"),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {parseOperationalIntelligence,yieldPercent,activityLabel}=await import("data:text/javascript;base64,"+Buffer.from(js).toString("base64"));
const observed="2026-12-04T23:10:00+00:00"; // Dec 5 in Rome
const history=Array.from({length:7},(_,i)=>({day:new Date(Date.UTC(2026,11,5-6+i)).toISOString().slice(0,10),companies:i}));
function payload(){
 return {contract:"net-eu-owner-intelligence-v1",observed_at:observed,day_timezone:"Europe/Rome",stock:{total:9,IT:5,RO:2,DE:1},
  italy:{queue:{source:"net_it_seed1_domains",waiting:0,claimed:1,last_claim_at:observed,claimed_domains_24h:2,claimed_domains_today:1,daily_cap:5000,policy_active:true,expires_at:null,enabled_sources:1,last_harvest_at:null},
   runs:{source:"net_it_seed1_runs",finished_runs_24h:2,completed_runs_24h:1,other_finished_runs_24h:1,candidates_24h:3,skipped_24h:null,errors_24h:2,exact_matches_24h:0,duration_samples_24h:1,median_seconds_24h:120,last_finished_at:observed},
   reviews:{source:"net_it_auto2_evidence",reviews_24h:4,supported_24h:2,needs_human_24h:1,blocked_24h:1,last_review_at:observed},
   publications:{source:"net_it_auto1_auto3_receipts",companies_24h:3,auto1_24h:1,auto3_24h:3,auto3_today_receipts:2,auto3_daily_cap:1000,auto3_policy_active:true,auto3_expires_at:null,last_publication_at:observed,history:structuredClone(history)}},
  romania:{native:null,legacy_evidence:{source:"net_ro_legacy_evidence",records_24h:0,supported_24h:0,last_checked_at:null},publications:{source:"net_ro_publication_links",companies_24h:0,last_publication_at:null,history:structuredClone(history).map(h=>({...h,companies:0}))}},
  germany:{native:{source:"net_de_auto1_attempts",claimed_24h:1,finished_24h:2,supported_24h:1,failures_24h:1,duration_samples_24h:2,median_seconds_24h:90,last_claim_at:observed,last_finished_at:observed,policy_active:false,expires_at:null,daily_cap:6},publications:null},
  provider_runtime:null,billed_cost:null};
}
test("F3 accepts measured zero, optional national sources and Rome midnight",()=>{
 const v=parseOperationalIntelligence(payload());
 assert.equal(v.italy.queue.waiting,0);
 assert.equal(v.italy.runs.skipped_24h,null);
 assert.equal(v.romania.native,null);
 assert.equal(v.germany.native.finished_24h,2);
 assert.equal(v.italy.publications.history.at(-1).day,"2026-12-05");
 assert.equal(v.billed_cost,null);assert.equal(v.provider_runtime,null);
 const p=payload();p.italy.queue=null;p.italy.runs=null;p.italy.reviews=null;p.italy.publications=null;p.germany.native=null;
 assert.ok(parseOperationalIntelligence(p));
});
test("F3 rejects impossible counts, wrong sources, incomplete dates and invented costs",()=>{
 const changes=[p=>p.stock.total=1,p=>p.italy.queue.waiting=-1,p=>delete p.italy.queue,
   p=>p.italy.runs.source="tenant_runs",p=>p.italy.runs.finished_runs_24h=3,
   p=>p.italy.runs.duration_samples_24h=0,p=>p.italy.reviews.supported_24h=5,
   p=>p.italy.publications.companies_24h=1,p=>p.italy.publications.history.pop(),
   p=>p.italy.publications.history[6].day="2026-12-04",
   p=>p.germany.native.failures_24h=4,p=>p.germany.native.source="net_ro_auto1_attempts",
   p=>p.provider_runtime={active:true},p=>p.billed_cost={usd:0},p=>p.germany.publications={companies_24h:0}];
 for(const mutate of changes){const p=payload();mutate(p);assert.equal(parseOperationalIntelligence(p),null);}
});
test("F3 never projects raw source identifiers or unknown fields",()=>{
 const p=payload();p.italy.queue.domain="secret.example";p.italy.publications.history[0].company_id="secret";p.germany.native.token="secret";
 assert.doesNotMatch(JSON.stringify(parseOperationalIntelligence(p)),/secret|company_id|token/);
});
test("F3 distinguishes outcome yield from no denominator and activity from live health",()=>{
 assert.equal(yieldPercent(504,729),69.1);assert.equal(yieldPercent(0,0),null);
 assert.equal(yieldPercent(0,4),0);
 assert.equal(activityLabel(null,observed),"Nessuna registrazione");
 assert.equal(activityLabel("2026-12-03T22:00:00Z",observed),"Nessuna attività nelle 24h");
 assert.equal(activityLabel("2026-12-04T23:00:00Z",observed),"Attività registrata nelle 24h");
 assert.equal(activityLabel("2026-12-05T00:00:00Z",observed),"Data incoerente");
});
test("F3 independent owner read path, no mutating action or automatic polling",()=>{
 const page=read("../app/(italian)/(platform)/platform/company-discovery/europe/page.tsx");
 const view=read("../components/eu-operational-intelligence.tsx");
 assert.ok(page.indexOf("await requirePlatformSuperadmin()")<page.indexOf('client.rpc("net_eu_engine1_owner_intelligence")'));
 assert.match(page,/Promise.allSettled/);assert.match(page,/intel.status==="fulfilled"/);
 assert.match(view,/Intelligence nazionale non disponibile/);assert.match(view,/Costi fatturati/);
 assert.match(view,/Telemetria Railway\/GitHub non collegata/);
 assert.doesNotMatch(view,/service_role|SUPABASE_SERVICE|\.insert\(|\.update\(|\.delete\(|useEffect|setInterval|periodic_tick|dispatch_commit/);
});
