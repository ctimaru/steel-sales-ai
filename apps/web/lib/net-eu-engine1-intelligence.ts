/** F3 only accepts documented, measured aggregate values. Null is not zero. */
type Queue={source:"net_it_seed1_domains";waiting:number;claimed:number;last_claim_at:string|null;claimed_domains_24h:number;claimed_domains_today:number;daily_cap:number;policy_active:boolean;expires_at:string|null;enabled_sources:number;last_harvest_at:string|null};
type Runs={source:"net_it_seed1_runs";finished_runs_24h:number;completed_runs_24h:number;other_finished_runs_24h:number;candidates_24h:number|null;skipped_24h:number|null;errors_24h:number|null;exact_matches_24h:number|null;duration_samples_24h:number;median_seconds_24h:number|null;last_finished_at:string|null};
type Reviews={source:"net_it_auto2_evidence";reviews_24h:number;supported_24h:number;needs_human_24h:number;blocked_24h:number;last_review_at:string|null};
type Day={day:string;companies:number};
type Publications={companies_24h:number;last_publication_at:string|null;history:Day[]};
type ItalianPublications=Publications&{source:"net_it_auto1_auto3_receipts";auto1_24h:number;auto3_24h:number;auto3_today_receipts:number;auto3_daily_cap:number;auto3_policy_active:boolean;auto3_expires_at:string|null};
type RomanianPublications=Publications&{source:"net_ro_publication_links"};
type Legacy={source:"net_ro_legacy_evidence";records_24h:number;supported_24h:number;last_checked_at:string|null};
export type NativeMetrics={source:"net_ro_auto1_attempts"|"net_de_auto1_attempts";claimed_24h:number;finished_24h:number;supported_24h:number;failures_24h:number;duration_samples_24h:number;median_seconds_24h:number|null;last_claim_at:string|null;last_finished_at:string|null;policy_active:boolean;expires_at:string|null;daily_cap:number};
export type OperationalIntelligence={
 contract:"net-eu-owner-intelligence-v1";observed_at:string;day_timezone:"Europe/Rome";
 stock:{total:number;IT:number;RO:number;DE:number};
 italy:{queue:Queue|null;runs:Runs|null;reviews:Reviews|null;publications:ItalianPublications|null};
 romania:{native:NativeMetrics|null;legacy_evidence:Legacy|null;publications:RomanianPublications|null};
 germany:{native:NativeMetrics|null;publications:null};
 provider_runtime:null;billed_cost:null;
};
const record=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==="object"&&!Array.isArray(x);
const count=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0;
const ts=(v:unknown):v is string=>typeof v==="string"&&/^20\d{2}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}:\d{2})$/.test(v)&&Number.isFinite(Date.parse(v));
const maybeCount=(v:unknown)=>v===null||count(v);
const time=(v:unknown)=>v===null||ts(v);
const pick=(v:Record<string,unknown>,keys:string[])=>Object.fromEntries(keys.map(k=>[k,v[k]]));
const hasCounts=(v:Record<string,unknown>,keys:string[])=>keys.every(k=>count(v[k]));
const hasTimes=(v:Record<string,unknown>,keys:string[])=>keys.every(k=>time(v[k]));
const n=(x:Record<string,unknown>,k:string)=>Number(x[k]);
const truth=(v:unknown)=>typeof v==="boolean";
const romeDate=(v:string)=>new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Rome",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(v));
function days(v:unknown,observed:string):Day[]|null{
 if(!Array.isArray(v)||v.length!==7)return null;
 const today=Date.parse(romeDate(observed)+"T00:00:00Z");
 if(!Number.isFinite(today))return null;
 const out:Day[]=[];
 for(let i=0;i<7;i++){
  const h=v[i],expected=new Date(today-(6-i)*86400000).toISOString().slice(0,10);
  if(!record(h)||h.day!==expected||!count(h.companies))return null;
  out.push({day:expected,companies:h.companies});
 }
 return out;
}
function group<T>(v:unknown,source:string,counts:string[],times:string[],extra:string[],valid:(r:Record<string,unknown>)=>boolean):T|null|undefined{
 if(v===null)return null;
 if(!record(v)||v.source!==source||!hasCounts(v,counts)||!hasTimes(v,times)||!valid(v))return undefined;
 return pick(v,["source",...counts,...times,...extra]) as T;
}
function native(v:unknown,source:NativeMetrics["source"]){
 return group<NativeMetrics>(v,source,["claimed_24h","finished_24h","supported_24h","failures_24h","duration_samples_24h","daily_cap"],["last_claim_at","last_finished_at","expires_at"],["median_seconds_24h","policy_active"],r=>
  truth(r.policy_active)&&maybeCount(r.median_seconds_24h)&&n(r,"supported_24h")+n(r,"failures_24h")<=n(r,"finished_24h")&&
  n(r,"duration_samples_24h")<=n(r,"finished_24h")&&((n(r,"duration_samples_24h")===0)===(r.median_seconds_24h===null)));
}
export function parseOperationalIntelligence(v:unknown):OperationalIntelligence|null{
 if(!record(v)||v.contract!=="net-eu-owner-intelligence-v1"||!ts(v.observed_at)||v.day_timezone!=="Europe/Rome"||
  !record(v.stock)||!record(v.italy)||!record(v.romania)||!record(v.germany)||v.provider_runtime!==null||v.billed_cost!==null||v.germany.publications!==null)return null;
 const s=v.stock,i=v.italy,r=v.romania,g=v.germany,observed=v.observed_at;
 if(!hasCounts(s,["total","IT","RO","DE"])||n(s,"IT")+n(s,"RO")+n(s,"DE")>n(s,"total"))return null;
 const queue=group<Queue>(i.queue,"net_it_seed1_domains",["waiting","claimed","claimed_domains_24h","claimed_domains_today","daily_cap","enabled_sources"],["last_claim_at","last_harvest_at","expires_at"],["policy_active"],x=>truth(x.policy_active));
 const runs=group<Runs>(i.runs,"net_it_seed1_runs",["finished_runs_24h","completed_runs_24h","other_finished_runs_24h","duration_samples_24h"],["last_finished_at"],["candidates_24h","skipped_24h","errors_24h","exact_matches_24h","median_seconds_24h"],x=>
  ["candidates_24h","skipped_24h","errors_24h","exact_matches_24h","median_seconds_24h"].every(k=>maybeCount(x[k]))&&
  n(x,"completed_runs_24h")+n(x,"other_finished_runs_24h")===n(x,"finished_runs_24h")&&n(x,"duration_samples_24h")<=n(x,"completed_runs_24h")&&
  ((n(x,"duration_samples_24h")===0)===(x.median_seconds_24h===null)));
 const reviews=group<Reviews>(i.reviews,"net_it_auto2_evidence",["reviews_24h","supported_24h","needs_human_24h","blocked_24h"],["last_review_at"],[],x=>n(x,"supported_24h")+n(x,"needs_human_24h")+n(x,"blocked_24h")<=n(x,"reviews_24h"));
 let publications:ItalianPublications|null|undefined=null;
 if(i.publications!==null){
   const p=group<ItalianPublications>(i.publications,"net_it_auto1_auto3_receipts",["companies_24h","auto1_24h","auto3_24h","auto3_today_receipts","auto3_daily_cap"],["last_publication_at","auto3_expires_at"],["auto3_policy_active","history"],x=>
     truth(x.auto3_policy_active)&&n(x,"companies_24h")>=Math.max(n(x,"auto1_24h"),n(x,"auto3_24h"))&&n(x,"companies_24h")<=n(x,"auto1_24h")+n(x,"auto3_24h"));
   const h=p?days(p.history,observed):null;
   publications=p&&h?{...p,history:h}:undefined;
 }
 let roPublications:RomanianPublications|null|undefined=null;
 if(r.publications!==null){
   const p=group<RomanianPublications>(r.publications,"net_ro_publication_links",["companies_24h"],["last_publication_at"],["history"],()=>true);
   const h=p?days(p.history,observed):null;
   roPublications=p&&h?{...p,history:h}:undefined;
 }
 const roNative=native(r.native,"net_ro_auto1_attempts"),deNative=native(g.native,"net_de_auto1_attempts");
 const legacy=group<Legacy>(r.legacy_evidence,"net_ro_legacy_evidence",["records_24h","supported_24h"],["last_checked_at"],[],x=>n(x,"supported_24h")<=n(x,"records_24h"));
 if(queue===undefined||runs===undefined||reviews===undefined||publications===undefined||roPublications===undefined||roNative===undefined||deNative===undefined||legacy===undefined)return null;
 return {contract:"net-eu-owner-intelligence-v1",observed_at:observed,day_timezone:"Europe/Rome",stock:pick(s,["total","IT","RO","DE"]) as OperationalIntelligence["stock"],
  italy:{queue,runs,reviews,publications},romania:{native:roNative,legacy_evidence:legacy,publications:roPublications},germany:{native:deNative,publications:null},provider_runtime:null,billed_cost:null};
}
export function yieldPercent(supported:number,total:number):number|null{
 return total>0?Math.round(supported/total*1000)/10:null;
}
export function activityLabel(at:string|null,observed:string):string{
 if(!at)return "Nessuna registrazione";
 const age=Date.parse(observed)-Date.parse(at);
 return age<0?"Data incoerente":age<=86400000?"Attività registrata nelle 24h":"Nessuna attività nelle 24h";
}
