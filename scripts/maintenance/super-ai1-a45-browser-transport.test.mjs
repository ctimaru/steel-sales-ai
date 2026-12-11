import test from "node:test";
import assert from "node:assert/strict";
import {requestDecision,transportRequestDecision,navigationCode} from "./super-ai1-a45-browser-transport.mjs";
import {PREVIEW,DEPLOYMENT,interactiveRequestDecision,verifyDocumentResponse,publicFailureCode} from "../../apps/web/tests/super-ai1-a45-hosted-preview.mjs";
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
const recoveryMessage="La sessione è scaduta. Accedi di nuovo per continuare dal tuo workspace.";
const recoveryPath="/login?error="+encodeURIComponent(recoveryMessage)+"&error_code=session_expired";
const denied=PREVIEW+"/rfq-hub/distinta";
test("canonical session recovery allowed only as direct redirect of verified anonymous Distinta",()=>{
 const state={pending:false,denialNavigation:false,deniedRequestId:null};
 const recovery=event(PREVIEW+recoveryPath,{redirectedRequestId:"denied-1"});
 assert.equal(transportRequestDecision(recovery,"main",state),"block");
 assert.equal(transportRequestDecision(event(denied,{requestId:"unrelated"}),"main",state),"allow");
 assert.equal(state.deniedRequestId,null);
 state.denialNavigation=true;
 assert.equal(transportRequestDecision(recovery,"main",state),"block");
 assert.equal(transportRequestDecision(event(denied,{requestId:"denied-1"}),"main",state),"allow");
 assert.equal(state.deniedRequestId,"denied-1");
 assert.equal(transportRequestDecision(recovery,"main",state),"allow");
 assert.equal(transportRequestDecision(event(PREVIEW+recoveryPath),"main",state),"block");
 assert.equal(transportRequestDecision(event(PREVIEW+recoveryPath,{redirectedRequestId:"other"}),"main",state),"block");
 assert.equal(requestDecision(recovery,"main",true,"denied-1"),"block");
 state.denialNavigation=false;
 assert.equal(transportRequestDecision(recovery,"main",state),"block");
});
test("reject altered recovery parameters, duplicates, unrelated origins and credentials",()=>{
 const scope={redirectedRequestId:"denied-1"};
 const canonical=PREVIEW+recoveryPath;
 const bad=[
  canonical+"&next=%2Frfq-hub%2Fdistinta",
  canonical+"&error_code=session_expired",
  canonical+"&error="+encodeURIComponent(recoveryMessage),
  canonical+"&",
  canonical.replace("session_expired","permission_denied"),
  canonical.replace("La%20sessione","Una%20sessione"),
  canonical.replace("&error_code=session_expired",""),
  PREVIEW+"/login?error_code=session_expired",
  canonical+"#fragment",
  canonical.replace(PREVIEW,"https://other.example"),
  canonical.replace(PREVIEW,PREVIEW+".evil.example"),
  canonical.replace("https://","https://user@"),
  canonical.replace("https://","http://"),
  canonical.replace("/login?","/legal/accept?")
 ];
 for(const url of bad)assert.equal(requestDecision(event(url,scope),"main",false,"denied-1"),"block");
 assert.equal(requestDecision(event(canonical,{...scope,frameId:"nested"}),"main",false,"denied-1"),"block");
 for(const method of ["POST","PUT","HEAD"])assert.equal(requestDecision(event(canonical,{...scope,request:{url:canonical,method,headers:{}}}),"main",false,"denied-1"),"block");
 for(const name of ["X-Vercel-Protection-Bypass","x-vercel-set-bypass-cookie"])assert.equal(requestDecision(event(canonical,{...scope,request:{url:canonical,method:"GET",headers:{[name]:"dummy"}}}),"main",false,"denied-1"),"block");
});
test("redacted diagnostics separate exact acceptance predicates",()=>{
 const valid={status:200,origin:true,pathname:"/login",marker:true,language:true,heading:true,policy:false};
 assert.equal(navigationCode(valid),"pass");
 for(const [key,value,code] of [["status",401,"http-401"],["status",403,"http-403"],["status",500,"http-status"],["origin",false,"document-origin"],["pathname","/else","document-path"],["marker",false,"document-marker"],["language",false,"document-language"],["heading",false,"document-heading"],["policy",true,"document-policy"]])
  assert.equal(navigationCode({...valid,[key]:value}),code);
});

// Track async CDP listeners until the fixture context is closed. A late
// favicon (or other blocked resource) can race context teardown. Suppress
// only the actual closed-target rejection during intentional teardown;
// every earlier or unrelated CDP failure still fails the test.
function fixtureInterception(cdp,context,handle){
 const pending=new Set();
 let closing=false,fault=null;
 const listener=e=>{
  const task=Promise.resolve().then(()=>handle(e)).catch(error=>{
   if(!closing||!/^cdpSession\.send: (?:Target page, context or browser has been closed|Session closed\.?)/.test(error?.message??""))
    fault??=error;
  });
  pending.add(task);
  void task.then(()=>pending.delete(task));
 };
 cdp.on("Fetch.requestPaused",listener);
 return async()=>{
  closing=true;
  try{await context.close();}finally{
   cdp.off("Fetch.requestPaused",listener);
   await Promise.all([...pending]);
  }
  if(fault)throw fault;
 };
}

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
  let closeContext=()=>context.close();
  try{
   const page=await context.newPage(),cdp=await context.newCDPSession(page);
   closeContext=fixtureInterception(cdp,context,async e=>{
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
  }finally{await closeContext();}
 }finally{
  try{if(browser)await browser.close();}finally{await new Promise(resolve=>server.close(resolve));}
 }
});

test("real Chrome: scoped Distinta denial reaches canonical recovery and blocks altered query",{skip:process.env.QA_TRANSPORT_CHROME_TEST!=="1",timeout:60000},async()=>{
 const {createServer}=await import("node:http");
 const {createRequire}=await import("node:module");
 const {chromium}=createRequire(new URL("../../apps/web/package.json",import.meta.url))("playwright");
 let altered=false;
 const seen=[];
 const server=createServer((req,res)=>{
  if(req.url==="/rfq-hub/distinta"){
   seen.push("denied");
   res.writeHead(307,{Location:recoveryPath+(altered?"&unexpected=1":"")});res.end();
  }else if(req.url===recoveryPath){
   seen.push("recovery");
   res.writeHead(200,{"Content-Type":"text/html; charset=utf-8"});
   res.end('<html lang="it"><h1>Accedi al tuo workspace</h1><div role="alert">'+recoveryMessage+'</div></html>');
  }else{res.writeHead(404);res.end();}
 });
 await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",resolve);});
 let browser;
 try{
  const origin="http://127.0.0.1:"+server.address().port;
  browser=await chromium.launch({channel:"chrome",headless:true});
  for(const shouldBlock of [false,true]){
   altered=shouldBlock;
   const context=await browser.newContext({javaScriptEnabled:false,serviceWorkers:"block"});
   let closeContext=()=>context.close();
   try{
    const page=await context.newPage(),cdp=await context.newCDPSession(page);
    const {frameTree}=await cdp.send("Page.getFrameTree");
    const state={pending:false,denialNavigation:true,deniedRequestId:null};
    const decisions=[];
    closeContext=fixtureInterception(cdp,context,async e=>{
     // Map only loopback URLs into the fixed preview contract. No remote
     // request, no protection credential, same production policy function.
     let decision="block";
     const u=new URL(e.request.url);
     if(u.origin===origin){
      const mapped={...e,request:{...e.request,url:PREVIEW+u.pathname+u.search+u.hash}};
      decision=transportRequestDecision(mapped,frameTree.frame.id,state);
     }
     if(e.resourceType==="Document")decisions.push(decision);
     if(decision==="allow")await cdp.send("Fetch.continueRequest",{requestId:e.requestId});
     else await cdp.send("Fetch.failRequest",{requestId:e.requestId,errorReason:"BlockedByClient"});
    });
    await cdp.send("Fetch.enable",{patterns:[{urlPattern:"*",requestStage:"Request"}]});
    const nav=page.goto(origin+"/rfq-hub/distinta",{waitUntil:"domcontentloaded",timeout:20000});
    if(shouldBlock){
     await assert.rejects(nav);
     assert.deepEqual(decisions,["allow","block"]);
    }else{
     const response=await nav;
     assert.equal(response.status(),200);
     assert.equal(page.url(),origin+recoveryPath);
     assert.equal(response.request().redirectedFrom().url(),origin+"/rfq-hub/distinta");
     assert.equal(await page.getByRole("alert").innerText(),recoveryMessage);
     assert.deepEqual(decisions,["allow","allow"]);
    }
   }finally{await closeContext();}
  }
  assert.deepEqual(seen,["denied","recovery","denied"]);
 }finally{
  try{if(browser)await browser.close();}finally{await new Promise(resolve=>server.close(resolve));}
 }
});

test("real interactive Chrome: fixture login only, cookie preserved and legal POST blocked",{skip:process.env.QA_TRANSPORT_CHROME_TEST!=="1",timeout:60000},async()=>{
 const {createServer}=await import("node:http");
 const {createRequire}=await import("node:module");
 const {chromium}=createRequire(new URL("../../apps/web/package.json",import.meta.url))("playwright");
 const login="/login?next=%2Frfq-hub%2Fdistinta",legal="/legal/accept?next=%2Frfq-hub%2Fdistinta";
 const seen=[];
 const server=createServer((req,res)=>{
  if(req.url===login&&req.method==="GET"){
   res.writeHead(200,{"Content-Type":"text/html; charset=utf-8","Set-Cookie":"sss_fixture_edge=ok; Path=/; HttpOnly; SameSite=Lax"});
   res.end('<html><form id="login"><input name="email"><input name="password" type="password"><button>Accedi</button></form><script>document.getElementById("login").addEventListener("submit",async e=>{e.preventDefault();const r=await fetch(location.href,{method:"POST",body:new FormData(e.target)});if(r.ok)location.assign("/legal/accept?next=%2Frfq-hub%2Fdistinta")})</script></html>');
  }else if(req.url===login&&req.method==="POST"){
   seen.push({path:"login",cookie:(req.headers.cookie??"").includes("sss_fixture_edge=ok")});
   req.resume();req.on("end",()=>{res.writeHead(200,{"Set-Cookie":"sss_fixture_session=ok; Path=/; HttpOnly; SameSite=Lax"});res.end("ok");});
  }else if(req.url===legal&&req.method==="GET"){
   seen.push({path:"legal",cookie:(req.headers.cookie??"").includes("sss_fixture_session=ok")});
   res.writeHead(200,{"Content-Type":"text/html; charset=utf-8"});res.end('<html><h1>Due conferme, tenute separate</h1><form method="post"><button>Conferma</button></form></html>');
  }else if(req.url==="/favicon.ico"&&req.method==="GET"){res.writeHead(204);res.end();}
  else{seen.push({path:"unexpected"});res.writeHead(404);res.end();}
 });
 await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",resolve);});
 let browser;
 try{
  const origin="http://127.0.0.1:"+server.address().port;
  browser=await chromium.launch({channel:"chrome",headless:true});
  const context=await browser.newContext({javaScriptEnabled:true,serviceWorkers:"block"});
  let closeContext=()=>context.close();
  try{
   const page=await context.newPage(),cdp=await context.newCDPSession(page);
   const {frameTree}=await cdp.send("Page.getFrameTree");
   const state={loginArmed:false,loginPosts:0,blocked:false,documents:0};
   closeContext=fixtureInterception(cdp,context,async e=>{
    let allow=false;
    const u=new URL(e.request.url);
    if(u.origin===origin){
     const mapped={...e,request:{...e.request,url:PREVIEW+u.pathname+u.search+u.hash}};
     allow=interactiveRequestDecision(mapped,frameTree.frame.id,state);
    }
    if(allow)await cdp.send("Fetch.continueRequest",{requestId:e.requestId});
    else await cdp.send("Fetch.failRequest",{requestId:e.requestId,errorReason:"BlockedByClient"});
   });
   await cdp.send("Fetch.enable",{patterns:[{urlPattern:"*",requestStage:"Request"}]});
   await page.goto(origin+login,{waitUntil:"domcontentloaded"});
   await page.locator('input[name="email"]').fill("fixture@invalid.test");
   await page.locator('input[name="password"]').fill("dummy-not-a-secret");
   state.loginArmed=true;
   await page.getByRole("button",{name:"Accedi",exact:true}).click();
   await page.waitForURL(origin+legal,{timeout:15000});
   state.loginArmed=false;
   assert.equal(state.loginPosts,1);
   await page.getByRole("heading",{name:"Due conferme, tenute separate"}).waitFor({state:"visible"});
   assert.equal(await page.evaluate(async()=>{try{await fetch(location.href,{method:"POST"});return false;}catch{return true;}}),true);
   assert.equal(await page.evaluate(async path=>{try{await fetch(path,{method:"POST"});return false;}catch{return true;}},login),true);
   assert.deepEqual(seen,[{path:"login",cookie:true},{path:"legal",cookie:true}]);
  }finally{await closeContext();}
 }finally{
  try{if(browser)await browser.close();}finally{await new Promise(resolve=>server.close(resolve));}
 }
});

test("real Chrome JS: consumed marker is verified from the original response at all four widths",{skip:process.env.QA_TRANSPORT_CHROME_TEST!=="1",timeout:60000},async()=>{
 const {createServer}=await import("node:http");
 const {createRequire}=await import("node:module");
 const {chromium}=createRequire(new URL("../../apps/web/package.json",import.meta.url))("playwright");
 const login="/login?next=%2Frfq-hub%2Fdistinta",legal="/legal/accept?next=%2Frfq-hub%2Fdistinta";
 const marker='data-dpl-id="'+DEPLOYMENT+'"';
 let variant="correct";
 const server=createServer((req,res)=>{
  if(req.url===login||req.url===legal){
   const attrs=variant==="correct"?marker:variant==="wrong"?'data-dpl-id="dpl_other"':variant==="duplicate"?marker+" "+marker:"";
   res.writeHead(200,{"Content-Type":"text/html; charset=utf-8"});
   res.end('<!DOCTYPE html><html lang="it" '+attrs+'><head><script>window.capturedMarker=document.documentElement.dataset.dplId;delete document.documentElement.dataset.dplId;'+
    (variant!=="correct"?'document.documentElement.dataset.dplId='+JSON.stringify(DEPLOYMENT)+';':'')+
    '</script></head><body><main><h1>Local deployment marker fixture</h1></main></body></html>');
  }else{res.writeHead(204);res.end();}
 });
 await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",resolve);});
 let browser;
 try{
  const origin="http://127.0.0.1:"+server.address().port;
  browser=await chromium.launch({channel:"chrome",headless:true});
  for(const width of [320,390,768,1440]){
   const context=await browser.newContext({javaScriptEnabled:true,viewport:{width,height:900},serviceWorkers:"block"});
   try{
    const page=await context.newPage();
    for(const path of [login,legal]){
     variant="correct";
     const response=await page.goto(origin+path,{waitUntil:"domcontentloaded"});
     assert.equal(await page.locator("html").getAttribute("data-dpl-id"),null);
     assert.equal(await page.evaluate(()=>window.capturedMarker),DEPLOYMENT);
     assert.equal(await page.evaluate(()=>innerWidth),width);
     await verifyDocumentResponse(response,page,new URL(origin+path).pathname,{origin,search:new URL(origin+path).search});
    }
    for(const bad of ["missing","wrong","duplicate"]){
     variant=bad;
     const response=await page.goto(origin+login,{waitUntil:"domcontentloaded"});
     // A script can inject the expected DOM attribute; it cannot change the
     // original response evidence. Missing/wrong/duplicate must still fail.
     assert.equal(await page.locator("html").getAttribute("data-dpl-id"),DEPLOYMENT);
     await assert.rejects(verifyDocumentResponse(response,page,"/login",{origin,search:new URL(origin+login).search}),e=>publicFailureCode(e)==="browser-document-marker");
    }
   }finally{await context.close();}
  }
 }finally{
  try{if(browser)await browser.close();}finally{await new Promise(resolve=>server.close(resolve));}
 }
});
