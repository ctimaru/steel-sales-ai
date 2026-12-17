// Bounded synthetic aggregates; never use these numbers as production KPIs.
export const observed="2026-12-04T14:23:00Z";
export const now=new Date("2026-12-04T14:23:30Z");
const expiry="2026-12-05T00:00:00Z";
export function fixture(){
 const market=country=>({country,published:country==="DE"?5:320,ready:country==="DE"?8:0,held:2,backlog:country==="DE"?18:2,backlog_cap:20,inflight:0,inflight_cap:10,weight:1,
  activation_ready:true,route_active:true,handoff_active:true,native_active:true,route_remaining:20,handoff_remaining:20,shared_intake_remaining:20,crawl_remaining:20,
  plan_allocation:0,handoffs_24h:0,windows_24h:0,observations_24h:0,pointers_24h:0,crawl_attempts_24h:0});
 const monitor={contract:"net-eu-owner-monitor-v1",scope:"owner_aggregate_read_only",observed_at:observed,
  network:{total_published:425,it_published:100,other_published:0},
  periodic:{state:"live",mode:"live",expires_at:expiry,interval_seconds:900,cycle_cap:6,consecutive_errors:0,max_consecutive_errors:3,last_completed_at:observed,global_route_remaining:50,global_enabled:true,next_country:"RO",plan_total:0},
  cron:{state:"scheduled",failures_24h:0,last_run_at:observed},markets:[market("RO"),market("DE")],
  history:Array.from({length:7},(_,i)=>({day:new Date(Date.UTC(2026,11,4-6+i)).toISOString().slice(0,10),ro:0,de:0})),runs:[],runs_24h:0,errors_24h:0};
 const operations={contract:"net-eu-owner-operations-v1",observed_at:observed,token:"a".repeat(64),revision:0,periodic_enabled:true,cycle_cap:6,
  markets:[{country:"DE",weight:1,weight_allowed:true},{country:"RO",weight:1,weight_allowed:true}],history:[]};
 const history=Array.from({length:7},(_,i)=>({day:new Date(Date.UTC(2026,11,4-6+i)).toISOString().slice(0,10),companies:i}));
 const native=source=>({source,claimed_24h:20,finished_24h:20,supported_24h:6,failures_24h:8,duration_samples_24h:20,median_seconds_24h:90,last_claim_at:observed,last_finished_at:observed,policy_active:true,expires_at:expiry,daily_cap:50});
 const intelligence={contract:"net-eu-owner-intelligence-v1",observed_at:observed,day_timezone:"Europe/Rome",stock:{total:425,IT:100,RO:320,DE:5},
  italy:{queue:{source:"net_it_seed1_domains",waiting:0,claimed:0,last_claim_at:observed,claimed_domains_24h:150,claimed_domains_today:100,daily_cap:5000,policy_active:true,expires_at:expiry,enabled_sources:3,last_harvest_at:observed},
   runs:{source:"net_it_seed1_runs",finished_runs_24h:2,completed_runs_24h:2,other_finished_runs_24h:0,candidates_24h:10,skipped_24h:20,errors_24h:2,exact_matches_24h:0,duration_samples_24h:2,median_seconds_24h:90,last_finished_at:observed},
   reviews:{source:"net_it_auto2_evidence",reviews_24h:30,supported_24h:10,needs_human_24h:18,blocked_24h:2,last_review_at:observed},
   publications:{source:"net_it_auto1_auto3_receipts",companies_24h:3,auto1_24h:0,auto3_24h:3,auto3_today_receipts:3,auto3_daily_cap:1000,auto3_policy_active:true,auto3_expires_at:expiry,last_publication_at:observed,history}},
  romania:{native:native("net_ro_auto1_attempts"),legacy_evidence:null,publications:{source:"net_ro_publication_links",companies_24h:0,last_publication_at:null,history:history.map(d=>({...d,companies:0}))}},
  germany:{native:native("net_de_auto1_attempts"),publications:null},provider_runtime:null,billed_cost:null};
 return {monitor,operations,intelligence};
}
