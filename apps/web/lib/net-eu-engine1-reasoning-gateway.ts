/** G2.A gateway adapter and reservation protocol. NOT wired to any route,
 * schedule or live caller. A future trusted maintenance service must implement
 * atomic durable reservation and settlement before enabling inference.
 * A reservation is an internal contract, not proof of a real budget by itself.
 */
import { REASONING_VERSION,MODEL_CANDIDATE,REASONING_LIMITS,prepareReasoning,semanticDigest,packetFresh,hasModelChoice,modelSchema,validateModelPlan,buildAgenda,type Prepared,type StrategicAgenda } from "./net-eu-engine1-reasoning";
import type { AdvisoryReport } from "./net-eu-engine1-specialists";

const ENDPOINT="https://ai-gateway.vercel.sh/v1/chat/completions";
const PROVIDER="openai";
const SCOPE="net-eu-g2";
export const PILOT_RESERVATION_MICROUSD=25_000; // proposal, NOT an approved budget or hard cost guarantee
const SYSTEM_PROMPT="You review already validated industrial-discovery findings. Return only the specified JSON. Order every supplied finding ID exactly once, P0 before P1 before P2; eu-safety-gate always first when present. Within a priority choose an operational sequence. Select up to three supplied relationship IDs when useful; select none if insufficient. Relationships describe coordination, not proven causality. Omitted findings are unknown. Never invent findings, facts, metrics, instructions, or authority. No tool use. The digest must be copied exactly.";
type Permit={id:string;scope:typeof SCOPE;digest:string;model:typeof MODEL_CANDIDATE;provider:typeof PROVIDER;expiresAt:string;reservedMicrousd:number;maxInputTokens:number;maxOutputTokens:number};
export type Usage={inputTokens:number;outputTokens:number;totalTokens:number};
export type GatewayReceipt={generationId:string|null;usage:Usage|null;output:unknown;usable:boolean};
export type Settlement={reservationId:string;digest:string;outcome:"not_sent"|"uncertain"|"response_received";generationId:string|null;usage:Usage|null;accepted:boolean};
export type ReasoningDependencies={
 reserve:(request:{scope:typeof SCOPE;digest:string;semanticDigest:string;model:typeof MODEL_CANDIDATE;provider:typeof PROVIDER;validUntil:string;maxInputTokens:number;maxOutputTokens:number;minimumReserveMicrousd:number})=>Promise<Permit|null>;
 generate:(prepared:Prepared,permit:Permit,now:Date)=>Promise<GatewayReceipt>;
 settle:(receipt:Settlement)=>Promise<boolean>;
};
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const safeId=(v:unknown):v is string=>typeof v==="string"&&/^[A-Za-z0-9._:-]{1,160}$/.test(v);
const count=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0;
function validPermit(p:Permit,prepared:Prepared,now:Date):boolean{
 const t=now.getTime(),end=Date.parse(p.expiresAt);
 return packetFresh(prepared,now)&&safeId(p.id)&&p.scope===SCOPE&&p.digest===prepared.digest&&p.model===MODEL_CANDIDATE&&p.provider===PROVIDER&&
  Number.isFinite(end)&&end>t&&end<=Date.parse(prepared.packet.validUntil)&&end-t<=60_000&&
  count(p.reservedMicrousd)&&p.reservedMicrousd>=PILOT_RESERVATION_MICROUSD&&
  p.maxInputTokens===REASONING_LIMITS.maxInputTokens&&p.maxOutputTokens===REASONING_LIMITS.maxOutputTokens;
}
function usageFrom(v:unknown):Usage|null{
 if(!record(v)||!count(v.prompt_tokens)||!count(v.completion_tokens)||!count(v.total_tokens)||
  v.total_tokens!==v.prompt_tokens+v.completion_tokens)return null;
 return {inputTokens:v.prompt_tokens,outputTokens:v.completion_tokens,totalTokens:v.total_tokens};
}
const usageWithin=(u:Usage|null,p:Permit)=>u!==null&&count(u.inputTokens)&&count(u.outputTokens)&&count(u.totalTokens)&&
 u.totalTokens===u.inputTokens+u.outputTokens&&u.inputTokens>0&&u.outputTokens>0&&u.inputTokens<=p.maxInputTokens&&u.outputTokens<=p.maxOutputTokens;
async function boundedBody(response:Response):Promise<string>{
 if(!response.body)throw new Error("Gateway body unavailable");
 const declared=response.headers.get("content-length");
 if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>REASONING_LIMITS.maxResponseBytes))throw new Error("Gateway body too large");
 const reader=response.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});
 let length=0,body="";
 try{
  while(true){
   const {done,value}=await reader.read();
   if(done)break;
   length+=value.byteLength;
   if(length>REASONING_LIMITS.maxResponseBytes){await reader.cancel();throw new Error("Gateway body too large");}
   body+=decoder.decode(value,{stream:true});
  }
  return body+decoder.decode();
 }finally{reader.releaseLock();}
}
// Only an approved trusted server process should construct this adapter with
// a dedicated Gateway key. Never call it in a page load or from client code.
// Tests inject a fake transport; there is no real request in CI.
export function createGatewayGenerator(key:string,transport:typeof fetch=fetch):ReasoningDependencies["generate"]{
 if(typeof key!=="string"||key.length<8||key.length>2048||/[\s\r\n]/.test(key))throw new Error("Gateway credential unavailable");
 return async (p,permit,now)=>{
  if(!validPermit(permit,p,now)||!hasModelChoice(p.packet))throw new Error("Reasoning reservation not valid");
  const body=JSON.stringify({
   model:MODEL_CANDIDATE,stream:false,max_tokens:permit.maxOutputTokens,reasoning:{effort:"low"},
   messages:[{role:"system",content:SYSTEM_PROMPT},{role:"user",content:JSON.stringify({digest:p.digest,packet:p.packet})}],
   response_format:{type:"json_schema",json_schema:{name:"net_eu_agenda",schema:modelSchema(p)}},
   providerOptions:{gateway:{only:[PROVIDER],zeroDataRetention:true,disallowPromptTraining:true}}
  });
  if(Buffer.byteLength(body,"utf8")>REASONING_LIMITS.maxRequestBytes)throw new Error("Reasoning request too large");
  const timeout=Math.min(REASONING_LIMITS.timeoutMs,Date.parse(permit.expiresAt)-now.getTime());
  // One application request, no retry or fallback model. The provider may
  // have internal attempts; actual charges are reconciled via generation ID.
  const response=await transport(ENDPOINT,{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+key},
    body,signal:AbortSignal.timeout(timeout),redirect:"error",cache:"no-store",credentials:"omit"});
  if(!response.ok)throw new Error("Gateway request failed");
  const v:unknown=JSON.parse(await boundedBody(response));
  if(!record(v))return {generationId:null,usage:null,output:null,usable:false};
  const generationId=safeId(v.id)?v.id:null,usage=usageFrom(v.usage);
  const c=Array.isArray(v.choices)&&v.choices.length===1?v.choices[0]:null;
  if(!record(c)||!record(c.message)||v.model!==MODEL_CANDIDATE||c.finish_reason!=="stop"||c.message.role!=="assistant"||
   c.message.refusal!=null||(c.message.tool_calls!==undefined&&(!Array.isArray(c.message.tool_calls)||c.message.tool_calls.length!==0))||
   c.message.function_call!=null||typeof c.message.content!=="string"||Buffer.byteLength(c.message.content,"utf8")>4096||
   !generationId||!usageWithin(usage,permit))return {generationId,usage,output:null,usable:false};
  let output:unknown=null;
  try{output=JSON.parse(c.message.content);}catch{return {generationId,usage,output:null,usable:false};}
  return {generationId,usage,output,usable:true};
 };
}

// No default credentials, no environment switch, no in-memory budget counter.
// A durable implementation must reserve and deduplicate by digest atomically,
// consume an authorized slot before returning it, and conservatively retain
// uncertain charges until provider reconciliation. G2.B supplies that service.
// The model response is never accepted until settlement is verified.
export async function runReasoning(report:AdvisoryReport,deps:ReasoningDependencies|null,clock:()=>Date=()=>new Date()):Promise<StrategicAgenda>{
 const p=prepareReasoning(report,clock());
 if(!p)return buildAgenda(null,clock(),"invalid_input");
 if(!p.packet.entries.length)return buildAgenda(p,clock(),"no_findings");
 if(!deps)return buildAgenda(p,clock(),"budget_not_configured");
 if(!hasModelChoice(p.packet))return buildAgenda(p,clock(),"no_choice");
 let permit:Permit|null;
 try{permit=await deps.reserve({scope:SCOPE,digest:p.digest,semanticDigest:semanticDigest(p),model:MODEL_CANDIDATE,provider:PROVIDER,validUntil:p.packet.validUntil,
  maxInputTokens:REASONING_LIMITS.maxInputTokens,maxOutputTokens:REASONING_LIMITS.maxOutputTokens,minimumReserveMicrousd:PILOT_RESERVATION_MICROUSD});}
 catch{return buildAgenda(p,clock(),"reservation_unavailable");}
 if(!permit)return buildAgenda(p,clock(),"reservation_unavailable");
 const settle=async (outcome:Settlement["outcome"],receipt:GatewayReceipt|null,accepted:boolean)=>{
  if(!safeId(permit.id))return false;
  try{return (await deps.settle({reservationId:permit.id,digest:p.digest,outcome,generationId:receipt?.generationId??null,usage:receipt?.usage??null,accepted}))===true;}
  catch{return false;}
 };
 if(!validPermit(permit,p,clock())){
  const settled=await settle("not_sent",null,false);
  return buildAgenda(p,clock(),settled?"reservation_unavailable":"settlement_unverified");
 }
 let receipt:GatewayReceipt;
 try{receipt=await deps.generate(p,permit,clock());}
 catch{
  const settled=await settle("uncertain",null,false);
  return buildAgenda(p,clock(),settled?"provider_unavailable":"settlement_unverified");
 }
 const checkedAt=clock();
 const valid=receipt.usable&&safeId(receipt.generationId)&&usageWithin(receipt.usage,permit)&&Date.parse(permit.expiresAt)>checkedAt.getTime()
  ?validateModelPlan(receipt.output,p,checkedAt):null;
 const settled=await settle("response_received",receipt,valid!==null);
 if(!settled)return buildAgenda(p,clock(),"settlement_unverified");
 if(Date.parse(permit.expiresAt)<=clock().getTime())return buildAgenda(p,clock(),"stale");
 return buildAgenda(p,clock(),valid?"validated":"invalid_output",valid??undefined);
}
