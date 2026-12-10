import assert from "node:assert/strict";
import {test} from "node:test";
import {assertCommercialEgress,postCommercialEmail} from "./super-ai1-e1b2-commercial-egress.ts";
const keys=["CI","FLOW1_LOCAL_PROVIDER","NEXT_PUBLIC_SUPABASE_URL","NEXT_PUBLIC_SITE_URL","RESEND_API_KEY","VERCEL_ENV","VERCEL","FLOW1_EMAIL_LOCAL_URL","RFQ_ASSISTED_DELIVERY_LOCAL_URL"];
const baseline=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
const originalFetch=globalThis.fetch;
const local=()=>{for(const k of keys)delete process.env[k];Object.assign(process.env,{CI:"true",FLOW1_LOCAL_PROVIDER:"true",NEXT_PUBLIC_SUPABASE_URL:"http://127.0.0.1:54321",NEXT_PUBLIC_SITE_URL:"http://127.0.0.1:3000",RESEND_API_KEY:"flow1-local-synthetic"});};
const live=()=>{for(const k of keys)delete process.env[k];Object.assign(process.env,{NEXT_PUBLIC_SUPABASE_URL:"https://fixture.example.test",RESEND_API_KEY:"non-provider-fixture-key"});};
const env=(recipient="supplier@qa.example.test")=>({endpoint:"http://127.0.0.1:38081/emails",apiKey:"flow1-local-synthetic",recipient,idempotencyKey:"rfqh3-test-invite-v1",body:JSON.stringify({to:[recipient],subject:"Synthetic only",html:"<p>test</p>",text:"test"})});
test("shared gate, no network by construction",async t=>{
 let requests=[],auth=0;
 globalThis.fetch=async (url,init)=>{requests.push({url,init});return new Response('{"id":"local"}',{status:200});};
 const authorize=async()=>{auth++;return true;};
 try{
  await t.test("one exact authorized loopback POST, immutable envelope and no redirects",async()=>{
   local();const request=env();
   const r=await postCommercialEmail(request,async()=>{auth++;request.body=JSON.stringify({to:["changed@qa.example.test"]});return true;});
   assert.equal(r.status,200);assert.equal(requests.length,1);assert.equal(requests[0].url,env().endpoint);
   assert.equal(requests[0].init.redirect,"error");assert.equal(requests[0].init.body,env().body);assert.equal(auth,1);
  });
  await t.test("deny false, truthy non-boolean and thrown preflight",async()=>{
   for(const fn of [async()=>false,async()=>1,async()=>{throw Error("RPC unavailable");}])await assert.rejects(postCommercialEmail(env(),fn));
   assert.equal(requests.length,1);
  });
  await t.test("deny wrong target, query, redirect-like input and wrong key before authorization",async()=>{
   for(const x of [{...env(),endpoint:"https://api.resend.com/emails"},{...env(),endpoint:"http://127.0.0.1:38081/emails?x=1"},{...env(),endpoint:"http://127.0.0.1:9999/emails"},{...env(),apiKey:"wrong"}])await assert.rejects(postCommercialEmail(x,authorize),/COMMERCIAL_EGRESS_BLOCKED/);
   assert.equal(auth,1);assert.equal(requests.length,1);
  });
  await t.test("deny extra, changed or malformed recipients",async()=>{
   for(const b of [{to:["wrong@qa.example.test"]},{to:["supplier@qa.example.test","extra@qa.example.test"]},{to:["supplier@qa.example.test"],cc:[]},{to:["supplier@qa.example.test"],bcc:[]}])await assert.rejects(postCommercialEmail({...env(),body:JSON.stringify(b)},authorize),/COMMERCIAL_EGRESS_BLOCKED/);
   await assert.rejects(postCommercialEmail({...env(),body:"not json"},authorize));
   assert.equal(auth,1);assert.equal(requests.length,1);
  });
  await t.test("deny unsafe local config and non-synthetic loopback recipients",async()=>{
   process.env.VERCEL_ENV="preview";
   await assert.rejects(postCommercialEmail(env(),authorize));local();
   await assert.rejects(postCommercialEmail(env("fixture@vendor.demo"),authorize));assert.equal(auth,1);
  });
  await t.test("deny synthetic mail to live even with live-like settings and arbitrary caller authority",async()=>{
   live();
   for(const mail of ["a@qa.example.test","a@sample.invalid","a@example.com","a@sub.example.net","a@host.localhost"]){
     const x={...env(mail),endpoint:"https://api.resend.com/emails",apiKey:process.env.RESEND_API_KEY};
     await assert.rejects(postCommercialEmail(x,authorize),/COMMERCIAL_EGRESS_BLOCKED/);
   }
   assert.equal(auth,1);assert.equal(requests.length,1);
  });
  await t.test("second environment check after authorization denies changed context",async()=>{
   local();await assert.rejects(postCommercialEmail(env(),async()=>{process.env.VERCEL="1";return true;}));local();
   assert.equal(requests.length,1);
  });
  await t.test("ordinary address with mock live settings passes pure policy only; never fetch",()=>{
   live();assert.doesNotThrow(()=>assertCommercialEgress({...env("fixture@vendor.demo"),endpoint:"https://api.resend.com/emails",apiKey:process.env.RESEND_API_KEY}));
   assert.equal(requests.length,1);
  });
 }finally{
  globalThis.fetch=originalFetch;
  for(const k of keys)if(baseline[k]===undefined)delete process.env[k];else process.env[k]=baseline[k];
 }
});
