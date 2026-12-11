import test from "node:test";
import assert from "node:assert/strict";
import {PREVIEW,DEPLOYMENT,allowedRequest,exactDocument,validCookieRedirect,bootstrapProtectedLogin,publicFailureCode,interactiveRequestDecision,verifyDocumentResponse} from "./super-ai1-a45-hosted-preview.mjs";
test("exact protected origin and login-only mutation",()=>{
 for(const method of ["GET","HEAD"])assert.equal(allowedRequest(PREVIEW+"/rfq-hub/distinta",method),true);
 assert.equal(allowedRequest(PREVIEW+"/login","POST"),true);
 for(const p of ["/legal/accept","/rfq-hub","/register","/api/webhooks/resend","/forgot-password"])assert.equal(allowedRequest(PREVIEW+p,"POST"),false);
 assert.equal(allowedRequest(PREVIEW+"/api/maintenance","GET"),false);
 for(const u of ["https://smartsteelsales.com/login","https://other.vercel.app/login",PREVIEW+".evil.example/login",PREVIEW.replace("https:","http:")+"/login","not a URL"])assert.equal(allowedRequest(u,"GET"),false);
 for(const m of ["PUT","PATCH","DELETE","OPTIONS"])assert.equal(allowedRequest(PREVIEW+"/login",m),false);
});
test("deployment marker must identify exact qualified artifact",()=>{
 assert.equal(exactDocument('<html data-dpl-id="'+DEPLOYMENT+'">'),true);
 assert.equal(exactDocument('<html data-dpl-id="dpl_other">'),false);
 assert.equal(exactDocument("Vercel Authentication"),false);
});

const html='<html data-dpl-id="'+DEPLOYMENT+'">';
const response=(status,location,body=html)=>({status:()=>status,headers:()=>({location}),text:async()=>body});
function context(responses,{cookie=true,domain=new URL(PREVIEW).hostname,secure=true}={}){
 const calls=[];
 return {calls,request:{get:async(url,options)=>{
   calls.push({url,options});if(!responses.length)throw Error("unexpected request");
   return responses.shift();
 }},cookies:async()=>cookie?[{domain,secure}]:[]};
}
test("Vercel documented cookie redirect is handled manually, with credential only on first fixed-origin request",async()=>{
 for(const status of [301,302,303,307,308]){
  const c=context([response(status,"/login"),response(200)]);
  await bootstrapProtectedLogin(c,"synthetic-not-a-secret");
  assert.equal(c.calls.length,2);
  assert.ok(c.calls.every(v=>v.url===PREVIEW+"/login"&&v.options.maxRedirects===0));
  assert.equal(c.calls[0].options.headers["x-vercel-protection-bypass"],"synthetic-not-a-secret");
  assert.equal(c.calls[1].options.headers,undefined);
 }
 const c=context([response(200),response(200)]);
 await bootstrapProtectedLogin(c,"synthetic-not-a-secret");
 assert.equal(c.calls.length,2);
});
test("reject foreign, credential-bearing, altered path and unexpected redirect locations without forwarding secret",async()=>{
 for(const location of ["https://other.vercel.app/login","//other.vercel.app/login",PREVIEW+".evil.example/login","/login?secret=bad","/login#x","/rfq-hub","https://user@"+new URL(PREVIEW).host+"/login","",undefined]){
  assert.equal(validCookieRedirect(location),false);
  const c=context([response(307,location)]);
  await assert.rejects(bootstrapProtectedLogin(c,"synthetic"),e=>publicFailureCode(e)==="edge-redirect");
  assert.equal(c.calls.length,1);
 }
});
test("wrong credential, missing or foreign cookie, and wrong artifact fail closed with fixed diagnostic",async()=>{
 for(const [responses,opts,code,count] of [
  [[response(401)],{},"edge-401",1],
  [[response(403)],{},"edge-403",1],
  [[response(500)],{},"edge-status",1],
  [[response(307,"/login")],{cookie:false},"edge-cookie",1],
  [[response(307,"/login")],{domain:"other.vercel.app"},"edge-cookie",1],
  [[response(307,"/login")],{secure:false},"edge-cookie",1],
  [[response(307,"/login"),response(401)],{},"edge-401",2],
  [[response(307,"/login"),response(200,undefined,"Vercel login")],{},"edge-document",2]
 ]){
  const c=context(responses,opts);
  await assert.rejects(bootstrapProtectedLogin(c,"synthetic"),e=>publicFailureCode(e)===code);
  assert.equal(c.calls.length,count);
 }
 assert.equal(publicFailureCode(new Error("a private URL or secret")),"browser-unexpected");
});

test("interactive cookie-only transport permits exactly one armed fixture login and never legal submission",()=>{
 const state={loginArmed:false,loginPosts:0,blocked:false,documents:0};
 const login=PREVIEW+"/login?next=%2Frfq-hub%2Fdistinta";
 const e=(url=login,method="POST",extra={})=>({frameId:"main",resourceType:"Fetch",request:{url,method,headers:{}},...extra});
 assert.equal(interactiveRequestDecision(e(),"main",state),false);
 assert.equal(interactiveRequestDecision(e(login,"GET",{resourceType:"Document"}),"main",state),true);
 state.loginArmed=true;
 for(const x of [e(PREVIEW+"/legal/accept"),e(PREVIEW+"/login"),e(login+"&extra=1"),
  e(login+"&next=%2Frfq-hub%2Fdistinta"),e(login.replace("distinta","suppliers")),e(login+"#fragment"),
  e(login.replace(PREVIEW,"https://external.example")),e(login,"POST",{frameId:"other"}),
  e(login,"POST",{redirectedRequestId:"old"}),e(login,"POST",{resourceType:"Image"}),
  e(login,"POST",{request:{url:login,method:"POST",headers:{"X-Vercel-Protection-Bypass":"dummy"}}})]){
  assert.equal(interactiveRequestDecision(x,"main",state),false);
 }
 assert.equal(state.loginPosts,0);
 assert.equal(interactiveRequestDecision(e(),"main",state),true);
 assert.equal(state.loginPosts,1);
 assert.equal(interactiveRequestDecision(e(),"main",state),false);
 assert.equal(interactiveRequestDecision(e(PREVIEW+"/legal/accept?next=%2Frfq-hub%2Fdistinta","GET",{resourceType:"Document"}),"main",state),true);
 assert.equal(interactiveRequestDecision(e(PREVIEW+"/legal/accept"),"main",state),false);
 assert.equal(interactiveRequestDecision(e(PREVIEW+"/rfq-hub/distinta","GET",{resourceType:"Document",frameId:"nested"}),"main",state),false);
});

test("opening HTML tag must carry one exact deployment marker, not a body string",()=>{
 const marker='data-dpl-id="'+DEPLOYMENT+'"';
 for(const good of [
  '<!DOCTYPE html><html lang="it" '+marker+'><head></head><body></body></html>',
  "<html lang='it' data-dpl-id='"+DEPLOYMENT+"'>",
  '<html lang=it data-dpl-id='+DEPLOYMENT+'>',
  '<html title="a > b" '+marker+'>'
 ])assert.equal(exactDocument(good),true);
 for(const bad of [
  '<html><body '+marker+'></body></html>',
  '<html><script>const text='+JSON.stringify(marker)+'</script></html>',
  '<!-- <html '+marker+'> --><html>',
  '<html title=\''+marker+'\'>',
  '<html data-other-'+marker+'>',
  '<html '+marker+' '+marker+'>',
  '<html '+marker+' DATA-DPL-ID="dpl_other">',
  '<html data-dpl-id="dpl_other">',
  '<html data-dpl-id>',
  '<html '+marker,
  '<htmlnot '+marker+'>'
 ])assert.equal(exactDocument(bad),false,bad);
});
test("verify the actual main-frame HTML response, not a cached or hydrated DOM marker",async()=>{
 const url=PREVIEW+"/login?next=%2Frfq-hub%2Fdistinta";
 const frame={};
 function sample(overrides={}){
  const o={status:200,method:"GET",navigation:true,frame,url,current:url,
   type:"text/html; charset=utf-8",body:'<!DOCTYPE html><html lang="it" data-dpl-id="'+DEPLOYMENT+'">',language:"it",...overrides};
  const page={url:()=>o.current,mainFrame:()=>frame,locator:()=>({getAttribute:async k=>{
   assert.equal(k,"lang");return o.language;
  }})};
  const response={status:()=>o.status,url:()=>o.url,headers:()=>({"content-type":o.type}),
   request:()=>({method:()=>o.method,isNavigationRequest:()=>o.navigation,frame:()=>o.frame}),
   text:async()=>o.body};
  return [response,page,"/login",{search:new URL(url).search}];
 }
 await verifyDocumentResponse(...sample());
 for(const [changes,code] of [
  [{status:403},"browser-document-status"],
  [{method:"POST"},"browser-document-status"],
  [{navigation:false},"browser-document-status"],
  [{frame:{}},"browser-document-status"],
  [{type:"text/x-component"},"browser-document-status"],
  [{url:"https://other.example/login"},"browser-document-origin"],
  [{url:PREVIEW+"/legal/accept"},"browser-document-origin"],
  [{current:PREVIEW+"/login"},"browser-document-origin"],
  [{url:PREVIEW+"/login",current:PREVIEW+"/login"},"browser-document-origin"],
  [{body:'<html lang="it"><div data-dpl-id="'+DEPLOYMENT+'"></div>'},"browser-document-marker"],
  [{body:'<html lang="it" data-dpl-id="dpl_other">'},"browser-document-marker"],
  [{language:"en"},"browser-document-language"]
 ])await assert.rejects(verifyDocumentResponse(...sample(changes)),e=>publicFailureCode(e)===code);
});
