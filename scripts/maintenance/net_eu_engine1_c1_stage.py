#!/usr/bin/env python3
"""Operator-only selective C1 staging migration, using existing TLS/CLI guards.

No GitHub workflow secrets, automatic trigger, production option, arbitrary
SQL/project inputs or history repair. PLAN prints a manifest; APPLY must
match it and is preceded by a rollback rehearsal. Keep other staging
maintenance paused while the authorized operator runs this command.
"""
from __future__ import annotations
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import tempfile

from net_de_staging_runner import (
    BASE_ENV, CLI_VERSION, ROOT, REF, configured_ca, connection, ledger,
    plan_names, query, read_json, require, run, workspace_plan,
)

REPO = "ctimaru/steel-sales-ai"
PR = 1690
CANDIDATE = "37a4caf7282f2e9a62b256a3d31ae1e93315c11b"
VERSION = "20261204091029"
NAME = "net_eu_engine1_c1_private_queue"
FILE = VERSION + "_" + NAME + ".sql"
MIGRATION = ROOT / "supabase" / "migrations" / FILE
DIGEST = "727754721be777c149c91aeae5985f0f52fddca8e3a20a114225c2b67f54d05e"
GATES = {
    47307440461: 358887567,
    47307440476: 431857632,
    47307440473: 440646026,
    47307440498: 440682368,
}
TABLES = ("policy", "windows", "queue")
FUNC = "private.net_eu_engine1_stage_window(jsonb,boolean)"


def pending(history):
    require(history.get("20261202140313") == "net_de_auto1_private_intake",
            "Required DE staging migration absent")
    if VERSION in history:
        require(history[VERSION] == NAME, "C1 version/name collision")
        return []
    require(max(history) < VERSION, "C1 older than staging history; stop")
    return [FILE]


def verify_pr(pr):
    require(pr.get("number") == PR and pr.get("merged") is True
            and pr.get("head", {}).get("sha") == CANDIDATE
            and pr.get("base", {}).get("ref") == "main"
            and pr.get("base", {}).get("repo", {}).get("full_name") == REPO,
            "C1 exact candidate not merged on main")
    sha = pr.get("merge_commit_sha", "")
    require(bool(re.fullmatch(r"[a-f0-9]{40}", sha)), "Invalid merge SHA")
    return sha


def verify_run(record, run_id, workflow_id):
    require(record.get("id") == run_id and record.get("workflow_id") == workflow_id
            and record.get("head_sha") == CANDIDATE
            and record.get("event") == "pull_request"
            and record.get("status") == "completed" and record.get("conclusion") == "success"
            and record.get("repository", {}).get("full_name") == REPO,
            "Protected C1 gate not green")


def api(path):
    env = {k: os.environ[k] for k in (*BASE_ENV, "GH_TOKEN") if k in os.environ}
    out, _ = run(["gh", "api", path], env, label="GitHub evidence")
    return json.loads(out)


def github_gate():
    require(api("user").get("id") == 22219219, "Authorized owner CLI required")
    sha = verify_pr(api(f"repos/{REPO}/pulls/{PR}"))
    compare = api(f"repos/{REPO}/compare/{sha}...main")
    require(compare.get("status") in ("identical", "ahead"), "C1 merge not on main")
    for run_id, workflow_id in GATES.items():
        verify_run(api(f"repos/{REPO}/actions/runs/{run_id}"), run_id, workflow_id)
    comments = api(f"repos/{REPO}/issues/{PR}/comments?per_page=100")
    summaries = []
    for comment in comments:
        user = comment.get("user", {})
        if user.get("login") not in ("chatgpt-codex-connector[bot]", "chatgpt-codex-connector") or user.get("type") != "Bot":
            continue
        match = re.search(r"<!-- codex-review-state:v1 (\{[^\n]+\}) -->", comment.get("body", ""))
        if match:
            summaries.append(json.loads(match.group(1)).get("code_review", {}))
    require(len(summaries)==1 and summaries[0].get("commit_sha")==CANDIDATE
            and summaries[0].get("status")=="completed"
            and summaries[0].get("has_any_findings") is False
            and summaries[0].get("has_unresolved_findings") is False,
            "C1 exact independent review missing")
    return sha


def digest_manifest(history, ca_sha, tooling, merge_sha, status):
    payload = {"target": REF, "candidate": CANDIDATE, "merge": merge_sha,
               "file": FILE, "sha256": DIGEST, "history": history, "ca": ca_sha,
               "tooling": tooling, "cli": CLI_VERSION, "state": status}
    return hashlib.sha256(json.dumps(payload, sort_keys=True, separators=(",", ":")).encode()).hexdigest()


def installed_state(env):
    names = ",".join("'private.net_eu_engine1_" + t + "'" for t in TABLES)
    result = read_json(env, f"""SELECT jsonb_build_object(
      'tables',(SELECT count(*) FROM unnest(ARRAY[{names}]) n WHERE to_regclass(n) IS NOT NULL),
      'function',to_regprocedure('{FUNC}') IS NOT NULL);""")
    if result == {"tables": 0, "function": False}:
        return "missing"
    require(result == {"tables": 3, "function": True}, "Partial C1 catalog; stop")
    return "installed"


PRECHECK = """
DO $eu_stage$
BEGIN
 IF to_regprocedure('private.net_de_overture1_reconcile(text[])') IS NULL OR
   (SELECT prosecdef OR pg_get_userbyid(proowner)<>'postgres' FROM pg_proc
      WHERE oid=to_regprocedure('private.net_de_overture1_reconcile(text[])')) THEN
   RAISE EXCEPTION 'Missing or unsafe DE dependency';
 END IF;
 IF (SELECT count(*) FROM private.net_de_overture1_reconcile(ARRAY['eu-engine1-stage-check.example']))<>1
   THEN RAISE EXCEPTION 'DE reconciliation failed'; END IF;
END;
$eu_stage$;
"""
VERIFY = """
DO $eu_stage$
DECLARE obj text; role_name text;
BEGIN
 FOREACH obj IN ARRAY ARRAY['private.net_eu_engine1_policy','private.net_eu_engine1_windows','private.net_eu_engine1_queue'] LOOP
   IF to_regclass(obj) IS NULL OR NOT
     (SELECT relrowsecurity AND pg_get_userbyid(relowner)='postgres' FROM pg_class WHERE oid=to_regclass(obj))
     THEN RAISE EXCEPTION 'C1 RLS or owner missing'; END IF;
   FOREACH role_name IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
     IF has_table_privilege(role_name,obj,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
       THEN RAISE EXCEPTION 'Unexpected C1 table privilege'; END IF;
   END LOOP;
 END LOOP;
 obj:='private.net_eu_engine1_stage_window(jsonb,boolean)';
 IF to_regprocedure(obj) IS NULL OR (SELECT prosecdef OR pg_get_userbyid(proowner)<>'postgres' FROM pg_proc WHERE oid=to_regprocedure(obj))
   THEN RAISE EXCEPTION 'Unsafe C1 function'; END IF;
 FOREACH role_name IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
   IF has_function_privilege(role_name,obj,'EXECUTE') THEN RAISE EXCEPTION 'Unexpected C1 function privilege'; END IF;
 END LOOP;
 IF (SELECT count(*) FROM private.net_eu_engine1_policy)<>1 OR NOT EXISTS(
   SELECT 1 FROM private.net_eu_engine1_policy WHERE singleton AND NOT intake_enabled
     AND expires_at IS NULL AND daily_candidate_cap=0 AND lock_version=0)
   OR EXISTS(SELECT 1 FROM private.net_eu_engine1_windows)
   OR EXISTS(SELECT 1 FROM private.net_eu_engine1_queue) THEN
   RAISE EXCEPTION 'C1 initial disabled/empty state not preserved';
 END IF;
END;
$eu_stage$;
"""


def transaction(sql, readonly=False):
    return ("BEGIN" + (" READ ONLY" if readonly else "") + ";\n"
            "SET LOCAL lock_timeout='5s'; SET LOCAL statement_timeout='90s';\n"
            "SET LOCAL search_path=public,pg_catalog;\n" + sql + "\nROLLBACK;\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=("plan", "apply"))
    parser.add_argument("--approved-manifest")
    args = parser.parse_args()
    require((args.mode=="plan" and not args.approved_manifest) or
            (args.mode=="apply" and re.fullmatch(r"[a-f0-9]{64}", args.approved_manifest or "")),
            "APPLY requires exact PLAN manifest")
    local_env = {k: os.environ[k] for k in BASE_ENV if k in os.environ}
    tooling = run(["git","rev-parse","HEAD"],local_env,cwd=ROOT,label="Tooling revision")[0].strip()
    require(bool(re.fullmatch(r"[a-f0-9]{40}",tooling)),"Invalid tooling commit")
    require(not run(["git","status","--porcelain","--untracked-files=no"],local_env,cwd=ROOT,label="Clean tooling")[0].strip(),
            "Use clean independently reviewed tooling")
    require(run(["supabase","--version"],local_env,label="CLI version")[0].strip()==CLI_VERSION,
            "Use pinned Supabase CLI")
    data = MIGRATION.read_bytes()
    require(hashlib.sha256(data).hexdigest()==DIGEST,"C1 migration hash mismatch")
    merge_sha = github_gate()
    with tempfile.TemporaryDirectory(prefix="sss-eu-c1-ca-") as ca_dir, tempfile.TemporaryDirectory(prefix="sss-eu-c1-plan-") as work:
        ca = configured_ca(Path(ca_dir),os.environ.get("STAGING_READY1_DB_CA_PEM",""))
        url, env = connection(os.environ.get("STAGING_READY1_DB_URL",""),ca)
        require(read_json(env,"SELECT to_jsonb(current_database()='postgres' AND session_user='postgres' AND NOT pg_is_in_recovery());") is True,
                "Unexpected staging identity")
        history = ledger(env)
        files = pending(history)
        status = installed_state(env)
        require((status=="missing")==bool(files),"C1 catalog/history mismatch")
        query(env,transaction(PRECHECK,readonly=True),label="C1 dependency readback")
        if status=="installed":
            query(env,transaction(VERIFY,readonly=True),label="C1 already installed readback")
            print("EU_C1_ALREADY_INSTALLED=VERIFIED")
            return
        manifest = digest_manifest(history,hashlib.sha256(ca.read_bytes()).hexdigest(),tooling,merge_sha,status)
        if args.mode=="apply":
            require(args.approved_manifest==manifest,"PLAN changed; run fresh PLAN")
        workspace = Path(work)
        cli_env = workspace_plan(url,env,history,{FILE:data},files,workspace)
        print("EU_C1_PENDING="+FILE,flush=True)
        print("EU_C1_MANIFEST_SHA256="+manifest,flush=True)
        if args.mode=="plan":
            print("EU_C1_PLAN=PASS; HOSTED_WRITES=0")
            return
        require(ledger(env)==history and installed_state(env)=="missing","Staging changed before rehearsal")
        query(env,transaction(PRECHECK+"\n"+data.decode("utf-8")+"\n"+VERIFY),label="C1 rollback rehearsal")
        require(ledger(env)==history and installed_state(env)=="missing","Rollback rehearsal did not restore state")
        print("EU_C1_REHEARSAL=PASS",flush=True)
        out, err = run(["supabase","db","push","--db-url",url,"--dry-run"],cli_env,cwd=workspace,label="Final selective dry run")
        plan_names(out+"\n"+err,files)
        require(ledger(env)==history and installed_state(env)=="missing","Staging drift; stop")
        require(github_gate()==merge_sha,"C1 protected merge evidence changed")
        run(["supabase","db","push","--db-url",url,"--yes"],cli_env,cwd=workspace,timeout=240,label="Selective C1 staging apply")
        require(ledger(env)=={**history,VERSION:NAME} and installed_state(env)=="installed",
                "C1 ledger/catalog readback mismatch; inspect before retry")
        query(env,transaction(VERIFY,readonly=True),label="C1 installed ACL/policy readback")
        print("EU_C1_STAGING=VERIFIED; INTAKE=DISABLED; QUEUE=EMPTY; PRODUCTION_WRITES=0")


if __name__ == "__main__":
    try:
        main()
    except Exception:
        # Never leak connection strings, SQL, raw CLI diagnostics or tracebacks.
        raise SystemExit("EU C1 maintenance stopped. Inspect safe phase markers and staging readback before retry.") from None
