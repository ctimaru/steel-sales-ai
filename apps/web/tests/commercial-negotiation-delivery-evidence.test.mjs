import assert from "node:assert/strict";
import test from "node:test";
import {prepareDeliveryEvidence,matchVerifiedDeliveryEvent,deliveryReadback} from "../lib/commercial-negotiation-delivery-evidence.ts";

const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const at=Date.parse("2026-12-03T10:00:00Z");
const secret="synthetic-local-only-c5d2b3-correlation-secret";
const identity={operationId:id(1),messageId:id(2),ledgerId:id(3),dispatchId:id(4),supplierId:id(5),
  rfqId:id(6),quoteId:id(7),revisionNo:2,attempt:1,recipient:"producer@example.test",idempotencyKey:"rfqh6-"+id(2)};
const mail={from:"Smart Steel Sales <rfq@example.test>",to:[identity.recipient],subject:"Counter target · RFQ",
  html:"<p>Riga 1: 700,000001 EUR/t</p>",text:"Riga 1: 700,000001 EUR/t",reply_to:["reply@example.test"]};
const prepared=()=>prepareDeliveryEvidence(identity,mail,at,secret);
function event(p,type="email.sent",patch={}){
 return {type,created_at:new Date(at+1000).toISOString(),
   data:{email_id:id(90),from:mail.from,to:[identity.recipient],subject:mail.subject,
     tags:{sss_negotiation_v1:p.intent.correlation},...patch}};
}
function observed(p,type,eventId,patch={}){
 const x=matchVerifiedDeliveryEvent(p.intent,eventId,event(p,type,patch));assert.equal(x.kind,"matched");return x.observation;
}
test("D2.B.3 exact envelope and opaque deterministic correlation; no private fields",()=>{
 const a=prepared(),b=prepared();assert.deepEqual(a,b);assert.equal(a.idempotencyKey,identity.idempotencyKey);
 const payload=JSON.parse(a.requestBody);
 assert.deepEqual(payload.to,[identity.recipient]);assert.equal(payload.text,mail.text);
 assert.equal(payload.tags[0].value,a.intent.correlation);
 assert.match(a.intent.payloadHash,/^[a-f0-9]{64}$/);
 assert.equal(a.requestBody.includes(identity.operationId),false);
 const extra=prepareDeliveryEvidence({...identity,competitor:"PRIVATE",originalCents:123},{...mail,bcc:["other@example.test"]},at,secret);
 assert.equal(extra.requestBody,a.requestBody);assert.equal("competitor" in extra.intent.identity,false);
 for(const changed of [{...mail,text:mail.text+"!"},{...mail,subject:"Changed"},{...mail,reply_to:["different@example.test"]}]){
  const c=prepareDeliveryEvidence(identity,changed,at,secret);
  assert.notEqual(c.intent.payloadHash,a.intent.payloadHash);assert.notEqual(c.intent.correlation,a.intent.correlation);
 }
 assert.throws(()=>prepareDeliveryEvidence(identity,{...mail,to:["wrong@example.test"]},at,secret),/ENVELOPE/);
 assert.throws(()=>prepareDeliveryEvidence(identity,{...mail,to:[identity.recipient,identity.recipient]},at,secret),/ENVELOPE/);
 assert.throws(()=>prepareDeliveryEvidence({...identity,idempotencyKey:"another-key"},mail,at,secret),/IDENTITY/);
 assert.throws(()=>prepareDeliveryEvidence(identity,mail,at,"short"),/ENVELOPE/);
});
test("D2.B.3 verified events require exact tag, single recipient, sender, subject and event time",()=>{
 const p=prepared();const valid=event(p);
 assert.equal(matchVerifiedDeliveryEvent(p.intent,"evt_1",valid).kind,"matched");
 for(const patch of [{tags:{}},{tags:{sss_negotiation_v1:"0".repeat(64)}},{to:["wrong@example.test"]},
  {to:[identity.recipient,"other@example.test"]},{from:"Impostor <rfq@example.test>"},{subject:"other"},{email_id:"bad"}]){
  assert.deepEqual(matchVerifiedDeliveryEvent(p.intent,"evt_1",event(p,"email.sent",patch)),{kind:"rejected",reason:"identity"});
 }
 assert.deepEqual(matchVerifiedDeliveryEvent(p.intent,"evt_1",{...valid,created_at:new Date(at-1).toISOString()}),{kind:"rejected",reason:"time"});
 assert.deepEqual(matchVerifiedDeliveryEvent(p.intent,"evt_1",{...valid,type:"email.received"}),{kind:"rejected",reason:"event"});
 assert.deepEqual(matchVerifiedDeliveryEvent(p.intent,"",valid),{kind:"rejected",reason:"shape"});
});
test("D2.B.3 lost response stays uncertain; exact signed correlation can recover acceptance and delivery",()=>{
 const p=prepared();const sent=observed(p,"email.sent","e1"),delivered=observed(p,"email.delivered","e2"),delayed=observed(p,"email.delivery_delayed","e3");
 assert.deepEqual(deliveryReadback(null,[]),{providerId:null,status:"uncertain",observedEventIds:[],automaticRetryAllowed:false});
 assert.equal(deliveryReadback(id(90),[]).status,"accepted");
 assert.equal(deliveryReadback(null,[sent]).status,"accepted");
 const read=deliveryReadback(null,[delivered,delayed,sent,delivered]);
 assert.deepEqual(read,{providerId:id(90),status:"delivered",observedEventIds:["e1","e2","e3"],automaticRetryAllowed:false});
 assert.deepEqual(deliveryReadback(null,[sent,delayed,delivered]),read);
});
test("D2.B.3 duplicate event conflicts, distinct provider ids and contradictory terminal evidence quarantine",()=>{
 const p=prepared(),sent=observed(p,"email.sent","e1"),delivered=observed(p,"email.delivered","e2");
 const mismatch=observed(p,"email.sent","e3",{email_id:id(91)});
 const failed=observed(p,"email.failed","e4"),complaint=observed(p,"email.complained","e5");
 for(const read of [deliveryReadback(id(91),[sent]),deliveryReadback(null,[sent,mismatch]),
  deliveryReadback(null,[delivered,{...sent,eventId:"e2"}]),deliveryReadback(null,[delivered,failed])]){
  assert.equal(read.status,"conflict");assert.equal(read.providerId,null);assert.equal(read.automaticRetryAllowed,false);
 }
 assert.equal(deliveryReadback(null,[sent,failed]).status,"failed");
 assert.equal(deliveryReadback(null,[delivered,complaint,sent]).status,"complained");
});
