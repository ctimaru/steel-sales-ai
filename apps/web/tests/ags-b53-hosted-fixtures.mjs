/** B53 hosted QA. No production, real tenants, real emails or provider delivery. */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import { readFileSync,writeFileSync,existsSync,unlinkSync } from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
const REF="lwrrrphakpbjhbzljqhn", URL_STAGING="https://"+REF+".supabase.co";
const ORIGIN="https://steel-sales-qiqip59ob-ctimaru-5113.vercel.app",BRANCH="refs/heads/ops/agents1-c3-hosted-qa-20261202",MARK="B53_HOSTED_V1";
const EMAILS=["ags-b53-qa-buyer@smartsteelsales.test","ags-b53-qa-processor@smartsteelsales.test"],RUN=process.env.GITHUB_RUN_ID+"-"+process.env.GITHUB_RUN_ATTEMPT;
const ACTION=process.argv[2],mode=process.env.QA_MODE,approval=process.env.QA_APPROVAL;
assert.ok(["preflight","setup","readback","close","cleanup","verify"].includes(ACTION));
assert.equal(process.env.CI,"true");
assert.equal(process.env.GITHUB_REPOSITORY,"ctimaru/steel-sales-ai");
assert.equal(process.env.GITHUB_REF,BRANCH);
assert.equal(process.env.GITHUB_EVENT_NAME,"workflow_dispatch");
assert.equal(process.env.REQUESTED_PROJECT_REF,REF);
assert.match(RUN,/^\d+-\d+$/);
assert.ok(process.env.RUNNER_TEMP);
assert.ok((mode==="accept"&&approval==="AGS_B53_SYNTHETIC_ONLY")||(mode==="cleanup"&&approval==="AGS_B53_CLOSE_RESERVED_ONLY"));
assert.ok(mode!=="cleanup"||["close","cleanup","verify"].includes(ACTION));
const peoplePath=path.join(process.env.RUNNER_TEMP,"ags-b53-personas.json");
const baselinePath=path.join(process.env.RUNNER_TEMP,"ags-b53-baseline.json");
const BO="00000000-0000-4000-8000-000000053301",PO="00000000-0000-4000-8000-000000053302",CO="00000000-0000-4000-8000-000000053303",CL="00000000-0000-4000-8000-000000053304",LINK="00000000-0000-4000-8000-000000053305",SNAP="00000000-0000-4000-8000-000000053311";
const idList="'"+BO+"'::uuid,'"+PO+"'::uuid";
const qb="(SELECT id FROM auth.users WHERE email='"+EMAILS[0]+"' AND raw_app_meta_data->>'ags_b53_qa'='"+MARK+"')";
const qp="(SELECT id FROM auth.users WHERE email='"+EMAILS[1]+"' AND raw_app_meta_data->>'ags_b53_qa'='"+MARK+"')";
const p=new URL(process.env.STAGING_READY1_DB_URL||"");
assert.ok(["postgres:","postgresql:"].includes(p.protocol));
assert.ok((p.hostname==="db."+REF+".supabase.co"&&p.username==="postgres")||(p.hostname.endsWith(".pooler.supabase.com")&&p.username==="postgres."+REF));
assert.equal(p.port,"5432");assert.equal(p.pathname,"/postgres");assert.ok(p.password);
const ssl=p.searchParams.get("sslmode")||"require";
assert.ok(["require","verify-ca","verify-full"].includes(ssl));
const pgEnv={PATH:process.env.PATH,HOME:process.env.HOME,PGHOST:p.hostname,PGPORT:p.port,PGUSER:decodeURIComponent(p.username),PGPASSWORD:decodeURIComponent(p.password),PGDATABASE:"postgres",PGSSLMODE:ssl,PGCONNECT_TIMEOUT:"10",PGOPTIONS:"-c statement_timeout=60000 -c lock_timeout=5000"};
function sql(q,label){
 const out=spawnSync("psql",["-X","-A","-t","-q","-v","ON_ERROR_STOP=1"],{env:pgEnv,input:"\\set VERBOSITY verbose\n"+q+"\n",encoding:"utf8",timeout:120000,maxBuffer:1024*1024});
 if(out.error||out.status!==0)throw Error(label+" SQL failed; state="+((out.stderr||"").match(/ERROR:\s+([A-Z0-9]{5}):/)?.[1]||"unavailable"));
 return out.stdout.trim();
}
function bool(q,label){assert.equal(sql(q,label),"t",label);}
const guard=[
"DO $guard$ BEGIN",
"IF (SELECT count(*) FROM supabase_migrations.schema_migrations)<>459 OR (SELECT count(*) FROM supabase_migrations.schema_migrations WHERE version IN ('20261018210526','20261029165849','20261202124930','20261202130838'))<>4 THEN RAISE EXCEPTION 'Unexpected migration ledger'; END IF;",
"IF EXISTS(SELECT 1 FROM auth.users WHERE email IS NULL OR email !~* '\\.test$') OR (SELECT count(*) FROM auth.users WHERE email NOT IN ('"+EMAILS.join("','")+"'))<>2 OR EXISTS(SELECT 1 FROM auth.users WHERE email IN ('"+EMAILS.join("','")+"') AND raw_app_meta_data->>'ags_b53_qa' IS DISTINCT FROM '"+MARK+"') THEN RAISE EXCEPTION 'Unexpected Auth inventory'; END IF;",
"IF EXISTS(SELECT 1 FROM public.platform_user_roles WHERE status='active') THEN RAISE EXCEPTION 'Unexpected platform privileges'; END IF;",
"IF EXISTS(SELECT 1 FROM public.organizations WHERE NOT coalesce((id='"+BO+"' AND slug='ags-b53-qa-buyer' AND name='B53 QA Buyer' AND created_by="+qb+") OR (id='"+PO+"' AND slug='ags-b53-qa-processor' AND name='B53 QA Processor' AND created_by="+qp+"),false)) THEN RAISE EXCEPTION 'Nonreserved organization or provenance mismatch'; END IF;",
"IF EXISTS(SELECT 1 FROM public.organization_memberships WHERE NOT coalesce((organization_id='"+BO+"' AND user_id="+qb+") OR (organization_id='"+PO+"' AND user_id="+qp+"),false)) THEN RAISE EXCEPTION 'Nonreserved membership'; END IF;",
"IF EXISTS(SELECT 1 FROM public.network_companies WHERE (id='"+CO+"' OR website_domain='ags-b53-qa-processor.example.test') AND NOT coalesce(id='"+CO+"' AND website_domain='ags-b53-qa-processor.example.test' AND legal_name='B53 QA Processor',false)) THEN RAISE EXCEPTION 'Reserved company collision'; END IF;",
"IF EXISTS(SELECT 1 FROM public.organization_network_company_links WHERE (organization_id IN ("+idList+") OR network_company_id='"+CO+"') AND NOT coalesce(id='"+LINK+"' AND organization_id='"+PO+"' AND network_company_id='"+CO+"' AND claim_id='"+CL+"' AND linked_by="+qp+",false)) THEN RAISE EXCEPTION 'Unexpected company linkage'; END IF;",
"IF EXISTS(SELECT 1 FROM public.network_company_claims WHERE (id='"+CL+"' OR organization_id IN ("+idList+") OR network_company_id='"+CO+"') AND NOT coalesce(id='"+CL+"' AND organization_id='"+PO+"' AND network_company_id='"+CO+"' AND requested_by="+qp+",false)) THEN RAISE EXCEPTION 'Unexpected claim'; END IF;",
"IF EXISTS(SELECT 1 FROM public.organization_product_entitlement_events WHERE NOT coalesce(organization_id='"+BO+"' AND product_key='network_access' AND source_kind='pilot' AND source_reference LIKE 'ags-b53-qa:%' AND metadata->>'synthetic'='true',false)) THEN RAISE EXCEPTION 'Foreign entitlement ledger'; END IF;",
"IF EXISTS(SELECT 1 FROM industrial_service_private.pilot_admissions WHERE NOT coalesce(((organization_id='"+BO+"' AND area='purchasing') OR (organization_id='"+PO+"' AND area='commercial')) AND approval_ref LIKE 'ags-b53-qa:%',false)) THEN RAISE EXCEPTION 'Foreign service admission'; END IF;",
"END $guard$;"
].join("\n");
const accessClosed=[
"NOT EXISTS(SELECT 1 FROM industrial_service_private.pilot_admissions)",
"NOT EXISTS(SELECT 1 FROM public.organization_memberships WHERE status='active')",
"NOT EXISTS(SELECT 1 FROM public.organization_network_company_links WHERE network_company_id='"+CO+"' AND link_status='active')",
"NOT EXISTS(SELECT 1 FROM public.network_companies WHERE id='"+CO+"' AND publication_status='published')",
"NOT EXISTS(SELECT 1 FROM (SELECT DISTINCT ON (organization_id,product_key) event_type,expires_at FROM public.organization_product_entitlement_events WHERE effective_at<=now() ORDER BY organization_id,product_key,effective_at DESC,event_order DESC) latest WHERE event_type='granted' AND (expires_at IS NULL OR expires_at>now()))"
].join(" AND ");
const workClosed=[
"NOT EXISTS(SELECT 1 FROM industrial_service_private.requests)",
"NOT EXISTS(SELECT 1 FROM industrial_service_private.request_lines)",
"NOT EXISTS(SELECT 1 FROM industrial_service_private.source_links)",
"NOT EXISTS(SELECT 1 FROM industrial_service_private.recipients)",
"NOT EXISTS(SELECT 1 FROM industrial_service_private.offer_revisions)",
"NOT EXISTS(SELECT 1 FROM public.buyer_distintas WHERE id='"+SNAP+"' OR organization_id IN ("+idList+"))",
"NOT EXISTS(SELECT 1 FROM public.network_saved_companies WHERE organization_id IN ("+idList+"))"
].join(" AND ");
function preflightDB(){bool("BEGIN READ ONLY;\n"+guard+"\nSELECT ("+accessClosed+") AND ("+workClosed+");\nROLLBACK;","Staging baseline");}
function authClient(adminMode){
 const key=adminMode?process.env.STAGING_READY2B_AUTH_SECRET_KEY:process.env.STAGING_SUPABASE_PUBLISHABLE_KEY;
 assert.ok(key&&(adminMode?/^(sb_secret_|eyJ)/:/^(sb_publishable_|eyJ)/).test(key),"Dedicated staging Auth credential missing");
 return createClient(URL_STAGING,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
}
async function inventory(admin){
 const r=await admin.auth.admin.listUsers({page:1,perPage:100});
 if(r.error||!r.data?.users||r.data.users.length>=100)throw Error("Staging Auth inventory unavailable");
 const all=r.data.users;assert.equal(all.filter(u=>!EMAILS.includes(u.email)).length,2,"Unexpected non-QA identities");
 assert.ok(all.every(u=>u.email?.endsWith(".test")));
 for(const u of all.filter(u=>EMAILS.includes(u.email)))assert.equal(u.app_metadata?.ags_b53_qa,MARK,"QA provenance mismatch");
 return all;
}
function password(){return randomBytes(32).toString("base64url")+"Aa1!";}
function safeAuth(r,label){if(r.error)throw Error(label+" failed");return r.data;}
async function preflight(){
 preflightDB();await inventory(authClient(true));authClient(false);
 const bypass=process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
 assert.ok(bypass?.length>=15,"Existing protected-preview automation secret unavailable");
 const response=await fetch(ORIGIN+"/login",{redirect:"manual",headers:{"x-vercel-protection-bypass":bypass}});
 assert.equal(response.status,200,"Protected preview login unavailable");
 assert.match(await response.text(),/Accedi/,"Expected login form");
 console.log("B53 PREFLIGHT PASS: exact preview, isolated staging inventory, zero active grants and no test work.");
}
const baselineQuery="SELECT jsonb_build_object('distintas',(SELECT count(*) FROM public.buyer_distintas),'campaigns',(SELECT count(*) FROM public.buyer_rfq_campaigns),'suppliers',(SELECT count(*) FROM public.buyer_rfq_suppliers),'quotes',(SELECT count(*) FROM public.buyer_rfq_quotes),'dispatches',(SELECT count(*) FROM public.buyer_rfq_dispatches),'deliveries',(SELECT count(*) FROM public.buyer_distinta_deliveries),'source',(SELECT jsonb_agg(to_jsonb(l) ORDER BY line_position) FROM public.buyer_distinta_lines l WHERE distinta_id='"+SNAP+"'));";
async function setup(){
 preflightDB();const admin=authClient(true),all=await inventory(admin),people=[];
 for(const [i,email] of EMAILS.entries()){
  const pass=password(),existing=all.find(u=>u.email===email);
  const data=safeAuth(existing?await admin.auth.admin.updateUserById(existing.id,{password:pass,ban_duration:"none"}):await admin.auth.admin.createUser({email,password:pass,email_confirm:true,app_metadata:{ags_b53_qa:MARK}}),"Reserve synthetic Auth account");
  assert.equal(data.user?.email,email);assert.equal(data.user?.app_metadata?.ags_b53_qa,MARK);
  assert.match(data.user.id,/^[0-9a-f-]{36}$/i);
  people.push({id:i===0?"buyer":"processor",email,password:pass,userId:data.user.id});
  writeFileSync(peoplePath,JSON.stringify(people),{mode:0o600});
 }
 for(const actor of people){
  const client=authClient(false);
  const login=safeAuth(await client.auth.signInWithPassword({email:actor.email,password:actor.password}),"Staging synthetic GoTrue login");
  assert.equal(login.user?.id,actor.userId);
  safeAuth(await client.auth.signOut({scope:"global"}),"Preflight session teardown");
 }
 sql("BEGIN;\n"+guard+"\n"+readFileSync(new URL("./ags-b53-hosted-seed.sql",import.meta.url),"utf8").replaceAll("__RUN__",RUN)+"\nCOMMIT;","Seed reserved QA");
 const baseline=JSON.parse(sql("BEGIN READ ONLY;\n"+baselineQuery+"\nROLLBACK;","Capture material baseline"));
 assert.equal(baseline.source?.length,2);writeFileSync(baselinePath,JSON.stringify(baseline),{mode:0o600});
 console.log("B53 SETUP PASS: two dedicated real GoTrue accounts, two reserved companies, one-hour scoped pilot, no external email.");
}
function readback(){
 const before=JSON.parse(readFileSync(baselinePath,"utf8"));
 const after=JSON.parse(sql("BEGIN READ ONLY;\n"+baselineQuery+"\nROLLBACK;","Material/dispatch readback"));
 assert.deepEqual(after,before,"Source material or legacy RFQ counts changed");
 bool("BEGIN READ ONLY;\n"+guard+"\nSELECT (SELECT count(*) FROM industrial_service_private.requests WHERE buyer_org_id='"+BO+"' AND source_snapshot_id='"+SNAP+"' AND status='released')=1 AND (SELECT count(*) FROM industrial_service_private.requests)=1 AND (SELECT count(*) FROM industrial_service_private.recipients WHERE processor_org_id='"+PO+"' AND company_id='"+CO+"' AND revoked_at IS NOT NULL)=1 AND (SELECT count(*) FROM industrial_service_private.offer_revisions)=1 AND (SELECT count(*) FROM industrial_service_private.offer_revisions WHERE revision_no=1 AND full_total_cents=20000 AND quoted_subtotal_cents=20000)=1;\nROLLBACK;","Immutable offer and UI revoke readback");
 console.log("B53 READBACK PASS: exactly one released request, one revoked recipient, one immutable EUR 200 revision, source and dispatch counts unchanged.");
}
function close(){
 sql("BEGIN;\n"+guard+"\nDELETE FROM industrial_service_private.pilot_admissions WHERE organization_id IN ("+idList+") AND approval_ref LIKE 'ags-b53-qa:%';\n"+
 "UPDATE public.organization_memberships SET status='suspended' WHERE (organization_id='"+BO+"' AND user_id="+qb+") OR (organization_id='"+PO+"' AND user_id="+qp+");\n"+
 "INSERT INTO public.organization_product_entitlement_events(organization_id,product_key,event_type,source_kind,source_reference,idempotency_key,actor_authority_type,metadata) SELECT organization_id,product_key,'revoked','pilot','ags-b53-qa:"+RUN+"','ags-b53-qa:"+RUN+":revoke','system','{\"synthetic\":true}'::jsonb FROM (SELECT DISTINCT ON (organization_id,product_key) organization_id,product_key,event_type FROM public.organization_product_entitlement_events WHERE organization_id='"+BO+"' AND product_key='network_access' AND effective_at<=now() ORDER BY organization_id,product_key,effective_at DESC,event_order DESC) latest WHERE event_type='granted' ON CONFLICT(idempotency_key) DO NOTHING;\n"+
 "UPDATE public.organization_network_company_links SET link_status='revoked' WHERE id='"+LINK+"' AND organization_id='"+PO+"' AND network_company_id='"+CO+"';\n"+
 "UPDATE public.network_companies SET publication_status='suspended' WHERE id='"+CO+"' AND website_domain='ags-b53-qa-processor.example.test' AND publication_status='published';\nCOMMIT;","Close staging access");
 bool("BEGIN READ ONLY;\n"+guard+"\nSELECT "+accessClosed+";\nROLLBACK;","Verify closed access");
 console.log("B53 ACCESS CLOSED: no admissions, active memberships, active Network grant, public QA company or active link.");
}
async function cleanup(){
 const admin=authClient(true),all=await inventory(admin),saved=existsSync(peoplePath)?JSON.parse(readFileSync(peoplePath,"utf8")):[];
 let denied=0;const failures=[];
 for(const u of all.filter(u=>EMAILS.includes(u.email))){
  const actor=saved.find(x=>x.email===u.email&&x.userId===u.id);
  try{
   // SQL access is already closed. In recovery mode rotate the reserved
   // account to a fresh in-memory password to revoke all its GoTrue sessions.
   const client=authClient(false);
   let login=actor?await client.auth.signInWithPassword({email:actor.email,password:actor.password}):null;
   if(!login||login.error){
    const pass=password();
    safeAuth(await admin.auth.admin.updateUserById(u.id,{password:pass,ban_duration:"none"}),"Recover reserved QA session");
    login=await client.auth.signInWithPassword({email:u.email,password:pass});
   }
   const data=safeAuth(login,"Synthetic closure login");
   assert.equal(data.user?.id,u.id);
   try{
    const buyer=u.email===EMAILS[0];
    const rpc=await client.rpc(buyer?"ags_service_buyer_index":"ags_service_processor_index",buyer?{p_org:BO,p_snapshot:SNAP}:{p_org:PO});
    if(rpc.error?.code==="42501")denied++;
   }finally{safeAuth(await client.auth.signOut({scope:"global"}),"Revoke synthetic sessions");}
  }catch{failures.push("session");}
  try{safeAuth(await admin.auth.admin.updateUserById(u.id,{password:password(),ban_duration:"8760h"}),"Disable reserved QA account");}catch{failures.push("ban");}
 }
 sql("BEGIN;\n"+guard+"\n"+readFileSync(new URL("./ags-b53-hosted-clean.sql",import.meta.url),"utf8")+"\nCOMMIT;","Clean reserved service fixtures");
 console.log("B53 CLEANUP: post-close real-JWT deny checks "+denied+"/2.");
 assert.equal(failures.length,0,"Synthetic account closure failed");
 if(mode==="accept"&&saved.length===2)assert.equal(denied,2,"Real JWT denial must be verified before closing acceptance");
}
async function verify(){
 bool("BEGIN READ ONLY;\n"+guard+"\nSELECT ("+accessClosed+") AND ("+workClosed+") AND NOT EXISTS(SELECT 1 FROM auth.users WHERE email IN ('"+EMAILS.join("','")+"') AND (banned_until IS NULL OR banned_until<=now())) AND NOT EXISTS(SELECT 1 FROM auth.sessions WHERE user_id IN ("+qb+","+qp+"));\nROLLBACK;","Final cleanup");
 if(existsSync(peoplePath))unlinkSync(peoplePath);if(existsSync(baselinePath))unlinkSync(baselinePath);
 console.log("B53 CLEAN PASS: no active grants, admissions, QA sessions or work records. Only dormant reusable QA identities/organizations and immutable audit evidence retained.");
}
try{
 if(ACTION==="preflight")await preflight();
 if(ACTION==="setup")await setup();
 if(ACTION==="readback")readback();
 if(ACTION==="close")close();
 if(ACTION==="cleanup")await cleanup();
 if(ACTION==="verify")await verify();
}catch(e){
 console.error("B53 "+ACTION+" BLOCKED: "+(e instanceof Error&&/^[-A-Za-z0-9 ,:;./()+]+$/.test(e.message)&&e.message.length<180?e.message:"guard or operation failed"));
 process.exitCode=1;
}
