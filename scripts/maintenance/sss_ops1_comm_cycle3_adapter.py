"""One exact pre-app production OPS1 package; never accepts a mutable candidate."""
from __future__ import annotations

import hashlib
import json

REPO = "ctimaru/steel-sales-ai"
BATCH = "comm-cycle3-production-1867"
PR = 1867
BRANCH = "niki/comm-cycle3-a2-persistent-link"
SOURCE_SHA = "acb0b4f44d16fa9ec2abd4b65e0b8af05a62f2ff"
BASE_SHA = "b9c48b55bca0d3a409646230483608b1de5222f5"
VERSION = "20261221091000"
NAME = "comm_cycle3_customer_procurement_link"
FILE = f"{VERSION}_{NAME}.sql"
PATH = f"supabase/migrations/{FILE}"
BLOB = "2b8f5425519b9f4ae94afb3858820b8fa76c189e"
DIGEST = "225ad6887a1596f5da50329fde486c65ab3fbdddf60d38645553999b62df8b54"
BASELINE_BODY = "a39dba82732f98e8c12b180eb45a485b"
GATES = [
    [358887567, 'P0 Required Gate', '.github/workflows/p0-required-gate.yml', '80f41478fefc93bd8296187450ad9ef3bccf4e2a'],
    [396102467, 'FLOW1 Search to Supplier Response Acceptance', '.github/workflows/product-flow1-e2e.yml', 'c5a0f04784be729b3bf55667bf25b183fac5883d'],
    [379501427, 'DEMOTEST2.3 Chrome Real Multi-Account Acceptance', '.github/workflows/demotest2-3-chrome-auth.yml', '68990a9312bf66da5cfa2f4fa92d8edc2150afe4'],
    [431857632, 'COMPANY-UX2 Chrome Responsive Acceptance', '.github/workflows/company-ux2-responsive.yml', '93ed7d9eab3941ed01473ac818d299ab6f1754a2'],
    [379598113, 'PERF2.1 Mobile UX & Payload Acceptance', '.github/workflows/perf2-1-mobile-acceptance.yml', 'eec6409807a1ad8046bd4c2a630321c218594d8a'],
    [388781003, 'UI-SYSTEM2 Action Contrast Guard', '.github/workflows/ui-system2-action-contrast.yml', 'c632c7afe433a9c5c1f27707d97a5a75ca19a0a5'],
]
REGISTRY = {BATCH: dict(pr=PR, branch=BRANCH, accepted_sha=SOURCE_SHA, targets=["production"], gates=GATES)}
TOOLING = {
    ".github/workflows/sss-ops1-maintenance.yml",
    "scripts/maintenance/sss_ops1_runner.py",
    "scripts/maintenance/sss_ops1_comm_cycle3_adapter.py",
    "scripts/maintenance/test_sss_ops1_comm_cycle3_adapter.py",
    "docs/operations/comm-cycle3-protected-release.md",
}
ROLLBACK = """
DROP TRIGGER comm_cycle3_po_origin_guard ON public.buyer_purchase_order_drafts;
DROP FUNCTION public.comm_cycle3_link_customer_order(uuid,uuid);
DROP FUNCTION private.comm_cycle3_link_customer_order_impl(uuid,uuid);
DROP FUNCTION private.comm_cycle3_po_origin_guard();
DROP FUNCTION private.comm_cycle3_validate_customer_order(uuid,uuid,uuid);
DROP FUNCTION public.comm_cycle3_create_linked_campaign(uuid,uuid,text);
DROP TABLE public.comm_cycle3_customer_procurement_links;
"""
READBACK = """
SELECT jsonb_build_object(
 'legacy',(select md5(prosrc) from pg_proc where oid=to_regprocedure('private.rfqh7_link_commercial_order_impl(uuid,uuid)')),
 'table', to_regclass('public.comm_cycle3_customer_procurement_links') is not null,
 'rls', coalesce((select relrowsecurity from pg_class where oid=to_regclass('public.comm_cycle3_customer_procurement_links')),false),
 'trigger', exists(select 1 from pg_trigger where tgrelid='public.buyer_purchase_order_drafts'::regclass
   and tgname='comm_cycle3_po_origin_guard' and tgenabled='O'),
 'create_rpc', to_regprocedure('public.comm_cycle3_create_linked_campaign(uuid,uuid,text)') is not null,
 'link_rpc', to_regprocedure('public.comm_cycle3_link_customer_order(uuid,uuid)') is not null,
 'public_boundary',(
   select count(*)=2 and bool_and(not p.prosecdef and not has_function_privilege('anon',p.oid,'EXECUTE')
                     and has_function_privilege('authenticated',p.oid,'EXECUTE'))
   from pg_proc p where p.oid in (to_regprocedure('public.comm_cycle3_create_linked_campaign(uuid,uuid,text)'),
                                to_regprocedure('public.comm_cycle3_link_customer_order(uuid,uuid)'))
 )
);
"""


def require(ok, reason):
    if not ok:
        raise RuntimeError(reason)


def authorize(cmd):
    require(cmd.get("batch") == BATCH and cmd.get("sha") == SOURCE_SHA
            and cmd.get("target") == "production" and cmd.get("mode") in ("plan", "apply"),
            "COMM-CYCLE3 scope changed")


def verify_file(data):
    require(hashlib.sha256(data).hexdigest() == DIGEST
            and hashlib.sha1(("blob " + str(len(data)) + "\0").encode() + data).hexdigest() == BLOB,
            "COMM-CYCLE3 migration bytes changed")
    return data


def source_pr(api, main_sha):
    p = api(f"repos/{REPO}/pulls/{PR}")
    require(p.get("number") == PR and p.get("state") == "open" and p.get("draft") is True
            and p.get("merged") is False and p.get("mergeable") is True
            and p.get("head", {}).get("sha") == SOURCE_SHA and p["head"].get("ref") == BRANCH
            and p["head"].get("repo", {}).get("full_name") == REPO
            and p.get("base", {}).get("ref") == "main" and p["base"].get("sha") == main_sha
            and p["base"].get("repo", {}).get("full_name") == REPO,
            "COMM-CYCLE3 draft or protected base changed")
    # The reviewed head is based on BASE_SHA. Only the exact tooling-only
    # registration files may have advanced main before installation.
    base = api(f"repos/{REPO}/compare/{BASE_SHA}...{main_sha}")
    require(base.get("status") == "ahead" and base.get("behind_by") == 0
            and len(base.get("files", [])) == len(TOOLING)
            and {x["filename"] for x in base["files"]} == TOOLING,
            "COMM-CYCLE3 base drift: requalify before PLAN")


def qualified_runs(api):
    resp = api(f"repos/{REPO}/actions/runs?head_sha={SOURCE_SHA}&per_page=100")
    require(resp.get("total_count", 101) <= 100, "Ambiguous COMM-CYCLE3 CI history")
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
            "COMM-CYCLE3 must bind the successful exact P0 run")
    response=api(f"repos/{REPO}/actions/runs/{rid}/jobs?per_page=100")
    require(response.get("total_count",101)<=100 and any(j.get("name")=="required" and j.get("conclusion")=="success"
            for j in response.get("jobs",[])), "P0 required job absent")
    return hashlib.sha256(json.dumps(dict(batch=BATCH,sha=SOURCE_SHA,tooling=tooling,runs=proof),sort_keys=True).encode()).hexdigest()


def installed(history):
    require(VERSION not in history or history[VERSION] == NAME, "COMM-CYCLE3 version collision")
    require(all(v==VERSION or name!=NAME for v,name in history.items()), "COMM-CYCLE3 name collision")
    return VERSION in history


def expected_pending(cmd, history, pending):
    authorize(cmd)
    require(not installed(history) and pending==[FILE], "COMM-CYCLE3 requires one pending file")


def validate_catalog(catalog, present):
    require(catalog.get("legacy")==BASELINE_BODY, "RFQH7 live body changed; freeze migration")
    for k in ("table","rls","trigger","create_rpc","link_rpc","public_boundary"):
        require(catalog.get(k) is present, f"COMM-CYCLE3 unexpected catalog: {k}")
    return catalog


def state(env, history, cmd, read_json):
    authorize(cmd)
    present=installed(history)
    return dict(installed=present,catalog=validate_catalog(read_json(env,READBACK),present))


def rehearse(env, history, files, pending, before, cmd, query, read_json, ledger):
    expected_pending(cmd,history,pending)
    require(set(files)=={FILE} and ledger(env)==history and state(env,history,cmd,read_json)==before,
            "COMM-CYCLE3 rehearsal state drift")
    body=verify_file(files[FILE]).decode()
    data=query(env,"BEGIN; SET LOCAL lock_timeout='3s';\n"+READBACK+body+"\n"+READBACK+ROLLBACK+READBACK+"\nROLLBACK;",
               label="COMM-CYCLE3 rollback rehearsal")
    rows=[json.loads(line) for line in data.splitlines() if line.strip()]
    require(len(rows)==3 and validate_catalog(rows[0],False)==validate_catalog(rows[2],False)==before["catalog"]
            and ledger(env)==history and state(env,history,cmd,read_json)==before,
            "COMM-CYCLE3 rollback failed to restore catalog")
    return dict(installed=True,catalog=validate_catalog(rows[1],True))


def preserve(expected, after):
    require(expected is not None and after==expected and after.get("installed") is True,
            "COMM-CYCLE3 install differs from rollback rehearsal")


def independent_readback(env, history, cmd, read_json, ledger):
    require(installed(history) and ledger(env)==history,"COMM-CYCLE3 missing or changed ledger entry")
    return state(env,history,cmd,read_json)
