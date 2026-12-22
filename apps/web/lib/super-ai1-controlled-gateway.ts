import "server-only";
import {createHash,randomUUID} from "node:crypto";
import type {AgentScope} from "./super-ai1-agent-core";
import {GENERATIVE_PLANNER_INSTRUCTION,decodeGenerativePlan,type GenerativePlan,type PlannerRequest} from "./super-ai1-generative-plan";

export const PLANNER_MODEL="openai/gpt-5.4-mini" as const;
export const PLANNER_PROVIDER="openai" as const;
export const PLANNER_LIMITS=Object.freeze({reserveMicrousd:25000,maxInputTokens:8000,maxOutputTokens:768,maxRequestBytes:8000,maxResponseBytes:65536,timeoutMs:15000});
const ENDPOINT="https://ai-gateway.vercel.sh/v1/chat/completions";
const sha=(s:string)=>createHash("sha256").update(s).digest("hex");
const uuid=(s:unknown):s is string=>typeof s==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(s);
const hash=(s:unknown):s is string=>typeof s==="string"&&/^[0-9a-f]{64}$/.test(s);
const record=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==="object"&&!Array.isArray(x);
const safeId=(v:unknown):v is string=>typeof v==="string"&&/^[A-Za-z0-9._:-]{1,160}$/.test(v);
const count=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0;
type Usage={inputTokens:number;outputTokens:number;totalTokens:number};
export type PlannerPermit={id:string;trialId:string;digest:string;credentialBinding:string;expiresAtMs:number;
  model:typeof PLANNER_MODEL;provider:typeof PLANNER_PROVIDER;reservedMicrousd:number;maxInputTokens:number;maxOutputTokens:number};
export type PlannerReceipt={id:string;digest:string;claimToken:string|null;outcome:"not_sent"|"uncertain"|"response_received";
  generationId:string|null;usage:Usage|null;accepted:boolean;planDigest:string|null};
export type PlannerLedger={
  /** All operations independently committed, server-only, never browser/RLS bypass. */
  reserve:(request:{id:string;scope:AgentScope;digest:string;packetDigest:string;credentialBinding:string})=>Promise<PlannerPermit|null>;
  claim:(permit:PlannerPermit,claimToken:string)=>Promise<boolean>;
  record:(receipt:PlannerReceipt)=>Promise<boolean>;
  consumeReview:(request:{scope:AgentScope;id:string;planDigest:string;credentialBinding:string})=>Promise<boolean>;
};
export type PlannerGatewayResult={status:"disabled"|"blocked"|"budget_unavailable"|"provider_unavailable"|"invalid_output"|"settlement_unverified"|"ready";
  plan:GenerativePlan|null;attemptId:string|null;planDigest:string|null;requestDigest:string|null;usage:Usage|null;generationId:string|null;
  model:typeof PLANNER_MODEL;costMicrousd:null;actualCostState:"not_applicable"|"requires_provider_reconciliation"};
export type PlannerGatewayDeps={
  enabled:boolean;env:Readonly<Record<string,string|undefined>>;key:string;
  ledger:PlannerLedger;revalidate:()=>Promise<boolean>;
  /** Trusted owner-selected synthetic case; no real user text or commercial data in first pilot. */
  approvedSyntheticPacketDigest:string;reviewInputDigest:string;
  transport?:typeof fetch;
};
export function plannerPacketDigest(request:PlannerRequest):string{return sha(JSON.stringify({model:PLANNER_MODEL,provider:PLANNER_PROVIDER,limits:PLANNER_LIMITS,instruction:GENERATIVE_PLANNER_INSTRUCTION,schema:planSchema,request}));}
export function gatewayRequestDigest(scope:AgentScope,packetDigest:string,inputDigest:string):string{
  return sha(JSON.stringify({version:1,scope,packet:packetDigest,input:inputDigest,model:PLANNER_MODEL}));
}
export function gatewayReviewDigest(requestDigest:string,plan:GenerativePlan,id:string):string{
  return sha(JSON.stringify({version:1,requestDigest,plan,id}));
}
function validPermit(p:PlannerPermit,scope:AgentScope,digest:string,binding:string,id:string):boolean{
  return !!p&&p.id===id&&uuid(p.trialId)&&uuid(scope.organizationId)&&uuid(scope.userId)&&p.digest===digest&&p.credentialBinding===binding&&
    p.model===PLANNER_MODEL&&p.provider===PLANNER_PROVIDER&&Number.isSafeInteger(p.expiresAtMs)&&p.expiresAtMs>Date.now()&&p.expiresAtMs-Date.now()<=60000&&
    p.reservedMicrousd===PLANNER_LIMITS.reserveMicrousd&&p.maxInputTokens===PLANNER_LIMITS.maxInputTokens&&p.maxOutputTokens===PLANNER_LIMITS.maxOutputTokens;
}
const allowedEnv=(env:Readonly<Record<string,string|undefined>>)=>env.VERCEL_ENV!=="production"&&
  env.SUPER_AI1_GENERATIVE_PILOT==="1"&&env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/,"")==="https://lwrrrphakpbjhbzljqhn.supabase.co";
function usageFrom(v:unknown):Usage|null{
  if(!record(v)||!count(v.prompt_tokens)||!count(v.completion_tokens)||!count(v.total_tokens)||v.total_tokens!==v.prompt_tokens+v.completion_tokens)return null;
  return {inputTokens:v.prompt_tokens,outputTokens:v.completion_tokens,totalTokens:v.total_tokens};
}
function usageWithin(u:Usage|null):u is Usage{
  return u!==null&&u.inputTokens>0&&u.outputTokens>0&&u.inputTokens<=PLANNER_LIMITS.maxInputTokens&&u.outputTokens<=PLANNER_LIMITS.maxOutputTokens;
}
async function boundedBody(response:Response):Promise<string>{
  if(!response.body)throw Error("body_unavailable");
  const declared=response.headers.get("content-length");
  if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>PLANNER_LIMITS.maxResponseBytes))throw Error("body_limit");
  const reader=response.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});let length=0,body="";
  try{while(true){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;
    if(length>PLANNER_LIMITS.maxResponseBytes){void reader.cancel().catch(()=>{});throw Error("body_limit");}
    body+=decoder.decode(value,{stream:true});
  }return body+decoder.decode();}finally{reader.releaseLock();}
}
const planSchema={
  type:"object",properties:{version:{const:"super-ai1-generative-plan/v1"},kind:{enum:["clarify","plan"]},
    field:{enum:["objective","country","row","thickness","engineering_review"]},
    steps:{type:"array",minItems:1,maxItems:3,items:{anyOf:[
      {type:"object",properties:{tool:{const:"propose_distinta"},comparison:{anyOf:[{type:"null"},{type:"object",properties:{row:{type:"integer",minimum:1,maximum:12},wallMm:{type:"number",exclusiveMinimum:0,maximum:10000}},required:["row","wallMm"],additionalProperties:false}]}},required:["tool","comparison"],additionalProperties:false},
      {type:"object",properties:{tool:{enum:["find_industrial_evidence","suggest_suppliers"]}},required:["tool"],additionalProperties:false}
    ]}}},
  required:["version","kind"],additionalProperties:false,
};
/** Server-only adapter for a later approved synthetic pilot. The dedicated key
 * must never be the Niki/EU key or a default OIDC credential. The DB policy is
 * the actual spending gate, not these local limits or the UI. No automatic retry.
 * No general-purpose live model API. No model or user can authorize a call. */
export async function planWithControlledGateway(request:PlannerRequest,scope:AgentScope,deps:PlannerGatewayDeps):Promise<PlannerGatewayResult>{
  let started=false;
  const empty=(status:PlannerGatewayResult["status"]):PlannerGatewayResult=>({status,plan:null,attemptId:null,planDigest:null,requestDigest:null,usage:null,generationId:null,
    model:PLANNER_MODEL,costMicrousd:null,actualCostState:started?"requires_provider_reconciliation":"not_applicable"});
  if(!deps?.enabled||!allowedEnv(deps.env)||typeof deps.key!=="string"||deps.key.length<32||deps.key.length>2048||/\s/.test(deps.key)||
    !hash(deps.approvedSyntheticPacketDigest)||!hash(deps.reviewInputDigest)||!uuid(scope?.organizationId)||!uuid(scope?.userId))return empty("disabled");
  // No supplied private free text: require exact operator-approved synthetic
  // packet digest. A later real-data policy requires separate approval.
  const snapshot=structuredClone(request);
  if(plannerPacketDigest(snapshot)!==deps.approvedSyntheticPacketDigest)return empty("blocked");
  const body=JSON.stringify({model:PLANNER_MODEL,stream:false,max_tokens:PLANNER_LIMITS.maxOutputTokens,reasoning:{effort:"low"},
    messages:[{role:"system",content:GENERATIVE_PLANNER_INSTRUCTION},{role:"user",content:JSON.stringify(snapshot)}],
    response_format:{type:"json_schema",json_schema:{name:"super_ai1_plan",schema:planSchema}},
    providerOptions:{gateway:{only:[PLANNER_PROVIDER],zeroDataRetention:true,disallowPromptTraining:true}}});
  if(Buffer.byteLength(body,"utf8")>PLANNER_LIMITS.maxRequestBytes)return empty("blocked");
  const key=deps.key,binding=sha(key),id=randomUUID(),digest=gatewayRequestDigest(scope,plannerPacketDigest(snapshot),deps.reviewInputDigest);
  async function bounded<T>(fn:()=>Promise<T>,ms=5000):Promise<T>{
    let timer:ReturnType<typeof setTimeout>|undefined;
    try{return await Promise.race([fn(),new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error("operation_deadline")),ms);})]);}
    finally{if(timer!==undefined)clearTimeout(timer);}
  }
  const fresh=async()=>allowedEnv(deps.env)&&deps.enabled===true&&await bounded(deps.revalidate)===true;
  let p:PlannerPermit|null;
  try{if(!await fresh())return empty("blocked");p=await bounded(()=>deps.ledger.reserve({id,scope:{...scope},digest,packetDigest:plannerPacketDigest(snapshot),credentialBinding:binding}));}
  catch{return empty("budget_unavailable");}
  if(!p)return empty("budget_unavailable");
  // Never send following an ambiguous reservation/claim. A committed slot
  // stays held in storage even if this process crashes or restarts.
  const settle=async(receipt:Omit<PlannerReceipt,"id"|"digest">)=>{
    try{return await bounded(()=>deps.ledger.record({id,digest,...receipt}))===true;}catch{return false;}
  };
  if(!validPermit(p,scope,digest,binding,id))return empty("budget_unavailable");
  const permit=p,claimToken=randomUUID();
  const notSent=()=>settle({claimToken:null,outcome:"not_sent",generationId:null,usage:null,accepted:false,planDigest:null});
  const uncertain=()=>settle({claimToken,outcome:"uncertain",generationId:null,usage:null,accepted:false,planDigest:null});
  try{if(!await fresh()||!validPermit(permit,scope,digest,binding,id))return empty(await notSent()?"blocked":"settlement_unverified");}
  catch{return empty(await notSent()?"blocked":"settlement_unverified");}
  try{if(await bounded(()=>deps.ledger.claim(permit,claimToken))!==true)return empty("budget_unavailable");}
  catch{started=true;return empty("settlement_unverified");} // ambiguous claim, do not release or retry
  started=true; // claimed is conservatively treated as potentially billed
  let response:Response;let v:unknown;
  try{
    if(!await fresh()||!validPermit(permit,scope,digest,binding,id))return empty(await uncertain()?"blocked":"settlement_unverified");
    const timeout=Math.min(PLANNER_LIMITS.timeoutMs,permit.expiresAtMs-Date.now());
    if(timeout<=0)return empty(await uncertain()?"blocked":"settlement_unverified");
    const signal=AbortSignal.timeout(timeout);
    v=await bounded(async()=>{
      response=await (deps.transport??fetch)(ENDPOINT,{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+key},
        body,cache:"no-store",redirect:"error",credentials:"omit",signal});
      if(!response.ok)throw Error("provider_failure");
      return JSON.parse(await boundedBody(response));
    },timeout);
  }catch{return empty(await uncertain()?"provider_unavailable":"settlement_unverified");}
  const parsed=record(v)?v:null;
  const generationId=safeId(parsed?.id)?parsed.id:null,usage=usageFrom(parsed?.usage);
  const c=Array.isArray(parsed?.choices)&&parsed.choices.length===1?parsed.choices[0]:null;
  let plan:GenerativePlan|null=null;
  try{
    if(parsed?.model===PLANNER_MODEL&&generationId&&usageWithin(usage)&&record(c)&&c.finish_reason==="stop"&&record(c.message)&&
      c.message.role==="assistant"&&c.message.refusal==null&&c.message.function_call==null&&
      (c.message.tool_calls===undefined||(Array.isArray(c.message.tool_calls)&&c.message.tool_calls.length===0))&&
      typeof c.message.content==="string"&&await fresh()&&validPermit(permit,scope,digest,binding,id)){
      plan=decodeGenerativePlan(c.message.content,snapshot.rows.length,snapshot.country,snapshot.allowedTools);
    }
  }catch{plan=null;}
  const planDigest=plan?gatewayReviewDigest(digest,plan,id):null;
  if(!await settle({claimToken,outcome:"response_received",generationId,usage,accepted:plan!==null,planDigest}))return empty("settlement_unverified");
  if(!plan||!planDigest)return empty("invalid_output");
  try{if(!await fresh()||!validPermit(permit,scope,digest,binding,id))return empty("blocked");}catch{return empty("blocked");}
  return {...empty("ready"),plan,attemptId:id,planDigest,requestDigest:digest,usage,generationId};
}
