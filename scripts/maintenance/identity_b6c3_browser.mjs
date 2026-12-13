// Trusted browser driver; runs outside the candidate container with only
// generated synthetic account passwords and the staging publishable key.
import { readFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";
// Same driver in hosted QA and in a strictly loopback-only disposable PR job.
const local=process.argv.length===3&&process.argv[2]==="--disposable-local";
const db=local?"http://127.0.0.1:54321":"https://lwrrrphakpbjhbzljqhn.supabase.co";
const base="http://127.0.0.1:3000";
const key=local?process.env.IDENTITY_LOCAL_ANON_KEY:process.env.STAGING_IDENTITY_PUBLISHABLE_KEY;
class QAAssertion extends Error {constructor(code){super(code);this.code=code;}}
function need(ok,code){if(!ok)throw new QAAssertion(code);}
need(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY==="ctimaru/steel-sales-ai"&&
     process.env.GITHUB_RUN_ATTEMPT==="1","browser_scope");
if(local){
  need(process.env.GITHUB_EVENT_NAME==="pull_request"&&process.env.IDENTITY_B6C3_DISPOSABLE_BROWSER==="1"&&
       /^refs\/pull\/[1-9][0-9]*\/merge$/.test(process.env.GITHUB_REF||""),"disposable_browser_scope");
  let claims={};
  try{claims=JSON.parse(Buffer.from(key.split(".")[1],"base64url").toString("utf8"));}catch{}
  need(claims.role==="anon","disposable_anon_key");
}else{
  need(process.argv.length===2&&process.env.GITHUB_REF==="refs/heads/main"&&
       process.env.GITHUB_REF_PROTECTED==="true"&&process.env.GITHUB_EVENT_NAME==="issue_comment"&&
       process.env.GITHUB_ACTOR_ID==="22219219","hosted_browser_scope");
  need(/^sb_publishable_[A-Za-z0-9_-]+$/.test(key||""),"publishable_key");
}
const privateDir=path.join(process.env.RUNNER_TEMP,"identity-b6c3-private");
const {fixture:f,users}=JSON.parse(readFileSync(path.join(privateDir,"personas.json"),"utf8"));
need(String(f.run_id)===process.env.GITHUB_RUN_ID&&f.marker==="identity-b6c3-"+f.run_id&&
     Object.keys(users).sort().join(",")==="outsider,owner,viewer","fixture_scope");
for(const role of ["owner","viewer","outsider"]){
  need(users[role].email===f.marker+"-"+role+"@smartsteelsales.test"&&
       /^[a-f0-9-]{36}$/.test(users[role].id)&&users[role].password.length>32,"fixture_identity");
}
const scope={p_org:f.org,p_company:f.company};
const out=path.join(process.env.RUNNER_TEMP,"identity-b6c3-synthetic-screens");
mkdirSync(out,{recursive:true});
async function post(endpoint,payload,token){
  const res=await fetch(db+endpoint,{method:"POST",redirect:"error",signal:AbortSignal.timeout(20000),
    headers:{apikey:key,"Content-Type":"application/json",...(token||local?{Authorization:"Bearer "+(token||key)}:{})},
    body:JSON.stringify(payload)});
  const data=await res.json().catch(()=>({}));
  return {ok:res.ok,status:res.status,data};
}
async function sign(role){
  const person=users[role];
  const r=await post("/auth/v1/token?grant_type=password",{email:person.email,password:person.password});
  need(r.ok&&r.data.user?.id===person.id&&typeof r.data.access_token==="string","signed_"+role);
  const claims=JSON.parse(Buffer.from(r.data.access_token.split(".")[1],"base64url").toString("utf8"));
  need(claims.sub===person.id&&claims.role==="authenticated"&&/^[a-f0-9-]{36}$/.test(claims.session_id),"signed_session_"+role);
  return r.data.access_token;
}
async function rpc(name,params,token){return post("/rest/v1/rpc/"+name,params,token);}
async function list(token){
  const r=await rpc("company_identity_b5b_list",{...scope,p_limit:10,p_before_id:null},token);
  need(r.ok&&r.data.contract==="company-identity-b5b-owner-v1"&&Array.isArray(r.data.corrections),"owner_history_contract");
  return r.data.corrections;
}
// Only fixed labels, integer counters and safe route categories are emitted.
// Never print URLs, request/response payloads, cookies, credentials, DOM text,
// arbitrary exception messages, Playwright call logs, or failure screenshots.
let viewport=0,stage="signed_boundary",page=null,documentStatus=0,actionFailure=0,errors=0,failedLocal=0,blockedNavigation=0;
function routeClass(raw){
  try{
    const url=new URL(raw);
    if(url.origin!==base)return url.protocol==="about:"?"blank":"outside_app";
    if(["/login","/dashboard","/company/profile","/network/manage","/onboarding","/register","/registration/status",
        "/legal/accept","/account-closure","/verify-email","/staff/access","/platform","/"].includes(url.pathname)){
      return url.pathname==="/"?"home":url.pathname.slice(1).replaceAll("/","_").replaceAll("-","_");
    }
    return "other_app_route";
  }catch{return "unavailable";}
}
function failureKind(error){
  if(error instanceof QAAssertion&&/^[a-z0-9_]+$/.test(error.code))return error.code;
  if(error?.name==="TimeoutError")return "timeout";
  if(error?.name==="TargetClosedError")return "target_closed";
  return "runtime_failure";
}
async function checkpoint(name,fn){
  stage=name;
  console.log("IDENTITY_B6C3_STAGE_START",viewport,name);
  const result=await fn();
  console.log("IDENTITY_B6C3_STAGE_PASS",viewport,name);
  return result;
}
function resetDiagnostics(width){
  viewport=width;page=null;documentStatus=0;actionFailure=0;errors=0;failedLocal=0;blockedNavigation=0;
}
function monitorPage(p){
  page=p;
  p.on("pageerror",()=>errors++);
  p.on("console",m=>{if(m.type()==="warning"&&/hydration|validateDOMNesting|same key/i.test(m.text()))errors++;});
  p.on("response",response=>{
    try{
      const req=response.request();
      if(new URL(response.url()).origin!==base)return;
      if(req.isNavigationRequest()&&req.frame()===p.mainFrame())documentStatus=response.status();
      if(req.method()==="POST"&&response.status()>=400)actionFailure=response.status();
    }catch{}
  });
  p.on("requestfailed",request=>{
    try{if(new URL(request.url()).origin===base)failedLocal++;}catch{}
  });
}
function report(error){
  console.error("IDENTITY_B6C3_BROWSER_STOP",JSON.stringify({
    viewport,stage,reason:failureKind(error),route:routeClass(page?.url()||""),
    document_status:documentStatus,action_failure_status:actionFailure,
    runtime_errors:errors,failed_local_requests:failedLocal,blocked_navigation:blockedNavigation
  }));
}
async function workspaceContract(owner){
  const legal=await rpc("lr5_current_legal_acceptance_state",{},owner);
  need(legal.ok&&legal.data.accepted===true,"workspace_legal_acceptance");
  const access=await rpc("pa1_3_network_access_state",{p_organization_id:f.org},owner);
  need(access.ok&&typeof access.data.can_access_network==="boolean","workspace_network_access");
  // These are precisely the three required profile readers used by the page.
  const profile=await rpc("p3_7_managed_profile_state",{p_network_company_id:f.company},owner);
  need(profile.ok&&profile.data?.organization_id===f.org&&profile.data?.company?.id===f.company&&
       profile.data.company.publication_status==="draft"&&Array.isArray(profile.data.roles)&&
       Array.isArray(profile.data.products)&&Array.isArray(profile.data.facilities)&&
       !!profile.data.taxonomy&&!!profile.data.completeness?.sections,"workspace_profile_state");
  const identity=await rpc("p3_7d_managed_identity_contacts",{p_network_company_id:f.company},owner);
  need(identity.ok&&identity.data!==null&&typeof identity.data==="object","workspace_identity_contacts");
  const products=await rpc("p3_7e_managed_product_scope",{p_network_company_id:f.company},owner);
  need(products.ok&&products.data!==null&&typeof products.data==="object","workspace_product_scope");
  console.log("IDENTITY_B6C3_WORKSPACE_PASS signed real profile readers");
}
async function run(){
  const owner=await sign("owner"),viewer=await sign("viewer"),outsider=await sign("outsider");
  const managed=await rpc("m8_my_network_company",{},owner);
  need(managed.ok&&managed.data.network_company_id===f.company&&managed.data.organization_id===f.org,"actual_managed_scope");
  need((await list(owner)).length===0,"empty_history");
  for(const [role,token] of [["viewer",viewer],["outsider",outsider],["anon",null]]){
    const read=await rpc("company_identity_b5b_list",{...scope,p_limit:10,p_before_id:null},token);
    need(!read.ok&&[401,403].includes(read.status),"denied_read_"+role);
    const write=await rpc("company_identity_b23_submit",{
      ...scope,p_request_key:randomUUID(),p_field:"legal_name",p_expected_old:f.legal_name,
      p_new:"DEMO denied "+f.run_id+" S.r.l.",p_source_kind:"owner_declaration",p_source_url:null,p_note:null
    },token);
    need(!write.ok&&[401,403].includes(write.status),"denied_write_"+role);
  }
  need((await list(owner)).length===0,"negative_checks_no_write");
  console.log("IDENTITY_B6C3_AUTH_PASS real GoTrue sessions, viewer/other tenant/anonymous denied read and write");
  await checkpoint("workspace_readers",()=>workspaceContract(owner));
  const browser=await checkpoint("chrome_launch",()=>chromium.launch({channel:"chrome",headless:true}));
  try{
    for(const width of [1440,390,320]){
      resetDiagnostics(width);
      const context=await checkpoint("browser_context",()=>browser.newContext({viewport:{width,height:width===1440?1000:844},locale:"it-IT",reducedMotion:"reduce",serviceWorkers:"block"}));
      try{
        await context.route("**/*",route=>{
          const u=new URL(route.request().url());
          if([base,db].includes(u.origin))return route.continue();
          if(route.request().isNavigationRequest())blockedNavigation++;
          return route.abort();
        });
        const p=await context.newPage();monitorPage(p);
        // Use the application's supported, safe internal login destination.
        // The dashboard and public company detail are not prerequisites for
        // managing a private draft; do not grant PRO or publish to test them.
        await checkpoint("login_page",async()=>{
          const response=await p.goto(base+"/login?next="+encodeURIComponent("/company/profile"),{waitUntil:"domcontentloaded",timeout:90000});
          need(response?.ok()&&routeClass(p.url())==="login","login_page_response");
          need(await p.locator('input[name="next"]').getAttribute("value")==="/company/profile","login_internal_next");
        });
        await checkpoint("login_form",async()=>{
          await p.locator('input[name="email"]').fill(users.owner.email);
          await p.locator('input[name="password"]').fill(users.owner.password);
          await p.getByRole("button",{name:"Accedi",exact:true}).click();
        });
        await checkpoint("login_redirect",async()=>{
          await p.waitForURL(u=>u.origin===base&&u.pathname==="/company/profile",{timeout:90000});
          need(actionFailure===0,"login_action_failed");
        });
        const workspace=p.getByTestId("company-workspace");
        await checkpoint("managed_workspace",async()=>{
          await workspace.waitFor({state:"visible",timeout:30000});
          need(routeClass(p.url())==="company_profile","managed_workspace_route");
        });
        // Verify actual section navigation, rather than relying solely on
        // initial hash hydration. This checks the UI even on mobile.
        await checkpoint("identity_navigation",async()=>{
          const nav=workspace.getByRole("navigation",{name:"Gestione azienda"});
          const link=nav.getByRole("link",{name:"Identità aziendale",exact:true});
          await link.click();
          await p.waitForFunction(()=>window.location.hash==="#overview"&&document.querySelector('nav[aria-label="Gestione azienda"] a[href="#overview"]')?.getAttribute("aria-current")==="page",null,{timeout:30000});
          need(await link.getAttribute("aria-current")==="page","identity_navigation_active");
        });
        const panel=p.getByTestId("company-identity-corrections");
        const proposed="DEMO Identity B6C3 "+f.run_id+" R"+width+" S.r.l.";
        await checkpoint("identity_panel",async()=>{
          await panel.waitFor({state:"visible",timeout:30000});
          need(await panel.getByText("Il servizio di correzione non è disponibile per questo profilo. Gli altri dati restano gestibili.",{exact:true}).count()===0,"identity_reader_unavailable");
          await panel.getByText("Proponi una correzione",{exact:true}).click();
          // The form's key comes from real client hydration, not injected DOM.
          await panel.locator('input[name="proposed"]').waitFor({state:"visible",timeout:30000});
        });
        await checkpoint("proposal_submit",async()=>{
          await panel.locator('input[name="proposed"]').fill(proposed);
          await panel.getByRole("button",{name:"Registra proposta",exact:true}).click();
        });
        const item=panel.locator("article").filter({hasText:proposed});
        await checkpoint("proposal_history",async()=>{
          await item.waitFor({state:"visible",timeout:30000});
          need(/Da verificare/.test(await item.innerText()),"pending_status");
        });
        await checkpoint("verification_request",async()=>{
          await item.getByRole("button",{name:"Richiedi verifica",exact:true}).click();
          await item.getByText("Richiesta di verifica registrata",{exact:true}).waitFor({state:"visible",timeout:30000});
          const metrics=await p.evaluate(()=>({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));
          need(metrics.scroll<=metrics.width+2,"horizontal_overflow");
          await panel.screenshot({path:path.join(out,"identity-request-"+width+".png"),animations:"disabled",caret:"hide"});
        });
        await checkpoint("withdrawal",async()=>{
          await item.getByText("Aggiorna dichiarazione",{exact:true}).click();
          await item.locator('select[name="decision"]').selectOption("owner_withdrawn");
          await item.locator('textarea[name="note"]').fill("Ritiro sintetico del collaudo B6C3");
          await item.getByRole("button",{name:"Registra decisione",exact:true}).click();
          await item.getByText("Ritirata",{exact:true}).waitFor({state:"visible",timeout:30000});
          need(await item.getByRole("button",{name:"Richiedi verifica",exact:true}).count()===0,"withdrawn_refresh_disabled");
        });
        await checkpoint("immutable_history",async()=>{
          await item.getByText(/Storico ·/).click();
          need(/Ritirata dal proprietario/.test(await item.innerText()),"withdrawn_history");
          await panel.screenshot({path:path.join(out,"identity-history-"+width+".png"),animations:"disabled",caret:"hide"});
          const stored=(await list(owner)).find(r=>r.proposed_value===proposed);
          need(stored?.status==="withdrawn"&&stored.applied===false&&stored.refresh?.status==="requested"&&stored.refresh.historical===true&&
               stored.events.map(e=>e.kind).join(",")==="submitted,owner_withdrawn","signed_immutable_history");
          need(errors===0&&actionFailure===0&&blockedNavigation===0,"runtime_hydration_or_navigation_error");
        });
        console.log("IDENTITY_B6C3_CHROME_PASS",width);
      }catch(error){report(error);throw new QAAssertion("reported_browser_failure");}
      finally{await context.close();}
    }
    await checkpoint("all_viewports_readback",async()=>need((await list(owner)).length===3,"three_synthetic_corrections"));
    console.log("IDENTITY_B6C3_BROWSER_PASS 1440 390 320; no external source or publish action");
  }finally{await browser.close();}
}
try{await run();}
catch(error){
  if(!(error instanceof QAAssertion&&error.code==="reported_browser_failure"))report(error);
  process.exitCode=1;
}
