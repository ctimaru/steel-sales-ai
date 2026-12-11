#!/usr/bin/env python3
"""Integrated EU staging-only adapter for the existing protected OPS1 runner.

The registry is fixed to an accepted candidate, not an input SQL directory.
No secret-bearing PR workflow, new target, history repair or activation.
"""
from __future__ import annotations
import hashlib
import json
from pathlib import Path
import re
from net_de_staging_runner import ROOT, REF, catalog_state, catalog_guard_sql, ledger, query, read_json, require
from net_geo4_staging_runner import pinned_file

REGISTRY=json.loads((Path(__file__).with_name("net_eu_engine1_integrated_stage.json")).read_text())
BATCH="network-eu-1712"
REPO=REGISTRY["repository"]
SHA=REGISTRY["accepted_sha"]
VERSIONS=tuple(m["name"][:14] for m in REGISTRY["migrations"])
TABLES=tuple("net_eu_engine1_"+x for x in (
 "policy","windows","queue","route_policy","route_markets","route_jobs","route_attempts",
 "adapter_windows","adapter_evidence","de_handoff_policy","de_handoffs","ro_handoff_policy","ro_handoffs",
 "dispatch_control","dispatch_markets","dispatch_cycles","periodic_policy","periodic_runs",
 "ops_control","ops_audit","ai_trials","ai_policy","ai_policy_events","ai_reservations"))
VIEWS=("net_eu_engine1_catalog_v","net_eu_engine1_ro_guard_v")
OWNER=("net_eu_engine1_owner_monitor","net_eu_engine1_owner_operations","net_eu_engine1_owner_operation",
       "net_eu_engine1_owner_intelligence","net_eu_engine1_owner_ai_budget")
NATIVE=("network_ro14c_publication_links","net_ro1_domain_verification_evidence","net_ro_auto1_policy",
        "net_ro_auto1_attempts","net_ro_auto1_crawl_log","net_ro_auto1_feed_pages","net_ro_auto1_feed_provenance")
POLICIES=set("net_eu_engine1_"+x for x in ("policy","route_policy","route_markets","de_handoff_policy","ro_handoff_policy",
 "dispatch_control","dispatch_markets","periodic_policy","ops_control","ai_policy"))
# Exact hosted pre-existing DE and owner routine bodies checked read-only.
NATIVE_HASHES={
 "private.is_platform_superadmin()":"ffb06535df004d784f6b6f582773bb8f",
 "private.net_de_cycle_claim(integer)":"1421a2a45faa0872d1f213b848bc7111",
 "private.net_de_cycle_record(text,uuid,jsonb)":"b9c49135897c00c7a69d3b0332df080a",
 "private.net_de_overture1_intake(jsonb,boolean)":"de40956781e05dae9ee9475d685a7c56",
 "private.net_de_overture1_reconcile(text[])":"e64c5991b1fd78704efaa9b9be3db8f3"}
def quoted(xs):
    return ",".join("'"+x+"'" for x in xs)

def phase(history):
    require(all(history.get(v)==n for v,n in REGISTRY["prerequisites"].items()),
            "Integrated native/owner prerequisite history missing")
    for item in REGISTRY["migrations"]:
        name=item["name"];v=name[:14]
        require(v not in history or history[v]==name[15:-4],"Integrated migration name collision")
    found=[v for v in VERSIONS if v in history]
    # An interrupted partial apply needs explicit reconciliation, not replay.
    require(not found or tuple(found)==VERSIONS,"Integrated partial history; inspect before retry")
    return "installed" if found else "missing"

def load_files():
    files={}
    for m in REGISTRY["migrations"]:
        name=m["name"];blob=m["blob"]
        require(re.fullmatch(r"\d{14}_[a-z0-9_]+\.sql",name) and re.fullmatch(r"[a-f0-9]{40}",blob),"Invalid frozen registry")
        data=(ROOT/"supabase"/"migrations"/name).read_bytes()
        require(hashlib.sha1(b"blob "+str(len(data)).encode()+b"\0"+data).hexdigest()==blob,"Integrated migration blob drift")
        check_sql(data)
        files[name]=data
    require(len(files)==17 and tuple(x[:14] for x in files)==VERSIONS and tuple(sorted(files))==tuple(files),
            "Integrated migration scope changed")
    return files

def check_sql(data):
    s=data.decode("utf-8")
    require(not re.search(r"(?mi)^\s*(BEGIN|COMMIT|ROLLBACK)\s*;\s*$|^\s*\\[!a-z]",s),
            "Integrated migration escapes rehearsal transaction")

def verify_runs(records,paths):
    gates={g["workflow_id"]:g["name"] for g in REGISTRY["gates"]}
    require(len(gates)==24 and set(paths)==set(gates),"Integrated CI scope incomplete")
    latest={}
    for r in sorted(records,key=lambda r:(r.get("created_at",""),r.get("run_attempt",0),r.get("id",0))):
        wid=r.get("workflow_id")
        if (wid in gates and r.get("name")==gates[wid] and r.get("path","").split("@",1)[0]==paths[wid]
            and r.get("head_sha")==SHA and r.get("head_branch")==REGISTRY["branch"] and r.get("event")=="pull_request"
            and r.get("repository",{}).get("full_name")==REPO and r.get("head_repository",{}).get("full_name")==REPO):
            latest[wid]=r
    require(set(latest)==set(gates) and all(r.get("status")=="completed" and r.get("conclusion")=="success"
            for r in latest.values()),"Integrated exact-head CI not green")

def candidate(cmd,main_sha,pr,api):
    require(cmd["target"]=="staging" and cmd["sha"]==SHA and pr["number"]==REGISTRY["pr"],"Integrated staging scope only")
    if pr["state"]!="open":
        require(pr["state"]=="closed" and api(f"repos/{REPO}/compare/{SHA}...{main_sha}").get("status") in ("identical","ahead"),
                "Closed integrated candidate not on protected main")
    else:
        require(not pr["merged"],"Unexpected integrated PR state")
    gates={g["workflow_id"]:g["name"] for g in REGISTRY["gates"]}
    paths={}
    for wid,name in gates.items():
        w=api(f"repos/{REPO}/actions/workflows/{wid}")
        path=w.get("path","")
        require(w.get("id")==wid and w.get("name")==name and re.fullmatch(r"[.]github/workflows/[A-Za-z0-9_.-]+[.]ya?ml",path),"Integrated workflow identity drift")
        # Fetch immutable definition at exact accepted head, not mutable main.
        f=api(f"repos/{REPO}/contents/{path}?ref={SHA}")
        require(f.get("type")=="file" and re.fullmatch(r"[a-f0-9]{40}",f.get("sha","")),"Integrated workflow missing at exact head")
        paths[wid]=path
    require(len(set(paths.values()))==len(paths),"Duplicate workflow identity")
    result=api(f"repos/{REPO}/actions/runs?head_sha={SHA}&per_page=100")
    require(result["total_count"]<=100,"Ambiguous integrated run history")
    verify_runs(result["workflow_runs"],paths)
    files={}
    for m in REGISTRY["migrations"]:
        name=m["name"];data=pinned_file("supabase/migrations/"+name,SHA,m["blob"])
        check_sql(data);files[name]=data
    require(len(files)==17 and tuple(x[:14] for x in files)==VERSIONS,"Integrated candidate scope changed")
    return files

# Data-free catalog inventory; existing row totals stay internal to the plan
# digest. Never export company IDs, domains, raw definitions or credentials.
BASE_SQL="""
SELECT jsonb_build_object(
 'target_ok',current_database()='postgres' AND session_user='postgres' AND current_user='postgres' AND NOT pg_is_in_recovery(),
 'de_closed',(SELECT count(*)=1 FROM private.net_de_cycle_policy WHERE singleton AND NOT enabled),
 'de_leased',(SELECT count(*) FROM private.net_de_review_jobs WHERE state='leased'),
 'company_rows',(SELECT count(*) FROM public.network_companies),
 'published_rows',(SELECT count(*) FROM public.network_companies WHERE publication_status='published' AND archived_at IS NULL),
 'ro_seeds',(SELECT count(*) FROM private.network_web_research_seeds WHERE country_code='RO'),
 'ro_leads',(SELECT count(*) FROM private.net_ro_overture_leads),
 'de_leads',(SELECT count(*) FROM private.net_de_overture_leads),
 'de_attempts',(SELECT count(*) FROM private.net_de_review_attempts),
 'eu_objects',(SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='private'
   AND c.relname LIKE 'net_eu_engine1_%' AND c.relkind IN ('r','v')),
 'eu_functions',(SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname IN ('private','public') AND p.proname LIKE 'net_eu_engine1_%'),
 'ro_objects',(SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
   WHERE n.nspname='private' AND c.relkind='r' AND c.relname IN ("""+quoted(NATIVE)+""")),
 'ro_functions',(SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE (n.nspname='private' AND p.proname IN ('network_ro14c_publish_pilot','net_ro1_auto2_unchecked_queue','net_ro1_auto2_publish_verified'))
   OR (n.nspname='public' AND p.proname IN ('net_ro_overture1_stage','net_ro_auto1_cycle','net_ro_auto1_refill'))),
 'it_optional',jsonb_build_object('seed_policy',to_regclass('private.net_it_seed1_policy') IS NOT NULL,
 'auto1_receipts',to_regclass('private.net_it_auto1_publications') IS NOT NULL,'auto3_policy',to_regclass('private.net_it_auto3_policy') IS NOT NULL));
"""
CRON_SQL="SELECT to_jsonb(count(*)) FROM cron.job WHERE jobname='net-eu-engine1-periodic-v1' OR command LIKE '%net_eu_engine1_periodic_tick%';"
HASH_SQL="""SELECT coalesce(jsonb_object_agg(name,md5(p.prosrc)),'{}'::jsonb) FROM unnest(ARRAY["""+quoted(NATIVE_HASHES)+"""]) name
 JOIN pg_proc p ON p.oid=to_regprocedure(name) WHERE pg_get_userbyid(p.proowner)='postgres';"""

def verify_sql():
    empty=quoted([x for x in TABLES if x not in POLICIES]+[x for x in NATIVE if x!="net_ro_auto1_policy"])
    return """
DO $integrated$
DECLARE obj text; r record; role_name text; total bigint;
BEGIN
 IF (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='private' AND c.relname LIKE 'net_eu_engine1_%' AND c.relkind IN ('r','v'))<>26 THEN
   RAISE EXCEPTION 'Integrated EU catalog count'; END IF;
 FOREACH obj IN ARRAY ARRAY["""+quoted(TABLES)+"""] LOOP
   IF NOT EXISTS(SELECT 1 FROM pg_class WHERE oid=to_regclass('private.'||obj) AND relkind='r'
       AND relrowsecurity AND pg_get_userbyid(relowner)='postgres') THEN RAISE EXCEPTION 'EU table/RLS missing'; END IF;
   FOREACH role_name IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
     IF has_table_privilege(role_name,'private.'||obj,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
       THEN RAISE EXCEPTION 'EU table ACL'; END IF;
   END LOOP;
 END LOOP;
 FOREACH obj IN ARRAY ARRAY["""+quoted(VIEWS)+"""] LOOP
   IF NOT EXISTS(SELECT 1 FROM pg_class WHERE oid=to_regclass('private.'||obj) AND relkind='v' AND pg_get_userbyid(relowner)='postgres')
    THEN RAISE EXCEPTION 'EU private view missing'; END IF;
   FOREACH role_name IN ARRAY ARRAY['anon','authenticated'] LOOP
     IF has_table_privilege(role_name,'private.'||obj,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
       THEN RAISE EXCEPTION 'EU private view browser ACL'; END IF;
   END LOOP;
   -- D2.B.2 explicitly grants the bounded RO guard projection, and
   -- nothing else, to the native service-role worker.
   IF has_table_privilege('service_role','private.'||obj,'SELECT') IS DISTINCT FROM (obj='net_eu_engine1_ro_guard_v')
      OR has_table_privilege('service_role','private.'||obj,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
      OR NOT EXISTS(SELECT 1 FROM pg_class WHERE oid=to_regclass('private.'||obj) AND reloptions @> ARRAY['security_barrier=true'])
     THEN RAISE EXCEPTION 'EU private view service boundary'; END IF;
 END LOOP;
 FOR r IN SELECT p.oid,p.proname,p.prosecdef,p.proowner,n.nspname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname IN ('private','public') AND p.proname LIKE 'net_eu_engine1_%' LOOP
   IF pg_get_userbyid(r.proowner)<>'postgres' OR has_function_privilege('anon',r.oid,'EXECUTE')
    OR has_function_privilege('service_role',r.oid,'EXECUTE') THEN RAISE EXCEPTION 'EU routine ACL'; END IF;
   IF r.proname IN ("""+quoted(OWNER)+""") THEN
     IF r.prosecdef IS DISTINCT FROM (r.nspname='private') OR NOT has_function_privilege('authenticated',r.oid,'EXECUTE')
       THEN RAISE EXCEPTION 'EU owner facade ACL'; END IF;
   ELSIF r.nspname<>'private' OR r.prosecdef OR has_function_privilege('authenticated',r.oid,'EXECUTE')
     THEN RAISE EXCEPTION 'EU execution boundary'; END IF;
 END LOOP;
 IF (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname IN ('private','public')
     AND p.proname IN ("""+quoted(OWNER)+"""))<>10 THEN RAISE EXCEPTION 'EU owner facade count'; END IF;
 FOREACH obj IN ARRAY ARRAY["""+quoted(NATIVE)+"""] LOOP
   IF NOT EXISTS(SELECT 1 FROM pg_class WHERE oid=to_regclass('private.'||obj) AND relkind='r'
      AND relrowsecurity AND pg_get_userbyid(relowner)='postgres')
      OR has_table_privilege('anon','private.'||obj,'SELECT,INSERT,UPDATE,DELETE')
      OR has_table_privilege('authenticated','private.'||obj,'SELECT,INSERT,UPDATE,DELETE')
    THEN RAISE EXCEPTION 'RO native table/RLS boundary'; END IF;
 END LOOP;
 -- Preserve the existing native access contracts: DE maintenance-only,
 -- RO narrow service-only intake/cycle/publisher, no browser execution.
 FOREACH obj IN ARRAY ARRAY['private.net_de_overture1_reconcile(text[])','private.net_de_overture1_intake(jsonb,boolean)',
   'private.net_de_cycle_claim(integer)','private.net_de_cycle_record(text,uuid,jsonb)'] LOOP
   IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure(obj) AND NOT prosecdef AND pg_get_userbyid(proowner)='postgres')
    THEN RAISE EXCEPTION 'DE native routine missing or unsafe'; END IF;
   FOREACH role_name IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
     IF has_function_privilege(role_name,obj,'EXECUTE') THEN RAISE EXCEPTION 'DE native routine ACL'; END IF;
   END LOOP;
 END LOOP;
 FOREACH obj IN ARRAY ARRAY['private.network_ro14c_publish_pilot(boolean)','private.net_ro1_auto2_unchecked_queue(integer)',
   'private.net_ro1_auto2_publish_verified(integer,boolean)','public.net_ro_overture1_stage(text,jsonb)',
   'public.net_ro_auto1_cycle(text,jsonb)','public.net_ro_auto1_refill(text,text,integer,integer,jsonb)'] LOOP
   IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure(obj) AND pg_get_userbyid(proowner)='postgres'
     AND prosecdef=(obj IN ('private.network_ro14c_publish_pilot(boolean)','public.net_ro_overture1_stage(text,jsonb)')))
    OR has_function_privilege('anon',obj,'EXECUTE') OR has_function_privilege('authenticated',obj,'EXECUTE')
    OR NOT has_function_privilege('service_role',obj,'EXECUTE') THEN RAISE EXCEPTION 'RO native routine boundary'; END IF;
 END LOOP;
 IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='private.network_ro14c_publication_links'::regclass
     AND tgname='net_eu_engine1_ro_publication_fence' AND tgenabled IN ('O','A')
     AND tgfoid=to_regprocedure('private.net_eu_engine1_ro_publication_fence()'))
 THEN RAISE EXCEPTION 'RO publication fence absent'; END IF;
 IF (SELECT count(*) FROM private.net_eu_engine1_policy WHERE singleton AND NOT intake_enabled AND expires_at IS NULL AND daily_candidate_cap=0 AND lock_version=0)<>1
 OR (SELECT count(*) FROM private.net_eu_engine1_route_policy WHERE singleton AND NOT enabled AND expires_at IS NULL AND daily_cap=0)<>1
 OR (SELECT count(*) FROM private.net_eu_engine1_route_markets WHERE NOT enabled AND daily_cap=0 AND max_inflight=0)<>2
 OR (SELECT count(*) FROM private.net_eu_engine1_de_handoff_policy WHERE singleton AND NOT enabled)<>1
 OR (SELECT count(*) FROM private.net_eu_engine1_ro_handoff_policy WHERE singleton AND NOT enabled)<>1
 OR (SELECT count(*) FROM private.net_eu_engine1_dispatch_control WHERE singleton AND NOT enabled AND expires_at IS NULL AND revision=0)<>1
 OR (SELECT count(*) FROM private.net_eu_engine1_dispatch_markets WHERE weight=1 AND verified_at IS NULL AND verified_until IS NULL AND evidence_ref IS NULL)<>2
 OR (SELECT count(*) FROM private.net_eu_engine1_periodic_policy WHERE singleton AND NOT enabled AND mode='shadow' AND expires_at IS NULL)<>1
 OR (SELECT count(*) FROM private.net_eu_engine1_ops_control WHERE singleton AND revision=0)<>1
 OR (SELECT count(*) FROM private.net_eu_engine1_ai_policy WHERE singleton AND NOT enabled AND active_trial IS NULL AND NOT overrun AND revision=0)<>1
 OR (SELECT count(*) FROM private.net_ro_auto1_policy WHERE singleton AND NOT enabled AND NOT refill_enabled AND NOT publication_enabled AND NOT minimal_facts_attested)<>1
 OR (SELECT count(*) FROM private.net_de_cycle_policy WHERE singleton AND NOT enabled)<>1
 THEN RAISE EXCEPTION 'Integrated default-closed violation'; END IF;
 FOREACH obj IN ARRAY ARRAY["""+empty+"""] LOOP
   EXECUTE format('SELECT count(*) FROM private.%I',obj) INTO total;
   IF total<>0 THEN RAISE EXCEPTION 'Integrated new ledger not empty'; END IF;
 END LOOP;
 IF to_regclass('cron.job') IS NOT NULL THEN
   IF EXISTS(SELECT 1 FROM cron.job WHERE jobname='net-eu-engine1-periodic-v1' OR command LIKE '%net_eu_engine1_periodic_tick%')
   THEN RAISE EXCEPTION 'Unexpected EU cron'; END IF;
 END IF;
 IF private.net_eu_engine1_dispatch_snapshot()->>'contract' IS DISTINCT FROM 'net-eu-dispatch-ledger-v1'
 THEN RAISE EXCEPTION 'Integrated snapshot failed'; END IF;
END;
$integrated$;
"""

def state(env,history,*,local_fixture=False):
    stage=phase(history)
    require(catalog_state(env)=="restored","Restored cross-catalog prerequisite drift")
    s=read_json(env,BASE_SQL,label="Integrated catalog and aggregate state")
    # Only the disposable test DB may use a non-postgres name. Hosted caller
    # never supplies this argument; fixture runner separately pins localhost.
    require((s["target_ok"] or local_fixture) and s["de_closed"] and s["de_leased"]==0 and s["ro_leads"]==0,
            "Integrated staging identity or native activity changed")
    cron_exists=read_json(env,"SELECT to_jsonb(to_regclass('cron.job') IS NOT NULL);")
    require(cron_exists or local_fixture,"Existing staging cron catalog unavailable")
    s["eu_crons"]=read_json(env,CRON_SQL) if cron_exists else 0
    require(s["eu_crons"]==0,"Integrated schedule already exists")
    if stage=="missing":
        require(s["eu_objects"]==s["eu_functions"]==s["ro_objects"]==s["ro_functions"]==0,
                "Untracked integrated catalog object")
        require(read_json(env,HASH_SQL)==NATIVE_HASHES,"Native function body drift")
    else:
        query(env,"BEGIN READ ONLY;\n"+verify_sql()+"\nROLLBACK;",label="Integrated disabled catalog readback")
    return {"phase":stage,"catalog":s}

def preserve(before,after):
    keys=("company_rows","published_rows","ro_seeds","ro_leads","de_leads","de_attempts")
    require(all(before["catalog"][k]==after["catalog"][k] for k in keys),"Native/company counts changed during installation")
    require(after["phase"]=="installed","Integrated post-install state incomplete")

def rehearse(env,history,files,pending,before,*,local_fixture=False):
    if not pending:return
    require(before["phase"]=="missing" and tuple(pending)==tuple(files),"Integrated rehearsal scope changed")
    require(ledger(env)==history and state(env,history,local_fixture=local_fixture)==before,"Integrated state changed before rehearsal")
    # All registered migrations were checked for transaction/psql escapes.
    # Roll back together, without touching the actual migration ledger.
    sql="BEGIN;\nSET LOCAL lock_timeout='3s'; SET LOCAL statement_timeout='90s';\n"
    sql+="SELECT pg_advisory_xact_lock(hashtextextended('sss-maint-access1-staging',0));\n"
    sql+="\n".join(files[x].decode("utf-8") for x in pending)
    sql+="\n"+catalog_guard_sql()+"\n"+verify_sql()
    # Read native/public counts in the same transaction before rollback.
    for key,rel,where in (
      ("company_rows","public.network_companies",""),("published_rows","public.network_companies"," WHERE publication_status='published' AND archived_at IS NULL"),
      ("ro_seeds","private.network_web_research_seeds"," WHERE country_code='RO'"),("ro_leads","private.net_ro_overture_leads",""),
      ("de_leads","private.net_de_overture_leads",""),("de_attempts","private.net_de_review_attempts","")):
        n=before["catalog"][key];require(type(n) is int and n>=0,"Invalid aggregate count")
        sql+=f"\nDO $count$ BEGIN IF (SELECT count(*) FROM {rel}{where})<>{n} THEN RAISE EXCEPTION 'Native count drift in rehearsal'; END IF; END; $count$;"
    query(env,sql+"\nROLLBACK;",label="Integrated full rollback rehearsal")
    require(ledger(env)==history and state(env,history,local_fixture=local_fixture)==before,"Integrated rehearsal did not restore state")
