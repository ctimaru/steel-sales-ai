/** G2.B1 maintenance-only durable bridge.
 * No route, Server Action, public RPC, environment-variable activation,
 * credential discovery, automatic retry or scheduled call.
 *
 * The injected query function must be a parameterized connection using the
 * protected, target-verified database owner path. It must commit each call
 * before resolving, never wrap the sequence around the network request in a
 * single transaction. Application/authenticated/service-role credentials have
 * no rights to the private ledger write functions. This bridge does NOT
 * establish that a database connection or key is authorized for staging.
 */
import type { AdvisoryReport } from "./net-eu-engine1-specialists";
import { runReasoning,createGatewayGenerator,type ReasoningDependencies,type Settlement } from "./net-eu-engine1-reasoning-gateway";
import { MODEL_CANDIDATE,REASONING_LIMITS,type StrategicAgenda } from "./net-eu-engine1-reasoning";
type Parameter=string|number|boolean|null;
export type PrivateLedgerQuery=(statement:string,parameters:readonly Parameter[])=>Promise<{rows:readonly {value:unknown}[]}>;
type Permit=NonNullable<Awaited<ReturnType<ReasoningDependencies["reserve"]>>>;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA=/^[0-9a-f]{64}$/;
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const RESERVE="SELECT private.net_eu_engine1_ai_reserve($1::uuid,$2::text,$3::text,$4::timestamptz,$5::text) AS value";
const CLAIM="SELECT private.net_eu_engine1_ai_claim($1::uuid,$2::text,$3::text) AS value";
const RECORD="SELECT private.net_eu_engine1_ai_record($1::uuid,$2::text,$3::uuid,$4::text,$5::text,$6::bigint,$7::bigint,$8::boolean) AS value";
async function value(query:PrivateLedgerQuery,statement:string,parameters:readonly Parameter[]):Promise<unknown>{
 const result=await query(statement,parameters);
 if(!result||!Array.isArray(result.rows)||result.rows.length!==1||!Object.hasOwn(result.rows[0],"value"))throw new Error("Ledger response not verified");
 return result.rows[0].value;
}
function permitFrom(v:unknown):Permit|null{
 if(v===null)return null;
 if(!record(v)||typeof v.id!=="string"||!UUID.test(v.id)||v.scope!=="net-eu-g2"||
  typeof v.digest!=="string"||!SHA.test(v.digest)||v.model!==MODEL_CANDIDATE||v.provider!=="openai"||
  typeof v.expiresAt!=="string"||!Number.isFinite(Date.parse(v.expiresAt))||v.reservedMicrousd!==25000||
  v.maxInputTokens!==REASONING_LIMITS.maxInputTokens||v.maxOutputTokens!==REASONING_LIMITS.maxOutputTokens)
  throw new Error("Ledger reservation response not verified");
 return {id:v.id,scope:"net-eu-g2",digest:v.digest,model:MODEL_CANDIDATE,provider:"openai",
  expiresAt:v.expiresAt,reservedMicrousd:25000,maxInputTokens:REASONING_LIMITS.maxInputTokens,maxOutputTokens:REASONING_LIMITS.maxOutputTokens};
}
export function createPrivateLedgerDependencies(options:{query:PrivateLedgerQuery;requestId:string;credentialBinding:string;
 gateway:ReasoningDependencies["generate"];clock?:()=>Date}):ReasoningDependencies{
 const {query,requestId,credentialBinding,gateway}=options,clock=options.clock??(()=>new Date());
 if(!UUID.test(requestId)||!SHA.test(credentialBinding))throw new Error("Explicit request and credential binding required");
 let attempted=false,issued:Permit|null=null,claimAttempted=false,claimKnown=false,token:string|null=null;
 return {
  reserve:async q=>{
   // This closure is one-use. Database uniqueness also fences replay across
   // independent processes. A failed response is never retried automatically.
   if(attempted)return null;
   attempted=true;
   issued=permitFrom(await value(query,RESERVE,[requestId,q.digest,q.semanticDigest,q.validUntil,credentialBinding]));
   return issued;
  },
  generate:async (p,permit)=>{
   if(!issued||issued.id!==permit.id||issued.digest!==p.digest||claimAttempted)throw new Error("Reservation not available");
   claimAttempted=true;
   const claimed=await value(query,CLAIM,[permit.id,p.digest,credentialBinding]);
   if(claimed===null){claimKnown=true;throw new Error("Ledger claim denied");}
   if(typeof claimed!=="string"||!UUID.test(claimed))throw new Error("Ledger claim response not verified");
   token=claimed;claimKnown=true;
   // The committed claim is the send boundary. A crash or error afterwards
   // remains uncertain even if the request may not have reached the provider.
   return gateway(p,permit,clock());
  },
  settle:async (receipt:Settlement)=>{
   if(!issued||receipt.reservationId!==issued.id||receipt.digest!==issued.digest)return false;
   // An ambiguous claim response cannot be refunded as not_sent.
   if(claimAttempted&&!claimKnown)return false;
   const outcome=!token&&receipt.outcome==="uncertain"?"not_sent":receipt.outcome;
   const generation=outcome==="response_received"?receipt.generationId:null;
   const usage=outcome==="response_received"?receipt.usage:null;
   // Keep the receipt even for invalid or rejected output. The DB holds the
   // reserved amount until independently verified provider reconciliation.
   return await value(query,RECORD,[issued.id,issued.digest,token,outcome,generation,usage?.inputTokens??null,usage?.outputTokens??null,
    outcome==="response_received"&&receipt.accepted])===true;
  }
 };
}
// Explicit trusted maintenance entry point, not wired to the web application.
// The caller must attest the dedicated key's scope and target separately;
// a hash by itself is not proof of key identity or a provider budget.
export async function runControlledReasoning(report:AdvisoryReport,options:{query:PrivateLedgerQuery;requestId:string;
 credentialBinding:string;gatewayKey:string;transport?:typeof fetch;clock?:()=>Date}):Promise<StrategicAgenda>{
 const gateway=createGatewayGenerator(options.gatewayKey,options.transport);
 const deps=createPrivateLedgerDependencies({query:options.query,requestId:options.requestId,
  credentialBinding:options.credentialBinding,gateway,clock:options.clock});
 return runReasoning(report,deps,options.clock);
}
