#!/usr/bin/env python3
"""Fixed-target GEO4.C1 staging maintenance, no production route.

Only two previously reviewed SQL blobs may be used. The existing DE
maintenance connection/TLS and selective CLI helpers are reused, not its
command ingress. PLAN runs a rollback rehearsal plus CLI dry-run. APPLY
requires a new original owner comment containing the exact PLAN manifest.
"""
from __future__ import annotations

import base64
import hashlib
import json
import os
from datetime import datetime, timezone
from pathlib import Path
import re
import sys
import tempfile

from net_de_maintenance_candidate import api, verify_review
from net_de_staging_runner import (
    REF, configured_ca, connection, ledger, query, read_json, require, run,
    trusted_tooling, workspace_plan, plan_names,
)

REPO = "ctimaru/steel-sales-ai"
PR = 1679
BRANCH = "feat/network-geo4-attempt-budget"
OWNER = "ctimaru"
OWNER_ID = 22219219
PLAN = "SSS_GEO4_STAGE_PLAN"
APPLY = "SSS_GEO4_STAGE_APPLY_REVIEWED"
RESTORE = "supabase/ci/candidates/network_geo4_c1_staging_schema_rehearsal.sql"
MIGRATION = "20261203124402_net_geo4_c1_attempt_budget.sql"
MIGRATION_PATH = "supabase/migrations/" + MIGRATION
VERSION, NAME = MIGRATION[:-4].split("_", 1)
BLOBS = {
    RESTORE: "95ad79f29043dfe1d06f7a99b1f90af7150a9c2e",
    MIGRATION_PATH: "c7dd4304c1e009deb2c12c5866fac854947631ab",
}
GATES = {
    358887567: ("P0 Required Gate", ".github/workflows/p0-required-gate.yml",
                "7ed61385dce2e63be3ce8ba47a4687d837191cc3"),
    439541748: ("NETWORK-GEO4.C1 - Isolated attempt-budget acceptance",
                ".github/workflows/net-geo4-c1-local-review.yml",
                "5d3868087c8b49847c10c167bebfa937dc12aa8a"),
    396102467: ("FLOW1 Search to Supplier Response Acceptance",
                ".github/workflows/product-flow1-e2e.yml",
                "0e5670127d43cf9fffc2af83eaa7a336f5b8427a"),
    431857632: ("COMPANY-UX2 Chrome Responsive Acceptance",
                ".github/workflows/company-ux2-responsive.yml",
                "54a81ae0f298155fe676efc4775860783f69c6e7"),
}
REUSABLE_GATE = (".github/workflows/supabase-p0-ci.yml",
                 "c0e3ed01c94c55b77e9ea8e1b8e79f14f0f49f93")
# Actual hosted staging public/FK parent column and primary/unique-key digests.
PARENTS = {
    "auth.users": ("f66a846d2b3c83477d55df6f7a241d8c", "3c57d90c204e29446d9b728025295ebb"),
    "public.network_companies": ("3fddd06e0094b8e604643dde376fc720", "690850647dbcfe67998b0eae8d0c1f07"),
    "public.network_company_discovery_candidates": ("082d508991f5b935ee07cd9fdb255a05", "a4c93fecd727782d5cd8a776a017ebda"),
    "public.network_company_discovery_runs": ("4ba5a294aa2c5b12f879ed155088213f", "8126e3c95f897b9dae7a598deac88d14"),
    "public.network_facilities": ("c7945a1f6675b4bf5171ec2ffc53a576", "fba7e0aeb4665e1c69268463cc47e8d3"),
    "public.network_it_geo_evidence_candidates": ("63bad503f3ccce99f361e125ed162d21", "acdddfc1d92c77d6e005feb4a6389286"),
    "public.network_it_municipalities": ("beb8eb242c889dda14d37dd661aedd36", "8414bb47bfb6ce1a9196059700a1d603"),
    "public.network_netfast3_suppressed_domains": ("c4b763368c015d610c0c040764f50871", "18fbee15e90bb79f1f66c545c135ff33"),
}
TABLES = {
    "net_geo3b_backfill_policy": "b99e54a735c3b865bdf5a2b396885c30",
    "net_geo3b_contact_research": "cad10d6e83df18e2ccd4d5ebdec0bea5",
    "net_it_auto2_evidence": "6d6e0afda428a3c1c0a75066a34e023c",
    "net_it_auto3_publications": "96b31d60a32136609b6214843da17267",
    "net_it_piemonte2_contact_research": "1af9e368fee9fba3619b0ebe884a48c2",
    "net_it_region_geo_auto_ledger": "fe0967bb78c53001f0d706eac66b546c",
    "net_it_region_geo_auto_policy": "8fcb3f9f91d8c7a333c7fa820792fe3e",
    "net_it_region_official_locality_observations": "721c9e5b2c0606c00ea4ca5cb3ea2889",
}
CLAIM = "public.net_geo3b_contact_claim(integer)"
FUNCTIONS = {
    CLAIM: "bad44427487ede51054d345885ee0e0b",
    "public.net_geo3b_contact_record(uuid,uuid,text,integer,text,text,text,text,text)": "8819f32edef15a9b4f1866052004a470",
    "private.net_it_region_official_text_geo_publish(text,integer,boolean)": "3d79c2cd69ab48e0c906f42d70b36df1",
    "private.net_geo3b_official_text_cycle(integer,boolean)": "d1312ea9406dff0e2bd927204ce84d10",
}
LEDGER = "private.net_geo4_claim_attempts"
MATCHER = "public.crawl_it4_match_municipality(text,text)"
MATCHER_MD5 = "484b9abd418247a0c6abe03b1632cd96"
CRON = "(net-geo3|net-geo4|net-it-.*(geo|auto[1234])|piemonte)"
DISABLED_REASON = "geo4-staging-disabled-schema-repair"


def parse_command(body):
    require(isinstance(body, str), "Invalid GEO4 command")
    p = re.fullmatch(PLAN + r" ([a-f0-9]{40})", body)
    if p:
        return ("plan", p[1], "")
    a = re.fullmatch(APPLY + r" ([a-f0-9]{40}) ([a-f0-9]{64})", body)
    require(a is not None, "Expected exact GEO4 PLAN or reviewed APPLY")
    return ("apply", a[1], a[2])


def owner_event(environ=None, event=None, now=None):
    e = os.environ if environ is None else environ
    expected = {"GITHUB_EVENT_NAME": "issue_comment", "GITHUB_REF": "refs/heads/main",
                "GITHUB_REF_PROTECTED": "true", "GITHUB_REPOSITORY": REPO,
                "GITHUB_ACTOR": OWNER, "GITHUB_ACTOR_ID": str(OWNER_ID),
                "GITHUB_TRIGGERING_ACTOR": OWNER, "GITHUB_RUN_ATTEMPT": "1"}
    require(all(e.get(k) == v for k, v in expected.items()),
            "GEO4 command requires original owner event on protected main")
    event = (json.loads(Path(e["GITHUB_EVENT_PATH"]).read_text(encoding="utf-8"))
             if event is None else event)
    repo, issue, c = event["repository"], event["issue"], event["comment"]
    def owner(x):
        return x.get("id") == OWNER_ID and x.get("login") == OWNER
    require(event["action"] == "created" and repo["full_name"] == REPO
            and owner(repo["owner"]) and owner(event["sender"])
            and issue["number"] == PR and issue["state"] == "open"
            and bool(issue.get("pull_request")) and owner(c["user"])
            and c["author_association"] == "OWNER" and type(c["id"]) is int
            and c["id"] > 0 and c["created_at"] == c["updated_at"],
            "Unexpected GEO4 owner comment")
    ts = datetime.fromisoformat(c["created_at"].replace("Z", "+00:00"))
    require(0 <= ((now or datetime.now(timezone.utc)) - ts).total_seconds() <= 7200,
            "GEO4 command expired")
    return parse_command(c["body"]), c


def command_live():
    cmd, c = owner_event()
    live = api("repos/" + REPO + "/issues/comments/" + str(c["id"]))
    require(live.get("issue_url") == "https://api.github.com/repos/" + REPO + "/issues/" + str(PR)
            and all(live.get(k) == c[k] for k in ("id", "body", "created_at", "updated_at", "author_association"))
            and live["user"]["id"] == OWNER_ID and live["user"]["login"] == OWNER,
            "GEO4 comment changed or deleted")
    return cmd


def pinned_file(path, sha, blob):
    d = api("repos/" + REPO + "/contents/" + path + "?ref=" + sha)
    require(d.get("type") == "file" and d.get("sha") == blob
            and d.get("encoding") == "base64", "Pinned GEO4 file changed")
    raw = base64.b64decode(d["content"])
    actual = hashlib.sha1(("blob " + str(len(raw)) + "\0").encode() + raw).hexdigest()
    require(actual == blob, "Pinned GEO4 blob content mismatch")
    return raw


def verify_runs(runs, sha):
    latest = {}
    for r in sorted(runs, key=lambda x: (x.get("created_at", ""), x.get("run_attempt", 0), x["id"])):
        g = GATES.get(r.get("workflow_id"))
        if (g and r.get("head_sha") == sha and r.get("head_branch") == BRANCH
                and r.get("event") == "pull_request" and r.get("name") == g[0]
                and r.get("path", "").split("@", 1)[0] == g[1]
                and r.get("repository", {}).get("full_name") == REPO
                and r.get("head_repository", {}).get("full_name") == REPO):
            latest[r["workflow_id"]] = r
    require(set(latest) == set(GATES) and all(
        r.get("status") == "completed" and r.get("conclusion") == "success"
        for r in latest.values()), "Exact-head GEO4 CI not green")


def candidate(sha):
    pr = api("repos/" + REPO + "/pulls/" + str(PR))
    require(pr["state"] == "open" and pr["head"]["sha"] == sha
            and pr["head"]["ref"] == BRANCH and pr["head"]["repo"]["full_name"] == REPO
            and pr["base"]["ref"] == "main" and pr.get("mergeable") is True,
            "Unexpected or unmergeable GEO4 candidate")
    main = api("repos/" + REPO + "/git/ref/heads/main")["object"]["sha"]
    compare = api("repos/" + REPO + "/compare/" + main + "..." + sha)
    require(compare.get("behind_by") == 0, "GEO4 candidate behind protected main")
    for _, path, blob in GATES.values():
        pinned_file(path, sha, blob)
    pinned_file(REUSABLE_GATE[0], sha, REUSABLE_GATE[1])
    rs = api("repos/" + REPO + "/actions/runs?head_sha=" + sha + "&event=pull_request&per_page=100")
    require(rs.get("total_count", 101) <= 100, "Incomplete GEO4 CI inspection")
    verify_runs(rs["workflow_runs"], sha)
    pages = api("repos/" + REPO + "/issues/" + str(PR) + "/comments?per_page=100",
                "--paginate", "--slurp")
    comments = sorted([c for page in pages for c in page],
                      key=lambda x: (x.get("updated_at", ""), x["id"]))
    graphql = api("graphql", "-f",
        'query=query { repository(owner:"ctimaru",name:"steel-sales-ai") { '
        'pullRequest(number:1679) { reviewThreads(first:100) '
        '{ nodes { isResolved } pageInfo { hasNextPage } } } } }')
    verify_review(comments, sha, graphql["data"]["repository"]["pullRequest"]["reviewThreads"])
    return {path: pinned_file(path, sha, blob) for path, blob in BLOBS.items()}


def in_sql(values):
    return ",".join("'" + s + "'" for s in values)


def guard(condition, message):
    return "DO $geo4check$ BEGIN IF (" + condition + ") IS DISTINCT FROM TRUE THEN RAISE EXCEPTION '" + message + "'; END IF; END $geo4check$;\n"


def parent_guard():
    parts = [
        "current_database()='postgres' AND session_user='postgres' AND current_user='postgres' AND NOT pg_is_in_recovery()",
        "(SELECT count(*) FROM cron.job WHERE jobname ~* '" + CRON + "')=0",
        "EXISTS (SELECT 1 FROM pg_proc p WHERE p.oid=to_regprocedure('" + MATCHER + "') AND md5(p.prosrc)='" + MATCHER_MD5 + "' AND has_function_privilege('service_role',p.oid,'execute') AND NOT has_function_privilege('anon',p.oid,'execute') AND NOT has_function_privilege('authenticated',p.oid,'execute'))",
    ]
    for relation, (columns, keys) in PARENTS.items():
        parts.append("(SELECT md5(string_agg(a.attname||':'||format_type(a.atttypid,a.atttypmod)||':'||a.attnotnull::text,',' ORDER BY a.attname)) FROM pg_attribute a WHERE a.attrelid=to_regclass('" + relation + "') AND a.attnum>0 AND NOT a.attisdropped) IS NOT DISTINCT FROM '" + columns + "'")
        parts.append("(SELECT md5(coalesce(string_agg(k.conname||':'||pg_get_constraintdef(k.oid),E'\\n' ORDER BY k.conname),'')) FROM pg_constraint k WHERE k.conrelid=to_regclass('" + relation + "') AND k.contype IN ('p','u'))='" + keys + "'")
    return guard(" AND ".join("(" + p + ")" for p in parts), "GEO4 staging parent/target/cron drift")


def table_digest():
    return """md5(jsonb_build_object(
 'owner',pg_get_userbyid(c.relowner),'acl',c.relacl::text,'rls',c.relrowsecurity,'force_rls',c.relforcerowsecurity,
 'columns',(select jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,pg_get_expr(d.adbin,d.adrelid),a.attidentity,a.attgenerated) order by a.attnum) from pg_attribute a left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
 'constraints',(select jsonb_agg(jsonb_build_array(k.conname,pg_get_constraintdef(k.oid)) order by k.conname) from pg_constraint k where k.conrelid=c.oid),
 'indexes',(select jsonb_agg(pg_get_indexdef(i.indexrelid) order by pg_get_indexdef(i.indexrelid)) from pg_index i where i.indrelid=c.oid),
 'policies',(select count(*) from pg_policy x where x.polrelid=c.oid),
 'triggers',(select count(*) from pg_trigger x where x.tgrelid=c.oid and not x.tgisinternal)
)::text)"""


def state(env, history):
    x = read_json(env, "SELECT jsonb_build_array("
                  "(SELECT count(*) FROM unnest(ARRAY[" + in_sql("private." + t for t in TABLES)
                  + "]) n WHERE to_regclass(n) IS NOT NULL),"
                  "(SELECT count(*) FROM unnest(ARRAY[" + in_sql(FUNCTIONS)
                  + "]) n WHERE to_regprocedure(n) IS NOT NULL),"
                  "to_regclass('" + LEDGER + "') IS NOT NULL);")
    if x == [0, 0, False] and VERSION not in history:
        return "missing"
    if x == [len(TABLES), len(FUNCTIONS), False] and VERSION not in history:
        return "restored"
    if x == [len(TABLES), len(FUNCTIONS), True] and history.get(VERSION) == NAME:
        return "installed"
    raise RuntimeError("Unexpected partial GEO4 schema or history; inspect before retry")


def exact_replace(text, old, new):
    require(text.count(old) == 1, "Pinned GEO4 SQL boundary changed")
    return text.replace(old, new)


def restore_body(raw):
    # The original candidate remains local-only. This fixed transformation is
    # executed only after target/TLS, owner, exact CI/review and parent checks.
    s = raw.decode("utf-8")
    s = exact_replace(s, "current_database() <> 'geo4_stage_ci'",
                      "current_database() <> 'postgres' OR session_user <> 'postgres'")
    s = exact_replace(s, "IS DISTINCT FROM 'local-review'", "IS DISTINCT FROM 'reviewed-stage'")
    s = exact_replace(s, "Disposable geo4_stage_ci rehearsal only", "Reviewed GEO4 staging only")
    s = exact_replace(s, "synthetic-rehearsal-disabled", DISABLED_REASON)
    return "SET LOCAL sss.geo4_stage_repair='reviewed-stage';\n" + s


def migration_body(raw):
    s = raw.decode("utf-8")
    require(s.count("\nBEGIN;\n") == 1 and s.endswith("\nCOMMIT;\n"),
            "Unexpected GEO4 migration transaction boundary")
    return s.split("\nBEGIN;\n", 1)[1][:-len("\nCOMMIT;\n")]


def new_claim_hash(raw):
    body = raw.decode("utf-8").split("AS $geo3b_claim$")
    require(len(body) == 2 and body[1].count("$geo3b_claim$;") == 1,
            "Unexpected C1 claim body marker")
    return hashlib.md5(body[1].split("$geo3b_claim$;")[0].encode()).hexdigest()


def verify_schema(installed, migration):
    sql = ""
    for table, digest in TABLES.items():
        rel = "private." + table
        condition = "EXISTS (SELECT 1 FROM pg_class c WHERE c.oid=to_regclass('" + rel + "')"
        if installed and table == "net_geo3b_backfill_policy":
            condition += " AND c.relrowsecurity AND c.relacl::text='{postgres=arwdDxtm/postgres}' AND pg_get_userbyid(c.relowner)='postgres') AND EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid=to_regclass('" + rel + "') AND k.conname='net_geo3b_backfill_policy_daily_claim_cap_check' AND pg_get_constraintdef(k.oid)='CHECK (((daily_claim_cap >= 0) AND (daily_claim_cap <= 1000)))')"
        else:
            condition += " AND " + table_digest() + "='" + digest + "')"
        sql += guard(condition, "GEO4 private table catalog drift: " + table)
        if table != "net_geo3b_backfill_policy":
            sql += guard("NOT EXISTS (SELECT 1 FROM " + rel + ")", "GEO4 staging private rows are not empty")
    sql += guard("(SELECT count(*) FROM private.net_geo3b_backfill_policy)=1 AND EXISTS "
                 "(SELECT 1 FROM private.net_geo3b_backfill_policy WHERE singleton AND NOT enabled AND daily_claim_cap=360 AND owner_decision='" + DISABLED_REASON + "')",
                 "GEO4 staging policy must remain disabled")
    for signature, old_digest in FUNCTIONS.items():
        digest = new_claim_hash(migration) if installed and signature == CLAIM else old_digest
        acl = "{postgres=X/postgres,service_role=X/postgres}" if signature.startswith("public.") else "{postgres=X/postgres}"
        sql += guard("EXISTS (SELECT 1 FROM pg_proc p WHERE p.oid=to_regprocedure('" + signature
                     + "') AND md5(p.prosrc)='" + digest + "' AND p.prosecdef"
                     + " AND p.proconfig=ARRAY['search_path=\"\"'] AND pg_get_userbyid(p.proowner)='postgres'"
                     + " AND p.proacl::text='" + acl + "')", "GEO4 routine catalog drift")
    if installed:
        sql += guard("EXISTS (SELECT 1 FROM pg_class c WHERE c.oid=to_regclass('" + LEDGER + "') AND c.relrowsecurity AND pg_get_userbyid(c.relowner)='postgres' AND c.relacl::text='{postgres=arwdDxtm/postgres}') AND NOT EXISTS (SELECT 1 FROM " + LEDGER + ")", "GEO4 attempt ledger ACL or rows differ")
        sql += """SET LOCAL ROLE service_role;
SET LOCAL request.jwt.claims='{"role":"service_role"}';
DO $$ BEGIN
 IF public.net_geo3b_contact_claim(1)->>'status' IS DISTINCT FROM 'policy_disabled'
 THEN RAISE EXCEPTION 'Staging claim must remain disabled'; END IF;
END $$;
RESET ROLE;
SET LOCAL request.jwt.claims='{}';
DO $$ BEGIN
 IF private.net_geo3b_official_text_cycle(25,true)->>'status' IS DISTINCT FROM 'policy_disabled'
 THEN RAISE EXCEPTION 'Staging publisher must remain disabled'; END IF;
END $$;
"""
    else:
        sql += guard("to_regclass('" + LEDGER + "') IS NULL", "GEO4 ledger already exists")
    return sql


def transaction(sql, commit=False):
    return ("BEGIN;\nSET LOCAL search_path=public,pg_catalog;\n"
            "SET LOCAL lock_timeout='5s';\nSET LOCAL statement_timeout='45s';\n"
            "SELECT pg_catalog.pg_advisory_xact_lock(810021,20267);\n" +
            "LOCK TABLE " + ", ".join(PARENTS) + " IN ACCESS SHARE MODE;\n" +
            parent_guard() + sql + "\n" + ("COMMIT;\n" if commit else "ROLLBACK;\n"))


def manifest(sha, tooling, cli, ca, history, status, files):
    x = {"target": REF, "candidate": sha, "tooling": tooling, "cli": cli,
         "ca": hashlib.sha256(ca).hexdigest(), "history": sorted(history.items()),
         "state": status, "files": {k: hashlib.sha256(v).hexdigest() for k, v in files.items()}}
    return hashlib.sha256(json.dumps(x, sort_keys=True, separators=(",", ":")).encode()).hexdigest()


def run_staging():
    cmd = command_live()
    mode, sha, approved = cmd
    files = candidate(sha)
    if sys.argv[1:] == ["--preflight"]:
        print("GEO4_OWNER_AND_EXACT_REVIEW=PASS")
        return
    require(not sys.argv[1:], "Unexpected GEO4 runner arguments")
    tooling, cli = trusted_tooling()
    with tempfile.TemporaryDirectory(prefix="geo4-stage-") as directory:
        root = Path(directory)
        ca = configured_ca(root, os.environ.get("STAGING_READY1_DB_CA_PEM", ""))
        url, env = connection(os.environ.get("STAGING_READY1_DB_URL", ""), ca)
        query(env, "BEGIN READ ONLY;\nSET LOCAL search_path=public,pg_catalog;\n" + parent_guard() + "ROLLBACK;", label="GEO4 target and prerequisites")
        history = ledger(env)
        status = state(env, history)
        pending = [] if status == "installed" else [MIGRATION]
        require(not pending or max(history) < VERSION, "GEO4 migration is not newer than staging history")
        digest = manifest(sha, tooling, cli, ca.read_bytes(), history, status, files)
        if mode == "apply":
            require(digest == approved and status != "installed", "GEO4 approved PLAN manifest differs or already installed")
        repair = restore_body(files[RESTORE]) if status == "missing" else ""
        migration = files[MIGRATION_PATH]
        original_check = verify_schema(status == "installed", migration)
        rehearsal = repair + original_check
        if status != "installed":
            rehearsal += migration_body(migration) + "\n" + verify_schema(True, migration)
        query(env, transaction(rehearsal), label="GEO4 rollback-only rehearsal")
        require(ledger(env) == history and state(env, history) == status,
                "GEO4 rollback changed stage schema/history")
        print("GEO4_ROLLBACK_REHEARSAL=PASS")
        workspace = root / "workspace"
        workspace.mkdir()
        cli_env = workspace_plan(url, env, history, {MIGRATION: migration}, pending, workspace)
        print("GEO4_SELECTIVE_CLI_PLAN=PASS")
        print("GEO4_STAGE_STATE=" + status)
        print("GEO4_CANDIDATE_SHA=" + sha)
        print("GEO4_TOOLING_SHA=" + tooling)
        print("GEO4_PLAN_MANIFEST_SHA256=" + digest)
        if mode == "plan":
            print("GEO4_PLAN_COMPLETE=1; COMMITTED_WRITES=0")
            return
        require(command_live() == cmd and candidate(sha) == files,
                "GEO4 owner/review changed before apply")
        require(ledger(env) == history and state(env, history) == status,
                "GEO4 staging changed before apply")
        if repair:
            query(env, transaction(repair + verify_schema(False, migration), commit=True),
                  label="GEO4 staging-only prerequisite repair")
        require(state(env, history) == "restored" and ledger(env) == history,
                "GEO4 prerequisite readback failed")
        query(env, transaction(verify_schema(False, migration)), label="GEO4 restored schema readback")
        out, err = run(["supabase", "db", "push", "--db-url", url, "--dry-run"],
                       cli_env, cwd=workspace, label="GEO4 final selective CLI plan")
        plan_names(out + "\n" + err, pending)
        require(command_live() == cmd and candidate(sha) == files
                and ledger(env) == history and state(env, history) == "restored",
                "GEO4 final owner/review/history changed")
        run(["supabase", "db", "push", "--db-url", url, "--yes"],
            cli_env, cwd=workspace, timeout=240, label="GEO4 selective C1 migration")
        expected = dict(history)
        expected[VERSION] = NAME
        require(ledger(env) == expected and state(env, expected) == "installed",
                "GEO4 migration history readback differs")
        query(env, transaction(verify_schema(True, migration)), label="GEO4 installed ACL/policy readback")
        print("GEO4_STAGING_C1=VERIFIED; POLICY=DISABLED; PROD_WRITES=0")


if __name__ == "__main__":
    try:
        run_staging()
    except Exception:
        # Never leak arbitrary SQL, connection strings or returned content.
        print("GEO4_MAINTENANCE_STOP: validation or execution failed; inspect approved aggregate state")
        raise SystemExit(1) from None
