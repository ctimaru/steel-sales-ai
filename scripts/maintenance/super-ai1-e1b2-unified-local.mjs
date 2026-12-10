/** B2.C2.A1, local disposable only. Real Auth and exact frozen core.
 * No operational admission API, hosted writes, secrets or external transport.
 */
import assert from "node:assert/strict";
import {createHash,randomBytes,randomUUID} from "node:crypto";
import {readFileSync} from "node:fs";
import {sql,login,people,IT,RO,uuid} from "./super-ai1-entitlement-evidence-local.mjs";
const [storagePath,corePath,fencePath]=process.argv.slice(2);
const sha=b=>createHash("sha256").update(b).digest("hex");
const blob=b=>createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");
const read=(p,h)=>{const b=readFileSync(p);assert.equal(sha(b),h);return b.toString("utf8");};
const storage=read(storagePath,"5e0951a172c493a1e2456d8dd6821c76ead20fc526195af69b95fd4840eba11e");
const core=read(corePath,"1360ce1ef34c40e7adfbb3958b458fff592a8df5d3b2222c1498613d204e3044");
const bytes=readFileSync(fencePath);
assert.equal(blob(bytes),"7f4409ae3942c4c1979026e6820b1efa458bd1cf");
const fence=bytes.toString("utf8");
const q=v=>"'"+String(v).replaceAll("'","''")+"'";
const id=v=>{assert.match(v,uuid);return q(v)+"::uuid";};
const guard="DO $g$ BEGIN IF (SELECT count(*) FROM auth.users)<>5 OR (SELECT count(*) FROM public.organizations WHERE slug LIKE 'dt23-%')<>4 OR (SELECT count(*) FROM public.network_companies WHERE publication_status='published' AND archived_at IS NULL)<>2 OR EXISTS(SELECT 1 FROM cron.job WHERE active) OR NOT EXISTS(SELECT 1 FROM public.network_companies WHERE id="+id(IT.id)+" AND website_domain="+q(IT.domain)+") OR NOT EXISTS(SELECT 1 FROM public.network_companies WHERE id="+id(RO.id)+" AND website_domain="+q(RO.domain)+") THEN RAISE EXCEPTION 'Not exact disposable fixture'; END IF; END $g$;";
const db=s=>JSON.parse(sql("BEGIN READ ONLY;\n"+s+"\nROLLBACK;"));
const tx=s=>sql("BEGIN;\n"+guard+"\n"+s+"\nCOMMIT;");
const refuse=(s,code)=>assert.throws(()=>tx(s),new RegExp("SQLSTATE="+code));
const buyer="00000000-0000-0000-0000-000000023321",trader="00000000-0000-0000-0000-000000023323";
const secret=randomBytes(32).toString("hex");
const dep=["private.netpro1b_allowed_for(uuid,text,text)","private.netpro1b_europe_country(text)","private.netpro1b_module_role(text)"];
const depQ="select jsonb_agg(has_function_privilege('service_role',to_regprocedure(s),'execute') order by s) from unnest(array["+dep.map(q).join(",")+"]) s;";
const permissions=db(depQ);
assert.ok(JSON.stringify(permissions)===JSON.stringify([true,true,true])||JSON.stringify(permissions)===JSON.stringify([false,false,false]));
if(permissions[0])tx("REVOKE EXECUTE ON FUNCTION "+dep.join(",")+" FROM service_role;");
assert.deepEqual(db(depQ),[false,false,false]);
tx(storage+"\n"+core);
const sigs=[...fence.matchAll(/p\.oid=to_regprocedure\('([^']+)'\)/g)].map(m=>m[1]);
assert.equal(sigs.length,16);assert.equal(new Set(sigs).size,16);
const catalogSQL="select jsonb_object_agg(v.sig,jsonb_build_object('oid',p.oid::text,'owner',pg_get_userbyid(p.proowner),'acl',p.proacl::text,'definer',p.prosecdef,'config',p.proconfig,'volatile',p.provolatile::text,'body',md5(p.prosrc),'definition',md5(pg_get_functiondef(p.oid)),'guard_calls',(length(p.prosrc)-length(replace(p.prosrc,'perform private.super_ai1_c2_require_legacy(','')))/length('perform private.super_ai1_c2_require_legacy('))) from unnest(array["+sigs.map(q).join(",")+"]) v(sig) join pg_proc p on p.oid=to_regprocedure(v.sig);";
const coreSQL="select jsonb_object_agg(n.nspname||'.'||p.proname||'('||oidvectortypes(p.proargtypes)||')',jsonb_build_array(p.oid::text,md5(pg_get_functiondef(p.oid)),p.proacl::text,pg_get_userbyid(p.proowner))) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='private' and left(p.proname,15)='super_ai1_e1b2_';";
const businessSQL="select jsonb_build_array((select count(*) from public.buyer_rfq_campaigns),(select count(*) from public.buyer_rfq_suppliers),(select count(*) from public.buyer_rfq_dispatches),(select count(*) from public.buyer_rfq_dispatch_messages),(select count(*) from public.buyer_rfq_events),(select count(*) from private.super_ai1_e1b2_confirmations),(select count(*) from rfqh_assisted_private.review_grants));";
const rlsSQL="select jsonb_agg(to_jsonb(p) order by tablename,policyname) from pg_policies p where schemaname='public' and tablename in ('buyer_rfq_campaigns','buyer_rfq_suppliers','buyer_rfq_dispatches','buyer_rfq_dispatch_messages','buyer_rfq_negotiation_messages','buyer_rfq_negotiation_threads');";
const historySQL="select jsonb_object_agg(version,name) from supabase_migrations.schema_migrations;";
const before={legacy:db(catalogSQL),core:db(coreSQL),business:db(businessSQL),rls:db(rlsSQL),history:db(historySQL)};
assert.equal(Object.keys(before.core).length,25);
assert.equal(Object.keys(before.legacy).length,16);
assert.ok(Object.values(before.legacy).every(x=>x.guard_calls===0));
assert.equal(db("select to_jsonb(to_regclass('private.super_ai1_c1_admissions') is null);"),true);
sql("BEGIN;\n"+guard+"\n"+fence+"\nROLLBACK;");
assert.deepEqual(db(catalogSQL),before.legacy);
assert.deepEqual(db(coreSQL),before.core);
assert.equal(db("select to_jsonb(to_regclass('private.super_ai1_c1_admissions') is null);"),true);
tx(fence);
const after=db(catalogSQL);
for(const sig of sigs){
  const {body,definition,guard_calls,...old}=before.legacy[sig];
  const {body:b,definition:d,guard_calls:c,...now}=after[sig];
  assert.deepEqual(now,old,sig+" ACL/signature/OID drift");assert.notEqual(body,b);assert.notEqual(definition,d);assert.equal(c,1);
}
assert.deepEqual(db(coreSQL),before.core);assert.deepEqual(db(businessSQL),before.business);
assert.deepEqual(db(rlsSQL),before.rls);assert.deepEqual(db(historySQL),before.history);
const acl=db("select jsonb_build_array((select relrowsecurity from pg_class where oid='private.super_ai1_c1_admissions'::regclass),exists(select 1 from unnest(array['anon','authenticated','service_role']) r where has_table_privilege(r,'private.super_ai1_c1_admissions','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')),exists(select 1 from unnest(array['anon','authenticated','service_role']) r where has_function_privilege(r,'private.super_ai1_c2_require_legacy(uuid)','EXECUTE') or has_function_privilege(r,'private.super_ai1_c2_pin_guard()','EXECUTE')),(select count(*) from private.super_ai1_c1_admissions));");
assert.deepEqual(acl,[true,false,false,0]);
refuse(fence,"55000");assert.deepEqual(db(catalogSQL),after);
console.log("E1B2_C2_CATALOG_PASS: 16 exact body changes, same OIDs/ACL/config, 25 core routines, RLS, ledger, rollback and history preserved");
tx("UPDATE rfqh_assisted_private.settings SET transport_secret_sha256="+q(sha(secret))+" WHERE singleton; INSERT INTO rfqh_assisted_private.admissions(organization_id,expires_at) VALUES ("+id(people.buyer.org)+",clock_timestamp()+interval '20 minutes'),("+id(people.trader.org)+",clock_timestamp()+interval '20 minutes');");
const pin=(rfq,p,ttl="20 minutes")=>"INSERT INTO private.super_ai1_c1_admissions(rfq_id,organization_id,actor_id,secret_sha256,expires_at) VALUES ("+[id(rfq),id(p.org),id(p.userId),q(sha(secret)),"clock_timestamp()+interval "+q(ttl)].join(",")+");";
const sessions={};
const launch=(c,rfq)=>c.rpc("rfqh3_launch_campaign",{p_rfq_id:rfq,p_due_at:null,p_buyer_message:null,p_dispatches:[]});
const ready=(c,rfq)=>c.rpc("rfqh6_assisted_ready",{p_secret:secret,p_rfq:rfq});
const prepare=(c,rfq)=>c.rpc("rfqh6_assisted_prepare",{p_secret:secret,p_review:{rfqId:rfq}});
const post=(c,rfq)=>c.rpc("rfqh6_buyer_post",{p_rfq_id:rfq,p_supplier_id:randomUUID(),p_message_type:"message",p_body:"Synthetic review only",p_due_at:null,p_counter_targets:[]});
async function readyIs(c,rfq,want){const r=await ready(c,rfq);assert.ok(!r.error,"ready "+r.error?.code);assert.equal(r.data,want);}
function denied(r){assert.equal(r.error?.code,"42501");assert.match(r.error?.message??"",/C2_TRUSTED_ROUTE_REQUIRED/);}
try{
  for(const k of ["buyer","trader","buyerViewer"])sessions[k]=await login(people[k]);
  const b=sessions.buyer,t=sessions.trader,v=sessions.buyerViewer;
  await readyIs(b,buyer,true);await readyIs(t,trader,true);await readyIs(t,buyer,false);
  const old=await launch(t,trader);assert.ok(old.error);assert.doesNotMatch(old.error.message,/C2_/);
  refuse(pin(buyer,people.trader),"42501");refuse(pin(buyer,{...people.buyer,userId:people.buyerViewer.userId}),"42501");
  tx(pin(buyer,people.buyer));
  await readyIs(b,buyer,false);denied(await launch(b,buyer));denied(await prepare(b,buyer));denied(await post(b,buyer));
  await readyIs(v,buyer,false);await readyIs(t,buyer,false);
  const same=await launch(t,trader);assert.deepEqual([same.error?.code,same.error?.message],[old.error.code,old.error.message]);
  await readyIs(t,trader,true);
  refuse("DELETE FROM private.super_ai1_c1_admissions WHERE rfq_id="+id(buyer)+";","42501");
  refuse("TRUNCATE private.super_ai1_c1_admissions;","42501");
  refuse("UPDATE private.super_ai1_c1_admissions SET expires_at=expires_at+interval '1 minute' WHERE rfq_id="+id(buyer)+";","42501");
  const direct=await b.from("buyer_rfq_campaigns").update({status:"launched"}).eq("id",buyer).select("id");
  assert.ok(direct.error||(Array.isArray(direct.data)&&direct.data.length===0));
  assert.equal(db("select to_jsonb(status) from public.buyer_rfq_campaigns where id="+id(buyer)+";"),"draft");
  tx("UPDATE private.super_ai1_c1_admissions SET revoked_at=clock_timestamp() WHERE rfq_id="+id(buyer)+";");
  refuse("UPDATE private.super_ai1_c1_admissions SET revoked_at=null WHERE rfq_id="+id(buyer)+";","42501");
  await readyIs(b,buyer,false);denied(await launch(b,buyer));denied(await prepare(b,buyer));
  tx(pin(trader,people.trader,"2 seconds"));
  await new Promise(resolve=>setTimeout(resolve,2200));
  assert.equal(db("select to_jsonb(expires_at<=clock_timestamp()) from private.super_ai1_c1_admissions where rfq_id="+id(trader)+";"),true);
  await readyIs(t,trader,false);denied(await launch(t,trader));denied(await prepare(t,trader));
  assert.deepEqual(db(businessSQL),before.business);
  assert.deepEqual(db(coreSQL),before.core);assert.deepEqual(db(rlsSQL),before.rls);
  assert.deepEqual(db(historySQL),before.history);
  console.log("E1B2_C2_AUTH_PASS: real owner/foreign/viewer, unpinned readiness and legacy error parity, active/revoked/expired route pin, immutable pin, direct status write denied, zero commercial delta");
}finally{
 for(const c of Object.values(sessions))await c.auth.signOut({scope:"local"});
}
