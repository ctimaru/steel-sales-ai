import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {createRfqh3DispatchSecurity} from "../lib/rfqh3-dispatch.ts";
import {prepareAssistedNegotiationDelivery} from "../lib/commercial-negotiation-delivery-renderer.ts";
import {buildRfqh6NegotiationEmail} from "../lib/rfqh6-negotiation.ts";

const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const fixture={operationId:id(1),messageId:id(2),ledgerId:id(3),dispatchId:id(4),
  supplierId:id(5),rfqId:id(6),quoteId:id(7),revisionNo:2,attempt:1,
  recipient:"producer@example.test",idempotencyKey:"rfqh6-"+id(2),
  supplierName:"Producer <test>",buyerOrganizationName:"Buyer & Co",rfqTitle:"Synthetic RFQ",
  provider:"resend",kind:"counter_target",dueAt:null,
  body:"Ti chiediamo una revisione dell'offerta secondo i target indicati per le righe selezionate.",
  targets:[{lineId:id(10),position:1,description:"SHS <100>",basis:"eur_t",value:"700.000001",eurT:"700.000001",eurM:"14.000000"}]};
const config={from:"Smart Steel Sales CI <rfq@example.test>",preparedAt:1700000000000,correlationSecret:"synthetic-only-c5d4-correlation-secret"};
function withFixture(run){
  const before=process.env.RFQ_INVITE_SECRET;
  process.env.RFQ_INVITE_SECRET="synthetic-only-c5d4-invite-secret";
  try{
    const security=createRfqh3DispatchSecurity({dispatchId:fixture.dispatchId,rfqId:fixture.rfqId,supplierId:fixture.supplierId,attemptVersion:fixture.attempt});
    run({...fixture,capabilityFingerprint:createHash("sha256").update(security.tokenHash).digest("hex")},security);
  }finally{if(before===undefined)delete process.env.RFQ_INVITE_SECRET;else process.env.RFQ_INVITE_SECRET=before;}
}
test("D4.A uses exact confirmed target strings, existing verified capability and no buyer internals",()=>withFixture((p,security)=>{
 const x=prepareAssistedNegotiationDelivery({...p,originalCents:987654321,competitor:"PRIVATE",token:"forged"},config);
 const payload=JSON.parse(x.requestBody);
 assert.deepEqual(payload.to,[p.recipient]);assert.match(payload.text,/700,000001\/t/);
 assert.match(payload.text,/14,000000\/m/);assert.match(payload.text,/Revisione di riferimento: 2/);
 assert.ok(payload.text.includes("/rfq/respond/"+security.token));assert.ok(payload.html.includes("SHS &lt;100&gt;"));
 assert.ok(!x.requestBody.includes("PRIVATE")&&!x.requestBody.includes("987654321")&&!x.requestBody.includes("forged"));
 assert.ok(!JSON.stringify(x.intent).includes(security.token));assert.ok(!("reply_to" in payload));
 assert.deepEqual(prepareAssistedNegotiationDelivery(p,config),x);
}));
test("D4.A fails closed for different dispatch/attempt, unverified capability, unsafe or duplicate targets",()=>withFixture(p=>{
 for(const change of [{attempt:2},{dispatchId:id(8)},{capabilityFingerprint:"0".repeat(64)}]){
   assert.throws(()=>prepareAssistedNegotiationDelivery({...p,...change},config),/CAPABILITY/);
 }
 for(const change of [{body:"private analysis"},{kind:"message"},{dueAt:"2026-12-03"},{provider:"other"}]){
   assert.throws(()=>prepareAssistedNegotiationDelivery({...p,...change},config),/SCOPE/);
 }
 for(const targets of [[],[p.targets[0],p.targets[0]],[{...p.targets[0],eurT:700.000001}],[{...p.targets[0],value:"700.000002"}]]){
   assert.throws(()=>prepareAssistedNegotiationDelivery({...p,targets},config),/TARGETS/);
 }
}));
test("D4.A legacy numeric email formatting remains unchanged",()=>{
 const email=buildRfqh6NegotiationEmail({buyerOrganizationName:"Buyer",supplierName:"Supplier",rfqTitle:"RFQ",
  kind:"counter_target",body:"Manual",dueAt:null,inviteToken:"synthetic",targets:[{position:1,description:"Tube",eurT:700.123456,eurM:14.123456}]});
 assert.match(email.text,/700,12\/t/);assert.match(email.text,/14,1235\/m/);
 assert.doesNotMatch(email.text,/Revisione di riferimento/);
});
