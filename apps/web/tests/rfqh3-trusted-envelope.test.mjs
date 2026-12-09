import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import ts from "typescript";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const compile=s=>ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const uri=s=>"data:text/javascript;base64,"+Buffer.from(s).toString("base64");
const legal=uri(compile(read("../lib/legal.ts"))),site=uri(compile(read("../lib/site.ts")));
const dispatch=await import(uri(compile(read("../lib/rfqh3-dispatch.ts")).replace('"@/lib/legal"',JSON.stringify(legal)).replace('"./legal.ts"',JSON.stringify(legal)).replace('"@/lib/site"',JSON.stringify(site)).replace('"./site.ts"',JSON.stringify(site))));
const {serializeRfqh3Envelope,prepareRfqh3TrustedEnvelope,matchRfqh3VerifiedAcceptance,verifiedRfqh3LifecycleFields}=await import(uri(compile(read("../lib/rfqh3-trusted-envelope.ts"))));
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const hash=s=>createHash("sha256").update(s,"utf8").digest("hex");
const at=Date.parse("2026-12-09T12:00:00Z");
const secret="synthetic-only-rfq-envelope-correlation-secret";
function fixture(run){
 const original=process.env.RFQ_INVITE_SECRET;
 process.env.RFQ_INVITE_SECRET="synthetic-only-rfq-envelope-invite-secret";
 try{
   const i={rfqId:id(1),supplierId:id(2),dispatchId:id(3),materialSha256:hash("synthetic source revision")};
   const security=dispatch.createRfqh3DispatchSecurity({...i,attemptVersion:1});
   const links=dispatch.buildRfqh3RecipientLinks(security.token);
   const email=dispatch.buildRfqh3Email({
     buyerOrganizationName:"Synthetic Buyer & Co",supplierName:"Producer <test>",
     title:"Test RFQ",buyerMessage:"Richiesta sintetica",dueAt:null,
     inviteUrl:links.inviteUrl,optOutUrl:links.optOutUrl,
     lines:[{position:1,description:"RHS <200x100x6>",standardCode:"EN 10219",gradeCode:"S355J2H",
       finishCode:null,quantityMode:"bars",quantity:20,barLengthM:6,weightKgM:25,lineMeters:120,lineTonnes:3,note:null,targetEurT:987654321}]
   });
   const input={from:"Smart Steel Sales CI <rfq@example.test>",recipient:"producer@example.test",
     replyTo:"buyer@example.test",headers:links.headers,...email};
   const identity={...i,tokenHash:security.tokenHash,idempotencyKey:security.idempotencyKey};
   run(identity,input,security);
 }finally{if(original===undefined)delete process.env.RFQ_INVITE_SECRET;else process.env.RFQ_INVITE_SECRET=original;}
}
test("canonical legacy transport remains byte-identical with or without optional headers/reply-to",()=>fixture((i,input)=>{
 for(const x of [input,{...input,replyTo:null,headers:undefined}]){
   assert.equal(serializeRfqh3Envelope(x),JSON.stringify({from:x.from,to:[x.recipient],subject:x.subject,
     html:x.html,text:x.text,reply_to:x.replyTo?[x.replyTo]:undefined,headers:x.headers}));
 }
}));
test("first invite uses canonical RFQ render, exact bytes and opaque correlation, not private economics",()=>fixture((i,input,security)=>{
 const x=prepareRfqh3TrustedEnvelope(i,input,at,secret);
 const body=JSON.parse(x.requestBody);
 assert.deepEqual(body.to,[input.recipient]);assert.deepEqual(body.reply_to,[input.replyTo]);
 assert.deepEqual(body.headers,input.headers);
 assert.ok(body.html.includes("RHS &lt;200x100x6&gt;"));
 assert.ok(body.text.includes("EN 10219")&&body.text.includes("S355J2H")&&body.text.includes("20 barre"));
 assert.ok(body.text.includes(security.token));
 assert.ok(!x.requestBody.includes("987654321"));
 assert.ok(!JSON.stringify(x.plan).includes(security.token));
 assert.ok(!JSON.stringify(x.evidence).includes(security.token));
 assert.equal(x.plan.payload_sha256,hash(x.requestBody));assert.equal(x.plan.recipient_sha256,hash(input.recipient));
 assert.equal(x.plan.idempotency_key,i.idempotencyKey);
 assert.deepEqual(Object.keys(x.plan).sort(),["dispatch_id","idempotency_key","payload_sha256","recipient_sha256","supplier_id","token_hash"].sort());
 assert.deepEqual(body.tags,[{name:"sss_rfq_invite_v1",value:x.evidence.correlation}]);
 assert.deepEqual(prepareRfqh3TrustedEnvelope(i,input,at,secret),x);
 for(const [identity,envelope] of [[{...i,materialSha256:hash("changed source")},input],[i,{...input,subject:"Changed subject"}],[i,{...input,recipient:"other@example.test"}]]){
   const changed=prepareRfqh3TrustedEnvelope(identity,envelope,at,secret);
   assert.notEqual(changed.plan.payload_sha256,x.plan.payload_sha256);
   assert.notEqual(changed.evidence.correlation,x.evidence.correlation);
 }
 assert.throws(()=>prepareRfqh3TrustedEnvelope({...i,idempotencyKey:"wrong"},input,at,secret),/IDENTITY/);
 assert.throws(()=>prepareRfqh3TrustedEnvelope(i,{...input,headers:{}},at,secret),/UNSUBSCRIBE/);
}));
test("verified event matcher binds provider acceptance to the exact reserved attempt, not a bare email",()=>fixture((i,input)=>{
 const {evidence}=prepareRfqh3TrustedEnvelope(i,input,at,secret);
 const event={type:"email.sent",created_at:new Date(at+1000).toISOString(),
   data:{email_id:id(4),to:[input.recipient],from:input.from,subject:input.subject,tags:{sss_rfq_invite_v1:evidence.correlation}}};
 assert.deepEqual(matchRfqh3VerifiedAcceptance(evidence,"msg_synthetic",event),{
   kind:"matched",eventId:"msg_synthetic",providerId:id(4),outcome:"accepted",occurredAt:at+1000});
 for(const change of [{to:["other@example.test"]},{to:[input.recipient,input.recipient]},{from:"other"},{subject:"other"},{tags:{}},{tags:{sss_rfq_invite_v1:hash("wrong")}},{email_id:"bad"}]){
   assert.deepEqual(matchRfqh3VerifiedAcceptance(evidence,"msg_synthetic",{...event,data:{...event.data,...change}}),{kind:"rejected",reason:"identity"});
 }
 assert.deepEqual(matchRfqh3VerifiedAcceptance(evidence,"msg_synthetic",{...event,type:"email.delivered"}),{kind:"rejected",reason:"event"});
 assert.deepEqual(matchRfqh3VerifiedAcceptance(evidence,"msg_synthetic",{...event,created_at:new Date(at-1).toISOString()}),{kind:"rejected",reason:"time"});
 assert.deepEqual(matchRfqh3VerifiedAcceptance(evidence,null,event),{kind:"rejected",reason:"shape"});
}));

test("all documented Resend receipt types project only exact correlation fields; ambiguous tags fail closed",()=>fixture((i,input)=>{
 const {evidence}=prepareRfqh3TrustedEnvelope(i,input,at,secret);
 const data={email_id:id(4),to:[input.recipient],from:input.from,subject:input.subject,tags:{sss_rfq_invite_v1:evidence.correlation}};
 for(const [type,kind] of [["email.sent","accepted"],["email.delivery_delayed","delayed"],["email.delivered","delivered"],["email.bounced","bounced"],["email.complained","complained"],["email.failed","failed"],["email.suppressed","suppressed"]]){
   const event={type,created_at:new Date(at+1000).toISOString(),data},raw=JSON.stringify(event);
   const fields=verifiedRfqh3LifecycleFields("msg_test",event,raw);
   assert.equal(fields.kind,kind);assert.equal(fields.recipient,input.recipient);
   assert.equal(fields.event_hash,hash(raw));assert.equal(fields.recipient_hash,hash(input.recipient));
 }
 const event={type:"email.delivered",created_at:new Date(at+1000).toISOString(),data};
 for(const x of [{...event,type:"email.opened"},{...event,data:{...data,tags:{...data.tags,sss_negotiation_v1:hash("ambiguous")}}},{...event,data:{...data,to:[input.recipient,input.recipient]}},{...event,data:{...data,tags:[]}}])
   assert.equal(verifiedRfqh3LifecycleFields("msg_test",x,JSON.stringify(x)),null);
}));
