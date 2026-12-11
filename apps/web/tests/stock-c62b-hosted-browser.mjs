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

export function allowedRequest(event,frameId,state){
  try{
    const r=event.request,u=new URL(r.url);
    if(u.origin!==PREVIEW||u.username||u.password||u.hash)return false;
    if(Object.keys(r.headers??{}).some(k=>["x-vercel-protection-bypass","x-vercel-set-bypass-cookie"].includes(k.toLowerCase())))return false;
    if(event.resourceType==="Document"&&event.frameId!==frameId)return false;
    if(r.method==="POST"){
      if(!state.armed||state.posts!==0||event.frameId!==frameId||event.redirectedRequestId||u.pathname!==state.armed||u.search)return false;
      if(state.armed===PROFILE&&!Object.keys(r.headers??{}).some(k=>k.toLowerCase()==="next-action"))return false;
      if(!["Document","Fetch","XHR"].includes(event.resourceType))return false;
      state.posts++;return true;
    }
    if(!["GET","HEAD"].includes(r.method))return false;
    return ["/","/login","/dashboard",PROFILE,"/legal/accept","/favicon.ico"].includes(u.pathname)
      ||u.pathname.startsWith("/_next/static/")||u.pathname==="/_next/image"
      ||/\.(?:svg|png|jpg|jpeg|webp|woff2?)$/.test(u.pathname)&&!u.pathname.startsWith("/api/");
  }catch{return false;}
}
async function policy(page){
  const cdp=await page.context().newCDPSession(page);
  const {frameTree}=await cdp.send("Page.getFrameTree");
  const frameId=frameTree.frame.id,state={armed:null,posts:0,blocked:false,documents:0};
  cdp.on("Fetch.requestPaused",async e=>{
    try{
      if(e.resourceType==="Document"&&++state.documents>32)state.blocked=true;
      if(state.blocked||!allowedRequest(e,frameId,state)){
        if(e.resourceType==="Document"&&e.frameId===frameId||e.request.method==="POST")state.blocked=true;
        await cdp.send("Fetch.failRequest",{requestId:e.requestId,errorReason:"BlockedByClient"});
      }else await cdp.send("Fetch.continueRequest",{requestId:e.requestId});
    }catch{state.blocked=true;try{await cdp.send("Fetch.failRequest",{requestId:e.requestId,errorReason:"Failed"});}catch{}}
  });
  await cdp.send("Fetch.enable",{patterns:[{urlPattern:"*",requestStage:"Request"}]});
  return state;
}
async function doc(page,path,state,expected){
  const r=await page.goto(PREVIEW+path,{waitUntil:"domcontentloaded",timeout:60000});
  assert.equal(state.blocked,false);assert.equal(r?.status(),200);
  assert.equal(new URL(r.url()).origin,PREVIEW);
  assert.equal(new URL(r.url()).pathname,expected);
  assert.equal(r.request().isNavigationRequest(),true);
  assert.equal(r.request().frame(),page.mainFrame());
  assert.ok(exactDocument(await r.text()));
  assert.equal(await page.locator("html").getAttribute("lang"),"it");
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
  const receipt={contract:"stock-c62b-hosted-v1",status:"pass",viewports:[],csv:0,xlsx:0,replays:0,denials:0,hashes:[],archived:0};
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
    for(const width of WIDTHS){
      phase="preview-login";
      const ctx=await newContext(browser,width);
      try{
        const page=await ctx.newPage(),state=await policy(page);
        let errors=0;page.on("pageerror",()=>errors++);
        await doc(page,"/login",state,"/login");await loginForm(page);
        await page.locator('input[name="email"]').fill(people.owner.email);
        await page.locator('input[name="password"]').fill(people.owner.password);
        await armed(state,"/login",async()=>{
          await page.getByRole("button",{name:"Accedi",exact:true}).click();
          await page.waitForURL(u=>u.origin===PREVIEW&&u.pathname==="/dashboard",{timeout:90000});
        });
        assert.ok((await ctx.cookies(PREVIEW)).some(v=>/^sb-lwrrrphakpbjhbzljqhn-auth-token(?:\.\d+)?$/.test(v.name)&&v.value.length>0));
        phase="stock-workspace";
        await doc(page,PROFILE+"#stock",state,PROFILE);
        const manager=page.getByTestId("network-stock-manager");
        await manager.waitFor({state:"visible",timeout:40000});
        await manager.getByTestId("stock-import-open").click();
        const panel=manager.getByTestId("stock-import-panel");await panel.waitFor({state:"visible"});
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
        assert.equal(errors,0);assert.equal(state.blocked,false);receipt.viewports.push(width);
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
