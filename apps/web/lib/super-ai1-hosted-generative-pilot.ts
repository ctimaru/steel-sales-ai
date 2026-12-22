import "server-only";
import {industrialChatPilotAllowed} from "./super-ai1-industrial-chat-pilot";
import {plannerDatabaseConfig} from "./super-ai1-postgres-driver";
import {normalizeGenerativeInput,plannerRequest} from "./super-ai1-generative-plan";
import {plannerPacketDigest} from "./super-ai1-controlled-gateway";
import type {GenerativeReviewInput} from "./super-ai1-generative-review-contract";

type Env=Readonly<Record<string,string|undefined>>;
/** Versioned, wholly synthetic benchmark. No customer names, notes, prices,
 * attachments or real procurement objective. Row IDs are not sent to model. */
export function syntheticPlannerCase():GenerativeReviewInput{
 return {objective:"Confronta per la riga 1 lo spessore da 6 a 8 mm e cerca produttori in Italia per tutte le righe. Indica se un singolo candidato può coprirle.",
  country:"IT",locale:"it",rows:[
   {id:"pilot-A",description:"Tubo rettangolare 200 × 100 × 6 mm",standard:"EN 10219",grade:"S355J2H",quantityMode:"bars",quantity:"40",barLengthM:"12"},
   {id:"pilot-B",description:"Tubo quadro 100 × 100 × 5 mm",standard:"EN 10219",grade:"S235JRH",quantityMode:"meters",quantity:"100",barLengthM:""}
  ]};
}
export function syntheticPlannerDigest():string{
 const parsed=normalizeGenerativeInput(syntheticPlannerCase());
 if(!parsed.ok)throw Error("synthetic_fixture_invalid");
 return plannerPacketDigest(plannerRequest(parsed.input,["propose_distinta","find_industrial_evidence","suggest_suppliers"]));
}
/** Page affordance only. No DB or provider call on render. The server action
 * and durable ledger independently authenticate and gate every operation. */
export function hostedGenerativePilotAllowed(scope:{organizationId:string;userId:string;role?:string},env:Env=process.env):boolean{
 if(!plannerDatabaseConfig(env)||!industrialChatPilotAllowed(scope,env)||
    env.SUPER_AI1_GENERATIVE_ACTOR!==scope.organizationId+":"+scope.userId)return false;
 const k=env.SUPER_AI1_GENERATIVE_GATEWAY_KEY??"";
 if(k.length<32||k.length>2048||/\s/.test(k))return false;
 try{return env.SUPER_AI1_GENERATIVE_SYNTHETIC_PACKET_SHA256===syntheticPlannerDigest();}catch{return false;}
}
