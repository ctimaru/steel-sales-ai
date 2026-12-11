import "server-only";
import {createHash,randomUUID} from "node:crypto";
import {authorizeAgentTool,type AgentScope} from "./super-ai1-agent-core";
import type {ReasoningAuthority} from "./super-ai1-industrial-reasoning";
import {industrialChatPilotAllowed} from "./super-ai1-industrial-chat-pilot";
import {checkKnowledgeScope,type KnowledgeReaders} from "./super-ai1-knowledge-retrieval";
import {integrateSupplierCoverage} from "./super-ai1-integrated-coverage";
import {normalizeGenerativeInput,plannerRequest,decodeGenerativePlan,calculateGenerativePlan,deriveSourcingStrategy,type PlanStep} from "./super-ai1-generative-plan";
import {planWithControlledGateway,plannerPacketDigest,gatewayRequestDigest,gatewayReviewDigest,type PlannerLedger} from "./super-ai1-controlled-gateway";
import type {GenerativePreviewReply,GenerativeExecutionReply,ReviewedPlan} from "./super-ai1-generative-review-contract";

type Env=Readonly<Record<string,string|undefined>>;
type Deps={env:Env;key:string;ledger:PlannerLedger;readers:KnowledgeReaders;transport?:typeof fetch};
const sha=(s:string)=>createHash("sha256").update(s).digest("hex");
const same=(a:AgentScope,b:AgentScope)=>a.organizationId===b.organizationId&&a.userId===b.userId;
const uuid=(s:unknown):s is string=>typeof s==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(s);
const hash=(s:unknown):s is string=>typeof s==="string"&&/^[0-9a-f]{64}$/.test(s);
const configured=(d:Deps)=>d.env.SUPER_AI1_GENERATIVE_PILOT==="1"&&d.env.VERCEL_ENV!=="production"&&
 d.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/,"")==="https://lwrrrphakpbjhbzljqhn.supabase.co"&&
 hash(d.env.SUPER_AI1_GENERATIVE_SYNTHETIC_PACKET_SHA256)&&typeof d.key==="string"&&d.key.length>=32&&d.key.length<=2048&&!/\s/.test(d.key);
const allowed=(d:Deps,s:AgentScope)=>configured(d)&&industrialChatPilotAllowed(s,d.env)&&
 d.env.SUPER_AI1_GENERATIVE_ACTOR===s.organizationId+":"+s.userId;
const toolsFor=(country:string|null):PlanStep["tool"][]=>country===null?["propose_distinta"]:
 ["propose_distinta","find_industrial_evidence","suggest_suppliers"];
async function bounded<T>(fn:()=>Promise<T>,ms=5000):Promise<T>{
 let timer:ReturnType<typeof setTimeout>|undefined;
 try{return await Promise.race([fn(),new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error("operation_deadline")),ms);})]);}
 finally{if(timer!==undefined)clearTimeout(timer);}
}
type ScopeResult={status:"ready";scope:AgentScope}|{status:"blocked"|"unavailable"};
async function resolveScope(d:Deps,country:string|null,expected?:AgentScope):Promise<ScopeResult>{
 try{
  const s=await bounded(d.readers.readScope);
  if(s.status!=="ready")return {status:s.status==="locked"?"blocked":"unavailable"};
  if(!allowed(d,s.scope)||(expected&&!same(expected,s.scope)))return {status:"blocked"};
  if(country!==null){
   if(!d.readers.isCountry(country))return {status:"blocked"};
   const access=await bounded(()=>checkKnowledgeScope(s.scope,country,d.readers));
   if(access!=="ready")return {status:access==="locked"?"blocked":"unavailable"};
  }
  return allowed(d,s.scope)?{status:"ready",scope:{...s.scope}}:{status:"blocked"};
 }catch{return {status:"unavailable"};}
}
function parseReview(raw:unknown,rowCount:number,country:string|null,tools:PlanStep["tool"][]):ReviewedPlan|null{
 try{
  if(!raw||typeof raw!=="object"||Array.isArray(raw))return null;
  const r=raw as Record<string,unknown>;
  const keys=["attemptId","plan","country","rowCount","maxEvidencePages"];
  if(Object.keys(r).length!==keys.length||Object.keys(r).some(k=>!keys.includes(k))||!uuid(r.attemptId)||r.country!==country||r.rowCount!==rowCount)return null;
  const plan=decodeGenerativePlan(JSON.stringify(r.plan),rowCount,country,tools);
  if(!plan||plan.kind!=="plan")return null;
  const pages=plan.steps.some(s=>s.tool==="find_industrial_evidence")?(plan.steps.some(s=>s.tool==="suggest_suppliers")?3:4):0;
  if(r.maxEvidencePages!==pages)return null;
  return {attemptId:r.attemptId,plan,country,rowCount,maxEvidencePages:pages};
 }catch{return null;}
}

/** Trusted server composition. No route or default driver/key is installed.
 * A future mounted action must derive its actual session using the canonical
 * write-role B.2 readers. The only approved external payload is the exact
 * synthetic packet, independently matched by the durable trial.
 */
export function createControlledWorkspacePlanner(d:Deps){
 async function preview(raw:unknown):Promise<GenerativePreviewReply>{
  if(!configured(d))return {status:"disabled"};
  const parsed=normalizeGenerativeInput(raw);
  if(!parsed.ok)return {status:"invalid_input"};
  const input=parsed.input,country=input.country,tools=toolsFor(country),request=plannerRequest(input,tools);
  if(plannerPacketDigest(request)!==d.env.SUPER_AI1_GENERATIVE_SYNTHETIC_PACKET_SHA256)return {status:"blocked"};
  const initial=await resolveScope(d,country);
  if(initial.status!=="ready")return {status:initial.status};
  const scope=initial.scope;
  const r=await planWithControlledGateway(request,scope,{enabled:true,env:d.env,key:d.key,ledger:d.ledger,transport:d.transport,
   approvedSyntheticPacketDigest:d.env.SUPER_AI1_GENERATIVE_SYNTHETIC_PACKET_SHA256!,
   reviewInputDigest:sha(JSON.stringify(input)),revalidate:async()=> (await resolveScope(d,country,scope)).status==="ready"});
  if(r.status!=="ready"||!r.plan||!r.attemptId){
   return {status:r.status==="disabled"||r.status==="blocked"||r.status==="budget_unavailable"||r.status==="invalid_output"?r.status:"unavailable"};
  }
  if(r.plan.kind==="clarify")return {status:"needs_clarification",field:r.plan.field};
  const first=r.plan.steps[0];
  if(first.tool!=="propose_distinta"||!calculateGenerativePlan(input.batch,first))return {status:"invalid_output"};
  return {status:"waiting_review",review:{attemptId:r.attemptId,plan:r.plan,country,rowCount:input.batch.items.length,
   maxEvidencePages:r.plan.steps.some(s=>s.tool==="find_industrial_evidence")?(r.plan.steps.some(s=>s.tool==="suggest_suppliers")?3:4):0}};
 }
 /** Explicit second user action. No model call, no persisted bill or dispatch.
  * The consumed DB receipt binds this exact prior plan to current normalized
  * row IDs/values, actual actor, model, packet, and active trial. Not a
  * client-supplied authorization or a reusable browser token. */
 async function confirm(raw:unknown,reviewRaw:unknown):Promise<GenerativeExecutionReply>{
  if(!configured(d))return {status:"disabled"};
  const parsed=normalizeGenerativeInput(raw);
  if(!parsed.ok)return {status:"invalid_input"};
  const input=parsed.input,country=input.country,tools=toolsFor(country),request=plannerRequest(input,tools);
  if(plannerPacketDigest(request)!==d.env.SUPER_AI1_GENERATIVE_SYNTHETIC_PACKET_SHA256)return {status:"blocked"};
  const review=parseReview(reviewRaw,input.batch.items.length,country,tools);
  if(!review)return {status:"invalid_input"};
  const step=review.plan.steps[0];
  if(step.tool!=="propose_distinta")return {status:"invalid_output"};
  const calculation=calculateGenerativePlan(input.batch,step);
  if(!calculation)return {status:"invalid_output"};
  const initial=await resolveScope(d,country);
  if(initial.status!=="ready")return {status:initial.status};
  const scope=initial.scope,digest=gatewayRequestDigest(scope,plannerPacketDigest(request),sha(JSON.stringify(input)));
  const planDigest=gatewayReviewDigest(digest,review.plan,review.attemptId);
  try{
   if(!await bounded(()=>d.ledger.consumeReview({scope,id:review.attemptId,planDigest,credentialBinding:sha(d.key)})))return {status:"review_unavailable"};
  }catch{return {status:"review_unavailable"};}
  const after=await resolveScope(d,country,scope);
  if(after.status!=="ready")return {status:after.status};
  const search=review.maxEvidencePages>0,strategyRequested=review.plan.steps.some(s=>s.tool==="suggest_suppliers");
  if(!search)return {status:"ready_for_review",calculation,coverage:null,strategy:null};
  if(country===null)return {status:"invalid_input"};
  const expiresAtMs=Date.now()+30000,mandateId=randomUUID();
  const authority=(capacity:number):ReasoningAuthority=>{
   const nowMs=Date.now(),active=allowed(d,scope)&&nowMs<expiresAtMs;
   return {authority:{...scope,active,allowedTools:tools,remainingSteps:capacity,nowMs},
    mandate:{...scope,id:mandateId,revoked:!active,expiresAtMs,allowedTools:tools,maxSteps:capacity},allowedCountries:[country]};
  };
  const readers:KnowledgeReaders={...d.readers,readScope:async()=>{
   if(!allowed(d,scope)||Date.now()>=expiresAtMs)return {status:"locked"};
   const s=await d.readers.readScope();
   return s.status==="ready"&&(!same(scope,s.scope)||!allowed(d,s.scope))?{status:"locked"}:s;
  }};
  try{
   const coverage=await integrateSupplierCoverage(input.batch,()=>authority(1+review.maxEvidencePages),readers);
   if(coverage.status==="blocked")return {status:"blocked"};
   if(coverage.status!=="ready_for_review"||!coverage.reasoning)return {status:"unavailable"};
   const a=authority(5),used=1+(coverage.reasoning.search?.attempted??0);
   if(strategyRequested&&!authorizeAgentTool("suggest_suppliers",a.authority,a.mandate,used))return {status:"blocked"};
   const strategy=strategyRequested?deriveSourcingStrategy(coverage):null;
   if(strategyRequested&&!strategy)return {status:"unavailable"};
   const final=await resolveScope(d,country,scope);
   if(final.status!=="ready")return {status:final.status};
   if(Date.now()>=expiresAtMs)return {status:"unavailable"};
   return {status:"ready_for_review",calculation,coverage,strategy};
  }catch{return {status:"unavailable"};}
 }
 return {preview,confirm};
}
