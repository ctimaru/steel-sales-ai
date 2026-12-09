"""Exact, inert SUPER-AI1 staging-only package. No runtime login or AI spend.

The package is independent of the still-stacked application release.
Protected main accepts only its exact offline-tested bytes, not a mutable
draft, arbitrary artifact, caller-supplied SQL or an activation mandate.
"""
from __future__ import annotations

import hashlib
import json
import re

REPO = "ctimaru/steel-sales-ai"
BATCH = "super-ai1-pilot-1745"
VERSION = "20261208212604"
NAME = "super_ai1_d4c2b_staging_pilot"
FILE = VERSION + "_" + NAME + ".sql"
PATH = "supabase/staging-only/migrations/" + FILE
BLOB = "e53ba43bd4e98a01a2b7090be3edb4e746f463c8"
DIGEST = "bab6f39c38e9bcd7abe553f23e4857c6d77455dc75c10423db8d150df75397a9"
SOURCE_SHA = "a5ed9e2273cb24c1e06ad52fee6d9f342e2f8f0d"
BASE_SHA = "0cc635ea653ae08cd2120e0d500cb3e4284dc89f"
MERGE_FIXTURE = "9081b561ad35dd891565ac57954766e69d8446ea"
RUN_ID = 48165010949
WORKFLOW_ID = 445871101
WORKFLOW_PATH = ".github/workflows/super-ai1-d1-reasoning.yml"
WORKFLOW_NAME = "SUPER-AI1.D.1-D.4.C2.B1 - authenticated pilot driver"
WORKFLOW_BLOB = "3dfc886046c6fb501b8c63817edb395e36200052"
SOURCES = (
    ("supabase/review/super_ai1_d4c2_pilot_ledger.sql",
     "1c7ae6d3abfa9d12190f568970f872536cc8869f",
     "14e8fde5afe6481abf2f3969a25890e3309d66ecf08f12efd4f2351253bd318f"),
    ("supabase/review/super_ai1_d4c2b_runtime_role.sql",
     "7964a7748e6201638185b91155c12c61d1818668",
     "a57d50a63d8baaa1b06e14c5842db8ed98f6ca4e5d9254541dc8a1ab6937af54"),
)
BRANCH = "feat/super-ai1-d4c2b-authenticated-pilot"
DISPATCH_WORKFLOW = ".github/workflows/sss-ops1-super-ai1-staging.yml"
DISPATCH_AUTH = "super-ai1-owner-workflow-dispatch-v1"
REGISTRY = {BATCH: dict(pr=1745, branch=BRANCH, accepted_sha=SOURCE_SHA,
                        targets=["staging"], gates=[
                            [WORKFLOW_ID,WORKFLOW_NAME,WORKFLOW_PATH,WORKFLOW_BLOB]])}
RUNTIME = "sss_super_ai1_runtime"
SCHEMA = "sss_super_ai1_pilot"
TABLES = {"attempts","policy","trials"}
RUNTIME_FUNCTIONS = {"reserve","claim","record_receipt","consume_review","runtime_context"}
ADMIN_FUNCTIONS = {"authorize_trial","pause_trial","recover_expired","reconcile"}
DEFINER_FUNCTIONS = RUNTIME_FUNCTIONS - {"runtime_context"}
ALL_FUNCTIONS = RUNTIME_FUNCTIONS | ADMIN_FUNCTIONS

def require(ok, message):
    if not ok:
        raise RuntimeError(message)

def sha(data):
    return hashlib.sha256(data).hexdigest()

def authorize(cmd):
    require(cmd.get("batch")==BATCH and cmd.get("target")=="staging"
            and cmd.get("sha")==SOURCE_SHA and cmd.get("_authorization")==DISPATCH_AUTH,
            "SUPER-AI1 requires dedicated protected staging dispatch")

def body(data):
    text=data.decode("utf-8")
    require(len(re.findall(r"^BEGIN;$",text,re.M))==1 and
            len(re.findall(r"^COMMIT;$",text,re.M))==1 and text.rstrip().endswith("COMMIT;"),
            "SUPER-AI1 package transaction boundary changed")
    return re.sub(r"^BEGIN;$|^COMMIT;$","",text,flags=re.M).strip()+"\n"

def exact_package(data):
    require(sha(data)==DIGEST,"SUPER-AI1 immutable package digest mismatch")
    return data

def candidate(cmd,main_sha,api,pinned_file,verify_runs):
    authorize(cmd)
    # This particular accepted source is a stacked offline fixture. The
    # actual installation authority is the separate protected-main registry
    # and owner's workflow dispatch, not that draft's state or reviewer.
    pr=api(f"repos/{REPO}/pulls/1745")
    require(pr.get("number")==1745 and pr.get("head",{}).get("sha")==SOURCE_SHA
            and pr["head"].get("ref")==BRANCH and pr["head"].get("repo",{}).get("full_name")==REPO,
            "SUPER-AI1 accepted package source changed")
    run=api(f"repos/{REPO}/actions/runs/{RUN_ID}")
    require(run.get("id")==RUN_ID and run.get("run_attempt")==1
            and run.get("workflow_id")==WORKFLOW_ID and run.get("head_sha")==SOURCE_SHA
            and run.get("head_branch")==BRANCH and run.get("event")=="pull_request"
            and run.get("path","").split("@",1)[0]==WORKFLOW_PATH
            and run.get("name")==WORKFLOW_NAME
            and run.get("repository",{}).get("full_name")==REPO
            and run.get("head_repository",{}).get("full_name")==REPO
            and run.get("status")=="completed" and run.get("conclusion")=="success",
            "SUPER-AI1 pinned source acceptance unavailable")
    latest=api(f"repos/{REPO}/actions/runs?head_sha={SOURCE_SHA}&per_page=100")
    require(latest.get("total_count",101)<=100,"SUPER-AI1 ambiguous run history")
    verify_runs(latest["workflow_runs"],REGISTRY[BATCH])
    jobs=api(f"repos/{REPO}/actions/runs/{RUN_ID}/jobs?per_page=100")
    require(jobs.get("total_count")==2 and {j.get("name") for j in jobs["jobs"]}=={"reasoning","isolated-planner-ledger"}
            and all(j.get("status")=="completed" and j.get("conclusion")=="success" for j in jobs["jobs"]),
            "SUPER-AI1 required driver and ledger jobs not accepted")
    merged=api(f"repos/{REPO}/commits/{MERGE_FIXTURE}")
    require([p.get("sha") for p in merged.get("parents",[])]==[BASE_SHA,SOURCE_SHA],
            "SUPER-AI1 synthetic merge ancestry changed")
    pinned_file(WORKFLOW_PATH,SOURCE_SHA,WORKFLOW_BLOB)
    pinned_file(WORKFLOW_PATH,MERGE_FIXTURE,WORKFLOW_BLOB)
    sources=[]
    for path,blob,digest in SOURCES:
        data=pinned_file(path,SOURCE_SHA,blob)
        require(sha(data)==digest and pinned_file(path,MERGE_FIXTURE,blob)==data,
                "SUPER-AI1 reviewed source bytes changed")
        sources.append(body(data))
    expected=("-- SUPER-AI1.D.4.C2.B staging-only; default disabled, NOLOGIN.\n"
              "-- Generated from the two reviewed sources; never install in production.\nBEGIN;\n"+
              "\n".join(sources)+"COMMIT;\n").encode()
    data=exact_package(pinned_file(PATH,main_sha,BLOB))
    require(data==expected,"SUPER-AI1 package differs from reviewed sources")
    return {FILE:data}

def installed(history):
    require(VERSION not in history or history[VERSION]==NAME,"SUPER-AI1 migration version collision")
    return VERSION in history

def catalog_sql(present):
    # No customer data. Metadata and three private ledger counts only.
    baseline="""'target_ok',current_database()='postgres' AND session_user='postgres'
                   AND current_user='postgres' AND NOT pg_is_in_recovery(),
       'schema_present',to_regnamespace('sss_super_ai1_pilot') IS NOT NULL,
       'role_present',to_regrole('sss_super_ai1_runtime') IS NOT NULL"""
    if not present:
        return "SELECT jsonb_build_object("+baseline+");"
    return """SELECT jsonb_build_object("""+baseline+""",
       'schema_safe',EXISTS(SELECT 1 FROM pg_namespace n WHERE n.nspname='sss_super_ai1_pilot'
          AND pg_get_userbyid(n.nspowner)='postgres'
          AND has_schema_privilege('sss_super_ai1_runtime',n.oid,'USAGE')
          AND NOT has_schema_privilege('sss_super_ai1_runtime',n.oid,'CREATE')
          AND NOT has_schema_privilege('anon',n.oid,'USAGE,CREATE')
          AND NOT has_schema_privilege('authenticated',n.oid,'USAGE,CREATE')
          AND NOT has_schema_privilege('service_role',n.oid,'USAGE,CREATE')
          AND NOT EXISTS(SELECT 1 FROM aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) x
                        WHERE x.grantee NOT IN (n.nspowner,'sss_super_ai1_runtime'::regrole))),
       'role_safe',EXISTS(SELECT 1 FROM pg_roles r WHERE r.rolname='sss_super_ai1_runtime'
         AND NOT r.rolcanlogin AND NOT r.rolsuper AND NOT r.rolinherit AND NOT r.rolcreaterole
         AND NOT r.rolcreatedb AND NOT r.rolreplication AND NOT r.rolbypassrls
         AND NOT EXISTS(SELECT 1 FROM pg_auth_members m WHERE m.member=r.oid
                       OR (m.roleid=r.oid AND m.member<>'postgres'::regrole))),
       'tables',(SELECT jsonb_object_agg(c.relname,jsonb_build_object(
         'safe',c.relkind='r' AND c.relrowsecurity AND pg_get_userbyid(c.relowner)='postgres'
          AND NOT EXISTS(SELECT 1 FROM aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) x WHERE x.grantee<>c.relowner)
          AND NOT EXISTS(SELECT 1 FROM unnest(ARRAY['anon','authenticated','service_role','sss_super_ai1_runtime']) r
             WHERE has_table_privilege(r,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
             OR has_any_column_privilege(r,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')),
         'columns',(SELECT md5(string_agg(format('%s:%s:%s:%s',a.attname,format_type(a.atttypid,a.atttypmod),
               a.attnotnull,coalesce(pg_get_expr(d.adbin,d.adrelid),'')),'|' ORDER BY a.attnum))
               FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid=c.oid AND d.adnum=a.attnum
               WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped),
         'constraints',(SELECT md5(coalesce(string_agg(conname||':'||pg_get_constraintdef(oid),'|' ORDER BY conname),'')) FROM pg_constraint WHERE conrelid=c.oid),
         'indexes',(SELECT md5(coalesce(string_agg(pg_get_indexdef(indexrelid),'|' ORDER BY pg_get_indexdef(indexrelid)),'')) FROM pg_index WHERE indrelid=c.oid)
        )) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname='sss_super_ai1_pilot' AND c.relkind NOT IN ('i','I')),
       'functions',(SELECT jsonb_object_agg(p.proname,jsonb_build_object(
         'safe',pg_get_userbyid(p.proowner)='postgres' AND coalesce(p.proconfig @> ARRAY['search_path=""'],false)
          AND NOT has_function_privilege('anon',p.oid,'EXECUTE')
          AND NOT has_function_privilege('authenticated',p.oid,'EXECUTE')
          AND NOT has_function_privilege('service_role',p.oid,'EXECUTE')
          AND NOT EXISTS(SELECT 1 FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) x
                         WHERE x.grantee NOT IN (p.proowner,'sss_super_ai1_runtime'::regrole)),
         'definer',p.prosecdef,'runtime',has_function_privilege('sss_super_ai1_runtime',p.oid,'EXECUTE'),
         'signature',pg_get_function_identity_arguments(p.oid),'hash',md5(pg_get_functiondef(p.oid))))
        FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='sss_super_ai1_pilot'),
       'function_count',(SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='sss_super_ai1_pilot'),
       'external_acl_safe',NOT EXISTS(SELECT 1 FROM pg_namespace n WHERE n.nspname !~ '^pg_' AND n.nspname<>'information_schema'
           AND has_schema_privilege('sss_super_ai1_runtime',n.oid,'CREATE'))
         AND NOT EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
           WHERE n.nspname !~ '^pg_' AND n.nspname<>'information_schema' AND c.relkind IN ('r','v','m','p','f')
             AND has_schema_privilege('sss_super_ai1_runtime',n.oid,'USAGE')
             AND (has_table_privilege('sss_super_ai1_runtime',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
               OR has_any_column_privilege('sss_super_ai1_runtime',c.oid,'SELECT,INSERT,UPDATE,REFERENCES')))
         AND NOT EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
           WHERE n.nspname !~ '^pg_' AND n.nspname NOT IN ('information_schema','sss_super_ai1_pilot') AND p.prosecdef
             AND has_schema_privilege('sss_super_ai1_runtime',n.oid,'USAGE')
             AND has_function_privilege('sss_super_ai1_runtime',p.oid,'EXECUTE')),
       'inert',(SELECT count(*)=1 AND bool_and(singleton AND NOT enabled AND active_trial IS NULL AND NOT overrun)
                FROM sss_super_ai1_pilot.policy),
       'trials',(SELECT count(*) FROM sss_super_ai1_pilot.trials),
       'attempts',(SELECT count(*) FROM sss_super_ai1_pilot.attempts));"""

def validate_catalog(history,c):
    present=installed(history)
    require(c.get("target_ok") is True and c.get("schema_present") is present
            and c.get("role_present") is present,"SUPER-AI1 identity or partial installation")
    if present:
        require(all(c.get(k) is True for k in ("schema_safe","role_safe","external_acl_safe","inert"))
                and c.get("trials")==0 and c.get("attempts")==0,"SUPER-AI1 policy or ACL not inert")
        require(set(c.get("tables") or {})==TABLES and all(v.get("safe") is True for v in c["tables"].values()),
                "SUPER-AI1 private table contract changed")
        require(c.get("function_count")==len(ALL_FUNCTIONS) and set(c.get("functions") or {})==ALL_FUNCTIONS,
                "SUPER-AI1 private function contract changed")
        for name,f in c["functions"].items():
            require(f.get("safe") is True and f.get("runtime") is (name in RUNTIME_FUNCTIONS)
                    and f.get("definer") is (name in DEFINER_FUNCTIONS),
                    "SUPER-AI1 function authority changed")
    return {"installed":present,"catalog":c}

def state(env,history,cmd,read_json):
    authorize(cmd)
    # Check absence/partial state first so absent relations are never queried.
    baseline=validate_catalog(history if not installed(history) else {},
                              read_json(env,catalog_sql(False))) if not installed(history) else None
    if baseline is not None:
        return baseline
    presence=read_json(env,catalog_sql(False))
    require(all(presence.get(k) is True for k in ("target_ok","schema_present","role_present")),
            "SUPER-AI1 catalog/history mismatch")
    return validate_catalog(history,read_json(env,catalog_sql(True)))

def expected_pending(cmd,history,pending):
    authorize(cmd)
    require(pending==([] if installed(history) else [FILE]),"SUPER-AI1 unexpected pending scope")

def rehearse(env,history,files,pending,before,cmd,query,read_json,ledger):
    expected_pending(cmd,history,pending)
    require(ledger(env)==history and state(env,history,cmd,read_json)==before,"SUPER-AI1 state drift")
    if not pending:
        return before
    future=dict(history);future[VERSION]=NAME
    out=query(env,"BEGIN;\nSET LOCAL search_path=public,pg_catalog;\n"+body(exact_package(files[FILE]))+
              catalog_sql(True)+"\nROLLBACK;\n",label="SUPER-AI1 staging rollback rehearsal")
    expected=validate_catalog(future,json.loads(out.splitlines()[-1]))
    require(ledger(env)==history and state(env,history,cmd,read_json)==before,
            "SUPER-AI1 rollback failed to restore baseline")
    return expected

def preserve(expected,after):
    require(expected is not None and after.get("installed") is True and after==expected,
            "SUPER-AI1 post-APPLY catalog differs from rollback rehearsal")
