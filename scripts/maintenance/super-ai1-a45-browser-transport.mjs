/** Read-only A4.5.B.2.C Chrome transport diagnostic. No Auth or DB client. */
import {createRequire} from "node:module";
import {pathToFileURL} from "node:url";
import {PREVIEW,DEPLOYMENT,bootstrapProtectedLogin,publicFailureCode} from "../../apps/web/tests/super-ai1-a45-hosted-preview.mjs";
const LOGIN=PREVIEW+"/login", DENIED=PREVIEW+"/rfq-hub/distinta";
// Frozen preview's canonical sessionRecoveryPath(), not a general query allowance.
const RECOVERY_MESSAGE="La sessione è scaduta. Accedi di nuovo per continuare dal tuo workspace.";
function canonicalRecovery(u){
  const p=u.searchParams;
  return u.pathname==="/login"&&u.search.slice(1).split("&").length===2
    &&[...p.keys()].length===2&&p.getAll("error").length===1
    &&p.get("error")===RECOVERY_MESSAGE&&p.getAll("error_code").length===1
    &&p.get("error_code")==="session_expired";
}
const HEADERS=new Set(["x-vercel-protection-bypass","x-vercel-set-bypass-cookie"]);
const require=createRequire(new URL("../../apps/web/package.json",import.meta.url));
export function requestDecision(event,frameId,bootstrapPending,deniedRequestId=null){
  try{
    const r=event.request,u=new URL(r.url);
    if(u.origin!==PREVIEW||u.username||u.password||u.hash||r.method!=="GET")return "block";
    if(Object.keys(r.headers??{}).some(k=>HEADERS.has(k.toLowerCase())))return "block";
    if(event.resourceType==="Document"){
      if(event.frameId!==frameId)return "block";
      if(bootstrapPending)return !event.redirectedRequestId&&r.url===LOGIN?"bootstrap":"block";
      if(u.pathname==="/login"&&(u.search===""||(
        [...u.searchParams.keys()].length===1&&u.searchParams.get("next")==="/rfq-hub/distinta"))){
        return "allow";
      }
      // Only a direct CDP redirect from the exact anonymous Distinta request
      // may carry these two canonical parameters. No initial access or
      // redirects from arbitrary documents, and no secret-bearing headers.
      if(canonicalRecovery(u)){
        return typeof deniedRequestId==="string"&&deniedRequestId.length>0
          &&event.redirectedRequestId===deniedRequestId?"allow":"block";
      }
      return r.url===DENIED&&!bootstrapPending?"allow":"block";
    }
    if(bootstrapPending)return "block";
    // No scripts, API calls, writes, images from other domains, or nested documents.
    return ["Stylesheet","Font","Image"].includes(event.resourceType)&&
      !u.search&&(u.pathname.startsWith("/_next/static/")||u.pathname==="/favicon.ico")?"allow":"block";
  }catch{return "block";}
}
export function transportRequestDecision(event,frameId,state){
  const decision=requestDecision(event,frameId,state.pending,
    state.denialNavigation?state.deniedRequestId:null);
  if(decision==="allow"&&state.denialNavigation&&!state.deniedRequestId
    &&event.resourceType==="Document"&&event.frameId===frameId
    &&event.request.url===DENIED&&!event.redirectedRequestId
    &&typeof event.requestId==="string"&&event.requestId.length>0){
    state.deniedRequestId=event.requestId;
  }
  return decision;
}
export function navigationCode({status,origin,pathname,marker,language,heading,policy}){
  if(policy)return "document-policy";
  if(status===401)return "http-401";
  if(status===403)return "http-403";
  if(status!==200)return "http-status";
  if(!origin)return "document-origin";
  if(pathname!=="/login")return "document-path";
  if(!marker)return "document-marker";
  if(!language)return "document-language";
  if(!heading)return "document-heading";
  return "pass";
}
async function inspect(page,url,state){
  try{
    const response=await page.goto(url,{waitUntil:"domcontentloaded",timeout:35000});
    const final=new URL(page.url());
    const status=response?.status();
    if(state.bad||status!==200||final.origin!==PREVIEW||final.pathname!=="/login"){
      return navigationCode({status,origin:final.origin===PREVIEW,pathname:final.pathname,policy:state.bad});
    }
    if(url===DENIED&&!response.request().redirectedFrom())return "document-path";
    if(canonicalRecovery(final)){
      if(url!==DENIED||response.request().redirectedFrom()?.url()!==DENIED)return "document-path";
      const alert=page.getByRole("alert").filter({hasText:RECOVERY_MESSAGE});
      if(!await alert.isVisible()||await alert.innerText()!==RECOVERY_MESSAGE)return "document-heading";
    }
    let heading=false;
    try{heading=await page.getByRole("heading",{name:"Accedi al tuo workspace",exact:true}).isVisible();}catch{}
    return navigationCode({
      status,origin:final.origin===PREVIEW,pathname:final.pathname,
      marker:await page.locator("html").getAttribute("data-dpl-id",{timeout:5000})===DEPLOYMENT,
      language:await page.locator("html").getAttribute("lang",{timeout:5000})==="it",
      heading,policy:state.bad
    });
  }catch{return state.bad?"document-policy":"navigation-failed";}
}
async function probe(browser,credential,method){
  const c=await browser.newContext({locale:"it-IT",viewport:{width:390,height:844},javaScriptEnabled:false,serviceWorkers:"block",acceptDownloads:false});
  try{
    if(method==="cookie"){
      try{await bootstrapProtectedLogin(c,credential);}
      catch(e){return {login:publicFailureCode(e),denial:"not-run"};}
    }
    const p=await c.newPage(),session=await c.newCDPSession(p);
    const {frameTree}=await session.send("Page.getFrameTree");
    const frameId=frameTree.frame.id;
    const state={pending:method==="chrome-header",bad:false,documents:0,denialNavigation:false,deniedRequestId:null};
    session.on("Fetch.requestPaused",async event=>{
      try{
        const decision=transportRequestDecision(event,frameId,state);
        if(event.resourceType==="Document"&&++state.documents>8)state.bad=true;
        if(decision==="block"||state.bad){
          if(event.resourceType==="Document")state.bad=true;
          await session.send("Fetch.failRequest",{requestId:event.requestId,errorReason:"BlockedByClient"});
          return;
        }
        const params={requestId:event.requestId};
        if(decision==="bootstrap"){
          // CDP explicitly does not propagate header overrides to redirect hops.
          // Exactly one initial main-frame GET; subsequent hops independently checked.
          state.pending=false;
          params.headers=Object.entries(event.request.headers).map(([name,value])=>({name,value:String(value)}));
          params.headers.push({name:"x-vercel-protection-bypass",value:credential},
            {name:"x-vercel-set-bypass-cookie",value:"true"});
        }
        await session.send("Fetch.continueRequest",params);
      }catch{state.bad=true;try{await session.send("Fetch.failRequest",{requestId:event.requestId,errorReason:"Failed"});}catch{}}
    });
    await session.send("Fetch.enable",{patterns:[{urlPattern:"*",requestStage:"Request"}]});
    const login=await inspect(p,LOGIN,state);
    if(login!=="pass"||state.pending)return {login:login==="pass"?"document-policy":login,denial:"not-run"};
    state.denialNavigation=true;
    return {login,denial:await inspect(p,DENIED,state)};
  }finally{await c.close();}
}
// The existing preview preflight uses exactly the accepted cookie-only probe
// before it creates any synthetic staging identity. No header fallback needed.
export async function probeCookieTransport(browser,credential){
  return probe(browser,credential,"cookie");
}
export async function runTransport(){
  const credential=process.env.QA_PREVIEW_BYPASS??"";
  const receipt={contract:"super-ai1-browser-transport-v1",status:"blocked",cookie_login:"not-run",cookie_denial:"not-run",chrome_login:"not-run",chrome_denial:"not-run",path:"none"};
  if(process.env.CI!=="true"||process.env.QA_MODE!=="transport"||credential.length<15)return receipt;
  let b;
  try{
    const {chromium}=require("playwright");
    const allowed=["PATH","HOME","LANG","LC_ALL","TMPDIR","DISPLAY","XDG_RUNTIME_DIR"];
    const env=Object.fromEntries(allowed.filter(k=>process.env[k]!==undefined).map(k=>[k,process.env[k]]));
    b=await chromium.launch({channel:"chrome",headless:true,env});
    const cookie=await probe(b,credential,"cookie");
    receipt.cookie_login=cookie.login;receipt.cookie_denial=cookie.denial;
    if(cookie.login==="pass"&&cookie.denial==="pass"){receipt.path="cookie";receipt.status="pass";return receipt;}
    // Fresh isolated context, no reuse of a possibly invalid cookie.
    const chrome=await probe(b,credential,"chrome-header");
    receipt.chrome_login=chrome.login;receipt.chrome_denial=chrome.denial;
    if(chrome.login==="pass"&&chrome.denial==="pass"){receipt.path="chrome-header";receipt.status="pass";}
    return receipt;
  }catch{return receipt;}finally{
    if(b)try{await b.close();}catch{receipt.status="blocked";receipt.path="none";}
  }
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const result=await runTransport();
  console.log(JSON.stringify(result));
  process.exitCode=result.status==="pass"?0:1;
}
