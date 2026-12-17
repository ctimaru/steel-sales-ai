/** F1 monitor contract: accept aggregate values only; never default missing data to zero. */
export const COUNTRIES = ["DE","RO"] as const;
const count = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const timestamp = (v: unknown): v is string => typeof v === "string" && Number.isFinite(Date.parse(v)) && /(?:Z|[+-]\d\d:\d\d)$/.test(v);
const nullableTime = (v: unknown) => v === null || timestamp(v);
const choice = (v: unknown, values: readonly string[]) => typeof v === "string" && values.includes(v);
const marketNumbers = ["published","ready","held","backlog","backlog_cap","inflight","inflight_cap","weight",
  "route_remaining","handoff_remaining","shared_intake_remaining","crawl_remaining","plan_allocation",
  "handoffs_24h","windows_24h","observations_24h","pointers_24h","crawl_attempts_24h"] as const;
type Market = Record<typeof marketNumbers[number], number> & {
  country: typeof COUNTRIES[number]; activation_ready:boolean; route_active:boolean; handoff_active:boolean; native_active:boolean;
};
type Periodic = {
  state:"disabled"|"expired"|"shadow"|"live"|"circuit_open";mode:"shadow"|"live";
  expires_at:string|null;interval_seconds:number;cycle_cap:number;consecutive_errors:number;
  max_consecutive_errors:number;last_completed_at:string|null;global_route_remaining:number;
  global_enabled:boolean;next_country:typeof COUNTRIES[number];plan_total:number;
};
type Cron = {state:"not_scheduled"|"configuration_conflict"|"scheduled"|"inactive";failures_24h:number|null;last_run_at:string|null};
type Run = {started_at:string;completed_at:string;mode:"shadow"|"live";status:"shadow"|"no_capacity"|"settled"|"error";allocated_ro:number;allocated_de:number;delivered:number};
export type EuMonitor = {
  contract:"net-eu-owner-monitor-v1";scope:"owner_aggregate_read_only";observed_at:string;
  network:{total_published:number;it_published:number;other_published:number};
  periodic:Periodic;cron:Cron|null;markets:Market[];
  history:Array<{day:string;ro:number;de:number}>;runs:Run[];runs_24h:number;errors_24h:number;
};
export function parseEuMonitor(v:unknown):EuMonitor|null {
  if (!record(v)||v.contract!=="net-eu-owner-monitor-v1"||v.scope!=="owner_aggregate_read_only"||!timestamp(v.observed_at))return null;
  const n=v.network,p=v.periodic,c=v.cron;
  if(!record(n)||!["total_published","it_published","other_published"].every(k=>count(n[k])))return null;
  if(!record(p)||!choice(p.state,["disabled","expired","shadow","live","circuit_open"])||!choice(p.mode,["shadow","live"])
     ||!nullableTime(p.expires_at)||!nullableTime(p.last_completed_at)||typeof p.global_enabled!=="boolean"
     ||!choice(p.next_country,COUNTRIES)||!["interval_seconds","cycle_cap","consecutive_errors","max_consecutive_errors","global_route_remaining","plan_total"].every(k=>count(p[k]))
     ||Number(p.cycle_cap)<1||Number(p.cycle_cap)>100||Number(p.plan_total)>Number(p.cycle_cap))return null;
  if(c!==null&&(!record(c)||!choice(c.state,["not_scheduled","configuration_conflict","scheduled","inactive"])
     ||!(c.failures_24h===null||count(c.failures_24h))||!nullableTime(c.last_run_at)))return null;
  if(!Array.isArray(v.markets)||v.markets.length!==2)return null;
  const markets:Market[]=[];
  for(const m of v.markets){
    if(!record(m)||!choice(m.country,COUNTRIES)||markets.some(x=>x.country===m.country)
       ||!marketNumbers.every(k=>count(m[k]))||!["activation_ready","route_active","handoff_active","native_active"].every(k=>typeof m[k]==="boolean")
       ||Number(m.weight)<1||Number(m.weight)>3||Number(m.plan_allocation)>50||Number(m.plan_allocation)>Number(m.ready))return null;
    markets.push(m as Market);
  }
  if(markets.reduce((a,m)=>a+m.published,Number(n.it_published)+Number(n.other_published))!==n.total_published
     ||markets.reduce((a,m)=>a+m.plan_allocation,0)!==p.plan_total)return null;
  if(!Array.isArray(v.history)||v.history.length!==7||!v.history.every(h=>record(h)&&typeof h.day==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(h.day)&&count(h.ro)&&count(h.de)))return null;
  const day=Date.parse(v.observed_at);
  for(let i=0;i<7;i++){
    const expected=new Date(day-(6-i)*86400000).toISOString().slice(0,10);
    if(v.history[i].day!==expected)return null;
  }
  if(!Array.isArray(v.runs)||v.runs.length>12||!v.runs.every(r=>record(r)&&timestamp(r.started_at)&&timestamp(r.completed_at)
    &&Date.parse(r.completed_at)>=Date.parse(r.started_at)&&choice(r.mode,["shadow","live"])&&choice(r.status,["shadow","no_capacity","settled","error"])
    &&count(r.allocated_ro)&&count(r.allocated_de)&&count(r.delivered)&&r.delivered<=r.allocated_ro+r.allocated_de))return null;
  if(!count(v.runs_24h)||!count(v.errors_24h)||v.errors_24h>v.runs_24h)return null;
  // Do not return arbitrary payload properties: project only the documented
  // aggregate fields. No raw ledger identifiers, source URLs or messages.
  return {
    contract:"net-eu-owner-monitor-v1",scope:"owner_aggregate_read_only",observed_at:v.observed_at,
    network:{total_published:n.total_published,it_published:n.it_published,other_published:n.other_published} as EuMonitor["network"],
    periodic:Object.fromEntries(["state","mode","expires_at","interval_seconds","cycle_cap","consecutive_errors","max_consecutive_errors","last_completed_at","global_route_remaining","global_enabled","next_country","plan_total"].map(k=>[k,p[k]])) as Periodic,
    cron:c===null?null:{state:c.state,failures_24h:c.failures_24h,last_run_at:c.last_run_at} as Cron,
    markets:markets.map(m=>Object.fromEntries(["country",...marketNumbers,"activation_ready","route_active","handoff_active","native_active"].map(k=>[k,m[k as keyof Market]])) as Market),
    history:v.history.map(h=>({day:h.day,ro:h.ro,de:h.de})),runs:v.runs.map(r=>({started_at:r.started_at,completed_at:r.completed_at,mode:r.mode,status:r.status,allocated_ro:r.allocated_ro,allocated_de:r.allocated_de,delivered:r.delivered})),
    runs_24h:v.runs_24h,errors_24h:v.errors_24h,
  };
}
