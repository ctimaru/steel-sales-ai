/** G2.B2 initial, one-shot pilot orchestration. No automatic invocation.
 * All secrets and actual transport are supplied by the protected operator CLI.
 * Provider attestation is an explicit trusted human control, not API proof.
 */
import { createHash,timingSafeEqual } from "node:crypto";
import { evaluateSpecialists } from "./net-eu-engine1-specialists";
import { parseEuMonitor } from "./net-eu-engine1-monitor";
import { parseOperationsState } from "./net-eu-engine1-operations";
import { parseOperationalIntelligence } from "./net-eu-engine1-intelligence";
import { parseAiBudget } from "./net-eu-engine1-ai-budget";
import { prepareReasoning,semanticDigest,hasModelChoice,MODEL_CANDIDATE } from "./net-eu-engine1-reasoning";
import { runControlledReasoning,type PrivateLedgerQuery } from "./net-eu-engine1-reasoning-ledger";

export const STAGING_REF="lwrrrphakpbjhbzljqhn";
const TEAM="team_UOHjmeMwmplUldDocZfjBmns";
const ORIGIN="https://"+STAGING_REF+".supabase.co";
const SHA=/^[a-f0-9]{64}$/;
const COMMIT=/^[a-f0-9]{40}$/;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const TIME=/^20\d{2}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?Z$/;
const hash=(v:string)=>createHash("sha256").update(v,"utf8").digest("hex");
const rec=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const time=(v:unknown):v is string=>typeof v==="string"&&TIME.test(v)&&Number.isFinite(Date.parse(v));
const eq=(a:string,b:string)=>a.length===b.length&&timingSafeEqual(new TextEncoder().encode(a),new TextEncoder().encode(b));
function requireOk(ok:unknown,code:string):asserts ok {if(!ok)throw new Error(code);}
const fields=["contract","team","keyId","keySha256","budgetUsd","period","byok","zdr","noTraining","noRewrite","model","provider","checkedAt","attestedUntil","trialExpiresAt","evidenceSha256","approvalId","requestId"] as const;
type Attestation={
 contract:"net-eu-g2b2-provider-attestation-v1";team:typeof TEAM;keyId:string;keySha256:string;budgetUsd:"5.00";period:"monthly";
 byok:false;zdr:true;noTraining:true;noRewrite:true;model:typeof MODEL_CANDIDATE;provider:"openai";
 checkedAt:string;attestedUntil:string;trialExpiresAt:string;evidenceSha256:string;approvalId:string;requestId:string;
};
export function parsePilotAttestation(v:unknown,key:string,now:Date):Attestation {
 requireOk(rec(v)&&Object.keys(v).length===fields.length&&fields.every(k=>Object.hasOwn(v,k)),"ATTESTATION_SHAPE");
 requireOk(v.contract==="net-eu-g2b2-provider-attestation-v1"&&v.team===TEAM&&typeof v.keyId==="string"&&/^[A-Za-z0-9._:-]{1,160}$/.test(v.keyId)&&
  typeof v.keySha256==="string"&&SHA.test(v.keySha256)&&typeof key==="string"&&key.length>=8&&key.length<=2048&&!/\s/.test(key)&&eq(v.keySha256,hash(key)),"CREDENTIAL_BINDING");
 requireOk(v.budgetUsd==="5.00"&&v.period==="monthly"&&v.byok===false&&v.zdr===true&&v.noTraining===true&&v.noRewrite===true&&v.model===MODEL_CANDIDATE&&v.provider==="openai","PROVIDER_SCOPE");
 requireOk(time(v.checkedAt)&&time(v.attestedUntil)&&time(v.trialExpiresAt)&&Number.isFinite(now.getTime()),"ATTESTATION_TIME");
 const n=now.getTime(),c=Date.parse(v.checkedAt),a=Date.parse(v.attestedUntil),t=Date.parse(v.trialExpiresAt);
 requireOk(c<=n&&n-c<=24*3600000&&a>=n+120000&&a<=c+24*3600000&&a<=t&&t<=n+7*86400000,"ATTESTATION_EXPIRED");
 requireOk(typeof v.evidenceSha256==="string"&&SHA.test(v.evidenceSha256)&&typeof v.approvalId==="string"&&UUID.test(v.approvalId)&&typeof v.requestId==="string"&&UUID.test(v.requestId)&&v.approvalId!==v.requestId,"APPROVAL_ID");
 return Object.fromEntries(fields.map(k=>[k,v[k]])) as Attestation;
}

const OWNER_AUTH=ORIGIN+"/auth/v1/user";
const RPC=ORIGIN+"/rest/v1/rpc/";
const MAX_BYTES=256000;
async function bounded(response:Response):Promise<unknown>{
 requireOk(response.ok&&response.body,"STAGING_OWNER_READ_FAILED");
 const reader=response.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});
 let total=0,s="";
 try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;requireOk(total<=MAX_BYTES,"STAGING_RESPONSE_LIMIT");s+=decoder.decode(value,{stream:true});}return JSON.parse(s+decoder.decode());}
 finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}
export async function readPilotOwner(input:{publishableKey:string;accessToken:string;transport?:typeof fetch;clock?:()=>Date}){
 const {publishableKey,accessToken}=input,transport=input.transport??fetch,clock=input.clock??(()=>new Date());
 // Modern publishable key only. No secret/service key or fabricated JWT.
 requireOk(/^sb_publishable_[A-Za-z0-9_-]{10,256}$/.test(publishableKey)&&/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(accessToken)&&accessToken.length<=8192,"OWNER_SESSION_REQUIRED");
 const call=async(url:string,method:"GET"|"POST")=>bounded(await transport(url,{method,headers:{apikey:publishableKey,Authorization:"Bearer "+accessToken,"Content-Type":"application/json"},
  ...(method==="POST"?{body:"{}"}:{}),redirect:"error",cache:"no-store",credentials:"omit",signal:AbortSignal.timeout(12000)}));
 const user=await call(OWNER_AUTH,"GET");
 requireOk(rec(user)&&typeof user.id==="string"&&UUID.test(user.id),"OWNER_SESSION_REQUIRED");
 const [owner,m,o,i,b]=await Promise.all(["is_platform_superadmin","net_eu_engine1_owner_monitor","net_eu_engine1_owner_operations","net_eu_engine1_owner_intelligence","net_eu_engine1_owner_ai_budget"].map(name=>call(RPC+name,"POST")));
 const monitor=parseEuMonitor(m),operations=parseOperationsState(o),intelligence=parseOperationalIntelligence(i),budget=parseAiBudget(b);
 requireOk(owner===true&&monitor&&operations&&intelligence&&budget,"OWNER_SOURCES_UNAVAILABLE");
 const now=clock(),report=evaluateSpecialists({monitor,operations,intelligence},now),p=prepareReasoning(report,now);
 requireOk(p&&hasModelChoice(p.packet),"NO_VERIFIABLE_MODEL_CHOICE");
 // The first pilot cannot proceed with an unrelated/used trial. All three
 // source reads must also be recent, even if a national subledger is null.
 requireOk(Object.values(report.sources).every(s=>s.status==="fresh"),"STALE_OWNER_SOURCES");
 requireOk(Math.max(...Object.values(report.sources).map(s=>Date.parse(s.observedAt!)))-Math.min(...Object.values(report.sources).map(s=>Date.parse(s.observedAt!)))<=60000,"OWNER_SOURCE_SKEW");
 requireOk(Date.parse(budget.observed_at)<=now.getTime()&&now.getTime()-Date.parse(budget.observed_at)<=60000,"STALE_BUDGET");
 requireOk(budget.state==="unconfigured"&&budget.enabled===false&&budget.daily_attempts===0&&budget.unresolved===0&&budget.month_confirmed_microusd===0&&budget.month_reserved_microusd===0,"LEDGER_NOT_PRISTINE");
 return {ownerId:user.id,report,prepared:p,budget};
}
export const PILOT_SQL={
 status:`SELECT jsonb_build_object('revision',p.revision,'enabled',p.enabled,'overrun',p.overrun,'active_trial',p.active_trial,
 'trials',(SELECT count(*) FROM private.net_eu_engine1_ai_trials),
 'reservations',(SELECT count(*) FROM private.net_eu_engine1_ai_reservations),
 'events',(SELECT count(*) FROM private.net_eu_engine1_ai_policy_events)) AS value FROM private.net_eu_engine1_ai_policy p WHERE singleton`,
 authorize:"SELECT private.net_eu_engine1_ai_authorize($1::uuid,$2::uuid,$3::bigint,$4::text,$5::text,$6::text,$7::timestamptz,$8::timestamptz) AS value",
 pause:"SELECT private.net_eu_engine1_ai_pause($1::bigint) AS value",
 receipt:`SELECT jsonb_build_object('state',state,'accepted',accepted,'generation_present',generation_id IS NOT NULL,
 'input_tokens',input_tokens,'output_tokens',output_tokens,'actual_cost_usd',actual_cost_usd) AS value
 FROM private.net_eu_engine1_ai_reservations WHERE request_id=$1::uuid`
} as const;
async function value(query:PrivateLedgerQuery,statement:string,parameters:readonly (string|number|boolean|null)[]=[]):Promise<unknown>{
 const r=await query(statement,parameters);
 requireOk(r&&Array.isArray(r.rows)&&r.rows.length===1&&Object.hasOwn(r.rows[0],"value"),"LEDGER_READ_UNVERIFIED");
 return r.rows[0].value;
}
type Options={query:PrivateLedgerQuery;attestation:unknown;gatewayKey:string;publishableKey:string;accessToken:string;toolingSha:string;
 ownerTransport?:typeof fetch;gatewayTransport?:typeof fetch;clock?:()=>Date};
export async function planPilot(o:Options){
 const clock=o.clock??(()=>new Date());
 requireOk(COMMIT.test(o.toolingSha),"TOOLING_REVISION");
 const a=parsePilotAttestation(o.attestation,o.gatewayKey,clock());
 const owner=await readPilotOwner({publishableKey:o.publishableKey,accessToken:o.accessToken,transport:o.ownerTransport,clock});
 const state=await value(o.query,PILOT_SQL.status);
 requireOk(rec(state)&&state.revision===0&&state.enabled===false&&state.overrun===false&&state.active_trial===null&&state.trials===0&&state.reservations===0&&state.events===0,"LEDGER_NOT_PRISTINE");
 // Binds exact operator evidence and unchanged decision content, not the
 // fresh timestamps which necessarily differ between PLAN and RUN.
 const attestationSha=hash(JSON.stringify(a));
 const manifest=hash(JSON.stringify({contract:"net-eu-g2b2-plan-v1",target:STAGING_REF,tooling:o.toolingSha,
  owner:owner.ownerId,attestationSha,semantic:semanticDigest(owner.prepared),revision:0}));
 return {a,owner,attestationSha,manifest};
}
export async function executePilot(o:Options,approvedManifest:string){
 requireOk(SHA.test(approvedManifest),"EXPLICIT_MANIFEST_REQUIRED");
 const p=await planPilot(o);
 requireOk(eq(p.manifest,approvedManifest),"PLAN_CHANGED");
 // A single, committed CAS authorization. Never retry a lost authorization
 // response. Once a trial exists the pristine preflight permanently refuses
 // subsequent invocations, including a different request ID.
 const ok=await value(o.query,PILOT_SQL.authorize,[p.a.approvalId,p.owner.ownerId,0,STAGING_REF,p.a.keySha256,p.attestationSha,p.a.trialExpiresAt,p.a.attestedUntil]);
 requireOk(ok===true,"AUTHORIZATION_NOT_CONFIRMED");
 let agenda:Awaited<ReturnType<typeof runControlledReasoning>>|null=null,pauseConfirmed=false;
 try{
  agenda=await runControlledReasoning(p.owner.report,{query:o.query,requestId:p.a.requestId,credentialBinding:p.a.keySha256,
   gatewayKey:o.gatewayKey,transport:o.gatewayTransport,clock:o.clock});
 }finally{
  // Fail-closed one-shot trial. A process kill can prevent this write; a
  // second invocation still cannot pass pristine preflight. Operator must
  // inspect and pause through the protected maintenance path after a crash.
  try{pauseConfirmed=await value(o.query,PILOT_SQL.pause,[1])===true;}catch{pauseConfirmed=false;}
 }
 let receipt:unknown=null;
 try{receipt=await value(o.query,PILOT_SQL.receipt,[p.a.requestId]);}catch{/* no inference of absence */}
 const receiptState=rec(receipt)&&["reserved","sending","not_sent","uncertain","response_received","reconciled"].includes(String(receipt.state))?String(receipt.state):"unverified";
 return {contract:"net-eu-g2b2-pilot-result-v1",requestId:p.a.requestId,mode:agenda?.mode??"rules",
  agendaState:agenda?.state??"unverified",pauseConfirmed,receiptState,
  accepted:rec(receipt)&&receipt.accepted===true&&agenda?.mode==="model",
  generationPresent:rec(receipt)&&receipt.generation_present===true,
  inputTokens:rec(receipt)&&Number.isSafeInteger(receipt.input_tokens)?receipt.input_tokens:null,
  outputTokens:rec(receipt)&&Number.isSafeInteger(receipt.output_tokens)?receipt.output_tokens:null,
  order:agenda?.mode==="model"?agenda.items.map(f=>f.id):[],
  relations:agenda?.mode==="model"?agenda.connections.map(c=>c.id):[],
  actualCost:"not_reconciled",requiresMaintenance:!pauseConfirmed||receiptState!=="not_sent"};
}
