import test from "node:test";
import assert from "node:assert/strict";
import {requestDecision,navigationCode} from "./super-ai1-a45-browser-transport.mjs";
import {PREVIEW} from "../../apps/web/tests/super-ai1-a45-hosted-preview.mjs";
const event=(url=PREVIEW+"/login",extra={})=>({frameId:"main",resourceType:"Document",request:{url,method:"GET",headers:{}},...extra});
test("credential only on initial exact login main-frame GET",()=>{
 assert.equal(requestDecision(event(),"main",true),"bootstrap");
 assert.equal(requestDecision(event(),"main",false),"allow");
 assert.equal(requestDecision(event(undefined,{redirectedRequestId:"previous"}),"main",true),"allow");
 for(const u of ["https://other.example/login",PREVIEW+".evil.example/login",PREVIEW+"/login?bad=1",PREVIEW+"/legal/accept",PREVIEW+"/login#secret"])
  assert.equal(requestDecision(event(u),"main",true),"block");
 assert.equal(requestDecision(event(undefined,{frameId:"nested"}),"main",true),"block");
 assert.equal(requestDecision(event(undefined,{request:{url:PREVIEW+"/login",method:"POST"}}),"main",true),"block");
 assert.equal(requestDecision(event(undefined,{request:{url:PREVIEW+"/login",method:"GET",headers:{"X-Vercel-Protection-Bypass":"dummy"}}}),"main",false),"block");
});
test("read-only denial redirect and bounded static assets",()=>{
 assert.equal(requestDecision(event(PREVIEW+"/rfq-hub/distinta"),"main",false),"allow");
 assert.equal(requestDecision(event(PREVIEW+"/login?next=%2Frfq-hub%2Fdistinta"),"main",false),"allow");
 assert.equal(requestDecision(event(PREVIEW+"/rfq-hub/distinta"),"main",true),"block");
 for(const resourceType of ["Script","XHR","Fetch","WebSocket"])
  assert.equal(requestDecision(event(PREVIEW+"/_next/static/a.js",{resourceType}),"main",false),"block");
 assert.equal(requestDecision(event(PREVIEW+"/_next/static/a.css",{resourceType:"Stylesheet"}),"main",false),"allow");
 assert.equal(requestDecision(event("https://other.example/a.css",{resourceType:"Stylesheet"}),"main",false),"block");
});
test("redacted diagnostics separate exact acceptance predicates",()=>{
 const valid={status:200,origin:true,pathname:"/login",marker:true,language:true,heading:true,policy:false};
 assert.equal(navigationCode(valid),"pass");
 for(const [key,value,code] of [["status",401,"http-401"],["status",403,"http-403"],["status",500,"http-status"],["origin",false,"document-origin"],["pathname","/else","document-path"],["marker",false,"document-marker"],["language",false,"document-language"],["heading",false,"document-heading"],["policy",true,"document-policy"]])
  assert.equal(navigationCode({...valid,[key]:value}),code);
});
