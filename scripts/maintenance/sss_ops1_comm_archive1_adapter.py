"""One exact pre-app production OPS1 package; never accepts a mutable candidate."""
from __future__ import annotations

import hashlib
import json

REPO = "ctimaru/steel-sales-ai"
BATCH = "comm-archive1-production-1872"
PR = 1872
BRANCH = "niki/comm-archive1-operational-scope"
SOURCE_SHA = "b3acaef00b57ff1342a082253af689b7db1c35e9"
BASE_SHA = "d6389d4413a04d9f31253d07979e4bffba49ccda"
VERSION = "20261221134000"
NAME = "comm_archive1_operational_scope"
FILE = f"{VERSION}_{NAME}.sql"
PATH = f"supabase/migrations/{FILE}"
BLOB = "5bacdbbf264dd147b16710cc49d1b0a8a9664b03"
DIGEST = "bc8c697ba54b5e8b91c84ed5957c8e0018c4ebc477e1f2f34f23ffab6c51a5c3"
GATES = [
    [358887567, 'P0 Required Gate', '.github/workflows/p0-required-gate.yml', '80f41478fefc93bd8296187450ad9ef3bccf4e2a'],
    [431857632, 'COMPANY-UX2 Chrome Responsive Acceptance', '.github/workflows/company-ux2-responsive.yml', '93ed7d9eab3941ed01473ac818d299ab6f1754a2'],
]
REGISTRY = {BATCH: dict(pr=PR, branch=BRANCH, accepted_sha=SOURCE_SHA, targets=["production"], gates=GATES)}
TOOLING = {
    ".github/workflows/sss-ops1-maintenance.yml",
    "scripts/maintenance/sss_ops1_runner.py",
    "scripts/maintenance/sss_ops1_comm_archive1_adapter.py",
    "scripts/maintenance/test_sss_ops1_comm_archive1_adapter.py",
}
TABLES = (
    "companies", "contacts", "conversations", "messages", "rfqs", "offers", "orders",
    "rfq_lines", "offer_lines", "order_lines", "commercial_threads", "commercial_observations",
    "commercial_review_queue", "comm_deal_events",
)
WRITE_TABLES = ("rfqs", "offers", "orders")
ARCHIVE_TABLE = "public.commercial_archived_records"
ROLLBACK = "\n".join(
    [f"DROP POLICY commercial_archive_active_customer_write ON public.{table};" for table in WRITE_TABLES]
    + [f"DROP POLICY commercial_archive_active ON public.{table};" for table in TABLES]
    + [f"DROP TABLE {ARCHIVE_TABLE};"]
)
READBACK = f"""
SELECT jsonb_build_object(
 'table', to_regclass('{ARCHIVE_TABLE}') is not null,
 'rls', coalesce((select relrowsecurity from pg_class where oid=to_regclass('{ARCHIVE_TABLE}')),false),
 'active_policies', (select count(*) from pg_policies where schemaname='public' and policyname='commercial_archive_active'
    and tablename in ({",".join(repr(x) for x in TABLES)}) and permissive='RESTRICTIVE' and roles='{{authenticated}}' and cmd='ALL'),
 'write_policies', (select count(*) from pg_policies where schemaname='public' and policyname='commercial_archive_active_customer_write'
    and tablename in ({",".join(repr(x) for x in WRITE_TABLES)}) and permissive='RESTRICTIVE' and roles='{{authenticated}}' and cmd='ALL'),
 'isolated_acl', coalesce(
    has_column_privilege('authenticated', to_regclass('{ARCHIVE_TABLE}'), 'entity_id','SELECT')
    and not has_column_privilege('authenticated', to_regclass('{ARCHIVE_TABLE}'), 'archive_group','SELECT')
    and not has_table_privilege('authenticated', to_regclass('{ARCHIVE_TABLE}'), 'INSERT,UPDATE,DELETE')
    and not has_table_privilege('anon', to_regclass('{ARCHIVE_TABLE}'), 'SELECT,INSERT,UPDATE,DELETE')
    and has_table_privilege('service_role', to_regclass('{ARCHIVE_TABLE}'), 'INSERT')
    and has_table_privilege('service_role', to_regclass('{ARCHIVE_TABLE}'), 'DELETE'),
    false
 ),
 'core_invoker', (select count(*)=3 and bool_and(not p.prosecdef) from pg_proc p
    where p.oid in (
      to_regprocedure('public.comm_deals2_index(uuid,text,text,text,integer,integer)'),
      to_regprocedure('public.commercial_dashboard_metrics()'),
      to_regprocedure('public.p1_normalized_commercial_explorer(uuid,text,text,text,text,integer,integer)')
    )),
 'immutable_audit', exists(select from pg_trigger where tgrelid=to_regclass('public.commercial_identity_resolutions')
    and tgname='commercial_identity_resolutions_immutable' and tgenabled='O')
);
"""


def require(ok, reason):
    if not ok:
        raise RuntimeError(reason)


def authorize(cmd):
    require(cmd.get("batch") == BATCH and cmd.get("sha") == SOURCE_SHA
            and cmd.get("target") == "production" and cmd.get("mode") in ("plan", "apply"),
            "COMM-ARCHIVE1 scope changed")


def verify_file(data):
    require(hashlib.sha256(data).hexdigest() == DIGEST
            and hashlib.sha1(("blob " + str(len(data)) + "\0").encode() + data).hexdigest() == BLOB,
            "COMM-ARCHIVE1 migration bytes changed")
    return data


def source_pr(api, main_sha):
    p = api(f"repos/{REPO}/pulls/{PR}")
    require(p.get("number") == PR and p.get("state") == "open" and p.get("draft") is True
            and p.get("merged") is False and p.get("mergeable") is True
            and p.get("head", {}).get("sha") == SOURCE_SHA and p["head"].get("ref") == BRANCH
            and p["head"].get("repo", {}).get("full_name") == REPO
            and p.get("base", {}).get("ref") == "main" and p["base"].get("sha") == main_sha
            and p["base"].get("repo", {}).get("full_name") == REPO,
            "COMM-ARCHIVE1 draft or protected base changed")
    # The reviewed head is based on BASE_SHA. Only the exact tooling-only
    # registration files may have advanced main before installation.
    base = api(f"repos/{REPO}/compare/{BASE_SHA}...{main_sha}")
    require(base.get("status") == "ahead" and base.get("behind_by") == 0
            and len(base.get("files", [])) == len(TOOLING)
            and {x["filename"] for x in base["files"]} == TOOLING,
            "COMM-ARCHIVE1 base drift: requalify before PLAN")


def qualified_runs(api):
    resp = api(f"repos/{REPO}/actions/runs?head_sha={SOURCE_SHA}&per_page=100")
    require(resp.get("total_count", 101) <= 100, "Ambiguous COMM-ARCHIVE1 CI history")
    return resp["workflow_runs"]


def candidate(cmd, main_sha, api, pinned_file, verify_runs):
    authorize(cmd)
    source_pr(api, main_sha)
    verify_runs(qualified_runs(api), REGISTRY[BATCH])
    for _, _, path, blob in GATES:
        pinned_file(path, SOURCE_SHA, blob)
    return {FILE:verify_file(pinned_file(PATH,SOURCE_SHA,BLOB))}


def qualified_evidence(cmd, api, tooling, verify_runs):
    authorize(cmd)
    rows=qualified_runs(api)
    verify_runs(rows, REGISTRY[BATCH])
    trusted = {(gid,name,path) for gid,name,path,_ in GATES}
    proof={}
    for run in sorted(rows,key=lambda r:(r.get("created_at",""),r.get("run_attempt",0),r["id"])):
        key=(run.get("workflow_id"),run.get("name"),run.get("path","").split("@",1)[0])
        if (key in trusted and run.get("head_sha")==SOURCE_SHA and run.get("head_branch")==BRANCH
            and run.get("event")=="pull_request"
            and (run.get("repository") or {}).get("full_name")==REPO
            and (run.get("head_repository") or {}).get("full_name")==REPO):
            proof[key[0]]=[run["id"],run.get("run_attempt",1)]
    rid=cmd.get("staging_run")
    require(proof.get(358887567,[None])[0]==rid and type(rid) is int,
            "COMM-ARCHIVE1 must bind the successful exact P0 run")
    response=api(f"repos/{REPO}/actions/runs/{rid}/jobs?per_page=100")
    require(response.get("total_count",101)<=100 and any(j.get("name")=="required" and j.get("conclusion")=="success"
            for j in response.get("jobs",[])), "P0 required job absent")
    return hashlib.sha256(json.dumps(dict(batch=BATCH,sha=SOURCE_SHA,tooling=tooling,runs=proof),sort_keys=True).encode()).hexdigest()


def installed(history):
    require(VERSION not in history or history[VERSION] == NAME, "COMM-ARCHIVE1 version collision")
    require(all(v==VERSION or name!=NAME for v,name in history.items()), "COMM-ARCHIVE1 name collision")
    return VERSION in history


def expected_pending(cmd, history, pending):
    authorize(cmd)
    require(not installed(history) and pending==[FILE], "COMM-ARCHIVE1 requires one pending file")


def validate_catalog(catalog, present):
    require(catalog.get("core_invoker") is True and catalog.get("immutable_audit") is True,
            "COMM-ARCHIVE1 existing commercial protections changed")
    for k in ("table", "rls", "isolated_acl"):
        require(catalog.get(k) is present, f"COMM-ARCHIVE1 unexpected catalog: {k}")
    for k, expected in (("active_policies",len(TABLES)),("write_policies",len(WRITE_TABLES))):
        require(catalog.get(k) == (expected if present else 0), f"COMM-ARCHIVE1 unexpected catalog: {k}")
    return catalog


def state(env, history, cmd, read_json):
    authorize(cmd)
    present=installed(history)
    return dict(installed=present,catalog=validate_catalog(read_json(env,READBACK),present))


def rehearse(env, history, files, pending, before, cmd, query, read_json, ledger):
    expected_pending(cmd,history,pending)
    require(set(files)=={FILE} and ledger(env)==history and state(env,history,cmd,read_json)==before,
            "COMM-ARCHIVE1 rehearsal state drift")
    body=verify_file(files[FILE]).decode()
    data=query(env,"BEGIN; SET LOCAL lock_timeout='3s';\n"+READBACK+body+"\n"+READBACK+ROLLBACK+READBACK+"\nROLLBACK;",
               label="COMM-ARCHIVE1 rollback rehearsal")
    rows=[json.loads(line) for line in data.splitlines() if line.strip()]
    require(len(rows)==3 and validate_catalog(rows[0],False)==validate_catalog(rows[2],False)==before["catalog"]
            and ledger(env)==history and state(env,history,cmd,read_json)==before,
            "COMM-ARCHIVE1 rollback failed to restore catalog")
    return dict(installed=True,catalog=validate_catalog(rows[1],True))


def preserve(expected, after):
    require(expected is not None and after==expected and after.get("installed") is True,
            "COMM-ARCHIVE1 install differs from rollback rehearsal")


def independent_readback(env, history, cmd, read_json, ledger):
    require(installed(history) and ledger(env)==history,"COMM-ARCHIVE1 missing or changed ledger entry")
    return state(env,history,cmd,read_json)
