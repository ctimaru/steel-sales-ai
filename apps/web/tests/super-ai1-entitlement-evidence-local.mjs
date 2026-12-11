/** Real disposable GoTrue/PostgREST fixture: never use hosted credentials or data.
 * Append-only PRO grants, legal state and synthetic provenance die with the DB.
 * No Auth SQL writes, role override, JWT minting or paid providers.
 */
import assert from "node:assert/strict";
import { readFileSync, appendFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import {pathToFileURL} from "node:url";
import { createClient } from "@supabase/supabase-js";

export const origin="http://127.0.0.1:54321";
export const app="http://127.0.0.1:3000";
export const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
assert.equal(process.env.CI,"true");
assert.equal(process.env.SUPER_AI1_DISPOSABLE_ENTITLEMENT_TEST,"1");
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL,origin);
assert.equal(process.env.DEMOTEST23_WEB_URL,app);
for(const k of ["AI_GATEWAY_API_KEY","VERCEL_OIDC_TOKEN","RESEND_API_KEY","OPENAI_API_KEY","ANTHROPIC_API_KEY","SUPABASE_SERVICE_ROLE_KEY"])assert.equal(process.env[k]??"","");
assert.equal(process.env.SUPER_AI1_GENERATIVE_PILOT,"0");
assert.equal(process.env.SUPER_AI1_PRIVATE_PDF_ENABLED,"0");
assert.ok(process.env.RUNNER_TEMP);
const pub=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY??"";
assert.ok(pub.startsWith("sb_publishable_")||JSON.parse(Buffer.from(pub.split(".")[1],"base64url").toString()).role==="anon");
const all=JSON.parse(readFileSync(path.join(process.env.RUNNER_TEMP,"demotest23-personas.json"),"utf8"));
export const people=Object.fromEntries(["buyer","trader","processor","producer","buyerViewer"].map(k=>[k,all.find(p=>p.id===k)]));
const fixed={buyer:"00000000-0000-0000-0000-000000023301",trader:"00000000-0000-0000-0000-000000023303",processor:"00000000-0000-0000-0000-000000023304",producer:"00000000-0000-0000-0000-000000023302",buyerViewer:"00000000-0000-0000-0000-000000023301"};
for(const [k,p] of Object.entries(people)){
  assert.equal(p?.org,fixed[k]);assert.match(p?.userId,uuid);
  assert.match(p?.email,/^dt23-[a-z-]+@example[.]test$/);
  assert.ok(p.password.length>=24);
}
assert.equal(new Set(Object.values(people).map(p=>p.userId)).size,5);
const fixture=JSON.parse(readFileSync(new URL("./fixtures/super-ai1-disposable-evidence.json",import.meta.url),"utf8"));
assert.equal(fixture.contract,"super-ai1-disposable-evidence/v1");
assert.equal(fixture.synthetic,true);
export const [IT,RO]=fixture.producers;
assert.equal(IT.country,"IT");assert.equal(RO.country,"RO");
assert.ok([IT,RO].every(p=>uuid.test(p.id)&&uuid.test(p.assertion)&&p.domain.endsWith(".example.test")));
const q=v=>"'"+String(v).replaceAll("'","''")+"'";
const id=v=>{assert.match(v,uuid);return q(v)+"::uuid";};
const j=v=>q(JSON.stringify(v))+"::jsonb";
const source=p=>"https://"+p.domain+p.sourcePath;
const runId="00000000-0000-4000-8000-000000096321",candidateId="00000000-0000-4000-8000-000000096322";

// Diagnostic labels are strictly fixed metadata from local synthetic SQL.
const seedTables=new Set(["public.network_companies","public.network_data_assertions",
  "public.network_company_role_assignments","public.network_company_products",
  "private.network_producer_technical_claims","private.network_producer_catalog_links",
  "public.network_company_discovery_runs","public.network_company_discovery_candidates",
  "private.net_eu_tubifici1_d5_operator_sources","public.organization_product_entitlement_events"]);
function instrument(statement,phase){
  if(phase!=="seed")return {input:statement,steps:[]};
  const lines=statement.split("\n").filter(l=>l.trim());
  const steps=lines.map((l,i)=>{
    const table=/^(?:INSERT INTO|UPDATE) ([a-z_][a-z0-9_]*\.[a-z_][a-z0-9_]*)(?=[\s(])/.exec(l)?.[1];
    const label=seedTables.has(table)?table:l.startsWith("DO $g$")?"fixture_guard":
      l.startsWith("DO $cron$")?"local_cron":l==="BEGIN;"?"begin":l==="COMMIT;"?"commit":"unknown";
    assert.ok(label!=="unknown"&&l.endsWith(";"),"Unexpected fixture SQL statement");
    return {marker:"SSS_SQL_STEP_"+String(i+1).padStart(2,"0"),label};
  });
  return {input:lines.map((l,i)=>"\\echo "+steps[i].marker+"\n"+l).join("\n")+"\n",steps};
}
// Rehearse all exact allowed labels before connecting, including the digit-bearing
// EU relation that used to be rejected by the diagnostic itself.
function verifySeedDiagnostics(){
  const allowed=[...seedTables];
  const sample=["BEGIN;",...allowed.map(t=>"INSERT INTO "+t+"(fixture) VALUES (1);"),
    "UPDATE public.network_companies SET publication_status='suspended';","DO $cron$ BEGIN NULL; END $cron$;","COMMIT;"].join("\n");
  const result=instrument(sample,"seed");
  assert.deepEqual(result.steps.map(s=>s.label),["begin",...allowed,"public.network_companies","local_cron","commit"]);
  assert.equal(result.steps.length,allowed.length+4);
  assert.throws(()=>instrument("UPDATE cron.job SET active=false;","seed"),/Unexpected fixture SQL statement/);
  assert.throws(()=>instrument("INSERT INTO private.net_eu_tubifici1_d5_operator_sources_extra(fixture) VALUES (1);","seed"),/Unexpected fixture SQL statement/);
  assert.throws(()=>instrument("DELETE FROM public.network_companies;","seed"),/Unexpected fixture SQL statement/);
  assert.equal(instrument("SELECT 1;","read").input,"SELECT 1;");
  console.log("SUPER_AI1_SEED_DIAGNOSTICS_PASS: exact allowlist, digit-bearing relation, unknown rejected");
}
export function sql(statement,phase="read"){
  // Do not inherit a single libpq connection variable from the caller.
  const env={PATH:process.env.PATH,HOME:process.env.HOME,LC_ALL:"C",PGHOST:"127.0.0.1",PGPORT:"54322",PGUSER:"postgres",PGPASSWORD:"postgres",PGDATABASE:"postgres",PGSSLMODE:"disable",PGCONNECT_TIMEOUT:"5",PGOPTIONS:"-c lock_timeout=1500ms -c statement_timeout=30000"};
  const traced=instrument(statement,phase);
  const r=spawnSync("psql",["-X","-qAt","-w","-v","ON_ERROR_STOP=1","-v","VERBOSITY=sqlstate","-v","SHOW_CONTEXT=never"],{env,input:traced.input,encoding:"utf8",timeout:35000,maxBuffer:65536});
  if(r.error||r.status!==0){
    // No raw SQL, error detail, row values or credentials. Only the last
    // fixed statement label and a PostgreSQL SQLSTATE / fixed spawn category.
    const completed=new Set((r.stdout??"").split(/\r?\n/));
    const last=traced.steps.filter(x=>completed.has(x.marker)).at(-1);
    const state=/(?:ERROR|FATAL|PANIC):\s+([0-9A-Z]{5})(?:\s|$)/.exec(r.stderr??"")?.[1]??"unknown";
    const spawn=["ENOENT","ETIMEDOUT","EACCES","ENOBUFS"].includes(r.error?.code)?r.error.code:"none";
    const label=phase==="seed"?"seed":phase==="revoke"?"revoke":"read";
    throw new Error("Disposable SQL failed: "+label+"/"+(last?.marker??"before_statement")+"/"+(last?.label??"unknown")+" SQLSTATE="+state+" spawn="+spawn);
  }
  return r.stdout.trim();
}
function read(statement){return JSON.parse(sql("BEGIN READ ONLY;\n"+statement+"\nROLLBACK;"));}
export function businessSnapshot(){
  return read("SELECT jsonb_build_object('distintas',(SELECT count(*) FROM public.buyer_distintas),'lines',(SELECT count(*) FROM public.buyer_distinta_lines),'rfqs',(SELECT count(*) FROM public.buyer_rfq_campaigns),'dispatches',(SELECT count(*) FROM public.buyer_rfq_dispatches));");
}
function grant(p,territory,key,expired=false){
  return "INSERT INTO public.organization_product_entitlement_events(organization_id,product_key,event_type,source_kind,source_reference,idempotency_key,effective_at,expires_at,actor_authority_type,metadata) VALUES ("+
    [id(p.org),q("network_pro_producers_"+territory),"'granted'","'pilot'","'super-ai1-disposable-qa'",q(key),
    expired?"now()-interval '2 hours'":"now()",expired?"now()-interval '1 hour'":"now()+interval '30 minutes'","'system'",j({synthetic:true,suite:"B2A63C"})].join(",")+");\n";
}
export function revokeItaly(){
  // Append, never edit or delete the event history. Only the exact fixture org.
  sql("BEGIN;\nDO $g$ BEGIN IF NOT EXISTS(SELECT 1 FROM public.organizations WHERE id="+id(people.buyer.org)+" AND slug='dt23-buyer') OR NOT EXISTS(SELECT 1 FROM public.organization_product_entitlement_events WHERE organization_id="+id(people.buyer.org)+" AND idempotency_key='super-ai1.qa.it.grant.v1') THEN RAISE EXCEPTION 'fixture mismatch'; END IF; END $g$;\n"+
      "INSERT INTO public.organization_product_entitlement_events(organization_id,product_key,event_type,source_kind,source_reference,idempotency_key,actor_authority_type,metadata) VALUES ("+
      [id(people.buyer.org),"'network_pro_producers_it'","'revoked'","'pilot'","'super-ai1-disposable-qa'","'super-ai1.qa.it.revoke.v1'","'system'",j({synthetic:true,suite:"B2A63C"})].join(",")+"); COMMIT;","revoke");
}
function seed(){
  verifySeedDiagnostics();
  const ids=Object.values(people).map(p=>id(p.userId)).join(",");
  const orgs=[...new Set(Object.values(fixed))].map(id).join(",");
  let s="BEGIN;\nDO $g$ BEGIN IF (SELECT count(*) FROM auth.users)<>5 OR (SELECT count(*) FROM auth.users WHERE id IN ("+ids+"))<>5 OR (SELECT count(*) FROM public.organizations WHERE id IN ("+orgs+") AND slug LIKE 'dt23-%')<>4 OR (SELECT count(*) FROM public.organization_memberships WHERE user_id IN ("+ids+") AND organization_id IN ("+orgs+") AND status='active')<>5 OR EXISTS(SELECT 1 FROM public.organization_product_entitlement_events WHERE organization_id IN ("+orgs+")) OR EXISTS(SELECT 1 FROM public.network_companies WHERE id IN ("+id(IT.id)+","+id(RO.id)+") OR website_domain IN ("+q(IT.domain)+","+q(RO.domain)+")) THEN RAISE EXCEPTION 'not fresh disposable fixture'; END IF; END $g$;\n";
  // A local historical migration can contain real public seed names. Keep them
  // out of the acceptance pages. No such operation is permitted on hosted DBs.
  s+="UPDATE public.network_companies SET publication_status='suspended' WHERE publication_status='published';\n";
  // Use the extension's supported API, not direct DML on the managed cron.job.
  // This executes only after the disposable loopback/fresh-fixture guard.
  // Refuse to continue if RLS hides jobs or the existing role lacks permission.
  s+="DO $cron$ DECLARE v_job bigint; BEGIN IF to_regclass('cron.job') IS NULL OR row_security_active('cron.job'::regclass) OR NOT has_function_privilege(current_user,'cron.alter_job(bigint,text,text,text,text,boolean)','EXECUTE') THEN RAISE EXCEPTION 'fixture scheduler visibility or authority unavailable'; END IF; FOR v_job IN SELECT jobid FROM cron.job WHERE active ORDER BY jobid LOOP PERFORM cron.alter_job(job_id := v_job, active := false); END LOOP; IF EXISTS(SELECT 1 FROM cron.job WHERE active) THEN RAISE EXCEPTION 'fixture scheduler not isolated'; END IF; END $cron$;\n";
  for(const p of [IT,RO]){
    s+="INSERT INTO public.network_companies(id,legal_name,country_code,website_url,website_domain,description,publication_status,claimed_status,verification_status) VALUES ("+
      [id(p.id),q(p.name),q(p.country),q("https://"+p.domain),q(p.domain),"'Synthetic QA producer. Not a real supplier.'","'published'","'unclaimed'","'unverified'"].join(",")+");\n";
    s+="INSERT INTO public.network_data_assertions(id,entity_type,entity_id,field_path,asserted_value,source_type,source_reference,ownership_type,review_state) VALUES ("+
      [id(p.assertion),"'company'",id(p.id),q(p.country==="RO"?"eu_tube_factory_reconciled_operator":"qa_producer_observation"),j({synthetic:true,source_level:"first_party_observed",manufacturer_confirmed:false,specific_dimensions_verified:false}),"'public_web'",q(source(p)),"'platform_curated'","'accepted'"].join(",")+");\n";
    s+="INSERT INTO public.network_company_role_assignments(company_id,role_id,is_primary,source_assertion_id) SELECT "+id(p.id)+",r.id,true,"+id(p.assertion)+" FROM public.network_company_roles r WHERE r.canonical_key='producer' AND r.status='active';\n";
    s+="INSERT INTO public.network_company_products(company_id,product_family_id,relationship_type,source_assertion_id) SELECT "+id(p.id)+",f.id,'produces',"+id(p.assertion)+" FROM public.network_product_families f WHERE f.canonical_key='tubes_pipes' AND f.status='active';\n";
    for(const o of p.observations)s+="INSERT INTO private.network_producer_technical_claims(company_id,product_scope,claim_kind,claim_value,source_url,source_title,rights_status,evidence_status) VALUES ("+
      [id(p.id),"'tubes_pipes'",q(o.kind),q(o.value),q(source(p)),q(p.sourceTitle),"'link_only'","'first_party_observed'"].join(",")+");\n";
  }
  s+="INSERT INTO private.network_producer_catalog_links(company_id,title,source_url,document_type,language_codes,rights_status,source_status) VALUES ("+
    [id(IT.id),q(IT.catalogTitle),q("https://"+IT.domain+IT.catalogPath),"'official_catalog_page'","ARRAY['it']","'link_only'","'official_link_observed'"].join(",")+");\n";
  // D5.D EU facts need canonical operator-source linkage, product and role.
  // This is an authored synthetic fixture for that actual read contract.
  s+="INSERT INTO public.network_company_discovery_runs(id,requested_by,country_code,source_type,seed_urls,label,status,started_at,completed_at) VALUES ("+
    [id(runId),id(people.trader.userId),"'RO'","'manual_url'",j([source(RO)]),"'SUPER-AI1 disposable synthetic run'","'completed'","now()","now()"].join(",")+");\n";
  s+="INSERT INTO public.network_company_discovery_candidates(id,run_id,source_url,canonical_domain,website_url,legal_name,country_code,source_urls,role_keys,product_relations,evidence) VALUES ("+
    [id(candidateId),id(runId),q(source(RO)),q(RO.domain),q("https://"+RO.domain),q(RO.name),"'RO'",j([source(RO)]),"ARRAY['producer']",j([{product_family_key:"tubes_pipes",relationship_type:"produces"}]),j([{synthetic:true,source_url:source(RO),text:"Authored QA source"}])].join(",")+");\n";
  s+="INSERT INTO private.net_eu_tubifici1_d5_operator_sources(candidate_id,operator_legal_name,legal_source_url,factory_source_url,process_code,source_kind,factual_note,company_id,published_at) VALUES ("+
    [id(candidateId),q(RO.name),q("https://"+RO.domain+"/identity"),q(source(RO)),"'cold_formed_tubes_profiles'","'first_party'","'Synthetic authored test operator observation only.'",id(RO.id),"now()"].join(",")+");\n";
  s+=grant(people.buyer,"it","super-ai1.qa.it.grant.v1")+grant(people.trader,"eu","super-ai1.qa.eu.grant.v1")+grant(people.producer,"eu","super-ai1.qa.expired.grant.v1",true);
  s+="COMMIT;\n";sql(s,"seed");
  const x=read("SELECT jsonb_build_object('published',(SELECT count(*) FROM public.network_companies WHERE publication_status='published' AND archived_at IS NULL),'roles',(SELECT count(*) FROM public.network_company_role_assignments WHERE company_id IN ("+id(IT.id)+","+id(RO.id)+")),'claims',(SELECT count(*) FROM private.network_producer_technical_claims WHERE company_id IN ("+id(IT.id)+","+id(RO.id)+")),'catalogs',(SELECT count(*) FROM private.network_producer_catalog_links WHERE company_id="+id(IT.id)+"));");
  assert.deepEqual(x,{published:2,roles:2,claims:8,catalogs:1});
  // Independent post-commit readback: no role grants, table writes or scheduler
  // bypass; the actual extension must have deactivated all disposable jobs.
  assert.deepEqual(read("SELECT jsonb_build_object('active',count(*),'filtered',row_security_active('cron.job'::regclass)) FROM cron.job WHERE active;"),{active:0,filtered:false});
  console.log("SUPER_AI1_DISPOSABLE_CRON_PASS: official alter_job, zero active jobs, unfiltered readback");
  appendFileSync(process.env.GITHUB_ENV,"SUPER_AI1_INDUSTRIAL_CHAT_ACTORS="+[people.buyer,people.trader,people.processor,people.producer].map(p=>p.org+":"+p.userId).join(",")+"\n");
}
export async function login(p){
  const c=createClient(origin,pub,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
    global:{fetch:(input,init)=>{const u=new URL(typeof input==="string"?input:input instanceof URL?input.href:input.url);assert.equal(u.origin,origin);return fetch(input,{...init,redirect:"error",signal:AbortSignal.timeout(15000)});}}});
  const signed=await c.auth.signInWithPassword({email:p.email,password:p.password});
  assert.ok(!signed.error&&signed.data?.user?.id===p.userId&&signed.data?.session?.access_token,"Real GoTrue login failed");
  const user=await c.auth.getUser();assert.ok(!user.error&&user.data.user.id===p.userId);
  return c;
}
async function rpc(c,name,args={}){
  const r=await c.rpc(name,args);if(r.error)throw new Error("Canonical RPC failed: "+name+" SQLSTATE="+(/^[A-Z0-9]{5,8}$/.test(r.error.code??"")?r.error.code:"unknown"));return r.data;
}
async function denied(c,name,args){
  const r=await c.rpc(name,args);assert.equal(r.error?.code,"42501","Expected canonical denial: "+name);
}
export async function access(c,p,it,eu){
  const x=await rpc(c,"netpro1b_access_state",{p_organization_id:p.org});
  assert.equal(x.contract,"netpro1b-access-v1");assert.equal(x.organization_id,p.org);
  assert.equal(x.legacy_full_network,false);
  assert.equal(x.modules.length,4);
  for(const m of x.modules){assert.equal(m.italy,m.module==="producers"&&it);assert.equal(m.europe,m.module==="producers"&&eu);}
}
const scoped=(p,country,module="producers")=>({p_organization_id:p.org,p_module:module,p_country:country,p_query:null,p_page:1,p_limit:18});
const italy=p=>({p_organization_id:p.org,p_country:"IT",p_query:null,p_products:null,p_standards:["EN 10219"],p_grades:["S355J2H"],p_region:null,p_documented_only:true,p_include_mentions:false,p_sort:"documented",p_page:1,p_limit:18});
const claimArgs=(p,ids)=>({p_organization_id:p.org,p_company_ids:ids});
function verifyClaims(x,p){
  assert.equal(x.contract,"netproducers1-technical-claims-v1");
  assert.equal(x.total,p.observations.length);
  assert.equal(x.items.length,x.total);
  assert.deepEqual(x.items.map(o=>o.claim_kind+":"+o.claim_value).sort(),p.observations.map(o=>o.kind+":"+o.value).sort());
  assert.ok(x.items.every(o=>o.company_id===p.id&&o.source_url===source(p)&&o.source_title===p.sourceTitle&&o.rights_status==="link_only"&&o.evidence_status==="first_party_observed"));
}
async function positive(c,p,country){
  const d=await rpc(c,"netpro1b_scoped_directory",scoped(p,country));
  const producer=country==="IT"?IT:RO;
  assert.equal(d.country,country);assert.equal(d.total,1);assert.equal(d.items[0].id,producer.id);
  if(country==="IT"){
    const f=await rpc(c,"netproducers2_directory",italy(p));
    assert.equal(f.total,1);assert.equal(f.items[0].id,IT.id);
    assert.equal(f.exact_combination_confirmed,false);assert.equal(f.manufacturer_confirmed,false);
    verifyClaims(await rpc(c,"netproducers1_technical_claims",claimArgs(p,[IT.id,RO.id])),IT);
    const cat=await rpc(c,"netproducers1_catalog_index",claimArgs(p,[IT.id,RO.id]));
    assert.equal(cat.total,1);assert.equal(cat.items[0].company_id,IT.id);assert.equal(cat.items[0].title,IT.catalogTitle);assert.equal(cat.items[0].rights_status,"link_only");
  }else verifyClaims(await rpc(c,"net_eu_tubifici1_d5d_technical_claims",{...claimArgs(p,[RO.id,IT.id]),p_country:"RO"}),RO);
}
async function rpcSuite(){
  seed();const before=businessSnapshot();const sessions={};
  try{
    for(const [k,p] of Object.entries(people)){
      const c=sessions[k]=await login(p);
      const life=await rpc(c,"lr5_account_lifecycle_state"),legal=await rpc(c,"lr5_current_legal_acceptance_state");
      assert.equal(life.access_suspended,false);assert.equal(legal.accepted,true);
      const m=await c.from("organization_memberships").select("organization_id,user_id,role,status").eq("user_id",p.userId).eq("status","active");
      assert.ok(!m.error&&m.data.length===1&&m.data[0].organization_id===p.org&&m.data[0].role===(k==="buyerViewer"?"viewer":"admin"));
    }
    await access(sessions.buyer,people.buyer,true,false);
    await access(sessions.trader,people.trader,true,true);
    await access(sessions.processor,people.processor,false,false);
    await access(sessions.producer,people.producer,false,false);
    await access(sessions.buyerViewer,people.buyerViewer,true,false);
    await positive(sessions.buyer,people.buyer,"IT");
    await positive(sessions.trader,people.trader,"IT");
    await positive(sessions.trader,people.trader,"RO");
    await positive(sessions.buyerViewer,people.buyerViewer,"IT");
    await denied(sessions.buyer,"netpro1b_scoped_directory",scoped(people.buyer,"RO"));
    await denied(sessions.buyer,"net_eu_tubifici1_d5d_technical_claims",{...claimArgs(people.buyer,[RO.id]),p_country:"RO"});
    await denied(sessions.buyer,"netpro1b_scoped_directory",scoped(people.buyer,"IT","distributors"));
    await denied(sessions.buyer,"netpro1b_access_state",{p_organization_id:people.trader.org});
    await denied(sessions.trader,"netproducers1_technical_claims",claimArgs(people.buyer,[IT.id]));
    for(const k of ["processor","producer"]){
      const p=people[k],c=sessions[k];
      await denied(c,"netpro1b_scoped_directory",scoped(p,"IT"));
      await denied(c,"netpro1b_scoped_directory",scoped(p,"RO"));
      await denied(c,"netproducers1_technical_claims",claimArgs(p,[IT.id]));
      await denied(c,"netproducers1_catalog_index",claimArgs(p,[IT.id]));
      await denied(c,"net_eu_tubifici1_d5d_technical_claims",{...claimArgs(p,[RO.id]),p_country:"RO"});
    }
    assert.deepEqual(businessSnapshot(),before);
    console.log("SUPER_AI1_LOCAL_PRO_EVIDENCE_PASS: five genuine sessions, IT/EU positive scope, Free/expired/wrong tenant/module/country denial, 8 atomic observations, one link-only catalogue");
  }finally{for(const c of Object.values(sessions)){const r=await c.auth.signOut({scope:"global"});assert.ok(!r.error,"Fixture sign-out failed");}}
}
// Only the fixture entrypoint interprets argv. Importers retain every
// loopback, identity and credential invariant, without invoking seed again.
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
  if(process.argv[2]==="seed-and-rpc")await rpcSuite();
  else if(process.argv[2]!==undefined&&process.argv[2]!=="browser")throw new Error("Unsupported disposable test mode");
}
