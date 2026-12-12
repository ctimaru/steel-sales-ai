/** Stock C.6.2.B: dedicated exact hosted preview; synthetic sessions only.
 * Cookie transport and XLSX generator are adapted from the already reviewed
 * A4.5 protected preview and #1656 local browser acceptance respectively.
 * No raw credentials, cookies, HTML or screenshots leave this process.
 */
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
export const PREVIEW="https://steel-sales-8vhyju04t-ctimaru-5113.vercel.app";
export const DEPLOYMENT="dpl_3hnfhCtHwssLfmehUj9bbpV9jZXv";
const DB="https://lwrrrphakpbjhbzljqhn.supabase.co";
const WIDTHS=[1440,768,390,320];
const PROFILE="/company/profile";
export const DIRECT_LOGIN="/login?next="+encodeURIComponent(PROFILE);
const runId=process.env.QA_RUN_ID??"";
const marker="stock-c62b-"+runId;
const pub=process.env.STAGING_IDENTITY_PUBLISHABLE_KEY??"";
const credential=process.env.QA_PREVIEW_BYPASS??"";
let zipSync,strToU8,createClient,chromium;
let phase="configuration";
export function exactDocument(html){
  // Next.js consumes and removes dataset.dplId during client startup.
  // Read only the opening HTML tag in the actual response; never search
  // arbitrary body text, script strings, comments or the hydrated DOM.
  if(typeof html!=="string")return false;
  const start=/^\s*(?:<!doctype\s+html\s*>\s*)?<html(?=\s|>)/i.exec(html);
  if(!start)return false;
  const attr=/\s+([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>\x60]+)))?/y;
  let pos=start[0].length,count=0,value;
  while(pos<=html.length){
    if(/^\s*>/.test(html.slice(pos)))return count===1&&value===DEPLOYMENT;
    attr.lastIndex=pos;
    const match=attr.exec(html);
    if(!match)return false;
    pos=attr.lastIndex;
    if(match[1].toLowerCase()==="data-dpl-id"){
      if(++count!==1)return false;
      value=match[2]??match[3]??match[4];
    }
  }
  return false;
}
// Only fixed categories may leave the test process. Never emit raw errors,
// URLs, HTTP headers, cookie values, page HTML or credential-bearing stacks.
const FAILURE_CODES=new Set(["browser-dashboard-detour","browser-dashboard-post","browser-profile-action-unarmed","browser-profile-post-unexpected","browser-login-post-unexpected","browser-analytics-post","browser-notification-status-request-invalid","browser-notification-status-limit","browser-direct-login-target","browser-catalog-status-request-invalid","browser-catalog-status-limit","browser-cdp-intercept-failed","browser-document-limit","browser-unexpected-write","browser-foreign-origin-document","browser-foreign-origin-write","browser-same-origin-document-denied","browser-document-navigation","browser-document-401","browser-document-403","browser-document-404","browser-document-5xx","browser-profile-fragment-blocked","browser-network-document-blocked","browser-onboarding-document-blocked","browser-profile-rpc-state","browser-profile-rpc-identity","browser-profile-rpc-scope","browser-workspace-navigation","browser-stock-panel","browser-stock-import-open","browser-launch","edge-request","edge-401","edge-403","edge-status","edge-redirect","edge-cookie","edge-document","browser-login","browser-unauthenticated","browser-acceptance","browser-document-status","browser-document-origin","browser-document-marker","browser-document-language","browser-request-policy","browser-form","browser-visual","browser-login-submit","browser-legal-denial","browser-unexpected"]);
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

export function directLoginQuery(u){
  return u.pathname==="/login"&&u.search.slice(1).split("&").length===1
    &&[...u.searchParams.keys()].length===1&&u.searchParams.get("next")===PROFILE;
}
export function allowedRequest(event,frameId,state){
  try{
    const r=event.request,u=new URL(r.url);
    if(u.origin!==PREVIEW||u.username||u.password||u.hash)return false;
    if(Object.keys(r.headers??{}).some(k=>["x-vercel-protection-bypass","x-vercel-set-bypass-cookie"].includes(k.toLowerCase())))return false;
    if(event.resourceType==="Document"&&event.frameId!==frameId)return false;
    // The Stock journey never visits the dashboard, even on a failed redirect.
    if(state.directLogin&&u.pathname==="/dashboard")return false;
    if(r.method==="POST"){
      if(!state.armed||state.posts!==0||event.frameId!==frameId||event.redirectedRequestId||u.pathname!==state.armed)return false;
      if(u.search&&!(state.directLogin&&state.armed==="/login"&&directLoginQuery(u)))return false;
      if(state.armed===PROFILE&&!Object.keys(r.headers??{}).some(k=>k.toLowerCase()==="next-action"))return false;
      if(!["Document","Fetch","XHR"].includes(event.resourceType))return false;
      state.posts++;return true;
    }
    if(!["GET","HEAD"].includes(r.method))return false;
    if(state.directLogin&&event.resourceType==="Document"){
      if(u.pathname==="/login")return directLoginQuery(u);
      if(u.pathname===PROFILE)return !u.search;
      return false;
    }
    return ["/","/login","/dashboard",PROFILE,"/legal/accept","/favicon.ico"].includes(u.pathname)
      ||u.pathname.startsWith("/_next/static/")||u.pathname==="/_next/image"
      ||/\.(?:svg|png|jpg|jpeg|webp|woff2?)$/.test(u.pathname)&&!u.pathname.startsWith("/api/");
  }catch{return false;}
}
// Distinguish only fixed failure categories, never print the intercepted URL.
// The frozen profile mounts CompanyCatalogueWorkspace even when Products is hidden.
// Its status read uses POST to Supabase, although the RPC is absent in staging.
// Never forward this request or fabricate a successful response. Only the exact
// fixture-scoped read may be aborted without failing Stock acceptance.
const CATALOG_STATUS_PATH="/rest/v1/rpc/netproducers1_b3c2_catalog_submission";
const MAX_CATALOG_ABORTS=8;
function exactKeys(v,keys){
  return v!==null&&typeof v==="object"&&!Array.isArray(v)
    &&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
}
export function catalogStatusDecision(event,frameId,state){
  try{
    const r=event.request,u=new URL(r.url);
    if(u.origin!==DB||u.pathname!==CATALOG_STATUS_PATH||r.method!=="POST")return "unrelated";
    if(state.blocked||!state.stockActive||state.catalogStatusMissing!==true||
       !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(state.fixtureCompany??"")||
       u.username||u.password||u.search||u.hash||event.frameId!==frameId||
       event.redirectedRequestId||!["Fetch","XHR"].includes(event.resourceType))return "invalid";
    const headers=Object.fromEntries(Object.entries(r.headers??{}).map(([k,v])=>[k.toLowerCase(),v]));
    if("x-vercel-protection-bypass" in headers||"x-vercel-set-bypass-cookie" in headers||
       !/^application\/json(?:\s*;|$)/i.test(headers["content-type"]??""))return "invalid";
    let raw=r.postData;
    if(typeof raw!=="string"&&Array.isArray(r.postDataEntries)&&r.postDataEntries.length===1){
      const encoded=r.postDataEntries[0]?.bytes;
      if(typeof encoded==="string"&&encoded.length<=1024&&/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))
        raw=Buffer.from(encoded,"base64").toString("utf8");
    }
    if(typeof raw!=="string"||raw.length>512)return "invalid";
    const body=JSON.parse(raw);
    if(!exactKeys(body,["p_operation","p_payload"])||body.p_operation!=="status"||
       !exactKeys(body.p_payload,["company_id"])||body.p_payload.company_id!==state.fixtureCompany)return "invalid";
    return Number.isInteger(state.catalogAborted)&&state.catalogAborted>=0&&state.catalogAborted<MAX_CATALOG_ABORTS?"abort":"limit";
  }catch{return "invalid";}
}
// Header bell polling is another independently mounted, read-only component.
// Cancel only the exact synthetic organization's automatic inbox preview. No
// response is synthesized and the notification feature is not accepted here.
const NOTIFICATION_STATUS_PATH="/rest/v1/rpc/nc31_workspace_notifications_read";
const MAX_NOTIFICATION_ABORTS=8;
export function notificationStatusDecision(event,frameId,state){
  try{
    const r=event.request,u=new URL(r.url);
    if(u.origin!==DB||u.pathname!==NOTIFICATION_STATUS_PATH||r.method!=="POST")return "unrelated";
    if(state.blocked||!state.directLogin||!state.stockActive||
       !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(state.fixtureOrg??"")||
       u.username||u.password||u.search||u.hash||event.frameId!==frameId||
       event.redirectedRequestId||!["Fetch","XHR"].includes(event.resourceType))return "invalid";
    const headers=Object.fromEntries(Object.entries(r.headers??{}).map(([k,v])=>[k.toLowerCase(),v]));
    if("x-vercel-protection-bypass" in headers||"x-vercel-set-bypass-cookie" in headers||
       !/^application\/json(?:\s*;|$)/i.test(headers["content-type"]??""))return "invalid";
    let raw=r.postData;
    if(typeof raw!=="string"&&Array.isArray(r.postDataEntries)&&r.postDataEntries.length===1){
      const encoded=r.postDataEntries[0]?.bytes;
      if(typeof encoded==="string"&&encoded.length<=1024&&/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))
        raw=Buffer.from(encoded,"base64").toString("utf8");
    }
    if(typeof raw!=="string"||raw.length>512)return "invalid";
    const body=JSON.parse(raw);
    if(!exactKeys(body,["p_organization_id","p_filter","p_limit","p_offset"])||
       body.p_organization_id!==state.fixtureOrg||body.p_filter!=="all"||
       body.p_limit!==5||body.p_offset!==0)return "invalid";
    return Number.isInteger(state.notificationAborted)&&state.notificationAborted>=0&&state.notificationAborted<MAX_NOTIFICATION_ABORTS?"abort":"limit";
  }catch{return "invalid";}
}
export function blockedRequestCode(event){
  try{
    const u=new URL(event.request.url),method=event.request.method;
    if(u.origin===PREVIEW&&method==="POST"){
      if(u.pathname==="/dashboard")return "browser-dashboard-post";
      if(u.pathname===PROFILE)return Object.keys(event.request.headers??{}).some(k=>k.toLowerCase()==="next-action")?"browser-profile-action-unarmed":"browser-profile-post-unexpected";
      if(u.pathname==="/login")return "browser-login-post-unexpected";
      if(["/_vercel/insights/view","/_vercel/insights/event"].includes(u.pathname))return "browser-analytics-post";
      return "browser-unexpected-write";
    }
    if(u.origin===PREVIEW&&event.resourceType==="Document"){
      if(u.pathname==="/dashboard")return "browser-dashboard-detour";
      if(u.pathname===PROFILE&&u.hash)return "browser-profile-fragment-blocked";
      if(u.pathname==="/network")return "browser-network-document-blocked";
      if(u.pathname==="/onboarding")return "browser-onboarding-document-blocked";
      return "browser-same-origin-document-denied";
    }
    if(event.resourceType==="Document"&&u.origin!==PREVIEW)return "browser-foreign-origin-document";
    if(method==="POST")return "browser-foreign-origin-write";
  }catch{}
  return "browser-request-policy";
}
export function documentStatusCode(status){
  if(status===200)return null;
  if([401,403,404].includes(status))return "browser-document-"+status;
  if(Number.isInteger(status)&&status>=500&&status<=599)return "browser-document-5xx";
  return "browser-document-status";
}
async function policy(page,fixtureCompany=null,catalogStatusMissing=false,fixtureOrg=null){
  const cdp=await page.context().newCDPSession(page);
  const {frameTree}=await cdp.send("Page.getFrameTree");
  const frameId=frameTree.frame.id,state={armed:null,posts:0,blocked:false,blockReason:null,documents:0,
    fixtureCompany,catalogStatusMissing,fixtureOrg,directLogin:fixtureCompany!==null,stockActive:false,catalogAborted:0,notificationAborted:0};
  cdp.on("Fetch.requestPaused",async e=>{
    try{
      if(e.resourceType==="Document"&&++state.documents>32){state.blocked=true;state.blockReason="browser-document-limit";}
      if(!state.blocked){
        const catalog=catalogStatusDecision(e,frameId,state);
        if(catalog==="abort"){
          state.catalogAborted++;
          // Explicit failed request, not allow/continue, not a fabricated RPC reply.
          await cdp.send("Fetch.failRequest",{requestId:e.requestId,errorReason:"BlockedByClient"});
          return;
        }
        if(catalog==="invalid"||catalog==="limit"){
          state.blocked=true;
          state.blockReason=catalog==="limit"?"browser-catalog-status-limit":"browser-catalog-status-request-invalid";
        }
        if(!state.blocked){
          const notification=notificationStatusDecision(e,frameId,state);
          if(notification==="abort"){
            state.notificationAborted++;
            await cdp.send("Fetch.failRequest",{requestId:e.requestId,errorReason:"BlockedByClient"});
            return;
          }
          if(notification==="invalid"||notification==="limit"){
            state.blocked=true;
            state.blockReason=notification==="limit"?"browser-notification-status-limit":"browser-notification-status-request-invalid";
          }
        }
      }
      if(state.blocked||!allowedRequest(e,frameId,state)){
        if(e.resourceType==="Document"&&e.frameId===frameId||e.request.method==="POST"){state.blocked=true;state.blockReason??=blockedRequestCode(e);}
        await cdp.send("Fetch.failRequest",{requestId:e.requestId,errorReason:"BlockedByClient"});
      }else await cdp.send("Fetch.continueRequest",{requestId:e.requestId});
    }catch{state.blocked=true;state.blockReason??="browser-cdp-intercept-failed";try{await cdp.send("Fetch.failRequest",{requestId:e.requestId,errorReason:"Failed"});}catch{}}
  });
  await cdp.send("Fetch.enable",{patterns:[{urlPattern:"*",requestStage:"Request"}]});
  return state;
}
function requireUnblocked(state){if(state.blocked)fail(FAILURE_CODES.has(state.blockReason)?state.blockReason:"browser-request-policy");}
async function doc(page,path,state,expected){
  let r;
  try{r=await page.goto(PREVIEW+path,{waitUntil:"domcontentloaded",timeout:60000});}
  catch{requireUnblocked(state);fail("browser-document-navigation");}
  requireUnblocked(state);
  const code=documentStatusCode(r?.status());
  if(code)fail(code);
  await stage("browser-document-origin",async()=>{
    const u=new URL(r.url()),current=new URL(page.url());
    assert.equal(u.origin,PREVIEW);assert.equal(current.origin,PREVIEW);
    assert.equal(u.pathname,expected);assert.equal(current.pathname,expected);
    assert.equal(r.request().method(),"GET");
    assert.equal(r.request().isNavigationRequest(),true);
    assert.equal(r.request().frame(),page.mainFrame());
    assert.match(r.headers()["content-type"]??"",/^text\/html(?:\s*;|$)/i);
  });
  await stage("browser-document-marker",async()=>assert.ok(exactDocument(await r.text())));
  await stage("browser-document-language",async()=>assert.equal(await page.locator("html").getAttribute("lang"),"it"));
  requireUnblocked(state);
}
export async function openStock(page,state){
  // Fetch only the canonical document. Stock is a client-side hash section:
  // use the actual workspace link, not a fragment-bearing HTTP navigation.
  await doc(page,PROFILE,state,PROFILE);
  const workspace=page.getByTestId("company-workspace");
  await stage("browser-workspace-navigation",async()=>{
    await workspace.waitFor({state:"visible",timeout:40000});
    const nav=workspace.getByRole("navigation",{name:"Gestione azienda"});
    const link=nav.getByRole("link",{name:"Stock e arrivi",exact:true});
    await link.click();
    await page.waitForURL(u=>u.origin===PREVIEW&&u.pathname===PROFILE&&!u.search&&u.hash==="#stock",{timeout:15000});
    await nav.locator('a[href="#stock"][aria-current="page"]').waitFor({state:"visible",timeout:15000});
  });
  requireUnblocked(state);
  const manager=workspace.getByTestId("network-stock-manager");
  await stage("browser-stock-panel",async()=>{
    await manager.waitFor({state:"visible",timeout:40000});
    assert.equal(await manager.getByTestId("stock-unavailable").count(),0);
  });
  await stage("browser-stock-import-open",async()=>{
    const open=manager.getByTestId("stock-import-open");
    assert.equal(await open.isEnabled(),true);
    await open.click();
    await manager.getByTestId("stock-import-panel").waitFor({state:"visible",timeout:30000});
  });
  requireUnblocked(state);
  return {manager,panel:manager.getByTestId("stock-import-panel")};
}
async function armed(state,path,fn){
  assert.equal(state.blocked,false);assert.equal(state.armed,null);
  state.armed=path;state.posts=0;
  try{await fn();assert.equal(state.posts,1);assert.equal(state.blocked,false);}
  finally{state.armed=null;}
}
async function newContext(browser,width){
  const c=await browser.newContext({locale:"it-IT",viewport:{width,height:width>=768?900:844},
    deviceScaleFactor:1,reducedMotion:"reduce",serviceWorkers:"block",acceptDownloads:false});
  try{await bootstrapProtectedLogin(c,credential);return c;}catch(e){await c.close();throw e;}
}
async function loginForm(page){
  await page.locator('input[name="email"]').waitFor({state:"visible"});
  await page.locator('input[name="password"]').waitFor({state:"visible"});
  assert.equal(await page.getByRole("button",{name:"Accedi",exact:true}).isEnabled(),true);
}
function sdk(){
  return createClient(DB,pub,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
    global:{fetch:(input,init)=>{
      const u=new URL(typeof input==="string"?input:input instanceof URL?input.href:input.url);
      assert.equal(u.origin,DB);
      return fetch(input,{...init,redirect:"error",signal:AbortSignal.timeout(20000)});
    }}});
}
async function sign(person){
  const api=sdk(),r=await api.auth.signInWithPassword({email:person.email,password:person.password});
  assert.ok(!r.error&&r.data?.session?.access_token&&r.data.user?.id===person.id);
  const user=await api.auth.getUser(),legal=await api.rpc("lr5_current_legal_acceptance_state");
  assert.ok(!user.error&&user.data.user?.id===person.id&&user.data.user?.role==="authenticated");
  assert.ok(!legal.error&&legal.data?.accepted===true);
  return api;
}
export function stockScope(f){return {p_organization_id:f.org,p_company_id:f.company};}
export function archiveArgs(f,row){return {...stockScope(f),p_item_id:row.id,p_kind:row.kind,p_product_name:row.product_name,p_standard:row.standard,p_grade:row.grade,p_dimensions:row.dimensions,p_quantity:row.quantity,p_unit:row.unit,p_location:row.location,p_available_on:row.available_on,p_publication_status:"archived"};}
// These are the three exact reads performed by getManagedNetworkProfileState
// on the qualified application SHA. Require genuine owner scope and shape;
// no privileged substitute or bypass of the actual server-rendered page.
export async function verifyProfileReads(api,f){
  const args={p_network_company_id:f.company};
  await stage("browser-profile-rpc-state",async()=>{
    const r=await api.rpc("p3_7_managed_profile_state",args),s=r.data;
    assert.ok(!r.error&&s?.organization_id===f.org&&s?.company?.id===f.company&&s?.company?.publication_status==="pending_review");
    assert.ok(s.completeness?.sections);
    for(const k of ["roles","subtypes","products","facilities","markets","certifications"])assert.ok(Array.isArray(s[k]));
    for(const k of ["roles","subtypes","products","capabilities","markets","certifications"])assert.ok(Array.isArray(s.taxonomy?.[k]));
  });
  await stage("browser-profile-rpc-identity",async()=>{
    const r=await api.rpc("p3_7d_managed_identity_contacts",args);
    assert.ok(!r.error&&Array.isArray(r.data?.contacts));
  });
  await stage("browser-profile-rpc-scope",async()=>{
    const r=await api.rpc("p3_7e_managed_product_scope",args);
    assert.ok(!r.error&&Array.isArray(r.data?.standard_scopes)&&Array.isArray(r.data?.grade_scopes)&&Array.isArray(r.data?.dimension_scopes)&&Array.isArray(r.data?.taxonomy?.standards)&&Array.isArray(r.data?.taxonomy?.grades));
  });
}
async function rows(api,f){
  const r=await api.rpc("netprofile_ux1b_manage",stockScope(f));
  assert.ok(!r.error&&Array.isArray(r.data));return r.data;
}
async function privateOnly(api,f){
  const r=await api.rpc("netprofile_ux1b_public",stockScope(f));
  assert.ok(!r.error&&Array.isArray(r.data)&&r.data.length===0);
}
function xlsxFile(product) {
  const escape = value => String(value).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
  const labels = ["Prodotto","Quantità","Unità","Tipo","Magazzino"];
  const values = [product,"2.5","pcs","stock","Brescia"];
  const alphabet = ["A","B","C","D","E"];
  const row = (cells,index) => "<row r=\"" + index + "\">" + cells.map((v,i) =>
    i===1 && index===2 ? "<c r=\"" + alphabet[i] + index + "\"><v>" + v + "</v></c>" :
      "<c r=\"" + alphabet[i] + index + "\" t=\"inlineStr\"><is><t>" + escape(v) + "</t></is></c>").join("") + "</row>";
  const sheet = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' +
    row(labels,1)+row(values,2)+'</sheetData></worksheet>';
  const entries = {
    "[Content_Types].xml": '<?xml version="1.0" encoding="UTF-8"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
      '</Types>',
    "_rels/.rels": '<?xml version="1.0" encoding="UTF-8"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      '</Relationships>',
    "xl/workbook.xml": '<?xml version="1.0" encoding="UTF-8"?>' +
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
      'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<sheets><sheet name="Stock" sheetId="1" r:id="rId1"/></sheets></workbook>',
    "xl/_rels/workbook.xml.rels": '<?xml version="1.0" encoding="UTF-8"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
      '</Relationships>',
    "xl/worksheets/sheet1.xml": sheet,
  };
  return Buffer.from(zipSync(Object.fromEntries(Object.entries(entries).map(([key,xml])=>[key,strToU8(xml)]))));
}

async function verifyImport(panel,manager,state,api,f,product,excel,repeat){
  const csv="Prodotto;Quantità;Unità;Tipo;Norma;Grado;Dimensioni;Magazzino\n"+
    product+";12,500;t;magazzino;EN 10219;S355J2H;100x100x6;Brescia\n"+
    product+";18,500;t;magazzino;EN 10219;S355J2H;100x100x6;Brescia\n"+
    "QA invalid;0;t;stock;;;;\n";
  await panel.getByTestId("stock-import-file").setInputFiles(excel?
    {name:"synthetic.xlsx",mimeType:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",buffer:xlsxFile(product)}:
    {name:"synthetic.csv",mimeType:"text/csv",buffer:Buffer.from(csv)});
  const counts=panel.getByTestId("stock-import-counts");
  await counts.getByText("1 riga valida").waitFor({state:"visible",timeout:30000});
  if(!excel){assert.match(await counts.innerText(),/1 riga con errori/);assert.match(await counts.innerText(),/1 riga duplicata nel file/);}
  assert.equal(await panel.getByTestId("stock-import-confirm").isDisabled(),true);
  const metrics=await panel.evaluate(el=>({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,
    panel:el.getBoundingClientRect().width}));
  assert.ok(metrics.panel>0&&metrics.scroll<=metrics.width+2);
  const bytes=await panel.screenshot({animations:"disabled",timeout:15000});
  assert.ok(bytes.length>10000);
  await panel.locator('input[type="checkbox"]').check();
  await armed(state,PROFILE,async()=>{
    await panel.getByTestId("stock-import-confirm").click();
    await manager.getByTestId("stock-feedback").getByText(repeat?/0 bozze private create/:/1 bozza privata creata/).waitFor({state:"visible",timeout:45000});
  });
  const result=(await rows(api,f)).filter(x=>x.product_name===product);
  assert.equal(result.length,1);assert.equal(result[0].publication_status,"draft");
  assert.equal(result[0].unit,excel?"pcs":"t");assert.equal(Number(result[0].quantity),excel?2.5:12.5);
  await privateOnly(api,f);
  return createHash("sha256").update(bytes).digest("hex");
}
async function run(browser,plan){
  const f=plan.fixture,people=plan.users;
  assert.equal(f.marker,marker);assert.equal(String(f.run_id),runId);
  for(const role of ["owner","viewer","outsider"]){
    assert.equal(people[role].email,marker+"-"+role+"@smartsteelsales.test");
    assert.match(people[role].id,/^[a-f0-9-]{36}$/);assert.ok(people[role].password.length>=32);
  }
  const clients=[];let owner;
  const receipt={contract:"stock-c62b-hosted-v1",status:"pass",viewports:[],csv:0,xlsx:0,replays:0,denials:0,hashes:[],archived:0,catalog_status_aborted:0,notification_status_aborted:0,direct_profile_logins:0};
  assert.equal(plan.catalog_status_missing,true);
  try{
    phase="signed-sessions";
    for(const role of ["owner","viewer","outsider"])clients.push(await sign(people[role]));
    owner=clients[0];
    const managed=await owner.rpc("m8_my_network_company");
    assert.ok(!managed.error&&managed.data?.organization_id===f.org&&managed.data?.network_company_id===f.company&&managed.data?.company?.publication_status==="pending_review");
    assert.equal((await rows(owner,f)).length,0);
    const payload={p_organization_id:f.org,p_company_id:f.company,p_rows:[{kind:"stock",product_name:"QA denied",quantity:1,unit:"t",standard:null,grade:null,dimensions:null,location:null,available_on:null}]};
    phase="role-denial";
    for(const api of [clients[1],clients[2],sdk()]){
      const denied=await api.rpc("company_ux2d3_import_drafts",payload);
      assert.equal(denied.error?.code,"42501");receipt.denials++;
      const read=await api.rpc("netprofile_ux1b_manage",stockScope(f));
      assert.equal(read.error?.code,"42501");receipt.denials++;
    }
    assert.equal((await rows(owner,f)).length,0);
    phase="profile-prerequisites";
    await verifyProfileReads(owner,f);
    for(const width of WIDTHS){
      phase="preview-login";
      const ctx=await newContext(browser,width);
      try{
        const page=await ctx.newPage(),state=await policy(page,f.company,plan.catalog_status_missing,f.org);
        let errors=0;page.on("pageerror",()=>errors++);
        await doc(page,DIRECT_LOGIN,state,"/login");await loginForm(page);
        // Use the existing application's legitimate next parameter and hidden
        // form field. No session injection, no route/HTML interception.
        await stage("browser-direct-login-target",async()=>{
          assert.ok(directLoginQuery(new URL(page.url())));
          const target=page.locator('form input[name="next"]');
          assert.equal(await target.count(),1);
          assert.equal(await target.inputValue(),PROFILE);
        });
        await page.locator('input[name="email"]').fill(people.owner.email);
        await page.locator('input[name="password"]').fill(people.owner.password);
        // The profile can mount before the server action redirect promise
        // resolves; arm only its two known locally cancelled read requests.
        state.stockActive=true;
        try{
          await armed(state,"/login",async()=>{
            await page.getByRole("button",{name:"Accedi",exact:true}).click();
            await page.waitForURL(u=>u.origin===PREVIEW&&u.pathname===PROFILE&&!u.search&&!u.hash,{timeout:90000});
          });
        }catch(e){requireUnblocked(state);throw e;}
        assert.ok((await ctx.cookies(PREVIEW)).some(v=>/^sb-lwrrrphakpbjhbzljqhn-auth-token(?:\.\d+)?$/.test(v.name)&&v.value.length>0));
        receipt.direct_profile_logins++;
        phase="stock-workspace";
        const {manager,panel}=await openStock(page,state);
        const product="QA Stock "+runId+" CSV "+width;
        phase="csv-import";
        receipt.hashes.push(await verifyImport(panel,manager,state,owner,f,product,false,false));receipt.csv++;
        phase="duplicate-replay";
        await verifyImport(panel,manager,state,owner,f,product,false,true);receipt.replays++;
        if(width===1440||width===390){
          phase="xlsx-import";
          receipt.hashes.push(await verifyImport(panel,manager,state,owner,f,"QA Stock "+runId+" XLSX "+width,true,false));receipt.xlsx++;
        }
        await panel.getByRole("button",{name:"Chiudi"}).click();
        assert.equal(await manager.getByTestId("stock-import-panel").count(),0);
        assert.equal(errors,0);requireUnblocked(state);receipt.viewports.push(width);
        receipt.catalog_status_aborted+=state.catalogAborted;
        receipt.notification_status_aborted+=state.notificationAborted;
      }finally{await ctx.close();}
    }
    assert.equal((await rows(owner,f)).length,6);
  }finally{
    try{
      if(owner){
        for(const row of await rows(owner,f)){
          assert.ok(row.product_name.startsWith("QA Stock "+runId+" ")&&row.organization_id===f.org&&row.company_id===f.company&&row.publication_status==="draft");
          const r=await owner.rpc("netprofile_ux1b_upsert",archiveArgs(f,row));
          assert.ok(!r.error&&r.data?.publication_status==="archived");receipt.archived++;
        }
        assert.equal((await rows(owner,f)).length,0);await privateOnly(owner,f);
      }
    }finally{
      for(const api of clients){const r=await api.auth.signOut({scope:"global"});assert.ok(!r.error);}
    }
  }
  return receipt;
}
async function main(){
  assert.equal(process.env.CI,"true");assert.equal(process.env.QA_TARGET,"staging");
  assert.match(runId,/^[1-9][0-9]{0,15}$/);assert.ok(credential.length>=15&&/^sb_publishable_[A-Za-z0-9_-]+$/.test(pub));
  ({createClient}=await import("@supabase/supabase-js"));({chromium}=await import("playwright"));({zipSync,strToU8}=await import("fflate"));
  const env=Object.fromEntries(["PATH","HOME","LANG","LC_ALL","TMPDIR","DISPLAY","XDG_RUNTIME_DIR"].filter(k=>process.env[k]!==undefined).map(k=>[k,process.env[k]]));
  const browser=await chromium.launch({channel:"chrome",headless:true,env});
  try{
    if(process.argv[2]==="preflight"){
      phase="preview-preflight";
      const ctx=await newContext(browser,1440);
      try{const p=await ctx.newPage(),s=await policy(p);await doc(p,"/login",s,"/login");await loginForm(p);await doc(p,PROFILE,s,"/login");assert.equal(s.posts,0);return {contract:"stock-c62b-preview-v1",status:"pass"};}finally{await ctx.close();}
    }
    assert.equal(process.argv[2],"accept");
    return await run(browser,JSON.parse(readFileSync(0,"utf8")));
  }finally{await browser.close();}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  try{console.log(JSON.stringify(await main()));}
  catch(e){console.log(JSON.stringify({contract:"stock-c62b-hosted-v1",status:"blocked",reason:publicFailureCode(e),phase}));process.exitCode=1;}
}
