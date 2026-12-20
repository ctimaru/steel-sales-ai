"""COMM-CYCLE2.D.2.A — exact single-migration production batch on existing OPS1.

Production-only PLAN/APPLY for 20261220103000_comm_cycle2d_negotiation_log.sql.
Rollback rehearsal restores the COMM-CYCLE2.B action constraint and drops the RPC
without deleting rows from public.comm_deal_events.
"""
from __future__ import annotations

import hashlib
import json
import re

REPO = "ctimaru/steel-sales-ai"
BATCH = "comm-cycle2d-production-1855"
PR = 1855
BRANCH = "cursor/comm-cycle2d-negotiation-workspace-4f8e"
SOURCE_SHA = "e46f232ea607d3c4be855a96f9b6e8b9a4ccc3ee"
MERGE_SHA = "050a92e930e6d97c764164f34e70ecb2a84ef2d1"
VERSION = "20261220103000"
NAME = "comm_cycle2d_negotiation_log"
FILE = "20261220103000_comm_cycle2d_negotiation_log.sql"
PATH = "supabase/migrations/" + FILE
BLOB = "f2f53f947cc109baf6e847acdc8c1f91c07a6dba"
DIGEST = "c8e97ba43123ab021ff2cd470c4ee4cbf47355aeadcfb456894a0d4f76c04234"
QUALIFIED_AUTH = "comm-cycle2d-qualified-p0-flow1-sec1-v1"
# Independent qualified CI on PR head (P0 required, FLOW1, SEC1).
QUALIFIED_RUNS = (
    (50619610015, 358887567, "P0 Required Gate"),
    (50619609977, 396102467, "FLOW1 Search to Supplier Response Acceptance"),
    (50619609994, 379577576, "SEC1 fail-closed anon RPC and published API compatibility"),
)
GATES = [
    [358887567, "P0 Required Gate", ".github/workflows/p0-required-gate.yml", "80f41478fefc93bd8296187450ad9ef3bccf4e2a"],
    [396102467, "FLOW1 Search to Supplier Response Acceptance", ".github/workflows/product-flow1-e2e.yml", "1568ede76b2dfa50924601bc5b28d0fb168d7b38"],
    [379577576, "SEC1 Public RPC Privilege Boundary / Local Acceptance", ".github/workflows/sec1-public-rpc-security.yml", "de402c2a8c7cc7072131a3d1edbdc02462b8b438"],
    [388781003, "UI-SYSTEM2 Action Contrast Guard", ".github/workflows/ui-system2-action-contrast.yml", "c632c7afe433a9c5c1f27707d97a5a75ca19a0a5"],
]
REGISTRY = {BATCH: dict(pr=PR, branch=BRANCH, accepted_sha=SOURCE_SHA, targets=["production"], gates=GATES)}
CONSTRAINT_2D = "negotiation_note', 'negotiation_counter"
ROLLBACK_SUFFIX = """
DROP FUNCTION IF EXISTS public.comm_cycle2d_log(uuid, uuid, text, text, timestamptz);
ALTER TABLE public.comm_deal_events DROP CONSTRAINT IF EXISTS comm_deal_events_action_check;
ALTER TABLE public.comm_deal_events ADD CONSTRAINT comm_deal_events_action_check CHECK (action IN (
  'take_charge', 'offer_sent', 'offer_accepted', 'order_registered',
  'order_confirmed', 'order_status', 'close_lost', 'reopen',
  'offer_prepared', 'offer_revised', 'offer_edited'
));
"""
READBACK_SQL = """SELECT jsonb_build_object(
  'fn', EXISTS (
    SELECT 1 FROM pg_proc p
    WHERE p.oid = to_regprocedure('public.comm_cycle2d_log(uuid,uuid,text,text,timestamptz)')
      AND p.prosecdef AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
      AND has_function_privilege('authenticated', p.oid, 'EXECUTE')),
  'constraint', COALESCE((
    SELECT pg_get_constraintdef(c.oid) FROM pg_constraint c
    JOIN pg_class r ON r.oid = c.conrelid
    WHERE r.relname = 'comm_deal_events' AND c.conname = 'comm_deal_events_action_check'), ''),
  'events', (SELECT count(*)::bigint FROM public.comm_deal_events)
);"""


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def authorize(cmd):
    require(cmd.get("batch") == BATCH and cmd.get("sha") == SOURCE_SHA
            and cmd.get("target") == "production" and cmd.get("mode") in ("plan", "apply"),
            "COMM-CYCLE2.D scope changed")


def verify_file(data):
    require(isinstance(data, bytes)
            and hashlib.sha256(data).hexdigest() == DIGEST
            and hashlib.sha1(("blob " + str(len(data)) + "\0").encode() + data).hexdigest() == BLOB,
            "COMM-CYCLE2.D migration bytes differ")
    require(CONSTRAINT_2D in data.decode("utf-8"), "COMM-CYCLE2.D migration contract drift")
    return data


def merged_pr(api, main_sha):
    p = api(f"repos/{REPO}/pulls/{PR}")
    require(p.get("number") == PR and p.get("state") == "closed" and p.get("merged") is True
            and p.get("draft") is False and p.get("merge_commit_sha") == MERGE_SHA
            and p.get("head", {}).get("sha") == SOURCE_SHA and p["head"].get("ref") == BRANCH
            and p["head"].get("repo", {}).get("full_name") == REPO
            and p.get("base", {}).get("ref") == "main"
            and p["base"].get("repo", {}).get("full_name") == REPO,
            "COMM-CYCLE2.D source must remain the merged qualified revision")
    # PR #1855 used squash merge: the original PR head is not an ancestor of
    # main. The PR metadata binds its qualified head to MERGE_SHA; only that
    # actual main commit is required to remain in protected main history.
    ancestry = api(f"repos/{REPO}/compare/{MERGE_SHA}...{main_sha}")
    require(ancestry.get("status") in ("identical", "ahead") and ancestry.get("behind_by") == 0,
            "COMM-CYCLE2.D merged revision absent from protected main")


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
    require(jobs.get("total_count", 101) <= 100, "Ambiguous COMM-CYCLE2.D CI jobs")
    if workflow_id == 358887567:
        require(any(j.get("name") == "required" and j.get("conclusion") == "success" for j in jobs["jobs"]),
                "P0 required gate not verified on qualified head")


def qualified_evidence(cmd, api, tooling_sha):
    authorize(cmd)
    require(type(cmd.get("staging_run")) is int and cmd["staging_run"] > 0,
            "COMM-CYCLE2.D production requires qualified CI run binding")
    ids = {run: (wid, label) for run, wid, label in QUALIFIED_RUNS}
    require(cmd["staging_run"] in ids, "COMM-CYCLE2.D qualified run binding invalid")
    for run, wid, label in QUALIFIED_RUNS:
        verify_qualified_run(api, run, wid, label, tooling_sha)
    return hashlib.sha256(json.dumps(dict(batch=BATCH, sha=SOURCE_SHA, runs=list(QUALIFIED_RUNS),
                                         tooling=tooling_sha), sort_keys=True).encode()).hexdigest()


def candidate(cmd, main_sha, api, pinned_file, verify_runs):
    authorize(cmd)
    merged_pr(api, main_sha)
    runs = api(f"repos/{REPO}/actions/runs?head_sha={SOURCE_SHA}&per_page=100")
    require(runs.get("total_count", 101) <= 100, "Ambiguous COMM-CYCLE2.D CI history")
    verify_runs(runs["workflow_runs"], REGISTRY[BATCH])
    for _, _, path, blob in GATES:
        pinned_file(path, SOURCE_SHA, blob)
    data = verify_file(pinned_file(PATH, SOURCE_SHA, BLOB))
    require(pinned_file(PATH, main_sha, BLOB) == data, "COMM-CYCLE2.D migration differs on main")
    pinned_file("supabase/tests/comm_cycle2d_negotiation_log.sql", SOURCE_SHA,
                "d536e8d19e99b2ed56151fecae1056347ba96b13")
    return {FILE: data}


def installed(history):
    require(VERSION not in history or history[VERSION] == NAME, "COMM-CYCLE2.D version collision")
    require(all(v == VERSION or n != NAME for v, n in history.items()), "COMM-CYCLE2.D name collision")
    return VERSION in history


def expected_pending(cmd, history, pending):
    authorize(cmd)
    require(cmd["mode"] in ("plan", "apply") and not installed(history) and pending == [FILE],
            "COMM-CYCLE2.D requires exactly one pending migration")


def validate_catalog(catalog, present):
    require(isinstance(catalog, dict) and set(catalog) >= {"fn", "constraint", "events"},
            "COMM-CYCLE2.D catalog incomplete")
    require(type(catalog["events"]) is int and catalog["events"] >= 0, "COMM-CYCLE2.D events count invalid")
    c = catalog["constraint"]
    if present:
        require(catalog["fn"] is True and "negotiation_note" in c and "negotiation_counter" in c,
                "COMM-CYCLE2.D install catalog mismatch")
    else:
        require(catalog["fn"] is False and "negotiation_note" not in c and "negotiation_counter" not in c,
                "COMM-CYCLE2.D pre-install catalog mismatch")
    return catalog


def state(env, history, cmd, read_json):
    authorize(cmd)
    present = installed(history)
    catalog = validate_catalog(read_json(env, READBACK_SQL), present)
    return dict(installed=present, catalog=catalog)


def rehearse(env, history, files, pending, before, cmd, query, read_json, ledger):
    expected_pending(cmd, history, pending)
    require(set(files) == {FILE} and ledger(env) == history
            and state(env, history, cmd, read_json) == before, "COMM-CYCLE2.D state drift")
    events_before = before["catalog"]["events"]
    body = files[FILE].decode("utf-8")
    out = query(env,
                "BEGIN;\nSET LOCAL search_path = public, pg_catalog;\n"
                + READBACK_SQL + "\n" + body + "\n" + READBACK_SQL + "\n"
                + ROLLBACK_SUFFIX + "\n" + READBACK_SQL + "\nROLLBACK;\n",
                label="COMM-CYCLE2.D rollback rehearsal")
    rows = [json.loads(line) for line in out.splitlines() if line.strip()]
    require(len(rows) == 3, "COMM-CYCLE2.D rehearsal evidence incomplete")
    validate_catalog(rows[0], False)
    validate_catalog(rows[1], True)
    validate_catalog(rows[2], False)
    require(rows[0]["events"] == rows[2]["events"] == events_before,
            "COMM-CYCLE2.D rollback must preserve commercial events")
    require(ledger(env) == history and state(env, history, cmd, read_json) == before,
            "COMM-CYCLE2.D rollback rehearsal did not restore database state")
    return dict(installed=True, catalog=rows[1])


def preserve(expected, after):
    require(expected is not None and after.get("installed") is True and expected == after,
            "COMM-CYCLE2.D install differs from rollback rehearsal")


def independent_readback(env, history, cmd, read_json, ledger):
    authorize(cmd)
    require(installed(history), "COMM-CYCLE2.D migration absent after APPLY")
    verified = state(env, history, cmd, read_json)
    require(verified["installed"] is True and ledger(env) == history,
            "COMM-CYCLE2.D readback state changed")
    return verified