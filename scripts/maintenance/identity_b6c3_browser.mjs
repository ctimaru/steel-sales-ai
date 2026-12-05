// Trusted browser driver; runs outside the candidate container with only
// generated synthetic account passwords and the staging publishable key.
import { readFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";
const db="https://lwrrrphakpbjhbzljqhn.supabase.co";
const base="http://127.0.0.1:3000";
const key=process.env.STAGING_IDENTITY_PUBLISHABLE_KEY;
function need(ok,code){if(!ok)throw new Error(code);}
need(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REF==="refs/heads/main"&&
     process.env.GITHUB_REF_PROTECTED==="true"&&process.env.GITHUB_REPOSITORY==="ctimaru/steel-sales-ai"&&
     process.env.GITHUB_EVENT_NAME==="issue_comment"&&process.env.GITHUB_ACTOR_ID==="22219219"&&
     process.env.GITHUB_RUN_ATTEMPT==="1","browser_scope");
need(/^sb_publishable_[A-Za-z0-9_-]+$/.test(key||""),"publishable_key");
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
    headers:{apikey:key,"Content-Type":"application/json",...(token?{Authorization:"Bearer "+token}:{})},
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
  const browser=await chromium.launch({channel:"chrome",headless:true});
  try{
    for(const width of [1440,390,320]){
      const context=await browser.newContext({viewport:{width,height:width===1440?1000:844},locale:"it-IT",reducedMotion:"reduce",serviceWorkers:"block"});
      try{
        await context.route("**/*",route=>{
          const u=new URL(route.request().url());
          return [base,db].includes(u.origin)?route.continue():route.abort();
        });
        const page=await context.newPage();let errors=0;
        page.on("pageerror",()=>errors++);
        page.on("console",m=>{if(m.type()==="warning"&&/hydration|validateDOMNesting|same key/i.test(m.text()))errors++;});
        await page.goto(base+"/login",{waitUntil:"domcontentloaded",timeout:90000});
        await page.locator('input[name="email"]').fill(users.owner.email);
        await page.locator('input[name="password"]').fill(users.owner.password);
        await page.getByRole("button",{name:"Accedi",exact:true}).click();
        await page.waitForURL(u=>u.pathname==="/dashboard",{timeout:90000});
        await page.goto(base+"/company/profile#overview",{waitUntil:"domcontentloaded",timeout:90000});
        const panel=page.getByTestId("company-identity-corrections");
        await panel.waitFor({state:"visible",timeout:30000});
        // Only the private managed draft is used; never publish the QA company.
        await panel.getByText("Proponi una correzione",{exact:true}).click();
        const proposed="DEMO Identity B6C3 "+f.run_id+" R"+width+" S.r.l.";
        await panel.locator('input[name="proposed"]').fill(proposed);
        await panel.getByRole("button",{name:"Registra proposta",exact:true}).click();
        const item=panel.locator("article").filter({hasText:proposed});
        await item.waitFor({state:"visible",timeout:30000});
        need(/Da verificare/.test(await item.innerText()),"pending_status");
        await item.getByRole("button",{name:"Richiedi verifica",exact:true}).click();
        await item.getByText("Richiesta di verifica registrata",{exact:true}).waitFor({state:"visible",timeout:30000});
        const metrics=await page.evaluate(()=>({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));
        need(metrics.scroll<=metrics.width+2,"horizontal_overflow");
        await panel.screenshot({path:path.join(out,"identity-request-"+width+".png"),animations:"disabled",caret:"hide"});
        await item.getByText("Aggiorna dichiarazione",{exact:true}).click();
        await item.locator('select[name="decision"]').selectOption("owner_withdrawn");
        await item.locator('textarea[name="note"]').fill("Ritiro sintetico del collaudo B6C3");
        await item.getByRole("button",{name:"Registra decisione",exact:true}).click();
        await item.getByText("Ritirata",{exact:true}).waitFor({state:"visible",timeout:30000});
        need(await item.getByRole("button",{name:"Richiedi verifica",exact:true}).count()===0,"withdrawn_refresh_disabled");
        await item.getByText(/Storico ·/).click();
        need(/Ritirata dal proprietario/.test(await item.innerText()),"withdrawn_history");
        await panel.screenshot({path:path.join(out,"identity-history-"+width+".png"),animations:"disabled",caret:"hide"});
        const stored=(await list(owner)).find(r=>r.proposed_value===proposed);
        need(stored?.status==="withdrawn"&&stored.applied===false&&stored.refresh?.status==="requested"&&stored.refresh.historical===true&&
             stored.events.map(e=>e.kind).join(",")==="submitted,owner_withdrawn","signed_immutable_history");
        need(errors===0,"runtime_or_hydration_error");
        console.log("IDENTITY_B6C3_CHROME_PASS",width);
      }finally{await context.close();}
    }
    need((await list(owner)).length===3,"three_synthetic_corrections");
    console.log("IDENTITY_B6C3_BROWSER_PASS 1440 390 320; no external source or publish action");
  }finally{await browser.close();}
}
try{await run();}
catch(error){
  // Never emit Playwright call logs, response bodies, screenshots of failure
  // pages, storage state, traces, JWTs or credentials.
  const allowed=/^[a-z0-9_]+$/;
  console.error("IDENTITY_B6C3_BROWSER_STOP",allowed.test(error?.message||"")?error.message:"browser_runtime_failure");
  process.exitCode=1;
}
