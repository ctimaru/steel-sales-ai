"""OPS1.C bootstrap: authenticate the real owner and inspect production READ ONLY.

This is not PLAN/APPLY, does not register a migration, grant privileges,
create an environment, run a crawler, or expose a connection string.
"""
from __future__ import annotations

from contextlib import contextmanager
from datetime import datetime, timezone
import json
import os
import re
from pathlib import Path
import tempfile

import sss_ops1_runner as ops

ENVIRONMENT = "sss-production-maintenance"
COMMAND = "SSS_OPS1_PRODUCTION_CHECK"
PR = 1719
ENV_PATH = f"repos/{ops.REPO}/environments/{ENVIRONMENT}"

# Only hard-coded stage names and failure classes can leave the runner.
STAGES = frozenset({"OWNER_ENVIRONMENT", "TOOLING", "CA", "CONNECTION",
                    "CATALOG", "IDENTITY", "FINAL_CHECK", "RECEIPT"})
FAILURES = frozenset({"TLS_HOSTNAME", "TLS_CERTIFICATE", "TLS_HANDSHAKE",
                      "AUTHENTICATION", "DNS", "NETWORK_TIMEOUT", "NETWORK",
                      "SQL_PERMISSION", "SQL_SCHEMA", "SQL_ERROR", "UNKNOWN",
                      "PROCESS_TIMEOUT", "PROCESS_ERROR"})
CONNECTION_ERRORS = {
    "Missing authorized target connection": "MISSING_OR_MALFORMED_URI",
    "Expected direct/session PostgreSQL URI on port 5432": "URI_FORMAT_OR_PORT",
    "Wrong Supabase target": "TARGET_MISMATCH",
    "Encode URI password characters": "PASSWORD_ENCODING",
    "Missing or invalid database password": "PASSWORD_PLACEHOLDER_OR_INVALID",
    "Invalid authorized connection": "INVALID_URI",
}

class ReadinessFailure(RuntimeError):
    def __init__(self, stage, category):
        # Refuse even a caller-supplied diagnostic if outside the fixed vocab.
        super().__init__("readiness failed")
        self.stage = stage if stage in STAGES else "UNKNOWN"
        self.category = category if category in (FAILURES | frozenset(CONNECTION_ERRORS.values()) |
                                                 {"FAILED", "MISSING_SECRET"}) else "FAILED"

def failure_class(stage, exc):
    if stage == "CONNECTION" and isinstance(exc, RuntimeError):
        return CONNECTION_ERRORS.get(str(exc), "FAILED")
    if stage in ("CATALOG", "TOOLING") and isinstance(exc, RuntimeError):
        match = re.search(r" failed \[([A-Z_]+)\]$", str(exc))
        if match and match.group(1) in FAILURES:
            return match.group(1)
    return "FAILED"

@contextmanager
def checked(stage):
    try:
        yield
    except ReadinessFailure:
        raise
    except (RuntimeError, ValueError, KeyError, TypeError, OSError) as exc:
        raise ReadinessFailure(stage, failure_class(stage, exc)) from None

def validate_event(env, event, now=None):
    expected = dict(GITHUB_EVENT_NAME="issue_comment",
                    GITHUB_REF="refs/heads/main", GITHUB_REF_PROTECTED="true",
                    GITHUB_REPOSITORY=ops.REPO, GITHUB_ACTOR=ops.OWNER,
                    GITHUB_ACTOR_ID=str(ops.OWNER_ID),
                    GITHUB_TRIGGERING_ACTOR=ops.OWNER, GITHUB_RUN_ATTEMPT="1")
    ops.require(all(env.get(k)==v for k,v in expected.items()), "Protected owner event required")
    c, issue, repo = event["comment"], event["issue"], event["repository"]
    def owner(x):
        return x.get("login")==ops.OWNER and x.get("id")==ops.OWNER_ID
    ops.require(event["action"]=="created" and repo["full_name"]==ops.REPO
        and owner(repo["owner"]) and owner(event["sender"]) and owner(c["user"])
        and c["author_association"]=="OWNER" and c["body"]==COMMAND
        and c["created_at"]==c["updated_at"] and type(c["id"]) is int and c["id"]>0
        and issue["number"]==PR and bool(issue.get("pull_request")),
        "Exact original owner readiness command required")
    created=datetime.fromisoformat(c["created_at"].replace("Z","+00:00"))
    ops.require(0 <= ((now or datetime.now(timezone.utc))-created).total_seconds() <= 7200,
                "Owner command expired")
    return c

def validate_environment(e, policies):
    p=e.get("deployment_branch_policy") or {}
    ops.require(e.get("name")==ENVIRONMENT and p.get("custom_branch_policies") is True
                and p.get("protected_branches") is False,
                "Create the dedicated environment and restrict its deployment branches to main")
    rows=policies.get("branch_policies") or []
    ops.require(policies.get("total_count")==1 and len(rows)==1
                and rows[0].get("name")=="main" and rows[0].get("type")=="branch",
                "Dedicated environment must allow exactly branch main, no wildcard or tag")
    # Respect existing approvals. Do not remove protection rules to run this check.
    return True

def preflight():
    e=os.environ
    c=validate_event(e,json.loads(Path(e["GITHUB_EVENT_PATH"]).read_text()))
    live=ops.api(f"repos/{ops.REPO}/issues/comments/{c['id']}")
    ops.require(live.get("issue_url")==f"https://api.github.com/repos/{ops.REPO}/issues/{PR}"
                and all(live.get(k)==c[k] for k in ("id","body","created_at","updated_at","author_association"))
                and live.get("user",{}).get("id")==ops.OWNER_ID
                and live.get("user",{}).get("login")==ops.OWNER, "Owner command changed")
    main=ops.api(f"repos/{ops.REPO}/git/ref/heads/main")["object"]["sha"]
    ops.require(e.get("GITHUB_SHA")==main==e.get("GITHUB_WORKFLOW_SHA"),
                "Protected main changed: obtain a fresh owner command")
    # Fail before a job can implicitly create an unprotected environment.
    validate_environment(ops.api(ENV_PATH),
                         ops.api(ENV_PATH+"/deployment-branch-policies?per_page=100"))
    return main

CATALOG = """SELECT jsonb_build_object(
 'read_only',current_setting('transaction_read_only')='on',
 'identity',current_database()='postgres' AND session_user='postgres' AND NOT pg_is_in_recovery(),
 'migration_count',(SELECT count(*) FROM supabase_migrations.schema_migrations),
 'latest_version',(SELECT max(version) FROM supabase_migrations.schema_migrations),
 'autofeed5_installed',EXISTS(SELECT 1 FROM supabase_migrations.schema_migrations WHERE version='20261205114850' AND name='net_it_autofeed5_phase1'),
 'autofeed5_version_count',(SELECT count(*) FROM supabase_migrations.schema_migrations WHERE version='20261205114850'),
 'stage_hash',(SELECT md5(pg_get_functiondef(p.oid)) FROM pg_proc p WHERE p.oid=to_regprocedure('private.net_it_seed1_stage_impl(uuid,jsonb)')),
 'owner_hash',(SELECT md5(p.proowner::text) FROM pg_proc p WHERE p.oid=to_regprocedure('private.net_it_seed1_stage_impl(uuid,jsonb)')),
 'acl_hash',(SELECT md5(coalesce(p.proacl::text,'')) FROM pg_proc p WHERE p.oid=to_regprocedure('private.net_it_seed1_stage_impl(uuid,jsonb)')),
 'service_only',coalesce(NOT has_function_privilege('anon',to_regprocedure('public.net_it_autofeed_stage(uuid,jsonb)'),'execute')
                 AND NOT has_function_privilege('authenticated',to_regprocedure('public.net_it_autofeed_stage(uuid,jsonb)'),'execute')
                 AND has_function_privilege('service_role',to_regprocedure('public.net_it_autofeed_stage(uuid,jsonb)'),'execute'),false));"""

def probe():
    with checked("OWNER_ENVIRONMENT"):
        tooling=preflight()
    with checked("TOOLING"):
        ops.require(ops.trusted_tooling()[0]==tooling,"Trusted tooling changed")
    # Deliberately independent of OPS1_ENABLED: the administrator can test
    # connectivity while write-capable maintenance stays disabled.
    with tempfile.TemporaryDirectory(prefix="ops1-readonly-") as tmp:
        root=Path(tmp); os.chmod(root,0o700)
        with checked("CA"):
            ca=ops.configured_ca(root,os.environ.get("OPS1_DB_CA_PEM"))
        with checked("CONNECTION"):
            raw=os.environ.get("OPS1_DB_URL")
            if not raw:
                raise ReadinessFailure("CONNECTION","MISSING_SECRET")
            _,env=ops.connection("production",raw,ca)
        env["PGOPTIONS"]+=" -c default_transaction_read_only=on"
        with checked("CATALOG"):
            data=ops.read_json(env,CATALOG,label="Production read-only readiness")
        with checked("IDENTITY"):
            ops.require(data["identity"] and data["read_only"] and data["migration_count"]>0,
                        "Unexpected database identity or read-only contract")
        # No raw SQL, row data, secret, connection details, or history export.
        with checked("FINAL_CHECK"):
            ops.require(preflight()==tooling,"Environment or owner command changed")
        receipt={"schema":1,"mode":"readiness_readonly","tooling":tooling,
                 "target":"production","run_id":int(os.environ["GITHUB_RUN_ID"]),
                 "catalog":data,"write_maintenance_enabled":os.environ.get("OPS1_ENABLED")=="1",
                 "result":"connection_verified","created_at":datetime.now(timezone.utc).isoformat()}
        dest=Path(os.environ["RUNNER_TEMP"])/"ops1-production-readiness"
        dest.mkdir(mode=0o700)
        (dest/"receipt.json").write_text(json.dumps(receipt,sort_keys=True)+"\n")
        print("OPS1_PRODUCTION_READINESS "+json.dumps(receipt,sort_keys=True))

if __name__=="__main__":
    import sys
    try:
        if sys.argv[1:]==["--preflight"]:
            preflight()
            print("OPS1_PRODUCTION_ENVIRONMENT_VERIFIED")
        elif sys.argv[1:]==["--probe"]:
            probe()
        else:
            raise RuntimeError("Only readiness preflight or probe supported")
    except ReadinessFailure as exc:
        print("OPS1_PRODUCTION_READINESS_FAILURE stage="+exc.stage+" category="+exc.category,
              file=sys.stderr)
        sys.exit(1)
    except (RuntimeError, ValueError, KeyError, TypeError, OSError):
        # Never print raw errors, connection strings or secret-bearing tracebacks.
        print("OPS1 production readiness stopped: check owner event, environment restrictions, authorized connection, TLS and read-only identity.",file=sys.stderr)
        sys.exit(1)
