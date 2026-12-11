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
const bytes=Buffer.alloc(32,23),secret="whsec_"+bytes.toString("base64"),corr="a".repeat(64);
function harness(error=null){
 const calls=[],logs=[];
 const module={exports:{}};
 const fakeRequire=name=>{
  if(name==="node:crypto")return crypto;
  if(name==="next/server")return {NextResponse:{json:(body,init={})=>({body,status:init.status??200})}};
  if(name==="@supabase/supabase-js")return {createClient:(url,key,opts)=>{
    assert.equal(url,"http://127.0.0.1:54321");
    assert.equal(key,"synthetic-publishable");
    assert.equal(opts.auth.persistSession,false);
    return {rpc:async(name,args)=>{calls.push({name,args});return {error};}};
  }};
  throw Error("Unexpected module: "+name);
 };
 vm.runInNewContext(out.outputText,{module,exports:module.exports,require:fakeRequire,Buffer,Uint8Array,console:{error:(...a)=>logs.push(a)},process:{env:{RESEND_WEBHOOK_SECRET:secret,RFQ_WEBHOOK_DB_SECRET:"synthetic-db-only",NEXT_PUBLIC_SUPABASE_URL:"http://127.0.0.1:54321",NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:"synthetic-publishable"}}});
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
