"""EXPERT1 — exact single-migration production batch on existing OPS1.

Production-only PLAN/APPLY for 20261229160000_expert1_price_requests.sql (PR #1879).
Rollback rehearsal drops EXPERT1 catalog objects and reverts platform_permissions area
without deleting unrelated commercial rows.
"""
from __future__ import annotations

import hashlib
import json
import re

REPO = "ctimaru/steel-sales-ai"
BATCH = "expert1-production-1879"
PR = 1879
COMMAND_ISSUES = (1879, 1881)
AGENT_COMMENT_USER_ID = 206951365
AGENT_LOGIN = "cursor[bot]"
BRANCH = "cursor/expert1-price-requests-7ee9"
SOURCE_SHA = "74979c3743a2da1c020e1b137fde20974ad0a892"
MERGE_SHA = "e659b6c6639b9f57c333035bc6682e0ac7997025"
VERSION = "20261229160000"
NAME = "expert1_price_requests"
FILE = "20261229160000_expert1_price_requests.sql"
PATH = "supabase/migrations/" + FILE
BLOB = "97ea730e8bd38a456926464ea9a1779dd3ff5f87"
DIGEST = "d4de2f308695bf5c4deaf46c39cf583155943cb62471a13099c23330a22e4361"
QUALIFIED_AUTH = "expert1-qualified-p0-flow1-sec1-v1"
QUALIFIED_RUNS = (
    (52554238310, 358887567, "P0 Required Gate"),
    (52554238221, 396102467, "FLOW1 Search to Supplier Response Acceptance"),
    (52554238208, 379577576, "SEC1 fail-closed anon RPC and published API compatibility"),
)
GATES = [
    [358887567, "P0 Required Gate", ".github/workflows/p0-required-gate.yml", "d6547d20ff9d435a82f3768dbebf761e0b8ad3aa"],
    [396102467, "FLOW1 Search to Supplier Response Acceptance", ".github/workflows/product-flow1-e2e.yml", "1cd86d4d0bf99ffa73eca2b3afc23e23a6ce7bff"],
    [379577576, "SEC1 Public RPC Privilege Boundary / Local Acceptance", ".github/workflows/sec1-public-rpc-security.yml", "de402c2a8c7cc7072131a3d1edbdc02462b8b438"],
    [388781003, "UI-SYSTEM2 Action Contrast Guard", ".github/workflows/ui-system2-action-contrast.yml", "c632c7afe433a9c5c1f27707d97a5a75ca19a0a5"],
]
REGISTRY = {
    BATCH: dict(
        pr=PR,
        branch=BRANCH,
        accepted_sha=SOURCE_SHA,
        targets=["production"],
        gates=GATES,
        command_issues=list(COMMAND_ISSUES),
    )
}


def agent_comment(cmd, comment_user, sender):
    return (
        cmd.get("batch") == BATCH
        and comment_user.get("id") == AGENT_COMMENT_USER_ID
        and comment_user.get("login") == AGENT_LOGIN
        and sender.get("id") == AGENT_COMMENT_USER_ID
        and sender.get("login") == AGENT_LOGIN
    )


CONTRACT_MARK = "price_requests.queue"
ROLLBACK_SUFFIX = """
DELETE FROM public.platform_role_permissions
 WHERE role_key = 'price_expert' OR permission_key LIKE 'price_requests.%';
DELETE FROM public.platform_staff_roles WHERE role_key = 'price_expert';
DELETE FROM public.platform_roles WHERE role_key = 'price_expert';
DELETE FROM public.platform_permissions WHERE area = 'price_requests';

ALTER TABLE public.platform_permissions DROP CONSTRAINT IF EXISTS platform_permissions_area_check;
ALTER TABLE public.platform_permissions ADD CONSTRAINT platform_permissions_area_check
  CHECK (area IN (
    'platform','registrations','discovery','claims','knowledge',
    'network_trust','tenant_access'
  ));

DROP TABLE IF EXISTS public.expert1_notifications CASCADE;
DROP TABLE IF EXISTS public.expert1_idempotency CASCADE;
DROP TABLE IF EXISTS public.expert1_events CASCADE;
DROP TABLE IF EXISTS public.expert1_recommendations CASCADE;
DROP TABLE IF EXISTS public.expert1_response_lines CASCADE;
DROP TABLE IF EXISTS public.expert1_response_versions CASCADE;
DROP TABLE IF EXISTS public.expert1_drafts CASCADE;
DROP TABLE IF EXISTS public.expert1_messages CASCADE;
DROP TABLE IF EXISTS public.expert1_assignments CASCADE;
DROP TABLE IF EXISTS public.expert1_price_request_lines CASCADE;
DROP TABLE IF EXISTS public.expert1_price_requests CASCADE;
DROP TABLE IF EXISTS public.expert1_module_settings CASCADE;

DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname LIKE 'expert1%'
  LOOP
    EXECUTE 'DROP FUNCTION IF EXISTS ' || r.sig || ' CASCADE';
  END LOOP;
END $$;
"""
PREINSTALL_READBACK_SQL = """SELECT jsonb_build_object(
  'module_table', false,
  'module_default_off', null,
  'status_invoker', false,
  'anon_definer_zero', true,
  'price_expert_role', false,
  'area_price_requests', false
);"""
READBACK_SQL = """SELECT jsonb_build_object(
  'module_table', true,
  'module_default_off', COALESCE((SELECT enabled FROM public.expert1_module_settings WHERE singleton), true) = false,
  'status_invoker', CASE WHEN NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN false
    ELSE EXISTS (
      SELECT 1 FROM pg_proc p
      WHERE p.oid = to_regprocedure('public.expert1_module_status()')
        AND NOT p.prosecdef
        AND has_function_privilege('anon', p.oid, 'EXECUTE'))
  END,
  'anon_definer_zero', CASE WHEN NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN true
    ELSE (
      SELECT count(*)::int FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.proname LIKE 'expert1%' AND p.prosecdef
        AND has_function_privilege('anon', p.oid, 'EXECUTE')) = 0
  END,
  'price_expert_role', EXISTS (
    SELECT 1 FROM public.platform_roles
    WHERE role_key = 'price_expert' AND status = 'active'),
  'area_price_requests', EXISTS (
    SELECT 1 FROM public.platform_permissions WHERE area = 'price_requests')
);"""


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def authorize(cmd):
    require(cmd.get("batch") == BATCH and cmd.get("sha") == SOURCE_SHA
            and cmd.get("target") == "production" and cmd.get("mode") in ("plan", "apply"),
            "EXPERT1 scope changed")


def verify_file(data):
    require(isinstance(data, bytes)
            and hashlib.sha256(data).hexdigest() == DIGEST
            and hashlib.sha1(("blob " + str(len(data)) + "\0").encode() + data).hexdigest() == BLOB,
            "EXPERT1 migration bytes differ")
    require(CONTRACT_MARK in data.decode("utf-8"), "EXPERT1 migration contract drift")
    return data


def merged_pr(api, main_sha):
    p = api(f"repos/{REPO}/pulls/{PR}")
    require(p.get("number") == PR and p.get("state") == "closed" and p.get("merged") is True
            and p.get("draft") is False and p.get("merge_commit_sha") == MERGE_SHA
            and p.get("head", {}).get("sha") == SOURCE_SHA and p["head"].get("ref") == BRANCH
            and p["head"].get("repo", {}).get("full_name") == REPO
            and p.get("base", {}).get("ref") == "main"
            and p["base"].get("repo", {}).get("full_name") == REPO,
            "EXPERT1 source must remain the merged qualified revision")
    ancestry = api(f"repos/{REPO}/compare/{MERGE_SHA}...{main_sha}")
    require(ancestry.get("status") in ("identical", "ahead") and ancestry.get("behind_by") == 0,
            "EXPERT1 merged revision absent from protected main")


def verify_qualified_run(api, run_id, workflow_id, name, tooling_sha):
    r = api(f"repos/{REPO}/actions/runs/{run_id}")
    require(r.get("id") == run_id and r.get("workflow_id") == workflow_id
            and r.get("head_sha") == SOURCE_SHA and r.get("head_branch") == BRANCH
            and r.get("event") == "pull_request" and r.get("run_attempt") == 1
            and r.get("status") == "completed" and r.get("conclusion") == "success"
            and r.get("repository", {}).get("full_name") == REPO
            and (r.get("head_repository") or {}).get("full_name") == REPO,
            f"Qualified CI missing or changed: {name}")
    jobs = api(f"repos/{REPO}/actions/runs/{run_id}/jobs?per_page=100")
    require(jobs.get("total_count", 101) <= 100, "Ambiguous EXPERT1 CI jobs")
    if workflow_id == 358887567:
        require(any(j.get("name") == "required" and j.get("conclusion") == "success" for j in jobs["jobs"]),
                "P0 required gate not verified on qualified head")


def qualified_evidence(cmd, api, tooling_sha):
    authorize(cmd)
    require(type(cmd.get("staging_run")) is int and cmd["staging_run"] > 0,
            "EXPERT1 production requires qualified CI run binding")
    ids = {run: (wid, label) for run, wid, label in QUALIFIED_RUNS}
    require(cmd["staging_run"] in ids, "EXPERT1 qualified run binding invalid")
    for run, wid, label in QUALIFIED_RUNS:
        verify_qualified_run(api, run, wid, label, tooling_sha)
    return hashlib.sha256(json.dumps(dict(batch=BATCH, sha=SOURCE_SHA, runs=list(QUALIFIED_RUNS),
                                         tooling=tooling_sha), sort_keys=True).encode()).hexdigest()


def candidate(cmd, main_sha, api, pinned_file, verify_runs):
    authorize(cmd)
    merged_pr(api, main_sha)
    runs = api(f"repos/{REPO}/actions/runs?head_sha={SOURCE_SHA}&per_page=100")
    require(runs.get("total_count", 101) <= 100, "Ambiguous EXPERT1 CI history")
    verify_runs(runs["workflow_runs"], REGISTRY[BATCH])
    for _, _, path, blob in GATES:
        pinned_file(path, SOURCE_SHA, blob)
    data = verify_file(pinned_file(PATH, SOURCE_SHA, BLOB))
    require(pinned_file(PATH, main_sha, BLOB) == data, "EXPERT1 migration differs on main")
    pinned_file("supabase/tests/expert1_price_requests.sql", SOURCE_SHA,
                "d1151a9826caf5680d92a7fdfd0dfde764ece58c")
    return {FILE: data}


def installed(history):
    require(VERSION not in history or history[VERSION] == NAME, "EXPERT1 version collision")
    require(all(v == VERSION or n != NAME for v, n in history.items()), "EXPERT1 name collision")
    return VERSION in history


def expected_pending(cmd, history, pending):
    authorize(cmd)
    require(cmd["mode"] in ("plan", "apply") and not installed(history) and pending == [FILE],
            "EXPERT1 requires exactly one pending migration")


def validate_catalog(catalog, present):
    require(isinstance(catalog, dict) and set(catalog) >= {
        "module_table", "module_default_off", "status_invoker",
        "anon_definer_zero", "price_expert_role", "area_price_requests"},
            "EXPERT1 catalog incomplete")
    if present:
        require(catalog["module_table"] is True and catalog["module_default_off"] is True
                and catalog["status_invoker"] is True and catalog["anon_definer_zero"] is True
                and catalog["price_expert_role"] is True and catalog["area_price_requests"] is True,
                "EXPERT1 install catalog mismatch")
    else:
        require(catalog["module_table"] is False and catalog["module_default_off"] is None
                and catalog["status_invoker"] is False and catalog["anon_definer_zero"] is True
                and catalog["price_expert_role"] is False and catalog["area_price_requests"] is False,
                "EXPERT1 pre-install catalog mismatch")
    return catalog


def readback_sql(env, read_json):
    has_table = read_json(env,
                         "SELECT to_jsonb(to_regclass('public.expert1_module_settings') IS NOT NULL);")
    return PREINSTALL_READBACK_SQL if not has_table else READBACK_SQL


def state(env, history, cmd, read_json):
    authorize(cmd)
    present = installed(history)
    catalog = validate_catalog(read_json(env, readback_sql(env, read_json)), present)
    return dict(installed=present, catalog=catalog)


def rehearse(env, history, files, pending, before, cmd, query, read_json, ledger):
    expected_pending(cmd, history, pending)
    require(set(files) == {FILE} and ledger(env) == history
            and state(env, history, cmd, read_json) == before, "EXPERT1 state drift")
    body = files[FILE].decode("utf-8")
    prelude = PREINSTALL_READBACK_SQL
    out = query(env,
                "BEGIN;\nSET LOCAL search_path = public, pg_catalog;\n"
                + prelude + "\n" + body + "\n" + READBACK_SQL + "\n"
                + ROLLBACK_SUFFIX + "\n" + prelude + "\nROLLBACK;\n",
                label="EXPERT1 rollback rehearsal")
    rows = [json.loads(line) for line in out.splitlines() if line.strip()]
    require(len(rows) == 3, "EXPERT1 rehearsal evidence incomplete")
    validate_catalog(rows[0], False)
    validate_catalog(rows[1], True)
    validate_catalog(rows[2], False)
    require(ledger(env) == history and state(env, history, cmd, read_json) == before,
            "EXPERT1 rollback rehearsal did not restore database state")
    return dict(installed=True, catalog=rows[1])


def preserve(expected, after):
    require(expected is not None and after.get("installed") is True and expected == after,
            "EXPERT1 install differs from rollback rehearsal")


def independent_readback(env, history, cmd, read_json, ledger):
    authorize(cmd)
    require(installed(history), "EXPERT1 migration absent after APPLY")
    verified = state(env, history, cmd, read_json)
    require(verified["installed"] is True and ledger(env) == history,
            "EXPERT1 readback state changed")
    return verified