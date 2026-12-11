/** A4.5.B.2: exact protected hosted browser, no legal acceptance or RFQ write.
 * Executed only by the existing owner-dispatched protected identity runner.
 * Do not export cookies, passwords, bypass links, traces or screenshots.
 */
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
export const PREVIEW="https://steel-sales-ais2efldi-ctimaru-5113.vercel.app";
export const DEPLOYMENT="dpl_4nCbgPnL1WCuW5mSssUA2m5mBJxq";
const REF="lwrrrphakpbjhbzljqhn";
const WIDTHS=[320,390,768,1440];
const DISTINTA="/rfq-hub/distinta";
const LOGIN_NEXT="/login?next=%2Frfq-hub%2Fdistinta";
export function allowedRequest(raw,method){
  try{
    const u=new URL(raw);
    if(u.origin!==PREVIEW||u.username||u.password||u.hash)return false;
    if(method==="POST")return u.pathname==="/login";
    if(method!=="GET"&&method!=="HEAD")return false;
    return ["/","/login","/legal/accept","/rfq-hub/distinta","/favicon.ico"].includes(u.pathname)
      ||u.pathname.startsWith("/_next/static/")
      ||u.pathname==="/_next/image"
      ||/\.(?:svg|png|jpg|jpeg|webp|woff2?)$/.test(u.pathname)&&!u.pathname.startsWith("/api/");
  }catch{return false;}
}
// A single interactive login POST is armed only by the explicit fixture
// form submission. CDP checks every hop; no request header is overridden.
export function interactiveRequestDecision(event,frameId,state){
  try{
    const r=event.request,u=new URL(r.url);
    if(!allowedRequest(r.url,r.method)
      ||Object.keys(r.headers??{}).some(k=>["x-vercel-protection-bypass","x-vercel-set-bypass-cookie"].includes(k.toLowerCase())))return false;
    if(event.resourceType==="Document"&&event.frameId!==frameId)return false;
    if(r.method==="POST"){
      if(!state.loginArmed||state.loginPosts!==0||event.frameId!==frameId||event.redirectedRequestId
        ||u.pathname!=="/login"||u.search.slice(1).split("&").length!==1
        ||[...u.searchParams.keys()].length!==1||u.searchParams.get("next")!==DISTINTA
        ||!["Document","Fetch","XHR"].includes(event.resourceType))return false;
      state.loginPosts++;
    }
    return true;
  }catch{return false;}
}
export async function installInteractivePolicy(page){
  const session=await page.context().newCDPSession(page);
  const {frameTree}=await session.send("Page.getFrameTree");
  const frameId=frameTree.frame.id;
  const state={loginArmed:false,loginPosts:0,blocked:false,documents:0};
  session.on("Fetch.requestPaused",async event=>{
    try{
      const document=event.resourceType==="Document";
      if(document&&++state.documents>16)state.blocked=true;
      const allowed=!state.blocked&&interactiveRequestDecision(event,frameId,state);
      if(!allowed){
        if(document&&event.frameId===frameId||event.request.method==="POST")state.blocked=true;
        await session.send("Fetch.failRequest",{requestId:event.requestId,errorReason:"BlockedByClient"});
      }else await session.send("Fetch.continueRequest",{requestId:event.requestId});
    }catch{
      state.blocked=true;
      try{await session.send("Fetch.failRequest",{requestId:event.requestId,errorReason:"Failed"});}catch{}
    }
  });
  await session.send("Fetch.enable",{patterns:[{urlPattern:"*",requestStage:"Request"}]});
  return state;
}
export function exactDocument(html){
  return typeof html==="string"&&html.includes('data-dpl-id="'+DEPLOYMENT+'"');
}
// Only fixed categories may leave the test process. Never emit raw errors,
// URLs, HTTP headers, cookie values, page HTML or credential-bearing stacks.
const FAILURE_CODES=new Set(["browser-launch","edge-request","edge-401","edge-403","edge-status","edge-redirect","edge-cookie","edge-document","browser-login","browser-unauthenticated","browser-acceptance","browser-document-status","browser-document-origin","browser-document-marker","browser-document-language","browser-request-policy","browser-form","browser-visual","browser-login-submit","browser-legal-denial","browser-unexpected"]);
class PreviewFailure extends Error{
  constructor(code){super(code);this.code=code;}
}
function fail(code){throw new PreviewFailure(code);}
export function publicFailureCode(error){
  return error instanceof PreviewFailure&&FAILURE_CODES.has(error.code)?error.code:"browser-unexpected";
}
async function stage(code,fn){
  try{return await fn();}catch(e){if(e instanceof PreviewFailure)throw e;fail(code);}
}
const LOGIN=PREVIEW+"/login";
export function validCookieRedirect(location){
  try{
    if(typeof location!=="string"||!location)return false;
    const u=new URL(location,LOGIN);
    return u.origin===PREVIEW&&u.pathname==="/login"&&!u.search&&!u.hash&&!u.username&&!u.password;
  }catch{return false;}
}
function requireOK(status){
  if(status===401)fail("edge-401");
  if(status===403)fail("edge-403");
  if(status!==200)fail("edge-status");
}
export async function bootstrapProtectedLogin(context,credential){
  // Vercel sets the bypass cookie using a redirect. Never let the HTTP client
  // automatically forward the credential: one header-bearing request only.
  const first=await stage("edge-request",()=>context.request.get(LOGIN,{headers:{
    "x-vercel-protection-bypass":credential,
    "x-vercel-set-bypass-cookie":"true"
  },maxRedirects:0,timeout:30000}));
  const status=first.status();
  if([301,302,303,307,308].includes(status)){
    if(!validCookieRedirect(first.headers().location))fail("edge-redirect");
  }else{
    requireOK(status);
    if(!exactDocument(await first.text()))fail("edge-document");
  }
  const cookies=await context.cookies(PREVIEW);
  if(!cookies.some(v=>v.domain.replace(/^\./,"")===new URL(PREVIEW).hostname&&v.secure))fail("edge-cookie");
  // Fixed same-origin URL, with no bypass header and no redirects. Require
  // proof that the cookie alone reaches the exact qualified deployment.
  const verified=await stage("edge-request",()=>context.request.get(LOGIN,{maxRedirects:0,timeout:30000}));
  requireOK(verified.status());
  if(!exactDocument(await verified.text()))fail("edge-document");
}
function config(){
  assert.equal(process.env.CI,"true");
  assert.equal(process.env.QA_TARGET,"staging");
  assert.equal(process.env.QA_MODE,"preview");
  assert.match(process.env.QA_RUN_ID??"",/^[1-9][0-9]{0,17}$/);
  assert.ok((process.env.QA_PREVIEW_BYPASS??"").length>=15);
}
async function browserRun(fn){
  config();
  const {chromium}=await stage("browser-launch",()=>import("playwright"));
  // Browser subprocess must not inherit the staging DB or Auth admin keys.
  const allowed=["PATH","HOME","LANG","LC_ALL","TMPDIR","DISPLAY","XDG_RUNTIME_DIR"];
  const env=Object.fromEntries(allowed.filter(k=>process.env[k]!==undefined).map(k=>[k,process.env[k]]));
  const b=await stage("browser-launch",()=>chromium.launch({channel:"chrome",headless:true,env}));
  try{return await fn(b);}finally{await b.close();}
}
async function context(b,width){
  const c=await b.newContext({locale:"it-IT",viewport:{width,height:width===320?800:width===390?844:900},reducedMotion:"reduce",serviceWorkers:"block",acceptDownloads:false});
  try{
    await bootstrapProtectedLogin(c,process.env.QA_PREVIEW_BYPASS);
    // Reuse the cookie-only handshake. The page-level CDP policy is
    // installed before navigation, with no route.continue header overrides.
    return c;
  }catch(e){await c.close();throw e;}
}
async function document(page,path,state){
  let r;
  try{r=await page.goto(PREVIEW+path,{waitUntil:"domcontentloaded",timeout:45000});}
  catch{fail(state.blocked?"browser-request-policy":"browser-document-status");}
  if(state.blocked)fail("browser-request-policy");
  if(r?.status()!==200)fail("browser-document-status");
  if(new URL(page.url()).origin!==PREVIEW)fail("browser-document-origin");
  await stage("browser-document-marker",async()=>assert.equal(await page.locator("html").getAttribute("data-dpl-id"),DEPLOYMENT));
  await stage("browser-document-language",async()=>assert.equal(await page.locator("html").getAttribute("lang"),"it"));
}
async function capture(page,width){
  await page.locator("h1").first().waitFor({state:"visible",timeout:15000});
  await page.locator("main form").first().waitFor({state:"visible"});
  await page.evaluate(()=>document.fonts.ready);
  const metrics=await page.evaluate(()=>{
    const form=document.querySelector("main form"),h=document.querySelector("h1");
    const box=form.getBoundingClientRect(),heading=h.getBoundingClientRect();
    return {viewport:innerWidth,scroll:Math.max(document.documentElement.scrollWidth,document.body.scrollWidth),left:box.left,right:box.right,heading:heading.width,form:box.width};
  });
  assert.equal(metrics.viewport,width);
  assert.ok(metrics.scroll<=width+2&&metrics.left>=-1&&metrics.right<=width+1&&metrics.heading>0&&metrics.form>0);
  // Actual viewport screenshot, not a mockup. Hash in memory only.
  // Never publish protected-page pixels in public GitHub artifacts.
  const bytes=await page.screenshot({animations:"disabled",timeout:15000});
  assert.ok(bytes.length>10000);
  return createHash("sha256").update(bytes).digest("hex");
}
export async function preflightPreview(){
  await browserRun(async b=>{
    // Reuse the exact hosted-qualified read-only diagnostic, not a second
    // workflow. Dynamic import avoids the existing module's static cycle.
    const {probeCookieTransport}=await import("../../../scripts/maintenance/super-ai1-a45-browser-transport.mjs");
    const transport=await probeCookieTransport(b,process.env.QA_PREVIEW_BYPASS);
    if(transport.login!=="pass")fail("browser-login");
    if(transport.denial!=="pass")fail("browser-unauthenticated");
    const c=await context(b,390);
    try{
      const p=await c.newPage();
      const policy=await installInteractivePolicy(p);
      await stage("browser-login",async()=>{
        await document(p,LOGIN_NEXT,policy);
        assert.equal(new URL(p.url()).pathname,"/login");
        await p.getByRole("heading",{name:"Accedi al tuo workspace",exact:true}).waitFor({state:"visible",timeout:15000});
        await p.locator('input[name="email"]').waitFor({state:"visible",timeout:15000});
        await p.locator('input[name="password"]').waitFor({state:"visible",timeout:15000});
        assert.ok(await p.getByRole("button",{name:"Accedi",exact:true}).isEnabled());
        assert.equal(await p.locator('input[name="next"]').inputValue(),DISTINTA);
        assert.equal(policy.blocked,false);
      });
    }finally{await c.close();}
  });
}
export async function acceptPreview(actors){
  assert.equal(actors.length,4);
  const result={preview_visual_checks:0,preview_session_checks:0,preview_denial_checks:0,preview_hashes:[]};
  await stage("browser-acceptance",()=>browserRun(async b=>{
    for(const [i,width] of WIDTHS.entries()){
      const a=actors[i];
      assert.ok(typeof a.email==="string"&&a.email.endsWith("@smartsteelsales.test")&&a.email.startsWith("super-ai1-b2a6-"+process.env.QA_RUN_ID+"-")&&a.password.length>=32);
      const c=await context(b,width);
      try{
        const p=await c.newPage();
        const policy=await installInteractivePolicy(p);
        await document(p,LOGIN_NEXT,policy);
        assert.equal(new URL(p.url()).pathname,"/login");
        const email=p.locator('input[name="email"]'),password=p.locator('input[name="password"]');
        const button=p.getByRole("button",{name:"Accedi",exact:true});
        await stage("browser-form",async()=>{
        await email.waitFor({state:"visible",timeout:15000});
        await password.waitFor({state:"visible",timeout:15000});
        assert.equal(await p.locator('input[name="next"]').inputValue(),DISTINTA);
        assert.ok(await button.isVisible()&&await button.isEnabled());
        await email.focus();await p.keyboard.press("Tab");
        assert.equal(await password.evaluate(el=>document.activeElement===el),true);
        });
        result.preview_hashes.push(await stage("browser-visual",()=>capture(p,width)));result.preview_visual_checks++;
        // Use the real form with ephemeral password. Never accept legal terms.
        await stage("browser-login-submit",async()=>{
        await email.fill(a.email);await password.fill(a.password);
        policy.loginArmed=true;
        await button.click();
        await p.waitForURL(u=>u.origin===PREVIEW&&u.pathname==="/legal/accept",{timeout:45000,waitUntil:"domcontentloaded"});
        policy.loginArmed=false;
        assert.equal(policy.loginPosts,1);
        assert.equal(policy.blocked,false);
        assert.equal(await p.locator("html").getAttribute("data-dpl-id"),DEPLOYMENT);
        assert.equal(await p.locator("html").getAttribute("lang"),"it");
        assert.equal(new URL(p.url()).searchParams.get("next"),DISTINTA);
        const heading=p.getByRole("heading",{name:"Due conferme, tenute separate"});
        await heading.waitFor({state:"visible",timeout:15000});
        const cookies=await c.cookies(PREVIEW);
        assert.ok(cookies.some(v=>new RegExp("^sb-"+REF+"-auth-token(?:\\.\\d+)?$").test(v.name)&&v.value.length>0));
        for(const name of ["privacy_acknowledged","terms_accepted"]){
          const box=p.locator('input[name="'+name+'"]');
          assert.ok(await box.isVisible());assert.equal(await box.isChecked(),false);
        }
        });
        result.preview_session_checks++;
        result.preview_hashes.push(await stage("browser-visual",()=>capture(p,width)));result.preview_visual_checks++;
        // A genuine session without legal acceptance must not reach a commercial workspace.
        await stage("browser-legal-denial",async()=>{
        await document(p,DISTINTA,policy);
        assert.equal(new URL(p.url()).pathname,"/legal/accept");
        assert.equal(policy.loginPosts,1);
        assert.equal(policy.blocked,false);
        });
        result.preview_denial_checks++;
      }finally{await c.close();}
    }
  }));
  return result;
}
