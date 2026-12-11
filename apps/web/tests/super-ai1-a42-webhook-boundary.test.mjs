/** A4.2 source qualification only. No external connection, database, or
 * provider credentials. Execute the actual signed route with narrow SDK stubs.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {createHmac} from "node:crypto";
import * as crypto from "node:crypto";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import vm from "node:vm";
const require=createRequire(import.meta.url);
const ts=require("typescript");
const source=readFileSync(new URL("../app/api/webhooks/resend/route.ts",import.meta.url),"utf8");
const out=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,strict:true},reportDiagnostics:true});
assert.equal((out.diagnostics??[]).filter(d=>d.category===ts.DiagnosticCategory.Error).length,0);
const helperSource=readFileSync(new URL("../lib/rfqh3-trusted-envelope.ts",import.meta.url),"utf8");
const helperOut=ts.transpileModule(helperSource,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,strict:true},reportDiagnostics:true});
assert.equal((helperOut.diagnostics??[]).filter(d=>d.category===ts.DiagnosticCategory.Error).length,0);
const helper={exports:{}};
vm.runInNewContext(helperOut.outputText,{module:helper,exports:helper.exports,Buffer,Uint8Array,require:name=>{assert.equal(name,"node:crypto");return crypto;}});
const bytes=Buffer.alloc(32,23),secret="whsec_"+bytes.toString("base64"),corr="a".repeat(64);
function harness(error=null,options={}){
 const env={RESEND_WEBHOOK_SECRET:secret,RFQ_WEBHOOK_DB_SECRET:"synthetic-db-only",NEXT_PUBLIC_SUPABASE_URL:"http://127.0.0.1:54321",NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:"synthetic-publishable",CI:"true",NEXT_PUBLIC_SITE_URL:"http://127.0.0.1:3000",...options.env};
 const calls=[],logs=[];
 const module={exports:{}};
 const fakeRequire=name=>{
  if(name==="node:crypto")return crypto;
  if(name==="@/lib/rfqh3-trusted-envelope")return helper.exports;
  if(name==="next/server")return {NextResponse:{json:(body,init={})=>({body,status:init.status??200})}};
  if(name==="@supabase/supabase-js")return {createClient:(url,key,opts)=>{
    assert.equal(url,env.NEXT_PUBLIC_SUPABASE_URL);
    assert.equal(key,"synthetic-publishable");
    assert.equal(opts.auth.persistSession,false);
    return {rpc:async(name,args)=>{calls.push({name,args});return {error,data:options.data??null};}};
  }};
  throw Error("Unexpected module: "+name);
 };
 vm.runInNewContext(out.outputText,{module,exports:module.exports,require:fakeRequire,Buffer,Uint8Array,console:{error:(...a)=>logs.push(a)},process:{env}});
 return {calls,logs,post:module.exports.POST};
}
function request(payload,{bad=false,offset=0,raw=false}={}){
 const body=raw?payload:JSON.stringify(payload);
 const id="msg_synthetic_a42",timestamp=String(Math.floor(Date.now()/1000)+offset);
 const sig=createHmac("sha256",bytes).update(id+"."+timestamp+"."+body).digest("base64");
 return {text:async()=>body,headers:new Headers({"svix-id":id,"svix-timestamp":timestamp,"svix-signature":"v1,"+(bad?"invalid":sig)})};
}
const event=tags=>({type:"email.delivered",data:{email_id:"00000000-0000-4000-8000-000000000001",...(tags===undefined?{}:{tags})}});
test("ordinary signed event uses exactly the legacy RFQ writer",async()=>{
 const h=harness();assert.equal((await h.post(request(event()))).status,200);
 assert.equal(h.calls.length,1);assert.equal(h.calls[0].name,"rfqh3_ingest_resend_event");
 assert.equal(h.calls[0].args.p_event_id,"msg_synthetic_a42");
});
test("assisted signed event uses only its existing correlation writer",async()=>{
 const h=harness();assert.equal((await h.post(request(event({sss_negotiation_v1:corr})))).status,200);
 assert.equal(h.calls.length,1);assert.equal(h.calls[0].name,"rfqh6_assisted_ingest_resend_event");
});
test("trusted receipt remains unavailable without operational admission",async()=>{
 const h=harness();assert.equal((await h.post(request(event({sss_rfq_invite_v1:corr})))).status,503);
 assert.equal(h.calls.length,0);
});
test("dual tags, malformed correlations and invalid signatures fail closed",async()=>{
 for(const tags of [{sss_rfq_invite_v1:corr,sss_negotiation_v1:corr},{sss_rfq_invite_v1:123},{sss_rfq_invite_v1:"bad"},{sss_negotiation_v1:"bad"}]){
  const h=harness();assert.equal((await h.post(request(event(tags)))).status,400);assert.equal(h.calls.length,0);
 }
 for(const options of [{bad:true},{offset:-301}]){
  const h=harness();assert.equal((await h.post(request(event({sss_negotiation_v1:corr}),options))).status,400);assert.equal(h.calls.length,0);
 }
});
test("missing assisted RPC never falls back to legacy; ignored events remain ignored",async()=>{
 const h=harness({code:"PGRST202",message:"private diagnostic"});
 assert.equal((await h.post(request(event({sss_negotiation_v1:corr})))).status,503);
 assert.equal(h.calls.length,1);assert.equal(h.calls[0].name,"rfqh6_assisted_ingest_resend_event");
 assert.equal(h.logs.length,1);assert.equal(h.logs[0][1],"PGRST202");
 const n=harness();assert.equal((await n.post(request({type:"untracked",data:{}}))).status,200);assert.equal(n.calls.length,0);
});
test("malformed signed JSON is rejected without any writer",async()=>{
 const h=harness();assert.equal((await h.post(request("{bad",{raw:true}))).status,400);assert.equal(h.calls.length,0);
});

const enabled={SUPER_AI1_E1B2_STAGING_RECEIPTS:"1"};
const trusted=(recipient="sales@producer.example.test")=>({type:"email.delivered",created_at:"2026-12-11T08:53:00.000Z",data:{email_id:"00000000-0000-4000-8000-000000000001",to:[recipient],from:"Synthetic <rfq@qa.example.test>",subject:"Synthetic trusted RFQ",tags:{sss_rfq_invite_v1:corr}}});
test("exact signed synthetic receipt uses the typed writer only",async()=>{
 const e=trusted(),h=harness(null,{env:enabled,data:"delivered"});
 assert.equal((await h.post(request(e))).status,200);
 assert.equal(h.calls.length,1);const call=h.calls[0];
 assert.equal(call.name,"super_ai1_e1b2_ingest_verified_receipt");
 assert.equal(call.args.p_event,"msg_synthetic_a42");
 assert.equal(call.args.p_event_hash,crypto.createHash("sha256").update(JSON.stringify(e)).digest("hex"));
 assert.equal(call.args.p_recipient,e.data.to[0]);
 assert.equal(call.args.p_recipient_hash,crypto.createHash("sha256").update(e.data.to[0]).digest("hex"));
 assert.equal(call.args.p_correlation,corr);assert.equal(call.args.p_kind,"delivered");
 assert.equal(call.args.p_subject_hash,crypto.createHash("sha256").update(e.data.subject).digest("hex"));
 assert.equal(Object.keys(call.args).length,11);
 assert.ok(!("p_payload" in call.args)&&!("p_args" in call.args));
});
test("trusted receipt never falls back to another writer",async()=>{
 for(const [data,status] of [["unmatched",409],["not_authorized",409],["duplicate",200],["conflict",200],["unknown",500]]){
  const h=harness(null,{env:enabled,data});assert.equal((await h.post(request(trusted()))).status,status);
  assert.equal(h.calls.length,1);assert.equal(h.calls[0].name,"super_ai1_e1b2_ingest_verified_receipt");
 }
 for(const [code,status] of [["PGRST202",500],["42501",403]]){
  const h=harness({code},{env:enabled});assert.equal((await h.post(request(trusted()))).status,status);
  assert.equal(h.calls.length,1);assert.equal(h.calls[0].name,"super_ai1_e1b2_ingest_verified_receipt");
 }
});
test("non-synthetic recipients and invalid signatures do not reach the writer",async()=>{
 for(const [e,options] of [[trusted("sales@example.com"),{}],[trusted(),{bad:true}],[trusted(),{offset:-301}]]){
  const h=harness(null,{env:enabled,data:"delivered"});
  assert.equal((await h.post(request(e,options))).status,400);assert.equal(h.calls.length,0);
 }
});
test("production and wrong preview database remain disabled even with flag set",async()=>{
 for(const env of [{...enabled,CI:"false",VERCEL_ENV:"production",NEXT_PUBLIC_SUPABASE_URL:"https://lwrrrphakpbjhbzljqhn.supabase.co"},
  {...enabled,CI:"false",VERCEL_ENV:"preview",NEXT_PUBLIC_SUPABASE_URL:"https://wrong.example.test"},
  {...enabled,RESEND_API_KEY:"synthetic-forbidden"}]){
   const h=harness(null,{env,data:"delivered"});assert.equal((await h.post(request(trusted()))).status,503);assert.equal(h.calls.length,0);
 }
});
test("exact staging preview is admitted only by explicit flag and typed synthetic input",async()=>{
 const env={...enabled,CI:"false",VERCEL_ENV:"preview",NEXT_PUBLIC_SUPABASE_URL:"https://lwrrrphakpbjhbzljqhn.supabase.co"};
 const h=harness(null,{env,data:"accepted"});assert.equal((await h.post(request(trusted()))).status,200);
 assert.equal(h.calls.length,1);assert.equal(h.calls[0].name,"super_ai1_e1b2_ingest_verified_receipt");
});
