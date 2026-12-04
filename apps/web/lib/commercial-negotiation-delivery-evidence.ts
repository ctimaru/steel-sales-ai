/**
 * C.5.D2.B.3 — server-side delivery evidence, NOT a sender or a DB claim.
 * Only for a trusted, previously authorized immutable delivery projection.
 * A production integration MUST commit the intent before the first POST and
 * match verified provider events atomically. No client/API entry or fetch.
 */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

type Identity = Readonly<{
  operationId: string; messageId: string; ledgerId: string; dispatchId: string;
  supplierId: string; rfqId: string; quoteId: string; revisionNo: number; attempt: number;
  recipient: string; idempotencyKey: string;
}>;
type RenderedEmail = Readonly<{
  from: string; to: readonly string[]; subject: string; html: string; text: string;
  reply_to?: readonly string[];
}>;
export type DeliveryIntent = Readonly<{
  identity: Identity; from: string; subject: string; payloadHash: string;
  correlation: string; preparedAt: number;
}>;
export type PreparedDelivery = Readonly<{
  intent: DeliveryIntent; requestBody: string; idempotencyKey: string;
}>;
const TAG="sss_negotiation_v1";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const HEX=/^[0-9a-f]{64}$/;
const mailbox=(v:unknown):v is string=>typeof v==="string"&&v.length<=254&&
  /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z0-9-]+$/.test(v)&&!v.includes("..");
const bounded=(v:unknown,max:number):v is string=>typeof v==="string"&&v.length>0&&v.length<=max&&!/[\x00-\x1f\x7f]/.test(v);
const positiveInt=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>0;
const record=(v:unknown):v is Record<string,unknown>=>typeof v==="object"&&v!==null&&!Array.isArray(v);
const hash=(v:string)=>createHash("sha256").update(v,"utf8").digest("hex");
const sameHex=(a:string,b:string)=>HEX.test(a)&&HEX.test(b)&&timingSafeEqual(Uint8Array.from(Buffer.from(a,"hex")),Uint8Array.from(Buffer.from(b,"hex")));
function requireIdentity(i:Identity) {
  if(![i.operationId,i.messageId,i.ledgerId,i.dispatchId,i.supplierId,i.rfqId,i.quoteId].every(v=>typeof v==="string"&&UUID.test(v))||
    !positiveInt(i.revisionNo)||!positiveInt(i.attempt)||!mailbox(i.recipient)||i.idempotencyKey!=="rfqh6-"+i.messageId)
    throw new Error("ASSISTED_DELIVERY_IDENTITY");
  // Explicit allow-list. A whole RFQ, private economics, or extra fields
  // accidentally present in the caller's object are never serialized.
  return Object.freeze({operationId:i.operationId,messageId:i.messageId,ledgerId:i.ledgerId,
    dispatchId:i.dispatchId,supplierId:i.supplierId,rfqId:i.rfqId,quoteId:i.quoteId,
    revisionNo:i.revisionNo,attempt:i.attempt,recipient:i.recipient,idempotencyKey:i.idempotencyKey});
}

/** Prepare bytes ONCE from the trusted renderer, not from client text or
 * a reselected recipient. The caller must independently verify source,
 * session, capability hash, suppression and permission before dispatch.
 * Never log or persist the raw capability-bearing body in a public table.
 */
export function prepareDeliveryEvidence(identity:Identity,email:RenderedEmail,preparedAt:number,secret:string):PreparedDelivery {
  const i=requireIdentity(identity);
  if(!positiveInt(preparedAt)||typeof secret!=="string"||Buffer.byteLength(secret)<32||
    !bounded(email.from,320)||!bounded(email.subject,512)||
    !Array.isArray(email.to)||email.to.length!==1||email.to[0]!==i.recipient||
    typeof email.html!=="string"||typeof email.text!=="string"||!email.html||!email.text||
    Buffer.byteLength(email.html)+Buffer.byteLength(email.text)>131072||
    (email.reply_to!==undefined&&(!Array.isArray(email.reply_to)||email.reply_to.length!==1||!mailbox(email.reply_to[0]))))
    throw new Error("ASSISTED_DELIVERY_ENVELOPE");
  const body={from:email.from,to:[i.recipient],subject:email.subject,html:email.html,text:email.text,
    ...(email.reply_to?{reply_to:[email.reply_to[0]]}:{})};
  // Derive an opaque, server-only correlation tag from the precise identity
  // and immutable rendered bytes; no email address or RFQ ids in the tag.
  const correlation=createHmac("sha256",secret).update(JSON.stringify([TAG,i,hash(JSON.stringify(body)),preparedAt])).digest("hex");
  const requestBody=JSON.stringify({...body,tags:[{name:TAG,value:correlation}]});
  const intent=Object.freeze({identity:i,from:body.from,subject:body.subject,
    payloadHash:hash(requestBody),correlation,preparedAt});
  return Object.freeze({intent,requestBody,idempotencyKey:i.idempotencyKey});
}

export type DeliveryObservation = Readonly<{
  eventId: string; providerId: string; event: "accepted"|"delayed"|"delivered"|"bounced"|"complained"|"failed"|"suppressed";
  occurredAt: number;
}>;
type Match = Readonly<{kind:"matched";observation:DeliveryObservation}> |
  Readonly<{kind:"rejected";reason:"shape"|"identity"|"time"|"event"}>;
const events:Readonly<Record<string,DeliveryObservation["event"]>>={
  "email.sent":"accepted","email.delivery_delayed":"delayed","email.delivered":"delivered",
  "email.bounced":"bounced","email.complained":"complained","email.failed":"failed","email.suppressed":"suppressed"
};

/** Call ONLY after verifying the provider's raw-body Svix signature.
 * The verified event id is the signature envelope id, never a body field.
 * A signed event is not itself proof of a DB claim; the durable intent must
 * exist before accepting it. Unknown/missing tags never fall back to email.
 */
export function matchVerifiedDeliveryEvent(intent:DeliveryIntent,verifiedEventId:string,event:unknown):Match {
  if(!bounded(verifiedEventId,200)||!record(event)||!record(event.data)||
    typeof event.type!=="string"||typeof event.created_at!=="string")
    return {kind:"rejected",reason:"shape"};
  const data=event.data, mapped=Object.hasOwn(events,event.type)?events[event.type]:undefined;
  if(!mapped)return {kind:"rejected",reason:"event"};
  const at=Date.parse(event.created_at);
  if(!Number.isFinite(at)||at<intent.preparedAt)return {kind:"rejected",reason:"time"};
  if(typeof data.email_id!=="string"||!UUID.test(data.email_id)||!Array.isArray(data.to)||data.to.length!==1||
    data.to[0]!==intent.identity.recipient||data.from!==intent.from||data.subject!==intent.subject||
    !record(data.tags)||typeof data.tags[TAG]!=="string"||!sameHex(data.tags[TAG],intent.correlation))
    return {kind:"rejected",reason:"identity"};
  return {kind:"matched",observation:{eventId:verifiedEventId,providerId:data.email_id,event:mapped,occurredAt:at}};
}

export type DeliveryReadback=Readonly<{
  providerId:string|null; status:"uncertain"|"accepted"|"delayed"|"delivered"|"bounced"|"complained"|"failed"|"suppressed"|"conflict";
  observedEventIds:readonly string[];
  automaticRetryAllowed:false;
}>;

/** Deterministic read model over already verified and durably deduped events.
 * API acknowledgement is acceptance, not delivery. A conflict stays
 * quarantined; missing response or events never permits automatic retry.
 * Persist with UNIQUE event_id and CAS/row locks; do not use this as a lock.
 */
export function deliveryReadback(acknowledgedProviderId:string|null,observations:readonly DeliveryObservation[]):DeliveryReadback {
  const ids=new Map<string,DeliveryObservation>();
  let conflict=acknowledgedProviderId!==null&&!UUID.test(acknowledgedProviderId);
  for(const e of observations){
    const prior=ids.get(e.eventId);
    if(prior&&(prior.providerId!==e.providerId||prior.event!==e.event||prior.occurredAt!==e.occurredAt))conflict=true;
    else if(!prior)ids.set(e.eventId,e);
  }
  const providerIds=new Set([...ids.values()].map(e=>e.providerId));
  if(acknowledgedProviderId)providerIds.add(acknowledgedProviderId);
  if(providerIds.size>1)conflict=true;
  const seen=new Set([...ids.values()].map(e=>e.event));
  const outcomes=["bounced","failed","suppressed"].filter(e=>seen.has(e as DeliveryObservation["event"]));
  // A contradictory terminal outcome cannot silently turn into "delivered".
  if(!seen.has("complained")&&(outcomes.length>1||(outcomes.length>0&&seen.has("delivered"))))conflict=true;
  const status:DeliveryReadback["status"]=conflict?"conflict":seen.has("complained")?"complained":
    seen.has("bounced")?"bounced":seen.has("suppressed")?"suppressed":seen.has("failed")?"failed":
    seen.has("delivered")?"delivered":seen.has("delayed")?"delayed":
    seen.has("accepted")||acknowledgedProviderId!==null?"accepted":"uncertain";
  return {providerId:providerIds.size===1&&!conflict?[...providerIds][0]:null,status,
    observedEventIds:[...ids.keys()].sort(),automaticRetryAllowed:false};
}
