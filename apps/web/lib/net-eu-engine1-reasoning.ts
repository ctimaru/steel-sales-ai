/** G2.A. Server-side reasoning contract. The model may order existing
 * findings within a priority and select verified coordination relationships.
 * It cannot generate facts, prose, commands, priorities, URLs or evidence.
 * No external call, credential, policy or persistence in this module.
 */
import { createHash } from "node:crypto";
import type { AdvisoryReport,Finding,Evidence } from "./net-eu-engine1-specialists";

export const REASONING_VERSION="net-eu-reasoning-v1" as const;
export const MODEL_CANDIDATE="openai/gpt-5.4-mini" as const;
export const REASONING_LIMITS=Object.freeze({freshMs:300_000,skewMs:60_000,maxFindings:9,maxRelations:12,maxSelectedRelations:3,maxPacketBytes:12_000,maxRequestBytes:20_000,maxResponseBytes:65_536,maxInputTokens:20_000,maxOutputTokens:768,timeoutMs:15_000});
type Scalar=number|boolean|string;
type Source=Evidence["source"];
type Spec={agent:Finding["agent"];country:Finding["country"];priority:Finding["priority"];metrics:Record<string,"count"|"percent"|"bool"|"periodic"|"cron"|"expiry">};
const rank={P0:0,P1:1,P2:2};
const count=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0;
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const exact=(v:Record<string,unknown>,keys:string[])=>Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const iso=(s:unknown):s is string=>typeof s==="string"&&/^20\d{2}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}:\d{2})$/.test(s)&&Number.isFinite(Date.parse(s));
const fresh=(s:unknown,now:number)=>iso(s)&&Date.parse(s)<=now&&now-Date.parse(s)<=REASONING_LIMITS.freshMs;
const keys=(source:Source,prefix:string,names:string[],type:Spec["metrics"][string]="count")=>Object.fromEntries(names.map(n=>[source+":"+prefix+n,type]));
const queue=keys("F3","italy.queue.",["waiting","claimed","daily_cap","claimed_domains_today"]);
const specs:Record<string,Spec>={
 "it-queue-empty":{agent:"discovery",country:"IT",priority:"P0",metrics:queue},
 "it-queue-low":{agent:"discovery",country:"IT",priority:"P1",metrics:queue},
 "it-low-identity-support":{agent:"quality",country:"IT",priority:"P1",metrics:{...keys("F3","italy.reviews.",["reviews_24h","supported_24h"]),"F3:derived.italy.identity_support_percent":"percent"}},
 "it-blocked-reviews":{agent:"quality",country:"IT",priority:"P2",metrics:keys("F3","italy.reviews.",["blocked_24h","reviews_24h"])},
 "it-auto3-cap":{agent:"capacity",country:"IT",priority:"P2",metrics:keys("F3","italy.publications.",["auto3_today_receipts","auto3_daily_cap"])},
 "eu-safety-gate":{agent:"capacity",country:"EU",priority:"P0",metrics:{"F1:periodic.state":"periodic","F1:periodic.consecutive_errors":"count","F1:cron.state":"cron"}},
 "eu-policy-expired":{agent:"capacity",country:"EU",priority:"P1",metrics:{"F1:periodic.state":"periodic","F1:periodic.expires_at":"expiry"}},
 "eu-config-drift":{agent:"capacity",country:"EU",priority:"P1",metrics:{"F1:periodic.cycle_cap":"count","F2:cycle_cap":"count","F1:periodic.state":"periodic","F2:periodic_enabled":"bool",...keys("F1","markets.",["RO.weight","DE.weight"]),...keys("F2","markets.",["RO.weight","DE.weight"])}}
};
for(const c of ["RO","DE"] as const){
 const id=c.toLowerCase(),m="markets."+c+".",n=c==="RO"?"romania.native.":"germany.native.";
 specs[id+"-ready-empty"]={agent:"discovery",country:c,priority:"P1",metrics:{...keys("F1",m,["ready","held","backlog","backlog_cap","crawl_remaining"]),"F1:periodic.global_enabled":"bool","F2:periodic_enabled":"bool","F1:cron.state":"cron"}};
 specs[id+"-native-failures"]={agent:"quality",country:c,priority:"P1",metrics:{...keys("F3",n,["finished_24h","supported_24h","failures_24h"]),["F3:derived."+n+"failure_percent"]:"percent"}};
 specs[id+"-native-low-support"]={agent:"quality",country:c,priority:"P1",metrics:{...keys("F3",n,["finished_24h","supported_24h","failures_24h"]),["F3:derived."+n+"support_percent"]:"percent"}};
 specs[id+"-gate-closed"]={agent:"capacity",country:c,priority:"P1",metrics:keys("F1",m,["activation_ready","route_active","handoff_active","native_active"],"bool")};
 specs[id+"-backlog-pressure"]={agent:"capacity",country:c,priority:"P1",metrics:keys("F1",m,["backlog","backlog_cap"])};
 specs[id+"-quota-bound"]={agent:"capacity",country:c,priority:"P2",metrics:{...keys("F1",m,["ready","route_remaining","handoff_remaining","shared_intake_remaining","crawl_remaining"]),"F1:periodic.global_route_remaining":"count"}};
}
function validScalar(v:unknown,kind:Spec["metrics"][string]):v is Scalar{
 switch(kind){
 case "count":return count(v);
 case "percent":return typeof v==="number"&&Number.isFinite(v)&&v>=0&&v<=100&&Math.abs(v*10-Math.round(v*10))<1e-8;
 case "bool":return typeof v==="boolean";
 case "periodic":return typeof v==="string"&&["disabled","expired","shadow","live","circuit_open"].includes(v);
 case "cron":return typeof v==="string"&&["not_scheduled","configuration_conflict","scheduled","inactive","non disponibile"].includes(v);
 case "expiry":return v==="non disponibile"||iso(v);
 }
}
export type EvidenceScalar={source:Source;metric:string;value:Scalar;observedAt:string};
type Entry={id:string;agent:Finding["agent"];country:Finding["country"];priority:Finding["priority"];evidence:EvidenceScalar[]};
type RelationKind="quality_and_supply"|"quality_and_capacity"|"supply_and_capacity"|"european_protection";
type Relation={id:string;kind:RelationKind;findingIds:[string,string]};
export type ReasoningPacket={contract:typeof REASONING_VERSION;observedAt:string;validUntil:string;omitted:number;entries:Entry[];relations:Relation[]};
export type Prepared={packet:ReasoningPacket;digest:string;findings:Finding[]};
export type ModelPlan={contract:typeof REASONING_VERSION;digest:string;order:string[];relations:string[]};
export type AgendaState="budget_not_configured"|"no_findings"|"invalid_input"|"stale"|"no_choice"|"reservation_unavailable"|"provider_unavailable"|"invalid_output"|"settlement_unverified"|"validated";
export type StrategicAgenda={mode:"rules"|"model";state:AgendaState;observedAt:string|null;validUntil:string|null;digest:string|null;omitted:number;items:Finding[];connections:{id:string;findingIds:[string,string];explanation:string}[]};

const priorityOrder=(a:{priority:Finding["priority"];id:string},b:{priority:Finding["priority"];id:string})=>rank[a.priority]-rank[b.priority]||
 (a.id==="eu-safety-gate"?-1:b.id==="eu-safety-gate"?1:a.id.localeCompare(b.id,"en"));
const stamp=(f:Entry)=>f.evidence.map(e=>Date.parse(e.observedAt));
function relations(entries:Entry[]):Relation[]{
 const out:Relation[]=[];
 for(let a=0;a<entries.length;a++)for(let b=a+1;b<entries.length;b++){
  const x=entries[a],y=entries[b],times=[...stamp(x),...stamp(y)];
  if(Math.max(...times)-Math.min(...times)>REASONING_LIMITS.skewMs)continue;
  let kind:RelationKind|undefined;
  if(x.country===y.country&&x.country!=="EU"&&x.agent!==y.agent){
   const agents=new Set([x.agent,y.agent]);
   kind=agents.has("quality")?(agents.has("discovery")?"quality_and_supply":"quality_and_capacity"):"supply_and_capacity";
  }else if([x,y].some(e=>e.country==="EU"&&["eu-safety-gate","eu-policy-expired","eu-config-drift"].includes(e.id))&&[x,y].some(e=>e.country==="RO"||e.country==="DE")){
   kind="european_protection";
  }
  if(kind){const ids=[x.id,y.id].sort() as [string,string];out.push({id:kind+":"+ids.join("+"),kind,findingIds:ids});}
 }
 return out.sort((a,b)=>a.id.localeCompare(b.id,"en")).slice(0,REASONING_LIMITS.maxRelations);
}
const relationText:Record<RelationKind,string>={
 quality_and_supply:"Valutare insieme alimentazione e qualità delle evidenze. I registri non dimostrano un rapporto causale; mantenere i controlli.",
 quality_and_capacity:"Verificare insieme qualità degli esiti e vincoli di capacità prima di considerare un cambiamento operativo.",
 supply_and_capacity:"Coordinare la verifica della coda con la capacità disponibile, senza aumentare quote o avviare nuovi job.",
 european_protection:"Considerare prima le protezioni europee nella valutazione del mercato nazionale; nessuna riattivazione o consegna automatica."
};
const digest=(p:ReasoningPacket)=>createHash("sha256").update(JSON.stringify(p)).digest("hex");

/** Deduplicate unchanged decision content, not the timestamp-bound packet.
 * This is not authorization. The private ledger scopes it to the UTC day.
 */
export function semanticDigest(p:Prepared):string{
 return createHash("sha256").update(JSON.stringify({
  contract:p.packet.contract,model:MODEL_CANDIDATE,omitted:p.packet.omitted,
  entries:p.packet.entries.map(e=>({id:e.id,agent:e.agent,country:e.country,priority:e.priority,
   evidence:e.evidence.map(v=>({source:v.source,metric:v.metric,value:v.value}))})),
  relations:p.packet.relations
 })).digest("hex");
}

// Input is a trusted internal G1 report, not a browser/provider payload. The
// outgoing projection is nevertheless exact, bounded and rejects unknown
// IDs/metrics, mismatched source snapshots or strings beyond safe enums/dates.
export function prepareReasoning(report:AdvisoryReport,now:Date):Prepared|null{
 const t=now.getTime();
 if(!Number.isFinite(t)||report.version!=="net-eu-specialists-v1"||report.mode!=="shadow_rules"||!fresh(report.evaluatedAt,t)||
    report.agents.length!==3||new Set(report.agents.map(a=>a.agent)).size!==3)return null;
 const entries:Entry[]=[],findings:Finding[]=[];
 const seen=new Set<string>();
 let omitted=0;
 for(const a of report.agents){
  if(!["discovery","quality","capacity"].includes(a.agent)||!count(a.omitted)||a.omitted>100||a.findings.length>3)return null;
  omitted+=a.omitted;
  for(const f of a.findings){
   const s=Object.hasOwn(specs,f.id)?specs[f.id]:undefined;
   if(!s||seen.has(f.id)||s.agent!==a.agent||f.agent!==s.agent||f.country!==s.country||f.priority!==s.priority||
      f.evidence.length!==Object.keys(s.metrics).length)return null;
   const evidence:EvidenceScalar[]=[],used=new Set<string>();
   for(const e of f.evidence){
    const k=e.source+":"+e.metric,kind=Object.hasOwn(s.metrics,k)?s.metrics[k]:undefined;
    const source=report.sources[e.source];
    if(!kind||used.has(k)||!validScalar(e.value,kind)||!source||source.status!=="fresh"||source.observedAt!==e.observedAt||!fresh(e.observedAt,t))return null;
    used.add(k);evidence.push({source:e.source,metric:e.metric,value:e.value,observedAt:e.observedAt});
   }
   evidence.sort((a,b)=>(a.source+":"+a.metric).localeCompare(b.source+":"+b.metric,"en"));
   entries.push({id:f.id,agent:s.agent,country:s.country,priority:s.priority,evidence});findings.push(f);seen.add(f.id);
  }
 }
 if(entries.length>REASONING_LIMITS.maxFindings||report.totalFindings!==entries.length+omitted)return null;
 entries.sort(priorityOrder);
 findings.sort(priorityOrder);
 const validUntil=new Date(Math.min(Date.parse(report.evaluatedAt),...entries.flatMap(stamp))+REASONING_LIMITS.freshMs).toISOString();
 const packet:ReasoningPacket={contract:REASONING_VERSION,observedAt:report.evaluatedAt,validUntil,omitted,entries,relations:relations(entries)};
 if(Buffer.byteLength(JSON.stringify(packet),"utf8")>REASONING_LIMITS.maxPacketBytes)return null;
 return {packet,digest:digest(packet),findings};
}
export function packetFresh(prepared:Prepared,now:Date):boolean{
 const t=now.getTime(),p=prepared.packet;
 return Number.isFinite(t)&&fresh(p.observedAt,t)&&iso(p.validUntil)&&Date.parse(p.validUntil)>t&&prepared.digest===digest(p)&&
 p.entries.every(e=>e.evidence.every(v=>fresh(v.observedAt,t)));
}
export function hasModelChoice(p:ReasoningPacket):boolean{
 return p.relations.length>0||p.entries.some((e,i)=>e.id!=="eu-safety-gate"&&p.entries.slice(i+1).some(f=>f.id!=="eu-safety-gate"&&f.priority===e.priority));
}
export function modelSchema(p:Prepared){
 return {type:"object",properties:{
  contract:{type:"string",enum:[REASONING_VERSION]},digest:{type:"string",enum:[p.digest]},
  order:{type:"array",items:{type:"string",enum:p.packet.entries.map(e=>e.id)}},
  relations:{type:"array",items:p.packet.relations.length?{type:"string",enum:p.packet.relations.map(r=>r.id)}:{type:"string",enum:["none"]}}
 },required:["contract","digest","order","relations"],additionalProperties:false};
}
export function validateModelPlan(value:unknown,p:Prepared,now:Date):ModelPlan|null{
 if(!packetFresh(p,now)||!record(value)||!exact(value,["contract","digest","order","relations"])||
    value.contract!==REASONING_VERSION||value.digest!==p.digest||!Array.isArray(value.order)||!Array.isArray(value.relations)||
    value.order.length!==p.packet.entries.length||value.relations.length>REASONING_LIMITS.maxSelectedRelations)return null;
 const entries=new Map(p.packet.entries.map(e=>[e.id,e]));
 const available=new Set(p.packet.relations.map(r=>r.id));
 const order:string[]=[],links:string[]=[];
 let last=-1;
 for(const id of value.order){
  if(typeof id!=="string"||order.includes(id))return null;
  const e=entries.get(id);
  if(!e||rank[e.priority]<last)return null;
  last=rank[e.priority];order.push(id);
 }
 if(entries.has("eu-safety-gate")&&order[0]!=="eu-safety-gate")return null;
 for(const id of value.relations){
  if(typeof id!=="string"||!available.has(id)||links.includes(id))return null;
  links.push(id);
 }
 return {contract:REASONING_VERSION,digest:p.digest,order,relations:links};
}
// Renderer uses only original trusted findings and server-owned text. No raw
// model content is ever displayed. A model cannot add/omit/demote a finding.
export function buildAgenda(p:Prepared|null,now:Date,state:AgendaState="budget_not_configured",proposal?:unknown):StrategicAgenda{
 if(!p||!packetFresh(p,now))return {mode:"rules",state:p?"stale":"invalid_input",observedAt:null,validUntil:null,digest:null,omitted:0,items:[],connections:[]};
 const valid=proposal===undefined?null:validateModelPlan(proposal,p,now);
 const plan=valid&&state==="validated"?valid:null;
 const byId=new Map(p.findings.map(f=>[f.id,f]));
 const selected=plan?plan.order:p.packet.entries.map(e=>e.id);
 const chosen=new Set(plan?plan.relations:p.packet.relations.slice(0,REASONING_LIMITS.maxSelectedRelations).map(r=>r.id));
 return {mode:plan?"model":"rules",state:plan?"validated":p.packet.entries.length===0?"no_findings":state==="validated"?"invalid_output":state,
  observedAt:p.packet.observedAt,validUntil:p.packet.validUntil,digest:p.digest,omitted:p.packet.omitted,
  items:selected.map(id=>byId.get(id)!),connections:p.packet.relations.filter(r=>chosen.has(r.id)).map(r=>({id:r.id,findingIds:r.findingIds,explanation:relationText[r.kind]}))};
}
