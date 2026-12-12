/** SUPER-AI1.B.2.A.6.3.A — isolated synthetic identities.
 * Reuses the existing hosted SR2B GoTrue pattern, but preserves a nonempty
 * staging directory. The trusted launcher binds TLS and owner dispatch.
 * No terms acceptance, PRO grants, industrial data, AI or commercial writes.
 */
import {randomBytes,randomUUID} from "node:crypto";
import {spawnSync} from "node:child_process";
import {createClient} from "@supabase/supabase-js";

const REF="lwrrrphakpbjhbzljqhn";
const MARKER="SUPER_AI1_B2A6_HOSTED_V1";
const PREFIX="super-ai1-b2a6-";
const CONTRACT="super-ai1-hosted-identities-v1";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const target=process.env.QA_TARGET;
const mode=process.env.QA_MODE;
const runId=process.env.QA_RUN_ID??"";
const local=target==="local";
const origin=local?"http://127.0.0.1:54321":"https://"+REF+".supabase.co";
const key=process.env.QA_AUTH_ADMIN_KEY??"";
const pub=process.env.QA_PUBLISHABLE_KEY??"";
const receipt={contract:CONTRACT,status:"blocked",target,mode,baseline_users:0,
  created_users:0,organizations:0,session_checks:0,denial_checks:0,cleanup_verified:false};
let phase="credentials";
const check=(condition)=>{if(!condition)throw new Error("Identity acceptance guard failed");};
function payload(value){
  const parts=value.split(".");
  check(parts.length===3&&parts.every(Boolean));
  return JSON.parse(Buffer.from(parts[1],"base64url").toString("utf8"));
}
function config(){
  check(process.env.CI==="true"&&/^[1-9][0-9]{0,17}$/.test(runId));
  check((local&&mode==="local-test"&&process.env.PGHOST==="127.0.0.1"&&process.env.PGPORT==="54322")
    ||(target==="staging"&&["preflight","accept","preview"].includes(mode)&&process.env.PGPORT==="5432"
    &&process.env.PGSSLMODE==="verify-full"&&Boolean(process.env.PGSSLROOTCERT)
    &&((process.env.PGHOST==="db."+REF+".supabase.co"&&process.env.PGUSER==="postgres")
      ||(/^[a-z0-9-]+[.]pooler[.]supabase[.]com$/.test(process.env.PGHOST??"")&&process.env.PGUSER==="postgres."+REF))));
  check(process.env.PGDATABASE==="postgres"&&key.length>=20&&pub.length>=20&&key!==pub);
  if(!/^sb_secret_[A-Za-z0-9_-]+$/.test(key)){
    const c=payload(key);check(c.role==="service_role"&&(local||c.ref===REF));
  }
  if(!/^sb_publishable_[A-Za-z0-9_-]+$/.test(pub)){
    const c=payload(pub);check(c.role==="anon"&&(local||c.ref===REF));
  }
}
function fixedFetch(input,init){
  const url=new URL(typeof input==="string"?input:input instanceof URL?input.href:input.url);
  check(url.origin===origin);
  return fetch(input,{...init,redirect:"error",signal:AbortSignal.timeout(15000)});
}
function client(apiKey){
  return createClient(origin,apiKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
    global:{fetch:fixedFetch}});
}
let admin;
const val=s=>{check(typeof s==="string"&&/^[a-zA-Z0-9_@. -]{1,160}$/.test(s));return "'"+s+"'";};
const id=s=>{check(typeof s==="string"&&UUID.test(s));return val(s)+"::uuid";};
function query(sql){
  // Never let psql inherit the Auth or GitHub credential.
  const allowed=["PATH","HOME","LANG","LC_ALL","PGHOST","PGPORT","PGUSER","PGPASSWORD","PGDATABASE",
    "PGSSLMODE","PGSSLROOTCERT","PGCONNECT_TIMEOUT","PGOPTIONS","PGAPPNAME"];
  const env=Object.fromEntries(allowed.filter(k=>process.env[k]!==undefined).map(k=>[k,process.env[k]]));
  const result=spawnSync("psql",["-X","-qAt","-w","-v","ON_ERROR_STOP=1"],{
    env,input:sql,encoding:"utf8",timeout:35000,maxBuffer:256000});
  check(!result.error&&result.status===0);
  return result.stdout.trim();
}
const read=sql=>JSON.parse(query("BEGIN READ ONLY;\n"+sql+"\nROLLBACK;\n"));
const authReserved="(lower(coalesce(email,'')) LIKE '"+PREFIX+"%@smartsteelsales.test' OR raw_app_meta_data->>'sss_qa_suite'='"+MARKER+"')";
const orgReserved="slug LIKE '"+PREFIX+"%'";
function snapshot(){
  return read("SELECT jsonb_build_object("+
    "'target_ok',current_database()='postgres' AND session_user='postgres' AND NOT pg_is_in_recovery(),"+
    "'ids',(SELECT coalesce(jsonb_agg(id::text ORDER BY id::text),'[]'::jsonb) FROM auth.users),"+
    "'auth_digest',(SELECT md5(coalesce(jsonb_agg(jsonb_build_array(id,email,role,raw_app_meta_data) ORDER BY id)::text,'[]')) FROM auth.users),"+
    "'org_digest',(SELECT md5(coalesce(jsonb_agg(jsonb_build_array(id,slug,name,created_by,onboarding_status) ORDER BY id)::text,'[]')) FROM public.organizations),"+
    "'membership_digest',(SELECT md5(coalesce(jsonb_agg(jsonb_build_array(organization_id,user_id,role,status,is_default,business_role) ORDER BY organization_id,user_id)::text,'[]')) FROM public.organization_memberships),"+
    "'reserved_auth',(SELECT count(*) FROM auth.users WHERE "+authReserved+"),"+
    "'reserved_orgs',(SELECT count(*) FROM public.organizations WHERE "+orgReserved+"));");
}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
async function listUsers(){
  const out=[];
  for(let page=1;page<=3;page++){
    const {data,error}=await admin.auth.admin.listUsers({page,perPage:100});
    check(!error&&Array.isArray(data?.users));
    out.push(...data.users);
    check(out.length<=200&&out.every(u=>UUID.test(u.id))&&new Set(out.map(u=>u.id)).size===out.length);
    if(data.users.length<100)return out;
  }
  throw new Error("Bounded directory scan exceeded");
}
function reserved(u){
  return (u.email??"").toLowerCase().startsWith(PREFIX)
    &&(u.email??"").toLowerCase().endsWith("@smartsteelsales.test")
    ||u.app_metadata?.sss_qa_suite===MARKER;
}
async function preflight(){
  const before=snapshot(),users=await listUsers();
  check(before.target_ok===true&&before.ids.length<=200&&same(before.ids,users.map(u=>u.id).sort())
    &&before.reserved_auth===0&&before.reserved_orgs===0&&!users.some(reserved));
  // A publishable key must really reach the fixed project; without a
  // session the canonical protected reader must deny access.
  const anon=client(pub);
  const a=await anon.rpc("netpro1b_access_state",{p_organization_id:"00000000-0000-4000-8000-000000000001"});
  check(a.error?.code==="42501");
  return before;
}
function makePlan(){
  const groups=["italy","europe","free"].map(label=>({label,org:randomUUID(),
    slug:PREFIX+runId+"-"+label,name:"SUPER-AI1 QA "+label}));
  const actors=[["italy",0,"admin"],["europe",1,"admin"],["free",2,"admin"],["viewer",0,"viewer"]]
    .map(([label,g,role])=>({label,role,group:groups[g],email:PREFIX+runId+"-"+label+"@smartsteelsales.test",
      password:randomBytes(32).toString("base64url")+"Aa1!",userId:null}));
  return {groups,actors};
}
function owns(u,a){
  return u.email?.toLowerCase()===a.email&&u.role==="authenticated"
    &&u.app_metadata?.sss_qa_suite===MARKER&&u.app_metadata?.sss_qa_run===runId
    &&u.app_metadata?.sss_qa_role===a.label&&(!a.userId||a.userId===u.id);
}
async function createActor(a){
  const {data,error}=await admin.auth.admin.createUser({email:a.email,password:a.password,email_confirm:true,
    app_metadata:{sss_qa_suite:MARKER,sss_qa_run:runId,sss_qa_role:a.label}});
  check(!error&&data?.user&&UUID.test(data.user.id)&&owns(data.user,a));
  a.userId=data.user.id;
}
function orgTuples(plan){
  return plan.groups.map(g=>{
    const a=plan.actors.find(x=>x.group===g&&x.role==="admin");
    return {g,a};
  });
}
function seed(plan){
  check(plan.actors.every(a=>UUID.test(a.userId))&&new Set(plan.actors.map(a=>a.userId)).size===4);
  const authChecks=plan.actors.map(a=>"(id="+id(a.userId)+" AND lower(email)="+val(a.email)+
    " AND role='authenticated' AND raw_app_meta_data->>'sss_qa_suite'="+val(MARKER)+
    " AND raw_app_meta_data->>'sss_qa_run'="+val(runId)+" AND raw_app_meta_data->>'sss_qa_role'="+val(a.label)+")").join(" OR ");
  const groupIds=plan.groups.map(g=>id(g.org)).join(",");
  const groups=orgTuples(plan).map(({g,a})=>"("+[id(g.org),val(g.name),val(g.slug),id(a.userId),
    "'steel'","'IT'","'completed'","now()","now()"].join(",")+")").join(",");
  const memberships=plan.actors.map(a=>"("+[id(a.group.org),id(a.userId),val(a.role),
    a.role==="viewer"?"NULL":"'sales_director'","'active'","true"].join(",")+")").join(",");
  query("BEGIN;\nDO $guard$ BEGIN "+
    "IF (SELECT count(*) FROM auth.users WHERE "+authChecks+")<>4 OR "+
    "(SELECT count(*) FROM auth.users WHERE "+authReserved+")<>4 OR "+
    "EXISTS(SELECT 1 FROM public.organizations WHERE "+orgReserved+" OR id IN ("+groupIds+")) OR "+
    "EXISTS(SELECT 1 FROM public.organization_memberships WHERE user_id IN ("+plan.actors.map(a=>id(a.userId)).join(",")+")) "+
    "THEN RAISE EXCEPTION 'Synthetic fixture collision'; END IF; END $guard$;\n"+
    "INSERT INTO public.organizations(id,name,slug,created_by,industry,country_code,onboarding_status,guided_setup_completed_at,onboarding_completed_at) VALUES "+groups+";\n"+
    "INSERT INTO public.organization_memberships(organization_id,user_id,role,business_role,status,is_default) VALUES "+memberships+";\nCOMMIT;\n");
}
async function verifyActor(a,plan,sessions){
  const user=client(pub);
  const sign=await user.auth.signInWithPassword({email:a.email,password:a.password});
  check(!sign.error&&sign.data?.session?.access_token&&sign.data?.user?.id===a.userId);
  sessions.push(user);
  const current=await user.auth.getUser();
  check(!current.error&&current.data?.user?.id===a.userId&&current.data.user.role==="authenticated");
  const membership=await user.from("organization_memberships").select("organization_id,user_id,role,status,is_default")
    .eq("user_id",a.userId).eq("status","active");
  check(!membership.error&&membership.data?.length===1&&membership.data[0].organization_id===a.group.org
    &&membership.data[0].user_id===a.userId&&membership.data[0].role===a.role&&membership.data[0].is_default===true);
  const own=await user.from("organizations").select("id,slug,onboarding_status").eq("id",a.group.org);
  check(!own.error&&own.data?.length===1&&own.data[0].slug===a.group.slug&&own.data[0].onboarding_status==="completed");
  const life=await user.rpc("lr5_account_lifecycle_state");
  const legal=await user.rpc("lr5_current_legal_acceptance_state");
  check(!life.error&&life.data?.authenticated===true&&life.data?.access_suspended===false
    &&!legal.error&&legal.data?.authenticated===true&&legal.data?.accepted===false);
  // No synthetic acceptance or paid entitlement is installed by this block.
  const access=await user.rpc("netpro1b_access_state",{p_organization_id:a.group.org});
  const producers=access.data?.modules?.filter(x=>x.module==="producers");
  check(!access.error&&access.data?.contract==="netpro1b-access-v1"&&access.data?.legacy_full_network===false
    &&producers?.length===1&&producers[0].italy===false&&producers[0].europe===false);
  receipt.session_checks++;
  const foreign=plan.groups.find(g=>g!==a.group);
  const cross=await user.rpc("netpro1b_access_state",{p_organization_id:foreign.org});
  check(cross.error?.code==="42501");receipt.denial_checks++;
  const foreignRows=await user.from("organizations").select("id").eq("id",foreign.org);
  check(!foreignRows.error&&foreignRows.data?.length===0);receipt.denial_checks++;
  for(const country of ["IT","RO"]){
    const denied=await user.rpc("netpro1b_scoped_directory",{p_organization_id:a.group.org,p_module:"producers",
      p_country:country,p_query:null,p_page:1,p_limit:18});
    check(denied.error?.code==="42501");receipt.denial_checks++;
  }
}
async function teardown(plan,before,sessions){
  let revoked=true;
  for(const user of sessions){
    try{const r=await user.auth.signOut({scope:"global"});if(r.error)revoked=false;}catch{revoked=false;}
  }
  const users=await listUsers();
  const actual=users.filter(reserved);
  // Every deletion requires the exact reserved run/email/admin-controlled
  // marker. A foreign run/collision or unexpected membership stops cleanup.
  for(const u of actual){
    const a=plan.actors.find(x=>owns(u,x));
    check(a&&!before.ids.includes(u.id));a.userId=u.id;
  }
  const created=plan.actors.filter(a=>a.userId!==null);
  const groupIds=plan.groups.map(g=>id(g.org)).join(",");
  const userIds=created.length?created.map(a=>id(a.userId)).join(","):"NULL::uuid";
  const expectedOrgs=orgTuples(plan).filter(({a})=>a.userId).map(({g,a})=>
    "(id="+id(g.org)+" AND slug="+val(g.slug)+" AND created_by="+id(a.userId)+")").join(" OR ")||"false";
  const expectedMemberships=created.map(a=>"(organization_id="+id(a.group.org)+" AND user_id="+id(a.userId)+
    " AND role="+val(a.role)+" AND status='active' AND is_default IS TRUE)").join(" OR ")||"false";
  query("BEGIN;\nDO $guard$ BEGIN "+
    "IF EXISTS(SELECT 1 FROM public.organizations WHERE ("+orgReserved+" OR id IN ("+groupIds+")) AND NOT ("+expectedOrgs+")) OR "+
    "EXISTS(SELECT 1 FROM public.organization_memberships WHERE (organization_id IN ("+groupIds+") OR user_id IN ("+userIds+")) AND NOT ("+expectedMemberships+")) "+
    "THEN RAISE EXCEPTION 'Unexpected identity cleanup scope'; END IF; END $guard$;\n"+
    "DELETE FROM public.organization_memberships WHERE ("+expectedMemberships+");\n"+
    "DELETE FROM public.organizations WHERE ("+expectedOrgs+");\nCOMMIT;\n");
  for(const u of actual){
    const {error}=await admin.auth.admin.deleteUser(u.id);
    check(!error);
  }
  const after=snapshot(),remaining=await listUsers();
  check(same(before,after)&&same(after.ids,remaining.map(u=>u.id).sort())&&!remaining.some(reserved));
  // Even if a refresh-token signout failed, the removal of the exact
  // membership and identity has now been checked. Treat uncertainty as fail.
  check(read("SELECT to_jsonb(NOT EXISTS(SELECT 1 FROM auth.sessions WHERE user_id IN ("+userIds+")));")===true);
  check(revoked);
  receipt.cleanup_verified=true;
}
async function accept(before,preview=null){
  const plan=makePlan(),sessions=[];
  let failure=null,previewReceipt=null;
  try{
    phase="fixture";
    for(const a of plan.actors){await createActor(a);receipt.created_users++;}
    seed(plan);receipt.organizations=3;
    phase="session";
    for(const a of plan.actors)await verifyActor(a,plan,sessions);
    if(preview){
      phase="preview";
      try{previewReceipt=await preview.acceptPreview(plan.actors);}
      catch(e){receipt.browser_failure=preview.publicFailureCode(e);throw new Error("Hosted browser blocked");}
      // Re-read actual lifecycle with the ordinary user sessions. Never
      // synthesize acceptance of immutable legal terms.
      for(const user of sessions){
        const legal=await user.rpc("lr5_current_legal_acceptance_state");
        check(!legal.error&&legal.data?.authenticated===true&&legal.data?.accepted===false);
      }
    }
  }catch{failure=phase;}
  phase="cleanup";
  await teardown(plan,before,sessions);
  if(failure){phase=failure;throw new Error("Synthetic acceptance failed");}
  check(receipt.created_users===4&&receipt.organizations===3&&receipt.session_checks===4&&receipt.denial_checks===16);
  if(previewReceipt)Object.assign(receipt,previewReceipt);
}
async function localSentinel(){
  // Real local GoTrue sentinel demonstrates a nonempty directory is safe.
  // Never available on a hosted target.
  check(local);
  const {data,error}=await admin.auth.admin.createUser({email:"super-ai1-preserved-local@example.test",
    password:randomBytes(32).toString("base64url")+"Aa1!",email_confirm:true});
  check(!error&&UUID.test(data?.user?.id));
  const user=id(data.user.id),org=id(randomUUID());
  query("BEGIN; INSERT INTO public.organizations(id,name,slug,created_by,industry,country_code,onboarding_status) VALUES ("+
    org+",'Preserved local sentinel','super-ai1-preserved-local',"+user+",'steel','IT','completed'); "+
    "INSERT INTO public.organization_memberships(organization_id,user_id,role,status,is_default) VALUES ("+
    org+","+user+",'admin','active',true); COMMIT;");
  const stable=await preflight();check(stable.ids.includes(data.user.id));
  const collision=await admin.auth.admin.createUser({email:PREFIX+runId+"-collision@smartsteelsales.test",
    password:randomBytes(32).toString("base64url")+"Aa1!",email_confirm:true});
  check(!collision.error&&UUID.test(collision.data?.user?.id));
  let blocked=false;
  try{await preflight();}catch{blocked=true;}
  check(blocked);
  check(!(await admin.auth.admin.deleteUser(collision.data.user.id)).error);
  check(same(stable,await preflight()));
}
try{
  config();admin=client(key);phase="preflight";
  if(local)await localSentinel();
  const before=await preflight();
  receipt.baseline_users=before.ids.length;
  if(mode==="preflight"){
    // Credential and namespace check only, no mutation.
    receipt.cleanup_verified=same(before,snapshot());check(receipt.cleanup_verified);
  }else if(mode==="preview"){
    phase="preview";const preview=await import("./super-ai1-a45-hosted-preview.mjs");
    // Verify access and exact deployment before creating even a temporary identity.
    try{await preview.preflightPreview();}
    catch(e){receipt.browser_failure=preview.publicFailureCode(e);throw new Error("Hosted browser blocked");}
    await accept(before,preview);
  }else await accept(before);
  receipt.status="pass";
}catch{
  if(phase!=="preview")delete receipt.browser_failure;
  receipt.reason=["credentials","preflight","fixture","session","preview","cleanup"].includes(phase)?phase:"unexpected";
  process.exitCode=1;
}
console.log(JSON.stringify(receipt));
