/** B2C1.B.2.B.1 — disposable GoTrue + actual browser, never hosted/production.
 * Local admin is used solely to create two synthetic fixtures. Browser and API
 * assertions use ordinary user sessions. No real account or remote DB writes.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { spawn, execFileSync } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { createClient } from "@supabase/supabase-js";
import { chromium } from "playwright";

const API="http://127.0.0.1:54321", SITE="http://127.0.0.1:3100";
const EMAIL_A="b2c1-qa-a@smartsteelsales.test", EMAIL_B="b2c1-qa-b@smartsteelsales.test";
assert.equal(process.env.CI,"true");
assert.equal(process.env.GITHUB_EVENT_NAME,"pull_request");
assert.ok(process.env.RUNNER_TEMP);
assert.equal(process.env.VERCEL_ENV,undefined,"Hosted runtime prohibited");
assert.equal(process.env.B2C1_LOCAL_QA,"1");
const status=JSON.parse(readFileSync(process.env.RUNNER_TEMP+"/b2c1-local-status.json","utf8"));
assert.equal(status.API_URL,API,"Not the local disposable Auth endpoint");
const pub=status.PUBLISHABLE_KEY||status.ANON_KEY, localAdmin=status.SECRET_KEY||status.SERVICE_ROLE_KEY;
assert.ok(typeof pub==="string"&&pub.length>20&&typeof localAdmin==="string"&&localAdmin.length>20);
const clientOptions={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const admin=createClient(API,localAdmin,clientOptions);
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
function sql(statement){
  return execFileSync("psql",["-X","--no-psqlrc","-h","127.0.0.1","-p","54322","-U","postgres","-d","postgres","-v","ON_ERROR_STOP=1","-qAt","-c",statement],{
    env:{PATH:process.env.PATH,HOME:process.env.HOME,PGPASSWORD:"postgres"},encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:30000
  }).trim();
}
function equal(value,expected,label){assert.equal(value,expected,label);}
function pass(label){console.log("B2C1_LOCAL_PASS "+label);}
async function create(email){
  const password=randomBytes(32).toString("base64url")+"Aa1!";
  const result=await admin.auth.admin.createUser({email,password,email_confirm:true});
  assert.ok(!result.error&&uuid.test(result.data.user?.id??"")&&result.data.user.email===email,"Local synthetic fixture creation failed");
  return {email,password,id:result.data.user.id};
}
async function ordinary(person){
  const client=createClient(API,pub,clientOptions);
  const x=await client.auth.signInWithPassword({email:person.email,password:person.password});
  assert.ok(!x.error&&x.data.user?.id===person.id,"Ordinary Auth login failed");
  return client;
}
async function legal(client){
  const x=await client.rpc("lr5_record_legal_acceptance",{p_privacy_acknowledged:true,p_terms_accepted:true,p_source:"first_login"});
  assert.ok(!x.error,"Ordinary user legal acceptance failed");
  const y=await client.rpc("lr5_current_legal_acceptance_state");
  assert.ok(!y.error&&y.data?.accepted===true,"Legal state not accepted");
}
async function text(page,label){await page.getByText(label,{exact:true}).first().waitFor({state:"visible",timeout:30000});}
async function login(page,person){
  await page.goto(SITE+"/progetti");
  await page.locator('input[name="email"]').fill(person.email);
  await page.locator('input[name="password"]').fill(person.password);
  await page.getByRole("button",{name:"Accedi come privato",exact:true}).click();
  await text(page,"Completa le accettazioni dell’account");
}
function admit(p){assert.ok(uuid.test(p.id));sql("insert into public.b2c1_preview_admissions(user_id) values ('"+p.id+"')");}
let server,browser,ordinaryA,ordinaryB;
try{
  equal(sql("select count(*) from auth.users where lower(email) in ('"+EMAIL_A+"','"+EMAIL_B+"')"),"0","Reserved fixtures already present");
  equal(sql("select count(*) from public.b2c1_personal_projects"),"0","Expected clean local personal projects");
  const A=await create(EMAIL_A), B=await create(EMAIL_B);
  const env={PATH:process.env.PATH,HOME:process.env.HOME,CI:"true",NODE_ENV:"development",NEXT_TELEMETRY_DISABLED:"1",
    NEXT_PUBLIC_SUPABASE_URL:API,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:pub,NEXT_PUBLIC_SITE_URL:SITE,
    B2C1_PREVIEW_ENABLED:"1",B2C1_PREVIEW_ORIGIN:SITE,B2C1_PREVIEW_ALLOWLIST:EMAIL_A+","+EMAIL_B,
    RESEND_API_KEY:"",AI_GATEWAY_API_KEY:"",SUPER_AI1_GENERATIVE_PILOT:"0",SUPER_AI1_INDUSTRIAL_CHAT_ENABLED:"0",
    SUPER_AI1_PRIVATE_PDF_ENABLED:"0",NEXT_PUBLIC_SUPER_AI1_PRIVATE_PDF_ENABLED:"0",NETUX6C_AI_ENABLED:"0",
    RFQAI3_ENABLED:"0",COMM_AI_NATIVE1C_ENABLED:"0"};
  server=spawn(process.execPath,["node_modules/next/dist/bin/next","dev","--hostname","127.0.0.1","--port","3100"],{
    env,stdio:"ignore",detached:true
  });
  let ready=false;
  for(let i=0;i<60;i++){
    if(server.exitCode!==null)break;
    try{const res=await fetch(SITE+"/progetti",{redirect:"manual",signal:AbortSignal.timeout(10000)});if(res.status===200&&(await res.text()).includes("Anteprima riservata")){ready=true;break;}}catch{}
    await sleep(2000);
  }
  assert.ok(ready,"Local B2C1 application did not become ready");
  browser=await chromium.launch({headless:true});
  const ca=await browser.newContext({viewport:{width:390,height:844}}),cb=await browser.newContext({viewport:{width:390,height:844}});
  // Never send a browser request off the two loopback origins.
  for(const ctx of [ca,cb]) await ctx.route("**/*",route=>{
    const url=new URL(route.request().url());
    return [API,SITE].includes(url.origin)?route.continue():route.abort();
  });
  const pa=await ca.newPage(),pb=await cb.newPage();
  await login(pa,A);pass("A_REAL_PASSWORD_SESSION_LEGAL_GATE");
  ordinaryA=await ordinary(A);await legal(ordinaryA);
  await pa.reload();await text(pa,"Account verificato. L’accesso alla prova deve ancora essere abilitato.");
  pass("NO_SELF_ADMISSION_BEFORE_OPERATOR");
  const denied=await ordinaryA.from("b2c1_preview_admissions").insert({user_id:A.id});
  assert.ok(denied.error,"Self admission must fail");
  admit(A);await pa.reload();await text(pa,"I miei progetti");
  equal(sql("select count(*) from public.organization_memberships where user_id='"+A.id+"'"),"0","A has no company");
  await pa.locator('input[name="title"]').fill("B2C1 QA steel project A");
  await pa.getByRole("button",{name:"Crea progetto",exact:true}).click();
  await text(pa,"Progetto creato.");
  const link=pa.getByRole("link",{name:/^B2C1 QA steel project A/});
  await link.waitFor({state:"visible"});const href=await link.getAttribute("href");
  const pid=new URL(href,SITE).searchParams.get("project");assert.ok(uuid.test(pid??""));
  await link.click();
  const region=pa.getByRole("region",{name:"Distinta del progetto"});
  await region.waitFor({state:"visible"});
  await region.locator('input[name="side_a_mm"]').fill("40");
  await region.locator('input[name="thickness_mm"]').fill("2");
  await region.locator('input[name="length_m"]').fill("1.5");
  await region.locator('input[name="pieces"]').fill("4");
  await region.getByRole("button",{name:"Aggiungi alla distinta",exact:true}).click();
  await text(pa,"Materiale aggiunto.");
  await region.getByText("6 m",{exact:true}).waitFor({state:"visible"});
  const weight=new Intl.NumberFormat("it",{maximumFractionDigits:3}).format(Math.PI*(40*2-4)*0.00785*6)+" kg";
  await region.getByText(weight,{exact:true}).waitFor({state:"visible"});
  equal(sql("select count(*) from public.b2c1_personal_materials where project_id='"+pid+"' and owner_user_id='"+A.id+"' and shape='round' and pieces=4 and length_m=1.5"),"1","Canonical persisted material");
  pass("PERSONAL_PROJECT_AND_CANONICAL_WEIGHT");
  await login(pb,B);ordinaryB=await ordinary(B);await legal(ordinaryB);
  await pb.reload();await text(pb,"Account verificato. L’accesso alla prova deve ancora essere abilitato.");
  admit(B);await pb.reload();await text(pb,"I miei progetti");
  await pb.goto(SITE+"/progetti?project="+pid);
  await text(pb,"Progetto non disponibile o non autorizzato.");
  equal(await pb.getByText("B2C1 QA steel project A",{exact:false}).count(),0,"B must not see A project");
  const cross=await ordinaryB.from("b2c1_personal_materials").select("id").eq("project_id",pid);
  assert.ok(!cross.error&&cross.data.length===0,"B API must not see A materials");
  const org="00000000-0000-0000-0000-00000000bc10";
  sql("insert into public.organizations(id,name,slug,created_by,onboarding_status) values ('"+org+"','B2C1 Local QA Company','b2c1-local-qa-company','"+B.id+"','completed');"+
      "insert into public.organization_memberships(organization_id,user_id,role,business_role,status,is_default) values ('"+org+"','"+B.id+"','admin','sales_director','active',true),('"+org+"','"+A.id+"','member','salesperson','active',true)");
  await pb.reload();await text(pb,"Progetto non disponibile o non autorizzato.");
  pass("CROSS_USER_AND_SAME_COMPANY_ISOLATION");
  await pa.goto(SITE+"/en/projects?project="+pid);
  await text(pa,"Project bill of materials");
  for(const width of [320,390,768,1440]){
    await pa.setViewportSize({width,height:900});
    equal(await pa.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true,"Horizontal overflow at "+width);
  }
  pass("EN_AND_FOUR_RESPONSIVE_WIDTHS");
  await pa.getByRole("button",{name:/^Remove /}).click();
  await text(pa,"No materials added.");
  equal(sql("select count(*) from public.b2c1_personal_materials where project_id='"+pid+"'"),"0","Material removal not persisted");
  sql("delete from public.b2c1_preview_admissions where user_id='"+A.id+"'");
  await pa.reload();await text(pa,"Account verified. Test access still needs to be enabled.");
  equal(await pa.getByText("B2C1 QA steel project A",{exact:false}).count(),0,"Revoked A must not see own project");
  const revoked=await ordinaryA.from("b2c1_personal_projects").select("id");
  assert.ok(!revoked.error&&revoked.data.length===0,"Revoked user API still sees projects");
  pass("MATERIAL_REMOVE_AND_REVOCATION");
  console.log("B2C1_LOCAL_ACCEPTANCE_COMPLETE: real local Auth + Chromium; hosted=false; production=false; paid_ai=false");
}finally{
  if(browser)await browser.close();
  if(ordinaryA)await ordinaryA.auth.signOut({scope:"local"});
  if(ordinaryB)await ordinaryB.auth.signOut({scope:"local"});
  if(server?.pid)try{process.kill(-server.pid,"SIGTERM");}catch{}
  // The workflow destroys the entire disposable Supabase Docker stack.
}
