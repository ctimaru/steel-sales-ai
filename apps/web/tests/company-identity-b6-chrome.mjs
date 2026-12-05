/** B6 — actual signed owner browser path, disposable localhost only.
 * Reuses the verified managed company fixture from COMPANY-UX2.A.
 * No external sources, AI, publication, real claims or hosted mutation.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync,readFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { createClient } from "@supabase/supabase-js";
const base=process.env.DEMOTEST23_WEB_URL;
const db=process.env.NEXT_PUBLIC_SUPABASE_URL;
assert.equal(base,"http://127.0.0.1:3000");
assert.equal(db,"http://127.0.0.1:54321");
assert.equal(process.env.NETWORK_VISUAL_FIXTURE,"true");
assert.equal(process.env.FLOW1_LOCAL_PROVIDER,"true");
assert.ok(process.env.RUNNER_TEMP);
const people=JSON.parse(readFileSync(path.join(process.env.RUNNER_TEMP,"demotest23-personas.json"),"utf8"));
const owner=people.find(p=>p.id==="buyer"),viewer=people.find(p=>p.id==="buyerViewer");
assert.ok(owner&&viewer);
const company="00000000-0000-4000-8000-000000026160";
const scope={p_org:owner.org,p_company:company};
const out=path.join(process.env.RUNNER_TEMP,"netro14d-synthetic-visual");
mkdirSync(out,{recursive:true});
function sql(input){
  return execFileSync("psql",["-X","-qAt","-h","127.0.0.1","-p","54322","-U","postgres","-d","postgres","-v","ON_ERROR_STOP=1","-f","-"],{
    input,env:{...process.env,PGPASSWORD:"postgres"},encoding:"utf8",stdio:["pipe","pipe","pipe"]
  }).trim();
}
async function signed(person){
  const c=createClient(db,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
  const r=await c.auth.signInWithPassword({email:person.email,password:person.password});
  assert.ifError(r.error);return c;
}
const admin=await signed(owner),observer=await signed(viewer);
const managed=await admin.rpc("m8_my_network_company");
assert.ifError(managed.error);
assert.equal(managed.data.network_company_id,company);
const previousVat=sql("SELECT coalesce(vat_id,'') FROM public.network_companies WHERE id='"+company+"';");
assert.equal(previousVat,"","B6 expects disposable original fixture with no VAT");
assert.equal(sql("SELECT legal_name FROM public.network_companies WHERE id='"+company+"';"),"DEMO Company Workspace S.r.l.");
sql("UPDATE public.network_companies SET vat_id='12345678903' WHERE id='"+company+"';");
const before=sql("SELECT md5(to_jsonb(n)::text) FROM public.network_companies n WHERE id='"+company+"';");
const baseline=await admin.rpc("company_identity_b5b_list",scope);
assert.ifError(baseline.error);assert.equal(baseline.data.contract,"company-identity-b5b-owner-v1");
assert.deepEqual(baseline.data.corrections,[]);
const denied=await observer.rpc("company_identity_b5b_list",scope);
assert.equal(denied.error?.code,"42501");
await observer.auth.signOut();
const browser=await chromium.launch({channel:"chrome",headless:true});
try{
  for(const width of [1440,390,320]){
    const context=await browser.newContext({viewport:{width,height:width===1440?1000:844},locale:"it-IT",reducedMotion:"reduce",serviceWorkers:"block"});
    try{
      await context.route("**/*",route=>["127.0.0.1","localhost"].includes(new URL(route.request().url()).hostname)?route.continue():route.abort());
      const page=await context.newPage(),errors=[];
      page.on("pageerror",error=>errors.push(error.message));
      page.on("console",m=>{if(m.type()==="warning"&&/hydration|validateDOMNesting|same key/i.test(m.text()))errors.push(m.text());});
      await page.goto(base+"/login",{waitUntil:"domcontentloaded",timeout:90000});
      await page.locator('input[name="email"]').fill(owner.email);
      await page.locator('input[name="password"]').fill(owner.password);
      await page.getByRole("button",{name:"Accedi",exact:true}).click();
      await page.waitForURL(u=>u.pathname==="/dashboard",{timeout:90000});
      await page.goto(base+"/network/"+company,{waitUntil:"domcontentloaded",timeout:90000});
      const journey=page.getByTestId("network-owner-claim-journey");
      await journey.waitFor({state:"visible",timeout:30000});
      assert.equal(await journey.getAttribute("data-identity-journey"),"manage");
      await journey.getByRole("link",{name:"Gestisci profilo",exact:true}).click();
      await page.waitForURL(u=>["/network/manage","/company/profile"].includes(u.pathname),{timeout:30000});
      await page.goto(base+"/company/profile#overview",{waitUntil:"domcontentloaded",timeout:90000});
      const panel=page.getByTestId("company-identity-corrections");
      await panel.waitFor({state:"visible",timeout:30000});
      await panel.getByText("Proponi una correzione",{exact:true}).click();
      const proposed="DEMO Identity B6 "+width+" S.r.l.";
      await panel.locator('input[name="proposed"]').fill(proposed);
      await panel.getByRole("button",{name:"Registra proposta",exact:true}).click();
      const item=panel.locator("article").filter({hasText:proposed});
      await item.waitFor({state:"visible",timeout:30000});
      assert.match(await item.innerText(),/Da verificare/);
      await item.getByRole("button",{name:"Richiedi verifica",exact:true}).click();
      await item.getByText("Richiesta di verifica registrata",{exact:true}).waitFor({state:"visible",timeout:30000});
      const metrics=await page.evaluate(()=>({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));
      assert.ok(metrics.scroll<=metrics.width+2,"B6 horizontal overflow at "+width);
      await page.screenshot({path:path.join(out,"company-identity-b6-request-"+width+".png"),fullPage:true,animations:"disabled",caret:"initial"});
      await item.getByText("Aggiorna dichiarazione",{exact:true}).click();
      await item.locator('select[name="decision"]').selectOption("owner_withdrawn");
      await item.locator('textarea[name="note"]').fill("Ritiro sintetico per il collaudo B6");
      await item.getByRole("button",{name:"Registra decisione",exact:true}).click();
      await item.getByText("Ritirata",{exact:true}).waitFor({state:"visible",timeout:30000});
      assert.equal(await item.getByRole("button",{name:"Richiedi verifica",exact:true}).count(),0);
      await item.getByText(/Storico ·/).click();
      assert.match(await item.innerText(),/Ritirata dal proprietario/);
      await page.screenshot({path:path.join(out,"company-identity-b6-history-"+width+".png"),fullPage:true,animations:"disabled",caret:"initial"});
      const result=await admin.rpc("company_identity_b5b_list",scope);
      assert.ifError(result.error);
      const stored=result.data.corrections.find(r=>r.proposed_value===proposed);
      assert.ok(stored);assert.equal(stored.status,"withdrawn");assert.equal(stored.applied,false);
      assert.equal(stored.refresh.status,"requested");assert.equal(stored.refresh.historical,true);
      assert.deepEqual(stored.events.map(e=>e.kind),["submitted","owner_withdrawn"]);
      assert.deepEqual(errors,[],"B6 runtime or hydration errors");
      console.log("COMPANY_IDENTITY_B6_CHROME_PASS",width);
    }finally{await context.close();}
  }
  assert.equal(sql("SELECT md5(to_jsonb(n)::text) FROM public.network_companies n WHERE id='"+company+"';"),before,"Owner flow must not change canonical row");
  assert.equal(sql("SELECT count(*) FROM private.company_identity_b5b_refresh_dispatches d JOIN private.company_identity_b5b_refresh_requests r ON r.id=d.request_id JOIN private.company_identity_owner_corrections c ON c.id=r.correction_id WHERE c.network_company_id='"+company+"';"),"0");
  console.log("COMPANY_IDENTITY_B6_OWNER_JOURNEY_PASS",1440,390,320,"zero dispatch and canonical write");
}finally{
  await browser.close();await admin.auth.signOut();
  sql("UPDATE public.network_companies SET vat_id=NULL WHERE id='"+company+"';");
}
