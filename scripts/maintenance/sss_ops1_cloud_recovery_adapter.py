"""Exact Cloud Recovery reader admission; no crawl or data mutation."""
from __future__ import annotations

import hashlib
import json
import re

from sss_ops1_autofeed5_adapter import validate_environment

REPO = "ctimaru/steel-sales-ai"
BATCH = "crawler-cloud-reader-1833"
PR = 1833
BRANCH = "feat/crawler-recovery1-cloud-runtime"
SOURCE_SHA = "18badffc3d42284b8ff55f3e61e3c7d6f6c3fda3"
VERSION = "20261215103801"
# Exact successful original staging install; used only as historical
# evidence, never as current production authorization.
ORIGINAL_APPLY_RUN = 49527534846
ORIGINAL_TOOLING = "e732d08719571d0e9bda64cbaa6a5e09b2ada71e"
ORIGINAL_MANIFEST = "4857ee7c6e7d82a67188d97d3595726f52c3bb15905b385ee718a0e45d702d4d"
READBACK_AUTH = "cloud-reader-staging-installed-readback-v1"
NAME = "crawler_recovery1_cloud_reader"
FILE = VERSION+"_"+NAME+".sql"
PATH = "supabase/migrations/"+FILE
BLOB = "025ecb9c1d04c4251a6b3cffe550e91711ff802a"
DIGEST = "7303662e61e2c5ac29b840794621c35ec82582dedd52cbc16f53436f81ffefc2"
GATES = [
    [358887567,"P0 Required Gate",".github/workflows/p0-required-gate.yml","80f41478fefc93bd8296187450ad9ef3bccf4e2a"],
    [414524337,"NET-IT-AUTO2 — Hourly first-party identity review",".github/workflows/net-it-auto2-reviewer.yml","f2814f358b723acc2e19c03acf08d78438602f91"],
    [390546333,"SUPA-LEDGER1 — Global Migration History Audit (read-only)",".github/workflows/supa-ledger1-history-audit.yml","69f1df9ec32d5b7df828b37ae6371829581e68b6"],
    [431857632,"COMPANY-UX2 Chrome Responsive Acceptance",".github/workflows/company-ux2-responsive.yml","93ed7d9eab3941ed01473ac818d299ab6f1754a2"],
]
REGISTRY = {BATCH:dict(pr=PR,branch=BRANCH,accepted_sha=SOURCE_SHA,targets=["staging","production"],gates=GATES)}
PRIVATE = "private.net_it_auto2_cloud_recovery_manifest()"
PUBLIC = "public.net_it_auto2_cloud_recovery_manifest()"
BODY = {PRIVATE:"b661c97a8d97222f720cece9f6a12767",PUBLIC:"38dfcdff283cc9ad41628c07475ae070"}
OWNER_ACL = "{postgres=arwdDxtm/postgres}"
SERVICE_ACL = "{postgres=arwdDxtm/postgres,service_role=arwdDxtm/postgres}"
ROUTINE_ACL = "{postgres=X/postgres,service_role=X/postgres}"
# Observed both hosted catalogs, 15 Dec. Only historical ledgers and the
# already-known candidate column shape differ; do not create substitute data.
RELATIONS = {
 "private.net_it_seed1_policy":("1a4f9dfe7a9773cdd7f718d56b763061",OWNER_ACL),
 "private.net_it_seed1_domains":("07450eccbfcb44be2ce09470e05822dc",OWNER_ACL),
 "private.net_it_auto2_discards":("11640b33b37420ac30d3bb146f764778",OWNER_ACL),
 "private.net_it_auto2_evidence":("abaa58aba51a305b6d6440508eb90096",OWNER_ACL),
 "private.net_it_overture_provenance":("b0364e11d510567a03fcc167c6fb18f2","{postgres=arwdDxtm/postgres,service_role=r/postgres}"),
 "private.net_it_seed1_index_sources":("c3ff57d2beedd7a489e42d2c001756d5",OWNER_ACL),
 "public.network_company_discovery_runs":("e57fd2caa9da79ac2b4c3e00124ad254",SERVICE_ACL),
 "public.network_netfast3_suppressed_domains":("e4e5e2367f13467fd556340628b76d5d",SERVICE_ACL),
 "public.network_companies":("7fe7a33a0eeff6e63c80488792e09c39","{postgres=arwdDxtm/postgres,service_role=arwdDxtm/postgres,authenticated=r/postgres}"),
}
HISTORY = {
 "private.net_it_mass11c_recovery_attempts":"36bb5db76d46c4be7f3ac610497362cf",
 "private.net_it_mass11g_recovery_attempts":"560c58be7da742174604a8ae8c078ac7",
 "private.net_it_overture4_recovery_attempts":"09f5f39f4d1054cee23d6ef6c46c6fee",
}
GUARDS = {
 "private.net_it_seed1_policy_active()":dict(body="255268eb4269647703c9573d0d27f17b",owner="postgres",acl="{postgres=X/postgres}",definer=True,volatility="s"),
 "private.net_it_legal_name_quality_ok(text)":dict(body="a452bc8d4d7c1a43fe9a415e28b6856e",owner="postgres",acl="{postgres=X/postgres}",definer=False,volatility="i"),
 "auth.jwt()":dict(body="2db09c3fc855ba90e71d3ae28cfadae3",owner="supabase_auth_admin",acl="{=X/supabase_auth_admin,postgres=X/supabase_auth_admin,supabase_auth_admin=X/supabase_auth_admin,dashboard_user=X/supabase_auth_admin}",definer=False,volatility="s"),
}
CANDIDATES = "public.network_company_discovery_candidates"
DEFAULTS = [dict(schema="public",acl="{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}")]


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def authorize(cmd):
    require(cmd.get("batch")==BATCH and cmd.get("sha")==SOURCE_SHA
            and cmd.get("target") in ("staging","production")
            and cmd.get("mode") in ("plan","apply","readback"),
            "Cloud reader scope changed")
    if cmd["mode"]=="readback":
        require(cmd["target"]=="staging" and all(cmd.get(k) is None
                for k in ("staging_run","plan_run","manifest")),
                "Cloud reader readback cannot authorize APPLY")
    if cmd["target"]=="production":
        require(type(cmd.get("staging_run")) is int and cmd["staging_run"]>0,
                "Cloud reader requires verified staging receipt")


def verify_file(data):
    require(isinstance(data,bytes) and hashlib.sha256(data).hexdigest()==DIGEST
            and hashlib.sha1(("blob "+str(len(data))+"\0").encode()+data).hexdigest()==BLOB,
            "Cloud reader immutable migration differs")
    return data


def candidate(cmd,main_sha,api,pinned_file,verify_runs):
    authorize(cmd)
    p=api(f"repos/{REPO}/pulls/{PR}")
    require(p.get("number")==PR and p.get("state")=="closed" and p.get("merged") is True
            and p.get("draft") is False and p.get("head",{}).get("sha")==SOURCE_SHA
            and p["head"].get("ref")==BRANCH and p["head"].get("repo",{}).get("full_name")==REPO
            and p.get("base",{}).get("ref")=="main" and p["base"].get("repo",{}).get("full_name")==REPO,
            "Cloud reader source must be merged unchanged")
    merged=p.get("merge_commit_sha") or ""
    require(re.fullmatch(r"[a-f0-9]{40}",merged),"Cloud reader merge receipt absent")
    for sha in (SOURCE_SHA,merged):
        ancestry=api(f"repos/{REPO}/compare/{sha}...{main_sha}")
        require(ancestry.get("status") in ("identical","ahead") and ancestry.get("behind_by")==0,
                "Cloud reader revision absent from main")
    if cmd["target"]=="production":
        validate_environment(api)
    runs=api(f"repos/{REPO}/actions/runs?head_sha={SOURCE_SHA}&per_page=100")
    require(runs.get("total_count",101)<=100,"Cloud reader ambiguous CI evidence")
    verify_runs(runs["workflow_runs"],REGISTRY[BATCH])
    for _,_,path,blob in GATES:
        pinned_file(path,SOURCE_SHA,blob)
    data=verify_file(pinned_file(PATH,SOURCE_SHA,BLOB))
    require(pinned_file(PATH,main_sha,BLOB)==data,"Cloud reader differs on main")
    # Ensure that the actual recovery-preview workflow still matches the
    # qualified source at the point of installation.
    pinned_file(GATES[1][2],main_sha,GATES[1][3])
    return {FILE:data}


def installed(history):
    require(VERSION not in history or history[VERSION]==NAME,"Cloud reader version collision")
    require(all(v==VERSION or name!=NAME for v,name in history.items()),"Cloud reader name collision")
    return VERSION in history


def expected_pending(cmd,history,pending):
    authorize(cmd)
    require(cmd["mode"] in ("plan","apply") and not installed(history) and list(pending)==[FILE],
            "Cloud reader requires exactly one new migration")


def quoted(names):
    return ",".join("'"+n+"'" for n in names)


def catalog_sql():
    return """SELECT jsonb_build_object(
 'target_ok',current_database()='postgres' AND session_user='postgres'
   AND current_user='postgres' AND NOT pg_is_in_recovery(),
 'service_schema',has_schema_privilege('service_role','private','USAGE'),
 'relations',(select jsonb_object_agg(name,case when c.oid is null then null else jsonb_build_object(
   'cols',(select md5(string_agg(a.attname||':'||format_type(a.atttypid,a.atttypmod),'|' order by a.attnum))
          from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
   'owner',pg_get_userbyid(c.relowner),'rls',c.relrowsecurity,'acl',c.relacl::text) end)
   from unnest(array["""+quoted((*RELATIONS,*HISTORY,CANDIDATES))+"""]) name left join pg_class c on c.oid=to_regclass(name)),
 'guards',(select jsonb_object_agg(name,case when p.oid is null then null else jsonb_build_object(
   'body',md5(p.prosrc),'owner',pg_get_userbyid(p.proowner),'acl',p.proacl::text,
   'definer',p.prosecdef,'volatility',p.provolatile) end)
   from unnest(array["""+quoted(GUARDS)+"""]) name left join pg_proc p on p.oid=to_regprocedure(name)),
 'defaults',(select coalesce(jsonb_agg(jsonb_build_object('schema',n.nspname,'acl',d.defaclacl::text)
                order by n.nspname),'[]'::jsonb) from pg_default_acl d left join pg_namespace n on n.oid=d.defaclnamespace
   where pg_get_userbyid(d.defaclrole)='postgres' and d.defaclobjtype='f'
      and (n.nspname in ('private','public') or d.defaclnamespace=0)),
 'new',(select jsonb_object_agg(name,case when p.oid is null then null else jsonb_build_object(
   'body',md5(p.prosrc),'owner',pg_get_userbyid(p.proowner),'acl',p.proacl::text,
   'definer',p.prosecdef,'volatility',p.provolatile,'config',p.proconfig,
   'language',l.lanname,'returns',pg_get_function_result(p.oid),'set_returning',p.proretset,
   'anon',has_function_privilege('anon',p.oid,'EXECUTE'),
   'authenticated',has_function_privilege('authenticated',p.oid,'EXECUTE'),
   'service',has_function_privilege('service_role',p.oid,'EXECUTE')) end)
   from unnest(array["""+quoted((PRIVATE,PUBLIC))+"""]) name left join pg_proc p on p.oid=to_regprocedure(name)
   left join pg_language l on l.oid=p.prolang)
 );"""


def expected_relation(cols,acl,rls=True):
    return dict(cols=cols,acl=acl,rls=rls,owner="postgres")


def expected_relations(target):
    result={name:expected_relation(cols,acl) for name,(cols,acl) in RELATIONS.items()}
    result[CANDIDATES]=expected_relation(
        "7ba3e2480020fe148b3856d066f7418b" if target=="staging" else "7806e6ea784769dc58e9afcd954bf152",SERVICE_ACL)
    result.update({name:None if target=="staging" else expected_relation(cols,OWNER_ACL,False)
                   for name,cols in HISTORY.items()})
    return result


def expected_routines(present):
    return {name:dict(body=BODY[name],owner="postgres",acl=ROUTINE_ACL,
                definer=name==PRIVATE,volatility="s",config=['search_path=""'],
                language="plpgsql" if name==PRIVATE else "sql",returns="jsonb",
                set_returning=False,anon=False,authenticated=False,service=True)
            if present else None for name in BODY}


def validate_catalog(c,target,present):
    require(isinstance(c,dict) and set(c)=={"target_ok","service_schema","relations","guards","defaults","new"},
            "Cloud reader catalog incomplete")
    require(c["target_ok"] is True and c["service_schema"] is True and c["defaults"]==DEFAULTS,
            "Cloud reader target or default grants changed")
    require(c["relations"]==expected_relations(target) and c["guards"]==GUARDS,
            "Cloud reader dependency or privileges changed")
    require(c["new"]==expected_routines(present),"Cloud reader definition, grant or ledger drift")
    return c


# Only the aggregate result crosses the protected connection. No claim,
# correction, data persistence, or network crawl in the migration runner.
READBACK = """SET LOCAL request.jwt.claims = '{"role":"service_role"}';
SET LOCAL ROLE service_role;
WITH r AS MATERIALIZED (SELECT public.net_it_auto2_cloud_recovery_manifest() AS v)
SELECT jsonb_build_object('contract',v->>'contract','status',v->>'status',
  'count',jsonb_array_length(v->'items')) FROM r;"""


def validate_readback(value,target):
    require(isinstance(value,dict) and set(value)=={"contract","status","count"}
            and value["contract"]=="net-it-auto2-cloud-recovery-v1"
            and type(value["count"]) is int and 0<=value["count"]<=12,
            "Cloud reader aggregate contract changed")
    if target=="staging":
        require(value["status"]=="history_unavailable" and value["count"]==0,
                "Cloud reader staging history must remain held")
    else:
        require((value["status"]=="ready" and value["count"]>0)
                or (value["status"]=="empty" and value["count"]==0),
                "Cloud reader production is not ready for preview")


def state(env,history,cmd,read_json):
    authorize(cmd)
    present=installed(history)
    catalog=validate_catalog(read_json(env,catalog_sql()),cmd["target"],present)
    if present:
        validate_readback(read_json(env,READBACK),cmd["target"])
    return dict(installed=present,catalog=catalog)


def rehearse(env,history,files,pending,before,cmd,query,read_json,ledger):
    expected_pending(cmd,history,pending)
    require(set(files)=={FILE} and ledger(env)==history
            and state(env,history,cmd,read_json)==before,"Cloud reader state changed")
    data=verify_file(files[FILE])
    out=query(env,"BEGIN;\nSET LOCAL search_path=public,pg_catalog;\n"+data.decode("utf8")+
              "\n"+catalog_sql()+"\n"+READBACK+"\nROLLBACK;\n",label="Cloud reader rollback rehearsal")
    rows=[json.loads(line) for line in out.splitlines() if line.strip()]
    require(len(rows)==2,"Cloud reader rehearsal evidence incomplete")
    catalog=validate_catalog(rows[0],cmd["target"],True)
    validate_readback(rows[1],cmd["target"])
    require({k:v for k,v in catalog.items() if k!="new"}==
            {k:v for k,v in before["catalog"].items() if k!="new"} and ledger(env)==history
            and state(env,history,cmd,read_json)==before,"Cloud reader rollback or dependency drift")
    return dict(installed=True,catalog=catalog)


def preserve(expected,after):
    require(expected is not None and after.get("installed") is True and expected==after,
            "Cloud reader install differs from rollback rehearsal")


def check_original_apply(p):
    require(isinstance(p,dict) and p.get("schema")==1
            and p.get("run_id")==ORIGINAL_APPLY_RUN
            and p.get("tooling")==ORIGINAL_TOOLING
            and p.get("batch")==BATCH and p.get("sha")==SOURCE_SHA
            and p.get("target")=="staging" and p.get("mode")=="apply"
            and p.get("result")=="verified" and p.get("manifest")==ORIGINAL_MANIFEST
            and p.get("versions")==[VERSION] and p.get("pending")==[VERSION]
            and p.get("history_count")==505,
            "Cloud reader original staging APPLY evidence differs")


def installed_evidence(env,cmd,read_json,ledger):
    authorize(cmd)
    require(cmd["mode"]=="readback" and cmd["target"]=="staging",
            "Cloud reader installed evidence is staging read-only")
    history=ledger(env)
    require(installed(history),"Cloud reader installed migration absent")
    verified=state(env,history,cmd,read_json)
    require(verified["installed"] is True and ledger(env)==history,
            "Cloud reader installed state changed during readback")
    # Returned only to the protected runner, never emitted as raw history.
    return dict(history=history,installed=verified)


def check_readback_receipt(p,tooling,run_id):
    require(isinstance(p,dict) and p.get("schema")==1
            and type(run_id) is int and run_id>0 and p.get("run_id")==run_id
            and p.get("tooling")==tooling and p.get("batch")==BATCH
            and p.get("sha")==SOURCE_SHA and p.get("target")=="staging"
            and p.get("mode")=="readback" and p.get("result")=="installed_verified"
            and p.get("authorization")==READBACK_AUTH and p.get("apply_authorized") is False
            and p.get("versions")==[VERSION] and p.get("pending")==[]
            and type(p.get("history_count")) is int and p["history_count"]>=505
            and p.get("source_apply_run")==ORIGINAL_APPLY_RUN
            and p.get("source_apply_manifest")==ORIGINAL_MANIFEST
            and all(isinstance(p.get(k),str) and re.fullmatch(r"[a-f0-9]{64}",p[k])
                    for k in ("manifest","source_apply_digest","installed_state_digest")),
            "Cloud reader current-main installed-state receipt required")
