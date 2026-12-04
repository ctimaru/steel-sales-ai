#!/usr/bin/env python3
"""Exact integrated EU staging adapter. Invoked only by protected OPS1.
No credentials, commands, arbitrary SQL, activation or production target.
"""
from __future__ import annotations
import json
import re
from net_de_staging_runner import require, read_json, query, ledger
import net_eu_engine1_c1_stage as c1

BATCH = "network-eu-1712"
VERSIONS = ("20260925143133","20261105151955","20261119010500","20261119011000","20261119095500","20261119172000","20261202131304","20261202140313","20261202142311","20261204091029","20261204093939","20261204100203","20261204121059","20261204124709","20261204130657","20261204132259","20261204134351","20261204135810","20261204141959","20261204152647")
BASELINE = {
    "20260925143133": "p0a_1_platform_superadmin_foundation",
    "20261202140313": "net_de_auto1_private_intake",
    "20261202142311": "net_de_auto1_cycle",
}
NAMES = {
  "20260925143133": "p0a_1_platform_superadmin_foundation",
  "20261105151955": "net_ro14c_claimable_web_pilot",
  "20261119010500": "net_ro1_auto2_private_evidence_register",
  "20261119011000": "net_ro1_auto2_guarded_publisher",
  "20261119095500": "net_ro_overture1_private_discovery",
  "20261119172000": "net_ro_overture4_precision_industrial_only",
  "20261202131304": "net_ro_auto1_cycle",
  "20261202140313": "net_de_auto1_private_intake",
  "20261202142311": "net_de_auto1_cycle",
  "20261204091029": "net_eu_engine1_c1_private_queue",
  "20261204093939": "net_eu_engine1_c2_routing",
  "20261204100203": "net_eu_engine1_d2a_adapter_evidence",
  "20261204121059": "net_eu_engine1_d2b_de_handoff",
  "20261204124709": "net_eu_engine1_d2b_ro_handoff",
  "20261204130657": "net_eu_engine1_e2_ledger_coordinator",
  "20261204132259": "net_eu_engine1_e3_periodic_dispatch",
  "20261204134351": "net_eu_engine1_f1_owner_monitor",
  "20261204135810": "net_eu_engine1_f2_owner_operations",
  "20261204141959": "net_eu_engine1_f3_owner_intelligence",
  "20261204152647": "net_eu_engine1_g2b_ai_budget"
}
# Exact independent later history observed in staging, not dummy migration
# files. Unknown later changes need explicit reconciliation before APPLY.
LATER = {
    "20261109082724": "office_profiles_purchasing",
    "20261109082856": "office_profiles_db_guard",
    "20261202124930": "agents1_c3b2_service_persistence",
    "20261202130838": "agents1_c3b3_service_workspace",
    "20261203124402": "net_geo4_c1_attempt_budget",
    "20261204100919": "rfqh6_assisted_delivery",
}
NEW = set(VERSIONS) - set(BASELINE)
OWNER_READERS = ("net_eu_engine1_owner_monitor", "net_eu_engine1_owner_operations",
                 "net_eu_engine1_owner_operation", "net_eu_engine1_owner_intelligence",
                 "net_eu_engine1_owner_ai_budget")
EU_TABLES = (
    "policy","windows","queue","route_policy","route_markets","route_jobs","route_attempts",
    "adapter_windows","adapter_evidence","de_handoff_policy","de_handoffs",
    "ro_handoff_policy","ro_handoffs","dispatch_control","dispatch_markets","dispatch_cycles",
    "periodic_policy","periodic_runs","ops_control","ops_audit",
    "ai_trials","ai_policy","ai_policy_events","ai_reservations",
)
RO_TABLES = (
    "network_ro14c_publication_links","net_ro1_domain_verification_evidence",
    "net_ro_overture_leads","net_ro_auto1_policy","net_ro_auto1_attempts",
    "net_ro_auto1_crawl_log","net_ro_auto1_feed_pages","net_ro_auto1_feed_provenance",
)
EMPTY_EU = (
    "windows","queue","route_jobs","route_attempts","adapter_windows","adapter_evidence",
    "de_handoffs","ro_handoffs","dispatch_cycles","periodic_runs","ops_audit",
    "ai_trials","ai_policy_events","ai_reservations",
)
NATIVE_SQL = """SELECT jsonb_build_object(
 'de_leads',(SELECT count(*) FROM private.net_de_overture_leads),
 'de_jobs',(SELECT count(*) FROM private.net_de_review_jobs),
 'de_attempts',(SELECT count(*) FROM private.net_de_review_attempts),
 'de_closed',(SELECT count(*)=1 AND bool_and(NOT enabled) FROM private.net_de_cycle_policy),
 'de_inflight',(SELECT count(*) FROM private.net_de_review_jobs WHERE state IN ('leased','claimed')),
 'companies',(SELECT count(*) FROM public.network_companies),
 'published',(SELECT count(*) FROM public.network_companies WHERE publication_status='published'),
 'italy_published',(SELECT count(*) FROM public.network_companies WHERE country_code='IT' AND publication_status='published'),
 'seeds',(SELECT count(*) FROM private.network_web_research_seeds),
 'assertions',(SELECT count(*) FROM public.network_data_assertions),
 'roles',(SELECT count(*) FROM public.network_company_role_assignments)
);"""

def history_state(history):
    require(all(history.get(v)==n for v,n in BASELINE.items()), "Required staging owner/DE baseline missing")
    for v,n in history.items():
        if v in NAMES:
            require(NAMES[v]==n,"Integrated version/name collision")
        elif v >= min(NEW):
            require(LATER.get(v)==n,"Unknown later staging history: reconcile before PLAN")
    installed=NEW.intersection(history)
    require(not installed or installed==NEW,"Partial integrated installation: stop and reconcile")
    return "installed" if installed else "missing"

def sql_list(names):
    return ",".join("'"+n+"'" for n in names)

def catalog_sql():
    tables=sql_list(tuple("net_eu_engine1_"+x for x in EU_TABLES))
    ro=sql_list(RO_TABLES)
    readers=sql_list(OWNER_READERS)
    return f"""SELECT jsonb_build_object(
      'eu_tables',(SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
       WHERE n.nspname='private' AND c.relkind='r' AND c.relname LIKE 'net_eu_engine1_%'),
      'eu_safe_tables',(SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
       WHERE n.nspname='private' AND c.relname IN ({tables}) AND c.relkind='r' AND c.relrowsecurity
       AND pg_get_userbyid(c.relowner)='postgres' AND NOT EXISTS(SELECT 1 FROM unnest(ARRAY['anon','authenticated','service_role']) r
       WHERE has_table_privilege(r,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'))),
      'ro_tables',(SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
       WHERE n.nspname='private' AND c.relkind='r' AND c.relname IN ({ro})),
      'eu_functions',(SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
       WHERE n.nspname IN ('private','public') AND p.proname LIKE 'net_eu_engine1_%'),
      'unsafe_functions',(SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
       WHERE n.nspname IN ('private','public') AND p.proname LIKE 'net_eu_engine1_%'
        AND (pg_get_userbyid(p.proowner)<>'postgres'
         OR has_function_privilege('anon',p.oid,'EXECUTE') OR has_function_privilege('service_role',p.oid,'EXECUTE')
         OR (has_function_privilege('authenticated',p.oid,'EXECUTE') IS DISTINCT FROM (p.proname IN ({readers})))
         OR (n.nspname='public' AND (p.prosecdef OR p.proname NOT IN ({readers}))))),
      'reader_count',(SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
       WHERE n.nspname IN ('private','public') AND p.proname IN ({readers})),
      'ro_facades',(SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
       WHERE (n.nspname='public' AND p.proname IN ('net_ro_overture1_stage','net_ro_auto1_cycle','net_ro_auto1_refill'))
          OR (n.nspname='private' AND p.proname IN ('network_ro14c_publish_pilot','net_ro1_auto2_publish_verified'))),
      'cron',EXISTS(SELECT 1 FROM pg_extension WHERE extname='pg_cron')
    );"""

def no_cron(env, available, require_cron):
    require(available or not require_cron,"Hosted pg_cron missing")
    if available:
        require(read_json(env, """SELECT to_jsonb(count(*)=0) FROM cron.job
         WHERE jobname ILIKE '%eu%engine%' OR command ILIKE '%net_eu_engine1%'
           OR command ILIKE '%net_ro1_auto2_publish_verified%' OR command ILIKE '%network_ro14c_publish_pilot%'
           OR command ILIKE '%net_ro_auto1_cycle%';""") is True,"Unexpected European/RO cron")

def verify_sql():
    statements = [c1.VERIFY, """DO $release$
BEGIN
 IF NOT (SELECT count(*)=1 AND bool_and(NOT enabled AND NOT refill_enabled AND NOT publication_enabled)
         FROM private.net_ro_auto1_policy)
 OR NOT (SELECT count(*)=1 AND bool_and(NOT enabled) FROM private.net_eu_engine1_route_policy)
 OR NOT (SELECT count(*)=2 AND bool_and(NOT enabled) FROM private.net_eu_engine1_route_markets)
 OR NOT (SELECT count(*)=1 AND bool_and(NOT enabled) FROM private.net_eu_engine1_de_handoff_policy)
 OR NOT (SELECT count(*)=1 AND bool_and(NOT enabled) FROM private.net_eu_engine1_ro_handoff_policy)
 OR NOT (SELECT count(*)=1 AND bool_and(NOT enabled AND revision=0) FROM private.net_eu_engine1_dispatch_control)
 OR NOT (SELECT count(*)=2 AND bool_and(verified_at IS NULL AND verified_until IS NULL AND evidence_ref IS NULL)
         FROM private.net_eu_engine1_dispatch_markets)
 OR NOT (SELECT count(*)=1 AND bool_and(NOT enabled AND mode='shadow') FROM private.net_eu_engine1_periodic_policy)
 OR NOT (SELECT count(*)=1 AND bool_and(NOT enabled AND active_trial IS NULL AND revision=0 AND NOT overrun)
         FROM private.net_eu_engine1_ai_policy)
 THEN RAISE EXCEPTION 'Integrated policies not default closed'; END IF;
 IF to_regclass('private.net_eu_engine1_ro_guard_v') IS NULL OR
    NOT has_table_privilege('service_role','private.net_eu_engine1_ro_guard_v','SELECT') OR
    has_table_privilege('anon','private.net_eu_engine1_ro_guard_v','SELECT') OR
    has_table_privilege('authenticated','private.net_eu_engine1_ro_guard_v','SELECT') THEN
   RAISE EXCEPTION 'RO fence projection ACL mismatch'; END IF;
 IF to_regprocedure('private.net_eu_engine1_ro_publication_fence()') IS NULL THEN
   RAISE EXCEPTION 'RO publication fence absent'; END IF;
END;
$release$;"""]
    for t in tuple("net_eu_engine1_"+x for x in EMPTY_EU)+tuple(t for t in RO_TABLES if t!="net_ro_auto1_policy"):
        statements.append(f"DO $release$ BEGIN IF EXISTS(SELECT 1 FROM private.{t}) THEN RAISE EXCEPTION 'Integrated new ledger not empty'; END IF; END; $release$;")
    return "\n".join(statements)

def state(env, history, *, require_cron=True):
    status=history_state(history)
    require(read_json(env,"SELECT to_jsonb(current_database()='postgres' AND session_user='postgres' AND NOT pg_is_in_recovery());") is True,
            "Unexpected staging identity")
    native=read_json(env,NATIVE_SQL)
    require(native["de_closed"] is True and native["de_inflight"]==0,"DE must be disabled and drained")
    catalog=read_json(env,catalog_sql())
    no_cron(env,catalog["cron"],require_cron)
    if status=="missing":
        require(all(catalog[k]==0 for k in ("eu_tables","eu_functions","ro_tables","ro_facades")),
                "Partial or conflicting integrated schema")
        query(env,c1.transaction(c1.PRECHECK,readonly=True),label="Integrated DE dependency readback")
    else:
        require(catalog["eu_tables"]==len(EU_TABLES) and catalog["eu_safe_tables"]==len(EU_TABLES)
                and catalog["ro_tables"]==len(RO_TABLES) and catalog["unsafe_functions"]==0
                and catalog["reader_count"]==2*len(OWNER_READERS) and catalog["ro_facades"]==5,
                "Integrated catalog/ACL verification failed")
        query(env,c1.transaction(verify_sql(),readonly=True),label="Integrated closed-state readback")
        # A real SQL projection binds native dependencies; no owner impersonation.
        snapshot=read_json(env,"SELECT private.net_eu_engine1_dispatch_snapshot();")
        require(snapshot.get("contract")=="net-eu-dispatch-ledger-v1","Integrated snapshot contract missing")
    return {"state":status,"native":native,"catalog":catalog}

def rehearse(env, history, files, pending, before, *, require_cron=True):
    require(before["state"]=="missing" and len(pending)==len(NEW)
            and tuple(n[:14] for n in pending)==tuple(v for v in VERSIONS if v in NEW),
            "Integrated rehearsal requires the complete exact pending set")
    require(ledger(env)==history and state(env,history,require_cron=require_cron)==before,
            "Integrated state changed before rehearsal")
    pieces=[]
    for n in pending:
        data=files[n].decode("utf-8")
        require(not re.search(r"^\s*(BEGIN|COMMIT|ROLLBACK)\s*;",data,re.M|re.I),
                "Explicit transaction control in migration: separate review required")
        pieces.append(data)
    expected=json.dumps(before["native"],sort_keys=True,separators=(",",":"))
    require(re.fullmatch(r'[0-9a-z_{}":,]+',expected) is not None,"Unexpected native preservation snapshot")
    native_check="DO $release$ BEGIN IF ("+NATIVE_SQL.rstrip().rstrip(";")+") IS DISTINCT FROM '"+expected+"'::jsonb THEN RAISE EXCEPTION 'Native counts changed in rehearsal'; END IF; END; $release$;"
    query(env,c1.transaction(c1.PRECHECK+"\n"+"\n".join(pieces)+"\n"+verify_sql()+"\n"+native_check),
          label="Integrated exact migration rollback rehearsal")
    require(ledger(env)==history and state(env,history,require_cron=require_cron)==before,
            "Integrated rollback did not preserve state")
