/** A4.5 source-level qualification, network-free. Real renderer envelope,
 * typed command boundary and synthetic preview restrictions. No hosted keys.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import * as crypto from "node:crypto";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import vm from "node:vm";
const require=createRequire(import.meta.url),ts=require("typescript");
function load(path,env,modules={},fetcher=()=>{throw Error("NETWORK_FORBIDDEN");}){
 const source=readFileSync(new URL("../"+path,import.meta.url),"utf8");
 const out=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,strict:true},reportDiagnostics:true});
 assert.equal((out.diagnostics??[]).filter(d=>d.category===ts.DiagnosticCategory.Error).length,0);
 const m={exports:{}};
 vm.runInNewContext(out.outputText,{module:m,exports:m.exports,process:{env},Buffer,Date,JSON,Uint8Array,AbortSignal,fetch:fetcher,require:name=>{if(name==="node:crypto")return crypto;if(Object.hasOwn(modules,name))return modules[name];throw Error("Unexpected module: "+name);}});
 return m.exports;
}
const local={CI:"true",SUPER_AI1_E1B2_STAGING_REVIEW:"1",SUPER_AI1_E1B2_REVIEW_SECRET:"a".repeat(64),RFQ_INVITE_SECRET:"b".repeat(64),NEXT_PUBLIC_SUPABASE_URL:"http://127.0.0.1:54321",NEXT_PUBLIC_SITE_URL:"http://127.0.0.1:3000",SUPER_AI1_GENERATIVE_PILOT:"0"};
const preview={...local,CI:"false",VERCEL_ENV:"preview",VERCEL_URL:"synthetic-sss.vercel.app",NEXT_PUBLIC_SITE_URL:"https://synthetic-sss.vercel.app",NEXT_PUBLIC_SUPABASE_URL:"https://lwrrrphakpbjhbzljqhn.supabase.co"};
const rfq="00000000-0000-4000-8000-000000000001",supplier="00000000-0000-4000-8000-000000000002",operation="00000000-0000-4000-8000-000000000003",revision="c".repeat(64),material="d".repeat(64);
const input={rfqId:rfq,dueAt:null,buyerMessage:"Synthetic test",expectedSupplierIds:[supplier]};
const sha=s=>createHash("sha256").update(s).digest("hex");
function harness(env=local,opts={}){
 const calls=[],mode=load("lib/super-ai1-e1b2-staging-mode.ts",env);
 const recipient=opts.recipient??"sales@producer.example.test";
 const projection={rfqId:rfq,materialSha256:material,title:"Synthetic A4.5",buyerOrganizationName:"Synthetic buyer",recipients:[{id:supplier,name:"Synthetic producer",email:recipient}],lines:[{position:1,description:"RHS 100 × 50 × 5",standardCode:"EN 10219",gradeCode:"S235",finishCode:null,quantityMode:"bars",quantity:2,barLengthM:6,weightKgM:10,lineMeters:12,lineTonnes:.12,note:null}]};
 const envelope=load("lib/rfqh3-trusted-envelope.ts",env);
 const site=load("lib/site.ts",env);
 const renderer=load("lib/rfqh3-dispatch.ts",env,{"./site.ts":site,"./legal.ts":{legalIdentity:()=>({}),legalIdentityConfigured:()=>false}});
 const client={auth:{getUser:async()=>({data:{user:opts.anonymous?null:{id:"synthetic",is_anonymous:!!opts.isAnonymous}},error:null})},
  rpc:async(name,args)=>{calls.push({name,args});if(opts.reject===name)return {data:null,error:{code:"42501"}};
    if(name==="super_ai1_c1_project")return {data:projection,error:null};
    if(name==="super_ai1_c1_prepare")return {data:{operation_id:operation,review_sha256:revision,expires_at:new Date(Date.now()+300000).toISOString()},error:null};
    if(name==="super_ai1_c1_confirm")return {data:opts.status??"confirmed_queued",error:null};
    throw Error("Unexpected RPC: "+name);
  }};
 const adapter=load("lib/rfqh3-staging-review.server.ts",env,{
  "@/lib/supabase/server":{createClient:async()=>client},
  "@/lib/office-profile-guard":{officeWriteDenied:async area=>{assert.equal(area,"purchasing");return opts.viewer?"denied":null;}},
  "@/lib/super-ai1-e1b2-staging-mode":mode,
  "@/lib/rfqh3-dispatch":renderer,
  "@/lib/rfqh3-trusted-envelope":envelope});
 return {calls,mode,adapter,renderer};
}
test("explicit exact staging preview or local CI only; default and production denied",()=>{
 const mode=load("lib/super-ai1-e1b2-staging-mode.ts",{});
 assert.equal(mode.trustedReviewEnabled(local),true);assert.equal(mode.trustedReviewEnabled(preview),true);
 assert.equal(mode.trustedReviewEnabled({}),false);
 for(const env of [{...preview,VERCEL_ENV:"production"},{...preview,NEXT_PUBLIC_SUPABASE_URL:"https://wrong.supabase.co"},{...preview,NEXT_PUBLIC_SITE_URL:"https://www.smartsteelsales.com"},{...preview,RESEND_API_KEY:"forbidden"},{...preview,SUPABASE_SERVICE_ROLE_KEY:"forbidden"},{...preview,SUPABASE_SECRET_KEY:"forbidden"},{...preview,SUPER_AI1_GENERATIVE_PILOT:"1"},{...preview,SUPER_AI1_PRIVATE_PDF_ENABLED:"1"},{...preview,RFQ_INVITE_SECRET:preview.SUPER_AI1_E1B2_REVIEW_SECRET},{...preview,SUPER_AI1_E1B2_STAGING_REVIEW:"0"},{...local,VERCEL:"1"}])assert.equal(mode.trustedReviewEnabled(env),false);
 assert.equal(mode.isProtectedReviewMode({...preview,SUPER_AI1_E1B2_STAGING_REVIEW:"0"}),true);
});
test("real canonical renderer binds exact synthetic recipients and material to typed prepare, then explicit confirm",async()=>{
 const h=harness(preview),v=await h.adapter.prepareStagingTrustedRfqReview(input);
 assert.equal(v.operationId,operation);assert.equal(v.revision,revision);
 assert.equal(h.calls.map(x=>x.name).join(","),"super_ai1_c1_project,super_ai1_c1_prepare");
 const a=h.calls[1].args;assert.equal(a.p_secret,preview.SUPER_AI1_E1B2_REVIEW_SECRET);
 assert.equal(a.p_rfq,rfq);assert.equal(a.p_material,material);
 assert.equal(a.p_plan.length,1);assert.equal(a.p_intents.length,1);
 const p=a.p_plan[0],i=a.p_intents[0];
 assert.equal(p.supplier_id,supplier);assert.equal(p.recipient_sha256,sha(v.recipients[0].email));
 assert.equal(p.payload_sha256,i.payload_sha256);assert.equal(p.dispatch_id,i.dispatch_id);
 assert.match(p.payload_sha256,/^[a-f0-9]{64}$/);assert.match(i.correlation,/^[a-f0-9]{64}$/);
 const sec=h.renderer.createRfqh3DispatchSecurity({dispatchId:p.dispatch_id,rfqId:rfq,supplierId:supplier,attemptVersion:1});
 assert.equal(sec.tokenHash,p.token_hash);
 assert.ok(!JSON.stringify(v).includes(sec.token));
 assert.ok(!JSON.stringify(v).includes(preview.SUPER_AI1_E1B2_REVIEW_SECRET));
 assert.ok(v.recipients[0].text.includes("RHS 100"));
 assert.ok(v.recipients[0].text.includes("[link personale]"));
 assert.equal(await h.adapter.confirmStagingTrustedRfqReview(v.operationId,v.revision),"confirmed_queued");
 assert.equal(h.calls.length,3);assert.equal(h.calls[2].name,"super_ai1_c1_confirm");
 assert.equal(h.calls[2].args.p_operation,operation);assert.equal(h.calls[2].args.p_revision,revision);
});
test("anonymous, viewer, wrong environment, duplicate expected recipients fail before typed writes",async()=>{
 for(const [env,opts,value] of [[local,{anonymous:true},input],[local,{isAnonymous:true},input],[local,{viewer:true},input],[{...preview,RESEND_API_KEY:"forbidden"},{},input],[local,{}, {...input,expectedSupplierIds:[supplier,supplier]}]]){
  const h=harness(env,opts);await assert.rejects(h.adapter.prepareStagingTrustedRfqReview(value));assert.equal(h.calls.length,0);
 }
});
test("non-synthetic recipient, changed recipients and DB denial never fall back",async()=>{
 for(const [opts,value] of [[{recipient:"sales@real.example.com"},input],[{}, {...input,expectedSupplierIds:[operation]}],[{reject:"super_ai1_c1_project"},input]]){
  const h=harness(local,opts);await assert.rejects(h.adapter.prepareStagingTrustedRfqReview(value));assert.equal(h.calls.length,1);assert.equal(h.calls[0].name,"super_ai1_c1_project");
 }
 const h=harness(local,{reject:"super_ai1_c1_prepare"});await assert.rejects(h.adapter.prepareStagingTrustedRfqReview(input));assert.equal(h.calls.length,2);
});
test("stale revision denial and unexpected confirmation status do not become success",async()=>{
 for(const opts of [{reject:"super_ai1_c1_confirm"},{status:"unexpected"}]){
  const h=harness(local,opts);await assert.rejects(h.adapter.confirmStagingTrustedRfqReview(operation,revision));assert.equal(h.calls.length,1);
 }
 const h=harness(local,{status:"already_confirmed"});assert.equal(await h.adapter.confirmStagingTrustedRfqReview(operation,revision),"already_confirmed");
});
test("hosted preview rejects all commercial egress even with a provider key accidentally present",async()=>{
 const env={...preview,RESEND_API_KEY:"forbidden"},e=load("lib/super-ai1-e1b2-commercial-egress.ts",env);
 let authorized=false;
 await assert.rejects(e.postCommercialEmail({endpoint:"https://api.resend.com/emails",apiKey:"forbidden",recipient:"buyer@real.example.com",idempotencyKey:"rfq-test",body:JSON.stringify({to:["buyer@real.example.com"]})},async()=>{authorized=true;return true;}));
 assert.equal(authorized,false);
});

test("canonical transport preserves the exact RFQ envelope, one-click opt-out and idempotency after authorization",async()=>{
 const env={CI:"true",FLOW1_LOCAL_PROVIDER:"true",NEXT_PUBLIC_SUPABASE_URL:"http://127.0.0.1:54321",NEXT_PUBLIC_SITE_URL:"http://127.0.0.1:3000",RESEND_API_KEY:"flow1-local-synthetic"};
 const trace=[];
 const e=load("lib/super-ai1-e1b2-commercial-egress.ts",env,{},async(endpoint,options)=>{
   trace.push({endpoint,options});return {ok:true};
 });
 const serializer=load("lib/rfqh3-trusted-envelope.ts",env);
 const recipient="sales@producer.example.test",key="rfqh3-synthetic-invite-v1";
 const headers={"List-Unsubscribe":"<https://example.test/unsubscribe/synthetic>","List-Unsubscribe-Post":"List-Unsubscribe=One-Click"};
 const body=serializer.serializeRfqh3Envelope({from:"test@example.test",recipient,subject:"Synthetic RFQ",html:"<p>Synthetic</p>",text:"Synthetic",replyTo:null,headers});
 const input={endpoint:"http://127.0.0.1:38081/emails",apiKey:env.RESEND_API_KEY,recipient,idempotencyKey:key,body};
 const response=await e.postCommercialEmail(input,async()=>{
   trace.push("authorized");input.body="changed";input.idempotencyKey="changed";return true;
 });
 assert.equal(response.ok,true);assert.equal(trace.length,2);assert.equal(trace[0],"authorized");
 const request=trace[1];assert.equal(request.endpoint,"http://127.0.0.1:38081/emails");
 assert.equal(request.options.method,"POST");assert.equal(request.options.redirect,"error");
 assert.equal(request.options.headers["Idempotency-Key"],key);
 assert.equal(request.options.body,body);
 const sent=JSON.parse(request.options.body);assert.deepEqual(sent.to,[recipient]);assert.deepEqual(sent.headers,headers);
 for(const invalid of [{...input,body:JSON.stringify({to:[recipient,"other@example.test"]})},{...input,body:JSON.stringify({to:[recipient],bcc:["other@example.test"]})},{...input,body,endpoint:"https://api.resend.com/emails"}]){
   let called=false;await assert.rejects(e.postCommercialEmail(invalid,async()=>{called=true;return true;}));assert.equal(called,false);
 }
 for(const denial of [false,null,1,"true"]){
   await assert.rejects(e.postCommercialEmail({...input,body,idempotencyKey:key},async()=>denial));
 }
 await assert.rejects(e.postCommercialEmail({...input,body,idempotencyKey:key},async()=>{env.VERCEL_ENV="preview";return true;}));
 assert.equal(trace.length,2,"no second transport on malformed input, denied DB or changed environment");
});
