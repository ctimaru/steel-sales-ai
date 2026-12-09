import test from "node:test";
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import ts from "typescript";
const load=async path=>import("data:text/javascript;base64,"+Buffer.from(ts.transpileModule(readFileSync(new URL(path,import.meta.url),"utf8"),{
 compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}
}).outputText).toString("base64"));
const {prepareRfqh3TrustedEnvelope}=await load("../lib/rfqh3-trusted-envelope.ts");
const {executeProtectedRfqh3Delivery}=await load("../lib/rfqh3-protected-transport.server.ts");
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const hash=v=>createHash("sha256").update(v).digest("hex");
function prepared(recipient="producer@qa.example.test"){
 const identity={rfqId:id(1),supplierId:id(2),dispatchId:id(3),materialSha256:hash("synthetic"),tokenHash:hash("token"),idempotencyKey:"rfqh3-"+id(3)+"-invite-v1"};
 const envelope={from:"SSS QA <rfq@qa.example.test>",recipient,subject:"Synthetic RFQ only",html:"<p>Synthetic test</p>",text:"Synthetic test",replyTo:null,
  headers:{"List-Unsubscribe":"<http://127.0.0.1:3000/api/rfq/unsubscribe/synthetic>","List-Unsubscribe-Post":"List-Unsubscribe=One-Click"}};
 return prepareRfqh3TrustedEnvelope(identity,envelope,Date.now(),"synthetic-transport-correlation-secret");
}
const store=(options={})=>{
 let reserved=false,authorized=false;
 const calls=[];
 return {calls,async reserve(a){calls.push("reserve");if(reserved)return false;reserved=true;return true;},
 async authorizePost(a){calls.push("authorize");if(authorized||options.deny)return false;authorized=true;return true;},
 async acknowledge(a,p){calls.push("ack");assert.equal(p,id(5));return !options.ackFail;},
 async uncertain(a){calls.push("uncertain");}};
};
test("local HTTP transport exactly once, immutable request bytes, revocation and ambiguous provider result",async()=>{
 const vars={CI:"true",SUPER_AI1_E1B2_LOCAL_TRANSPORT:"1",NEXT_PUBLIC_SUPABASE_URL:"http://127.0.0.1:54321",NEXT_PUBLIC_SITE_URL:"http://127.0.0.1:3000",
  VERCEL_ENV:undefined,RESEND_API_KEY:undefined,SUPER_AI1_E1B2_RESEND_TEST_KEY:undefined,SUPER_AI1_E1B2_HOSTED_PROVIDER_PILOT:undefined};
 const old=Object.fromEntries(Object.keys(vars).map(k=>[k,process.env[k]]));
 for(const [k,v] of Object.entries(vars)){if(v===undefined)delete process.env[k];else process.env[k]=v;}
 const requests=[];let code=200,reply={id:id(5)};
 const server=createServer(async(req,res)=>{
   const chunks=[];for await(const chunk of req)chunks.push(chunk);
   requests.push({url:req.url,headers:req.headers,body:Buffer.concat(chunks).toString("utf8")});
   res.writeHead(code,{"Content-Type":"application/json"});res.end(JSON.stringify(reply));
 });
 try{
   await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
   const url="http://127.0.0.1:"+server.address().port+"/emails",p=prepared();
   const s=store();
   assert.deepEqual(await executeProtectedRfqh3Delivery(p,id(4),s,url),{status:"accepted",automaticRetryAllowed:false});
   assert.deepEqual(s.calls,["reserve","authorize","ack"]);
   assert.equal(requests.length,1);assert.equal(requests[0].body,p.requestBody);
   assert.equal(hash(requests[0].body),p.plan.payload_sha256);
   assert.equal(requests[0].headers["idempotency-key"],p.plan.idempotency_key);
   assert.deepEqual(await executeProtectedRfqh3Delivery(p,id(4),s,url),{status:"already_reserved",automaticRetryAllowed:false});
   assert.equal(requests.length,1);
   const denied=store({deny:true});assert.equal((await executeProtectedRfqh3Delivery(p,id(4),denied,url)).status,"blocked");
   assert.deepEqual(denied.calls,["reserve","authorize"]);assert.equal(requests.length,1);
   for(const [status,body,ackFail] of [[500,{error:"synthetic"},false],[200,{id:"not-a-uuid"},false],[200,{id:id(5)},true]]){
     code=status;reply=body;const x=store({ackFail});
     const before=requests.length;
     assert.deepEqual(await executeProtectedRfqh3Delivery(p,id(4),x,url),{status:"uncertain",automaticRetryAllowed:false});
     assert.equal(x.calls.at(-1),"uncertain");assert.equal(requests.length,before+1);
     assert.equal((await executeProtectedRfqh3Delivery(p,id(4),x,url)).status,"already_reserved");
     assert.equal(requests.length,before+1);
   }
   for(const [candidate,endpoint] of [[{...p,requestBody:p.requestBody+" "},url],[prepared("real@example.com"),url],[p,url.replace("127.0.0.1","localhost")],[p,undefined]]){
     const x=store();assert.equal((await executeProtectedRfqh3Delivery(candidate,id(4),x,endpoint)).status,"blocked");assert.deepEqual(x.calls,[]);
   }
   process.env.VERCEL_ENV="production";const x=store();
   assert.equal((await executeProtectedRfqh3Delivery(p,id(4),x,url)).status,"blocked");assert.deepEqual(x.calls,[]);
   console.log("E1B2_PROTECTED_TRANSPORT_PASS: actual loopback bytes, one POST, revocation, ambiguous HTTP/ack hold, unsafe configuration denied");
 }finally{await new Promise(resolve=>server.close(resolve));for(const [k,v] of Object.entries(old)){if(v===undefined)delete process.env[k];else process.env[k]=v;}}
});
