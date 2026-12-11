import "server-only";
import { createClient } from "@/lib/supabase/server";
import { officeWriteDenied } from "@/lib/office-profile-guard";
import { parseAssistedReview, readAssistedPreparation, record, uuid, type AssistedPreparation, type AssistedConfirmation } from "@/lib/commercial-negotiation-confirmation-contract";
import { prepareAssistedNegotiationDelivery } from "@/lib/commercial-negotiation-delivery-renderer";
import { executeAssistedDelivery } from "@/lib/commercial-negotiation-delivery-transport";

function configuration(){
  const secret=process.env.RFQ_ASSISTED_TRANSPORT_SECRET;
  const key=process.env.RESEND_API_KEY,localEndpoint=process.env.RFQ_ASSISTED_DELIVERY_LOCAL_URL;
  if(process.env.RFQ_ASSISTED_DELIVERY_ENABLED!=="1"||!secret||secret.length<32||secret.length>512||!key||!process.env.RFQ_INVITE_SECRET)return null;
  if(process.env.FLOW1_LOCAL_PROVIDER==="true"){
    if(process.env.CI!=="true"||process.env.NEXT_PUBLIC_SUPABASE_URL!=="http://127.0.0.1:54321"||
      process.env.NEXT_PUBLIC_SITE_URL!=="http://127.0.0.1:3000"||key!=="flow1-local-synthetic"||
      process.env.VERCEL_ENV||process.env.VERCEL==="1"||localEndpoint!=="http://127.0.0.1:38779/emails")return null;
  }else if(localEndpoint!==undefined||key==="flow1-local-synthetic")return null;
  return {secret,localEndpoint,from:process.env.RFQ_EMAIL_FROM||"Smart Steel Sales <rfq@smartsteelsales.com>"};
}
type Client=Awaited<ReturnType<typeof createClient>>;
export async function assistedDeliveryAvailable(supabase:Client,rfqId:string):Promise<boolean>{
  const config=configuration();
  if(!config||!uuid(rfqId))return false;
  try{
    const {data,error}=await supabase.rpc("rfqh6_assisted_ready",{p_secret:config.secret,p_rfq:rfqId});
    return !error&&data===true;
  }catch{return false;}
}
async function actorClient(){
  const config=configuration();
  if(!config)return null;
  const supabase=await createClient();
  const {data,error}=await supabase.auth.getUser();
  if(error||!data.user||await officeWriteDenied("purchasing"))return null;
  return {config,supabase};
}
export async function prepareAssistedReview(input:unknown):Promise<AssistedPreparation>{
  const selection=parseAssistedReview(input);
  if(!selection)return {status:"blocked"};
  try{
    const actor=await actorClient();if(!actor)return {status:"blocked"};
    const {data,error}=await actor.supabase.rpc("rfqh6_assisted_prepare",{p_secret:actor.config.secret,p_review:selection});
    return error?{status:"blocked"}:readAssistedPreparation(selection,data,Date.now());
  }catch{return {status:"blocked"};}
}
export async function confirmAssistedReview(operationId:unknown):Promise<AssistedConfirmation>{
  if(!uuid(operationId))return {status:"blocked"};
  let actor:Awaited<ReturnType<typeof actorClient>>;
  try{actor=await actorClient();}catch{return {status:"blocked"};}
  if(!actor)return {status:"blocked"};
  const {supabase,config}=actor,base={p_secret:config.secret,p_operation:operationId};
  let confirmation:unknown;
  try{
    const {data,error}=await supabase.rpc("rfqh6_assisted_confirm",base);
    if(error){
      // These SQLSTATEs are rejected transactions, not ambiguous network failures.
      return {status:["42501","22023","40001","23505","55P03"].includes(error.code)?"blocked":"uncertain"};
    }
    confirmation=data;
  }catch{return {status:"uncertain"};}
  if(!record(confirmation)||!record(confirmation.receipt)||confirmation.receipt.operationId!==operationId||!uuid(confirmation.receipt.messageId))
    return {status:"uncertain"};
  if(confirmation.alreadyConfirmed===true&&confirmation.projection===null)return {status:"already_confirmed"};
  const receipt=confirmation.receipt,projection=confirmation.projection;
  if(confirmation.alreadyConfirmed!==false||!record(projection)||
    !["operationId","messageId","rfqId","supplierId","quoteId","revisionNo","dispatchId"].every(key=>projection[key]===receipt[key]))
    return {status:"registered_uncertain"};
  try{
    const prepared=prepareAssistedNegotiationDelivery(projection,{from:config.from,preparedAt:Date.now(),correlationSecret:config.secret});
    const result=await executeAssistedDelivery(prepared,{
      reserve:async intent=>{
        const {data,error}=await supabase.rpc("rfqh6_assisted_reserve",{...base,p_intent:intent});
        if(error||!record(data)||typeof data.status!=="string"||typeof data.newReservation!=="boolean"||
          typeof data.intentRecorded!=="boolean"||typeof data.notificationAllowed!=="boolean")throw Error("ASSISTED_RESERVATION");
        return {status:data.status,newReservation:data.newReservation,intentRecorded:data.intentRecorded,notificationAllowed:data.notificationAllowed,
          ...(uuid(data.leaseId)?{leaseId:data.leaseId}:{})};
      },
      authorizePost:async(intent,lease)=>{
        const {data,error}=await supabase.rpc("rfqh6_assisted_authorize_post",{...base,p_lease:lease,p_hash:intent.payloadHash});
        return !error&&data===true;
      },
      acknowledge:async(intent,lease,provider)=>{
        const {data,error}=await supabase.rpc("rfqh6_assisted_ack",{...base,p_lease:lease,p_hash:intent.payloadHash,p_provider:provider});
        return !error&&data===true;
      }
    },config.localEndpoint);
    return {status:result.status==="accepted"?"accepted":"registered_uncertain"};
  }catch{return {status:"registered_uncertain"};}
}
