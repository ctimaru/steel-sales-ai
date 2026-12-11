/**
 * D4 — single-attempt server transport. The trusted database adapter MUST
 * reserve the exact immutable intent atomically and return committed evidence.
 * This module is not a browser action, queue scanner or source of permission.
 * Production admission is OFF by default and requires the hosted SQL contract.
 */
import { createHash } from "node:crypto";
import { assertCommercialEgress, postCommercialEmail } from "./super-ai1-e1b2-commercial-egress.ts";
import type { DeliveryIntent, PreparedDelivery } from "./commercial-negotiation-delivery-evidence.ts";
type Reservation = {status:string;newReservation:boolean;intentRecorded:boolean;notificationAllowed:boolean;leaseId?:string};
type Store = {
  reserve(intent:DeliveryIntent):Promise<Reservation>;
  // Recheck exact lease, digest, scope and permission immediately before POST.
  authorizePost(intent:DeliveryIntent,leaseId:string):Promise<boolean>;
  acknowledge(intent:DeliveryIntent,leaseId:string,providerId:string):Promise<boolean>;
};
type Result = Readonly<{status:"blocked"|"already_reserved"|"uncertain"|"accepted";automaticRetryAllowed:false}>;
const result=(status:Result["status"]):Result=>({status,automaticRetryAllowed:false});
const uuid=/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
function destination(localEndpoint?:string){
  const key=process.env.RESEND_API_KEY;
  if(localEndpoint!==undefined){
    const u=new URL(localEndpoint);
    if(process.env.CI!=="true"||process.env.FLOW1_LOCAL_PROVIDER!=="true"||
      process.env.NEXT_PUBLIC_SUPABASE_URL!=="http://127.0.0.1:54321"||
      key!=="flow1-local-synthetic"||process.env.VERCEL_ENV||process.env.VERCEL==="1"||
      u.protocol!=="http:"||u.hostname!=="127.0.0.1"||!u.port||u.pathname!=="/emails"||
      u.username||u.password||u.search||u.hash)return null;
    return {url:u.href,key,local:true};
  }
  if(process.env.RFQ_ASSISTED_DELIVERY_ENABLED!=="1"||process.env.FLOW1_LOCAL_PROVIDER==="true"||
    !key||key==="flow1-local-synthetic")return null;
  return {url:"https://api.resend.com/emails",key,local:false};
}
/** Never retry even after an HTTP error, lost response, invalid acknowledgement
 * or acknowledgement-storage failure. A later signed event can reconcile.
 * Only the first successful reservation may perform a network request.
 */
export async function executeAssistedDelivery(prepared:PreparedDelivery,store:Store,localEndpoint?:string):Promise<Result>{
  let target:ReturnType<typeof destination>;
  try{target=destination(localEndpoint);}catch{return result("blocked");}
  if(!target||prepared.idempotencyKey!==prepared.intent.identity.idempotencyKey||
    prepared.idempotencyKey!=="rfqh6-"+prepared.intent.identity.messageId||
    createHash("sha256").update(prepared.requestBody,"utf8").digest("hex")!==prepared.intent.payloadHash)
    return result("blocked");
  const envelope={endpoint:target.url,apiKey:target.key,recipient:prepared.intent.identity.recipient,idempotencyKey:prepared.idempotencyKey,body:prepared.requestBody};
  try{assertCommercialEgress(envelope);}catch{return result("blocked");}
  let reservation:Reservation;
  try{reservation=await store.reserve(prepared.intent);}catch{return result("uncertain");}
  if(!reservation.newReservation)return result("already_reserved");
  const lease=reservation.leaseId;
  if(!reservation.intentRecorded||typeof lease!=="string"||!uuid.test(lease)||
    (target.local?!(reservation.status==="reserved_local"&&reservation.notificationAllowed===false||reservation.status==="reserved"&&reservation.notificationAllowed===true):
      (reservation.status!=="reserved"||reservation.notificationAllowed!==true)))return result("uncertain");
  try{
    const response=await postCommercialEmail(envelope,()=>store.authorizePost(prepared.intent,lease));
    if(!response.ok)return result("uncertain");
    const body:unknown=await response.json();
    if(!body||typeof body!=="object"||!("id" in body)||typeof body.id!=="string"||!uuid.test(body.id))
      return result("uncertain");
    return await store.acknowledge(prepared.intent,lease,body.id)===true?result("accepted"):result("uncertain");
  }catch{return result("uncertain");}
}
