#!/usr/bin/env python3
"""Initial one-shot G2.B2 staging pilot. Run only on reviewed protected main.

No production DB, secret discovery, migrations, public RPC writes, automatic
retry, workflow secrets or raw provider output. Operator supplies a real
staging owner session and dedicated budgeted Gateway key via secret manager.
"""
from __future__ import annotations
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import tempfile

from net_de_staging_runner import BASE_ENV, ROOT, REF, configured_ca, connection, ledger, read_json, require, run

REPO = "ctimaru/steel-sales-ai"
LEDGER_HEAD = "411b4a6d5559e3054be93cadcd3786175c94bd04"
LEDGER_FILE = "20261204152647_net_eu_engine1_g2b_ai_budget.sql"
LEDGER_SHA = "c710b13a8cc241df9158c2af94d63fc2725e2fc5816cdb5a49b9a2bec9186bdd"
GATES = {47365253853: "P0 Required Gate", 47365253707: "NET-EU-ENGINE1.G2B — AI budget ledger"}
PREREQUISITES = {
    "20261204091029": "net_eu_engine1_c1_private_queue",
    "20261204134351": "net_eu_engine1_f1_owner_monitor",
    "20261204135810": "net_eu_engine1_f2_owner_operations",
    "20261204141959": "net_eu_engine1_f3_owner_intelligence",
    "20261204152647": "net_eu_engine1_g2b_ai_budget",
}
# All tables/functions private; verify actual owner and least-privilege
# boundary. Do not repair or grant anything in this tool.
CATALOG = """
SELECT jsonb_build_object(
 'owner',current_user='postgres' AND session_user='postgres' AND current_database()='postgres',
 'tables',(SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='private' AND c.relname IN ('net_eu_engine1_ai_trials','net_eu_engine1_ai_policy','net_eu_engine1_ai_policy_events','net_eu_engine1_ai_reservations')
 AND c.relkind='r' AND c.relrowsecurity AND pg_get_userbyid(c.relowner)='postgres'
 AND NOT EXISTS(SELECT 1 FROM unnest(ARRAY['anon','authenticated','service_role']) r
 WHERE has_table_privilege(r,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'))),
 'writes',(SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname='private' AND p.proname LIKE 'net_eu_engine1_ai_%'
 AND NOT p.prosecdef AND pg_get_userbyid(p.proowner)='postgres'
 AND NOT EXISTS(SELECT 1 FROM unnest(ARRAY['anon','authenticated','service_role']) r
 WHERE has_function_privilege(r,p.oid,'EXECUTE'))),
 'all_writes',(SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname='private' AND p.proname LIKE 'net_eu_engine1_ai_%'),
 'readers',(SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname IN ('public','private') AND p.proname='net_eu_engine1_owner_ai_budget'
 AND pg_get_userbyid(p.proowner)='postgres' AND p.prosecdef=(n.nspname='private')
 AND has_function_privilege('authenticated',p.oid,'EXECUTE')
 AND NOT has_function_privilege('anon',p.oid,'EXECUTE') AND NOT has_function_privilege('service_role',p.oid,'EXECUTE')));
"""
EXPECTED = {"owner": True, "tables": 4, "writes": 8, "all_writes": 8, "readers": 2}


def verify_gate(record, run_id, name):
    require(record.get("id") == run_id and record.get("name") == name
            and record.get("head_sha") == LEDGER_HEAD
            and record.get("repository", {}).get("full_name") == REPO
            and record.get("event") == "pull_request"
            and record.get("status") == "completed" and record.get("conclusion") == "success",
            "Required exact-head ledger gate is not green")


def github_gate():
    env = {k: os.environ[k] for k in (*BASE_ENV, "GH_TOKEN") if k in os.environ}
    def api(endpoint):
        out, _ = run(["gh", "api", endpoint], env, label="GitHub evidence")
        return json.loads(out)
    require(api("user").get("id") == 22219219, "Authorized owner CLI required")
    branch = api(f"repos/{REPO}/branches/main")
    sha = branch.get("commit", {}).get("sha", "")
    require(branch.get("protected") is True and re.fullmatch(r"[a-f0-9]{40}", sha),
            "Protected main required")
    require(run(["git", "rev-parse", "HEAD"], env, cwd=ROOT, label="Tooling HEAD")[0].strip() == sha,
            "Use the exact current protected main revision")
    require(not run(["git", "status", "--porcelain", "--untracked-files=no"], env, cwd=ROOT,
                    label="Clean tooling")[0].strip(), "Tracked tooling modified")
    comparison = api(f"repos/{REPO}/compare/{LEDGER_HEAD}...{sha}")
    require(comparison.get("status") in ("identical", "ahead"), "Exact tested ledger is not on main")
    for run_id, name in GATES.items():
        verify_gate(api(f"repos/{REPO}/actions/runs/{run_id}"), run_id, name)
    require(hashlib.sha256((ROOT / "supabase" / "migrations" / LEDGER_FILE).read_bytes()).hexdigest() == LEDGER_SHA,
            "Ledger migration hash mismatch")
    return sha


def verify_catalog(env):
    history = ledger(env)
    require(all(history.get(v) == n for v, n in PREREQUISITES.items()),
            "Required exact staging migrations not installed")
    require(read_json(env, CATALOG) == EXPECTED, "AI ledger catalog or ACL mismatch")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=("plan", "run"))
    parser.add_argument("--attestation", required=True, type=Path)
    parser.add_argument("--approved-manifest")
    args = parser.parse_args()
    require((args.mode == "plan" and not args.approved_manifest)
            or (args.mode == "run" and re.fullmatch(r"[0-9a-f]{64}", args.approved_manifest or "")),
            "RUN requires exact approved PLAN manifest")
    require(args.attestation.is_file() and not args.attestation.is_symlink()
            and 0 < args.attestation.stat().st_size <= 8192, "Invalid attestation file")
    sha = github_gate()
    with tempfile.TemporaryDirectory(prefix="sss-g2b2-ca-") as directory:
        ca = configured_ca(Path(directory), os.environ.get("STAGING_READY1_DB_CA_PEM", ""))
        _, env = connection(os.environ.get("STAGING_READY1_DB_URL", ""), ca)
        verify_catalog(env)
        for k in ("G2_PILOT_GATEWAY_KEY", "G2_PILOT_STAGING_PUBLISHABLE_KEY", "G2_PILOT_OWNER_ACCESS_TOKEN"):
            require(os.environ.get(k), "Dedicated pilot credentials required")
            env[k] = os.environ[k]
        env.update(G2B2_PROTECTED_LAUNCH="1", G2B2_TOOLING_SHA=sha, PGAPPNAME="sss_g2b2_initial_pilot")
        cmd = ["node", str(ROOT / "apps/web/scripts/net-eu-engine1-g2b2-pilot.mjs"), args.mode, str(args.attestation.resolve())]
        if args.approved_manifest:
            cmd.append(args.approved_manifest)
        # Existing helper deliberately discards stdout/stderr on process failure.
        out, _ = run(cmd, env, cwd=ROOT, timeout=100, label="Initial staging pilot")
        result = json.loads(out)
        require(isinstance(result, dict) and result.get("contract") in
                ("net-eu-g2b2-pilot-plan-v1", "net-eu-g2b2-pilot-result-v1"), "Unverified pilot output")
        print(json.dumps(result, separators=(",", ":"), ensure_ascii=True))


if __name__ == "__main__":
    try:
        main()
    except Exception:
        # Never echo credential-bearing exceptions, remote SQL, or logs.
        raise SystemExit("G2B2 stopped; no automatic retry. Check protected prerequisites and ledger readback.") from None
