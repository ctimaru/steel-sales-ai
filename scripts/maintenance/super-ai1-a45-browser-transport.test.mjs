import test from "node:test";
import assert from "node:assert/strict";
import {requestDecision,navigationCode} from "./super-ai1-a45-browser-transport.mjs";
import {PREVIEW} from "../../apps/web/tests/super-ai1-a45-hosted-preview.mjs";
const event=(url=PREVIEW+"/login",extra={})=>({frameId:"main",resourceType:"Document",request:{url,method:"GET",headers:{}},...extra});
test("credential only on initial exact login main-frame GET",()=>{
 assert.equal(requestDecision(event(),"main",true),"bootstrap");
 assert.equal(requestDecision(event(),"main",false),"allow");
 assert.equal(requestDecision(event(PREVIEW+"/login?next=%2Frfq-hub%2Fdistinta"),"main",true),"block");
 assert.equal(requestDecision(event(undefined,{redirectedRequestId:"previous"}),"main",true),"block");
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

test("real Chrome: one-hop CDP header does not survive redirect, browser cookie does",{skip:process.env.QA_TRANSPORT_CHROME_TEST!=="1",timeout:60000},async()=>{
 const {createServer}=await import("node:http");
 const {createRequire}=await import("node:module");
 const {chromium}=createRequire(new URL("../../apps/web/package.json",import.meta.url))("playwright");
 const seen=[];
 const server=createServer((req,res)=>{
  if(req.url==="/start"){
   seen.push({path:"start",header:req.headers["x-sss-transport-probe"]??null});
   res.writeHead(302,{Location:"/end","Set-Cookie":"sss_probe=ok; Path=/; HttpOnly; SameSite=Lax"});res.end();
  }else if(req.url==="/end"){
   seen.push({path:"end",header:req.headers["x-sss-transport-probe"]??null,cookie:req.headers.cookie??null});
   res.writeHead(200,{"Content-Type":"text/html"});res.end("<html><h1>Local transport fixture</h1></html>");
  }else{res.writeHead(404);res.end();}
 });
 await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",resolve);});
 let browser;
 try{
  const origin="http://127.0.0.1:"+server.address().port;
  browser=await chromium.launch({channel:"chrome",headless:true});
  const context=await browser.newContext({javaScriptEnabled:false,serviceWorkers:"block"});
  try{
   const page=await context.newPage(),cdp=await context.newCDPSession(page);
   cdp.on("Fetch.requestPaused",async e=>{
    const params={requestId:e.requestId};
    if(e.request.url===origin+"/start"&&!e.redirectedRequestId&&e.request.method==="GET"){
     params.headers=[...Object.entries(e.request.headers).map(([name,value])=>({name,value:String(value)})),{name:"x-sss-transport-probe",value:"local-dummy"}];
     await cdp.send("Fetch.continueRequest",params);
    }else if(e.request.url===origin+"/end"&&e.request.method==="GET"){
     await cdp.send("Fetch.continueRequest",params);
    }else await cdp.send("Fetch.failRequest",{requestId:e.requestId,errorReason:"BlockedByClient"});
   });
   await cdp.send("Fetch.enable",{patterns:[{urlPattern:"*",requestStage:"Request"}]});
   const response=await page.goto(origin+"/start",{waitUntil:"domcontentloaded",timeout:30000});
   assert.equal(response.status(),200);
   assert.equal(page.url(),origin+"/end");
   assert.deepEqual(seen,[{path:"start",header:"local-dummy"},{path:"end",header:null,cookie:"sss_probe=ok"}]);
  }finally{await context.close();}
 }finally{
  try{if(browser)await browser.close();}finally{await new Promise(resolve=>server.close(resolve));}
 }
});
