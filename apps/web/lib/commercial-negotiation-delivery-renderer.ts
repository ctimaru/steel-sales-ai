/**
 * C.5.D4.A: exact assisted notification renderer. Server-side only; no
 * transport, endpoint, credential lookup other than existing invite helper,
 * DB access or authority to send. Input must come from the trusted private
 * transaction projection; never expose or accept it from a browser.
 */
import { createHash, timingSafeEqual } from "node:crypto";
import { createRfqh3DispatchSecurity } from "./rfqh3-dispatch.ts";
import { buildRfqh6NegotiationEmail, type Rfqh6ExactSharedTarget } from "./rfqh6-negotiation.ts";
import { prepareDeliveryEvidence } from "./commercial-negotiation-delivery-evidence.ts";

const uuid=/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const hex=/^[0-9a-f]{64}$/;
const neutral="Ti chiediamo una revisione dell'offerta secondo i target indicati per le righe selezionate.";
const record=(x:unknown):x is Record<string,unknown>=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const positiveInt=(x:unknown):x is number=>typeof x==="number"&&Number.isSafeInteger(x)&&x>0;
const rate=(x:unknown):x is string=>typeof x==="string"&&/^\d{1,12}\.\d{6}$/.test(x)&&!/^0\.0{6}$/.test(x);
function requiredText(x:unknown,max:number):string {
  if(typeof x!=="string"||!x.trim()||x.length>max||/[\x00-\x1f\x7f]/.test(x))throw Error("ASSISTED_RENDER_TEXT");
  return x;
}
function identityField(x:unknown):string {
  if(typeof x!=="string"||!uuid.test(x))throw Error("ASSISTED_RENDER_IDENTITY");
  return x;
}
function exactTargets(input:unknown):Rfqh6ExactSharedTarget[]{
  if(!Array.isArray(input)||input.length<1||input.length>200)throw Error("ASSISTED_RENDER_TARGETS");
  const lines=new Set<string>(),positions=new Set<number>();
  const targets=input.map(x=>{
    if(!record(x)||typeof x.lineId!=="string"||!uuid.test(x.lineId)||lines.has(x.lineId)||
      !positiveInt(x.position)||positions.has(x.position)||!rate(x.value)||!rate(x.eurT)||!rate(x.eurM)||
      (x.basis!=="eur_t"&&x.basis!=="eur_m")||x.value!==(x.basis==="eur_t"?x.eurT:x.eurM))
      throw Error("ASSISTED_RENDER_TARGETS");
    lines.add(x.lineId);positions.add(x.position);
    return {position:x.position,description:requiredText(x.description,4000),eurT:x.eurT,eurM:x.eurM};
  });
  return targets.sort((a,b)=>a.position-b.position);
}
export function prepareAssistedNegotiationDelivery(projection:unknown,config:{from:string;preparedAt:number;correlationSecret:string}){
  if(!record(projection)||projection.provider!=="resend"||projection.kind!=="counter_target"||
    projection.body!==neutral||projection.dueAt!==null||!positiveInt(projection.attempt)||
    !positiveInt(projection.revisionNo))throw Error("ASSISTED_RENDER_SCOPE");
  const identity={
    operationId:identityField(projection.operationId),messageId:identityField(projection.messageId),
    ledgerId:identityField(projection.ledgerId),dispatchId:identityField(projection.dispatchId),
    supplierId:identityField(projection.supplierId),rfqId:identityField(projection.rfqId),
    quoteId:identityField(projection.quoteId),attempt:projection.attempt,revisionNo:projection.revisionNo,
    recipient:requiredText(projection.recipient,254),idempotencyKey:requiredText(projection.idempotencyKey,256)
  };
  if(identity.idempotencyKey!=="rfqh6-"+identity.messageId)throw Error("ASSISTED_RENDER_IDENTITY");
  const targets=exactTargets(projection.targets);
  const security=createRfqh3DispatchSecurity({dispatchId:identity.dispatchId,rfqId:identity.rfqId,
    supplierId:identity.supplierId,attemptVersion:identity.attempt});
  // SQL projection contains SHA256(token_hash), not the raw capability.
  // Reconstruct via the existing RFQH3 helper, verify BEFORE rendering.
  const actual=createHash("sha256").update(security.tokenHash,"utf8").digest("hex");
  if(typeof projection.capabilityFingerprint!=="string"||!hex.test(projection.capabilityFingerprint)||
    !timingSafeEqual(Uint8Array.from(Buffer.from(actual,"hex")),Uint8Array.from(Buffer.from(projection.capabilityFingerprint,"hex"))))
    throw Error("ASSISTED_RENDER_CAPABILITY");
  const email=buildRfqh6NegotiationEmail({
    buyerOrganizationName:requiredText(projection.buyerOrganizationName,200),
    supplierName:projection.supplierName===null?null:requiredText(projection.supplierName,200),
    rfqTitle:requiredText(projection.rfqTitle,400),
    kind:"counter_target",body:neutral,dueAt:null,inviteToken:security.token,targets,
    sourceRevisionNo:identity.revisionNo
  });
  // Reply-To is deliberately absent in this candidate: no unverified mailbox,
  // client-supplied header or private buyer email leaks into the envelope.
  return prepareDeliveryEvidence(identity,{from:config.from,to:[identity.recipient],subject:email.subject,
    html:email.html,text:email.text},config.preparedAt,config.correlationSecret);
}
