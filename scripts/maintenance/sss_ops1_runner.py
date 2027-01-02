#!/usr/bin/env python3
"""SSS-OPS1: protected-main, exact-batch maintenance. No arbitrary SQL ingress.

The first registered release is commercial-1676. Extend the reviewed registry
AND add a batch-specific catalog contract before supporting another release.
GitHub credentials are read-only. DB credentials stay in their own environment.
Neither this script nor its workflow merges, deploys, admits a pilot or sends mail.
"""
from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
import re
import sys
import tempfile
from datetime import datetime, timezone
from urllib.parse import quote, unquote, urlencode, urlsplit

from net_de_maintenance_candidate import api
from net_de_staging_runner import (
    BASE_ENV, CLI_VERSION, ROOT, configured_ca, ledger, plan_names, query,
    read_json, require, run, trusted_tooling, connection as staging_connection,
)
from net_geo4_staging_runner import pinned_file
import sss_ops1_v1_batch as v1_batch
import net_eu_engine1_c1_stage as eu_c1
import net_eu_engine1_integrated_stage as eu_release
import sss_ops1_identity_adapter as identity
import sss_ops1_autofeed5_adapter as autofeed5
import sss_ops1_super_ai1_adapter as super_ai1
import sss_ops1_super_ai1_reader_adapter as super_ai1_reader
import sss_ops1_super_ai1_picker_adapter as super_ai1_picker
import sss_ops1_super_ai1_ledger_adapter as super_ai1_ledger
import sss_ops1_super_ai1_runtime_adapter as super_ai1_runtime
import sss_ops1_super_ai1_cutover_adapter as super_ai1_cutover
import sss_ops1_super_ai1_tci_adapter as super_ai1_tci
import sss_ops1_super_ai1_tci_e1_adapter as super_ai1_tci_e1
import sss_ops1_super_ai1_tci_e2_adapter as super_ai1_tci_e2
import sss_ops1_super_ai1_tci_e2c_adapter as super_ai1_tci_e2c
import sss_ops1_b2c1_adapter as b2c1
import sss_ops1_autonomous_admission as auto_staging
import sss_ops1_stock_adapter as stock
import sss_ops1_stock_production_adapter as stock_production
import sss_ops1_cloud_recovery_adapter as cloud_recovery
import sss_ops1_cloud_performance_adapter as cloud_performance
import sss_ops1_eu_production_adapter as eu_production
import sss_ops1_comm_cycle2d_adapter as comm_cycle2d
import sss_ops1_comm_cycle3_adapter as comm_cycle3
import sss_ops1_comm_archive1_adapter as comm_archive1
import sss_ops1_geo3_situas_adapter as geo3_situas
import sss_ops1_expert1_adapter as expert1

SUPER_AI1_ADAPTERS = {super_ai1.BATCH:super_ai1, super_ai1_reader.BATCH:super_ai1_reader, super_ai1_picker.BATCH:super_ai1_picker, super_ai1_ledger.BATCH:super_ai1_ledger, super_ai1_runtime.BATCH:super_ai1_runtime, super_ai1_cutover.BATCH:super_ai1_cutover, super_ai1_tci.BATCH:super_ai1_tci, super_ai1_tci_e1.BATCH:super_ai1_tci_e1, super_ai1_tci_e2.BATCH:super_ai1_tci_e2, super_ai1_tci_e2c.BATCH:super_ai1_tci_e2c}

STAGING_ADAPTERS = {**SUPER_AI1_ADAPTERS, stock.BATCH: stock, b2c1.BATCH: b2c1}
CATALOG_ADAPTERS = {**STAGING_ADAPTERS, stock_production.BATCH: stock_production, cloud_recovery.BATCH: cloud_recovery, cloud_performance.BATCH: cloud_performance, eu_production.BATCH: eu_production, comm_cycle2d.BATCH: comm_cycle2d, comm_cycle3.BATCH: comm_cycle3, comm_archive1.BATCH: comm_archive1, geo3_situas.BATCH: geo3_situas, expert1.BATCH: expert1}

REPO = "ctimaru/steel-sales-ai"
OWNER, OWNER_ID = "ctimaru", 22219219
HERE = Path(__file__).resolve().parent
REGISTRY = json.loads((HERE / "sss_ops1_batches.json").read_text())
REGISTRY["batches"][eu_release.BATCH] = {**eu_release.REGISTRY, "targets":["staging"]}
REGISTRY["batches"].update(identity.REGISTRY)
REGISTRY["batches"].update(autofeed5.REGISTRY)
for adapter in CATALOG_ADAPTERS.values():
    REGISTRY["batches"].update(adapter.REGISTRY)
TARGETS = {"staging": "lwrrrphakpbjhbzljqhn", "production": "ecrafjdummcdfycznitx"}
WORKFLOW = ".github/workflows/sss-ops1-maintenance.yml"
DISPATCH_WORKFLOW = ".github/workflows/sss-ops1-autofeed5-staging.yml"
DISPATCH_AUTH = "autofeed5-owner-workflow-dispatch-v1"
DISPATCH_BATCHES = frozenset((autofeed5.RECOVERY, autofeed5.PHASE1))
DISPATCH_SCOPES = {
    DISPATCH_AUTH: (DISPATCH_WORKFLOW, DISPATCH_BATCHES),
    super_ai1.DISPATCH_AUTH: (super_ai1.DISPATCH_WORKFLOW, frozenset(SUPER_AI1_ADAPTERS) - {super_ai1_tci_e2.BATCH, super_ai1_tci_e2c.BATCH}),
    stock.DISPATCH_AUTH: (stock.DISPATCH_WORKFLOW, frozenset((stock.BATCH,))),
    b2c1.DISPATCH_AUTH: (b2c1.DISPATCH_WORKFLOW, frozenset((b2c1.BATCH,))),
    stock_production.DISPATCH_AUTH: (stock_production.DISPATCH_WORKFLOW, frozenset((stock_production.BATCH,))),
}
ARTIFACT = "sss-ops1-receipt"
SHA = r"[a-f0-9]{40}"
DIGEST = r"[a-f0-9]{64}"
RUNID = r"[1-9][0-9]{0,15}"
VERSIONS = ("20261202124930", "20261202130838", "20261204100919")
NETWORK_C1 = "network-c1-1690"
# Explicitly read-only scope. This is not a production APPLY registration.
V1_READBACK = "super-ai1-v1-production-readback"
V1_QUALIFICATION_SHA = "46b6d8d1c7f890d91f7be53c298581b8a8155d2a"
V1_READBACK_VERSIONS = (*VERSIONS, "20261209195316", "20261210153524", "20261211092222")
REGISTRY["batches"][v1_batch.BATCH] = v1_batch.ENTRY
REGISTRY["batches"][V1_READBACK] = {
    "pr": 1779, "branch": "ops/super-ai1-v1-production-cutover",
    "accepted_sha": V1_QUALIFICATION_SHA, "targets": ["staging"], "modes": ["readback"],
}


def versions_for(batch):
    if batch == v1_batch.BATCH:
        return tuple(n[:14] for n, _ in v1_batch.FILES)
    if batch == V1_READBACK:
        return V1_READBACK_VERSIONS
    if batch == b2c1.BATCH:
        return (b2c1.VERSION,)
    if batch == cloud_recovery.BATCH:
        return (cloud_recovery.VERSION,)
    if batch == cloud_performance.BATCH:
        return (cloud_performance.VERSION,)
    if batch == eu_production.BATCH:
        return eu_production.VERSIONS
    if batch == stock.BATCH:
        return stock.VERSIONS
    if batch == stock_production.BATCH:
        return stock_production.VERSIONS
    if batch == comm_cycle2d.BATCH:
        return (comm_cycle2d.VERSION,)
    if batch == comm_cycle3.BATCH:
        return (comm_cycle3.VERSION,)
    if batch == comm_archive1.BATCH:
        return (comm_archive1.VERSION,)
    if batch == geo3_situas.BATCH:
        return (geo3_situas.VERSION,)
    if batch == expert1.BATCH:
        return (expert1.VERSION,)
    if batch in SUPER_AI1_ADAPTERS:
        return (SUPER_AI1_ADAPTERS[batch].VERSION,)
    if batch in autofeed5.REGISTRY:
        return autofeed5.versions_for(batch)
    if batch in identity.REGISTRY:
        return identity.versions_for(batch)
    if batch == eu_release.BATCH:
        return eu_release.VERSIONS
    require(batch in ("commercial-1676", NETWORK_C1), "No catalog adapter for this batch")
    return (eu_c1.VERSION,) if batch == NETWORK_C1 else VERSIONS

def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(",", ":"),
                                     ensure_ascii=True).encode()).hexdigest()

def parse_command(body):
    require(isinstance(body, str) and len(body) <= 400 and body == body.strip(),
            "Invalid OPS1 command")
    p = body.split(" ")
    require(len(p) >= 4 and all(p) and p[0] in ("SSS_OPS1_PLAN", "SSS_OPS1_APPLY", "SSS_OPS1_READBACK"),
            "Invalid OPS1 command")
    action, target, batch, sha = p[:4]
    require(target in TARGETS and batch in REGISTRY["batches"] and re.fullmatch(SHA, sha),
            "Unknown target or unregistered batch")
    require(target in REGISTRY["batches"][batch].get("targets", tuple(TARGETS)),
            "Batch not authorized for this target")
    require((batch != V1_READBACK or action == "SSS_OPS1_READBACK")
            and (action != "SSS_OPS1_READBACK" or
                 (batch in (V1_READBACK, cloud_recovery.BATCH, cloud_performance.BATCH, eu_production.BATCH) and target == "staging")),
            "Installed-state evidence is scoped to registered staging readback")
    # The registry is executable approval scope, not a mutable PR comment.
    require(REGISTRY["batches"][batch]["accepted_sha"] == sha, "Release SHA not registered")
    require(batch not in SUPER_AI1_ADAPTERS,"SUPER-AI1 requires dedicated workflow dispatch")
    require(batch not in (stock.BATCH,stock_production.BATCH),"Stock requires dedicated workflow dispatch")
    require(batch != b2c1.BATCH,"B2C1 requires dedicated workflow dispatch")
    if batch == cloud_performance.BATCH:
        return cloud_performance.parse(p,RUNID,DIGEST)
    if batch == v1_batch.BATCH:
        require(action in ("SSS_OPS1_PLAN","SSS_OPS1_APPLY") and target == "production", "V1 production only")
    apply = action == "SSS_OPS1_APPLY"
    if batch in identity.REGISTRY:
        identity.authorize(batch,target,"apply" if apply else "plan")
    base_length = 4 + (2 if apply else 0) + (1 if target == "production" else 0)
    owner_acceptance_id = None
    if batch in identity.REGISTRY and target == "staging" and len(p) == base_length+2:
        require(p[-2] == "OWNER_ACCEPT" and re.fullmatch(RUNID,p[-1]),
                "Invalid single-founder acceptance arguments")
        owner_acceptance_id = int(p[-1])
    else:
        require(len(p) == base_length, "Invalid approval arguments")
    cmd = dict(mode="readback" if action == "SSS_OPS1_READBACK" else ("apply" if apply else "plan"), target=target, batch=batch, sha=sha,
               plan_run=None, manifest=None, staging_run=None)
    if owner_acceptance_id is not None:
        cmd["owner_acceptance_id"] = owner_acceptance_id
    if apply:
        require(re.fullmatch(RUNID, p[4]) and re.fullmatch(DIGEST, p[5]), "Invalid PLAN receipt")
        cmd.update(plan_run=int(p[4]), manifest=p[5])
    if target == "production":
        require(re.fullmatch(RUNID, p[-1]), "Production requires staging evidence")
        cmd["staging_run"] = int(p[-1])
    if batch == v1_batch.BATCH:
        v1_batch.require_command(cmd)
    if batch == eu_production.BATCH:
        eu_production.authorize(cmd)
    if batch == comm_cycle2d.BATCH:
        comm_cycle2d.authorize(cmd)
    if batch == comm_cycle3.BATCH:
        comm_cycle3.authorize(cmd)
    if batch == comm_archive1.BATCH:
        comm_archive1.authorize(cmd)
    if batch == geo3_situas.BATCH:
        geo3_situas.authorize(cmd)
    if batch == expert1.BATCH:
        expert1.authorize(cmd)
    return cmd

def batch_command_issues(batch):
    entry = REGISTRY["batches"][batch]
    issues = entry.get("command_issues")
    return issues if isinstance(issues, (list, tuple)) else [entry["pr"]]


def owner_event(env=None, event=None, now=None):
    e = os.environ if env is None else env
    event = json.loads(Path(e["GITHUB_EVENT_PATH"]).read_text()) if event is None else event
    c, issue, repo = event["comment"], event["issue"], event["repository"]
    cmd = parse_command(c["body"])
    agent = expert1.agent_comment(cmd, c["user"], event["sender"])
    def owner(x):
        return x.get("login") == OWNER and x.get("id") == OWNER_ID
    if agent:
        required = dict(GITHUB_EVENT_NAME="issue_comment", GITHUB_REF="refs/heads/main",
                        GITHUB_REF_PROTECTED="true", GITHUB_REPOSITORY=REPO,
                        GITHUB_ACTOR=expert1.AGENT_LOGIN,
                        GITHUB_ACTOR_ID=str(expert1.AGENT_COMMENT_USER_ID),
                        GITHUB_TRIGGERING_ACTOR=expert1.AGENT_LOGIN, GITHUB_RUN_ATTEMPT="1")
    else:
        required = dict(GITHUB_EVENT_NAME="issue_comment", GITHUB_REF="refs/heads/main",
                        GITHUB_REF_PROTECTED="true", GITHUB_REPOSITORY=REPO,
                        GITHUB_ACTOR=OWNER, GITHUB_ACTOR_ID=str(OWNER_ID),
                        GITHUB_TRIGGERING_ACTOR=OWNER, GITHUB_RUN_ATTEMPT="1")
    require(all(e.get(k) == v for k, v in required.items()), "Protected owner event required")
    require(event["action"] == "created" and repo["full_name"] == REPO
            and owner(repo["owner"])
            and ((owner(event["sender"]) and owner(c["user"])) or agent)
            and ((c["author_association"] == "OWNER") if not agent else True)
            and c["created_at"] == c["updated_at"]
            and type(c["id"]) is int and c["id"] > 0
            and issue["state"] in (("open","closed") if cmd["batch"]==eu_release.BATCH else (("closed",) if cmd["batch"] in (NETWORK_C1,autofeed5.RECOVERY,V1_READBACK,v1_batch.BATCH,cloud_recovery.BATCH,cloud_performance.BATCH,eu_production.BATCH,comm_cycle2d.BATCH,expert1.BATCH) else ("open",)))
            and bool(issue.get("pull_request"))
            and issue["number"] in batch_command_issues(cmd["batch"]),
            "Unexpected or edited owner command")
    created = datetime.fromisoformat(c["created_at"].replace("Z", "+00:00"))
    require(0 <= ((now or datetime.now(timezone.utc)) - created).total_seconds() <= 7200,
            "Owner command expired")
    if cmd.get("owner_acceptance_id") is not None:
        require(cmd["owner_acceptance_id"] != c["id"], "Separate acceptance comment required")
        cmd.update(_owner_command_id=c["id"], _owner_command_created=c["created_at"])
    return cmd, c

def dispatch_owner(value):
    return isinstance(value, dict) and value.get("login") == OWNER and value.get("id") == OWNER_ID


def dispatch_command(env=None, event=None):
    e = os.environ if env is None else env
    choices=[(auth,workflow,batches) for auth,(workflow,batches) in DISPATCH_SCOPES.items()
             if e.get("GITHUB_WORKFLOW_REF")==f"{REPO}/{workflow}@refs/heads/main"]
    require(len(choices)==1,"Unregistered staging dispatch workflow")
    auth,workflow,batches=choices[0]
    required = dict(GITHUB_EVENT_NAME="workflow_dispatch", GITHUB_REF="refs/heads/main",
                    GITHUB_REF_PROTECTED="true", GITHUB_REPOSITORY=REPO,
                    GITHUB_ACTOR=OWNER, GITHUB_ACTOR_ID=str(OWNER_ID),
                    GITHUB_TRIGGERING_ACTOR=OWNER, GITHUB_RUN_ATTEMPT="1",
                    GITHUB_WORKFLOW_REF=f"{REPO}/{workflow}@refs/heads/main")
    tooling = e.get("GITHUB_SHA", "")
    run_id = e.get("GITHUB_RUN_ID", "")
    require(all(e.get(k) == v for k, v in required.items()) and re.fullmatch(SHA, tooling)
            and e.get("GITHUB_WORKFLOW_SHA") == tooling and re.fullmatch(RUNID, run_id),
            "Protected staging dispatch by the owner required")
    event = json.loads(Path(e["GITHUB_EVENT_PATH"]).read_text()) if event is None else event
    repo, inputs = event.get("repository", {}), event.get("inputs")
    require(repo.get("full_name") == REPO and repo.get("default_branch") == "main"
            and dispatch_owner(repo.get("owner")) and dispatch_owner(event.get("sender"))
            and event.get("ref") in ("main", "refs/heads/main"), "Unexpected staging dispatch event")
    require(isinstance(inputs, dict) and set(inputs) <= {"operation", "batch", "plan_run_id"},
            "Unexpected staging dispatch inputs")
    mode, batch, plan = inputs.get("operation"), inputs.get("batch"), inputs.get("plan_run_id", "")
    require(mode in ("plan", "apply") and isinstance(batch, str) and batch in batches
            and isinstance(plan, str), "Unregistered staging dispatch scope")
    require((mode == "plan" and plan == "") or
            (mode == "apply" and re.fullmatch(RUNID, plan) and plan != run_id),
            "APPLY requires a distinct staging PLAN run ID")
    # Production is a distinct exact Stock workflow, not an input-selected
    # destination. Existing staging dispatches cannot select this scope.
    production=auth==stock_production.DISPATCH_AUTH
    require(not production or batch==stock_production.BATCH,"Unexpected production dispatch")
    return dict(mode=mode, target="production" if production else "staging", batch=batch,
                sha=REGISTRY["batches"][batch]["accepted_sha"],plan_run=int(plan) if plan else None,
                manifest=None, staging_run=stock_production.HOSTED_RUN if production else None,
                _authorization=auth)


def dispatch_run_matches(r, run_id, tooling, auth=DISPATCH_AUTH):
    if auth not in DISPATCH_SCOPES:
        return False
    workflow,_=DISPATCH_SCOPES[auth]
    return (r.get("id") == run_id and r.get("event") == "workflow_dispatch"
            and r.get("path", "").split("@",1)[0] == workflow
            and r.get("head_branch") == "main" and r.get("head_sha") == tooling
            and r.get("run_attempt") == 1 and dispatch_owner(r.get("actor"))
            and dispatch_owner(r.get("triggering_actor"))
            and (r.get("repository") or {}).get("full_name") == REPO
            and (r.get("head_repository") or {}).get("full_name") == REPO)


def command_live():
    if os.environ.get("GITHUB_EVENT_NAME") == "push":
        event=json.loads(Path(os.environ["GITHUB_EVENT_PATH"]).read_text())
        return auto_staging.command(os.environ,event,api,pinned_file,verify_runs)
    if os.environ.get("GITHUB_EVENT_NAME") == "workflow_dispatch":
        cmd = dispatch_command()
        run_id = int(os.environ["GITHUB_RUN_ID"])
        live = api(f"repos/{REPO}/actions/runs/{run_id}")
        require(dispatch_run_matches(live, run_id, os.environ["GITHUB_SHA"],cmd["_authorization"])
                and live.get("status") == "in_progress", "Untrusted staging dispatch run")
        when = datetime.fromisoformat(live["created_at"].replace("Z", "+00:00"))
        require(0 <= (datetime.now(timezone.utc)-when).total_seconds() <= 7200,
                "Staging dispatch expired")
        return cmd
    cmd, c = owner_event()
    agent = expert1.agent_comment(cmd, c["user"], c["user"])
    issues = batch_command_issues(cmd["batch"])
    live = api(f"repos/{REPO}/issues/comments/{c['id']}")
    issue_ok = any(live.get("issue_url") == f"https://api.github.com/repos/{REPO}/issues/{n}"
                   for n in issues)
    keys = ("id", "body", "created_at", "updated_at")
    if not agent:
        keys += ("author_association",)
        user_ok = live["user"]["id"] == OWNER_ID and live["user"]["login"] == OWNER
    else:
        user_ok = (live["user"]["id"] == expert1.AGENT_COMMENT_USER_ID
                   and live["user"]["login"] == expert1.AGENT_LOGIN)
    require(issue_ok and all(live.get(k) == c[k] for k in keys) and user_ok,
            "Owner command changed or deleted")
    return cmd

def verify_runs(runs, batch):
    gates = {g[0]: g for g in batch["gates"]}
    latest = {}
    for r in sorted(runs, key=lambda x: (x.get("created_at",""), x.get("run_attempt",0), x["id"])):
        g = gates.get(r.get("workflow_id"))
        if (g and r.get("head_sha") == batch["accepted_sha"] and r.get("head_branch") == batch["branch"]
                and r.get("event") == "pull_request" and r.get("name") == g[1]
                and r.get("path","").split("@",1)[0] == g[2]
                and r.get("repository",{}).get("full_name") == REPO
                and r.get("head_repository",{}).get("full_name") == REPO):
            latest[g[0]] = r
    require(set(latest) == set(gates) and all(r.get("status") == "completed" and
            r.get("conclusion") == "success" for r in latest.values()), "Registered exact-head CI not green")

def candidate(cmd):
    batch = REGISTRY["batches"][cmd["batch"]]
    versions_for(cmd["batch"])
    require(cmd["target"] in batch.get("targets", tuple(TARGETS)), "Batch target not authorized")
    main_sha = api(f"repos/{REPO}/git/ref/heads/main")["object"]["sha"]
    require(os.environ.get("GITHUB_SHA") == main_sha, "Protected main changed: obtain a fresh PLAN")
    if cmd["batch"] == v1_batch.BATCH:
        return v1_batch.materialize(v1_batch.plan_sources(cmd, main_sha, api, pinned_file), {})
    if cmd["batch"] == V1_READBACK:
        import sss_ops1_v1_production_adapter as v1
        return v1.readback_candidate(cmd, main_sha, api, pinned_file)
    if cmd["batch"] in CATALOG_ADAPTERS:
        return CATALOG_ADAPTERS[cmd["batch"]].candidate(cmd,main_sha,api,pinned_file,verify_runs)
    p = api(f"repos/{REPO}/pulls/{batch['pr']}")
    require(not p["draft"] and p["base"]["ref"] == "main"
            and p["base"]["repo"]["full_name"] == REPO
            and p["head"]["sha"] == cmd["sha"] and p["head"]["ref"] == batch["branch"]
            and p["head"]["repo"]["full_name"] == REPO, "Accepted release changed")
    if cmd["batch"] in autofeed5.REGISTRY:
        return autofeed5.candidate(cmd,main_sha,p,api,pinned_file,verify_runs)
    if cmd["batch"] in identity.REGISTRY:
        return identity.candidate(cmd,main_sha,p,api,pinned_file)
    if cmd["batch"] == eu_release.BATCH:
        return eu_release.candidate(cmd,main_sha,p,api)
    if cmd["batch"] == NETWORK_C1:
        # Only the already merged, immutable C1 migration is eligible for
        # this staging-only branch of OPS1. Do not relax the commercial path.
        require(p["state"] == "closed" and p["merged"] is True
                and p["merge_commit_sha"] == batch["merged_sha"], "C1 merged evidence changed")
        compare = api(f"repos/{REPO}/compare/{batch['merged_sha']}...{main_sha}")
        require(compare.get("status") in ("identical","ahead"), "C1 merge not on protected main")
    else:
        require(p["state"] == "open" and not p["merged"], "Accepted release changed")
    result = api(f"repos/{REPO}/actions/runs?head_sha={cmd['sha']}&per_page=100")
    require(result["total_count"] <= 100, "Ambiguous CI run history")
    verify_runs(result["workflow_runs"], batch)
    for _, _, path, blob in batch["gates"]:
        pinned_file(path, cmd["sha"], blob)
    files = {}
    for m in batch["migrations"]:
        name = m["name"]
        require(re.fullmatch(r"\d{14}_[a-z0-9_]+\.sql", name), "Invalid registry filename")
        files[name] = pinned_file("supabase/migrations/" + name, cmd["sha"], m["blob"])
        if cmd["batch"] == NETWORK_C1:
            require(name == eu_c1.FILE and hashlib.sha256(files[name]).hexdigest() == eu_c1.DIGEST,
                    "C1 immutable migration digest mismatch")
            require(pinned_file("supabase/migrations/" + name, main_sha, m["blob"]) == files[name],
                    "C1 migration not identical on main")
    require(tuple(n[:14] for n in files) == versions_for(cmd["batch"]), "Unexpected batch scope")
    return files

def connection(target, raw, ca):
    # Reuse the established staging guard: it normalizes raw reserved
    # characters before URL parsing, then verifies exact endpoint and port.
    # This route can never accept production credentials.
    if target == "staging":
        try:
            url, env = staging_connection(raw, ca)
            password = env.get("PGPASSWORD", "")
            require(password and not any(ord(c)<32 or ord(c)==127 for c in password),
                    "Invalid staging password")
            env.update(PGOPTIONS="-c lock_timeout=1500ms -c statement_timeout=60000",
                       PGAPPNAME="sss_ops1_maintenance", LC_ALL="C")
            return url, env
        except (ValueError, TypeError):
            raise RuntimeError("Invalid authorized staging connection") from None
    # Never normalize or repurpose staging credentials for production.
    require(target == "production" and raw and raw == raw.strip() and
            not any(c.isspace() for c in raw), "Missing authorized target connection")
    try:
        p = urlsplit(raw)
        require(p.scheme in ("postgres","postgresql") and p.port == 5432
                and p.path == "/postgres" and p.password and not p.fragment
                and p.query in ("","sslmode=require","sslmode=verify-ca","sslmode=verify-full"),
                "Expected direct/session PostgreSQL URI on port 5432")
        ref = TARGETS[target]
        direct = p.hostname == "db." + ref + ".supabase.co" and p.username == "postgres"
        pooler = bool(re.fullmatch(r"[a-z0-9-]+[.]pooler[.]supabase[.]com", p.hostname or "")) \
                 and p.username == "postgres." + ref
        require(direct or pooler, "Wrong Supabase target")
        require(not any(c in p.password for c in "@/:"), "Encode URI password characters")
        password = unquote(p.password)
        require(password and not any(ord(c)<32 or ord(c)==127 for c in password)
                and not any(x in password.lower() for x in ("[your-password]","[password]","<password>")),
                "Missing or invalid database password")
    except (ValueError, TypeError):
        raise RuntimeError("Invalid authorized connection") from None
    url = ("postgresql://" + p.username + ":" + quote(password, safe="") + "@"
           + p.hostname + ":5432/postgres?" + urlencode({"sslmode":"verify-full","sslrootcert":str(ca)}))
    env = {k: os.environ[k] for k in BASE_ENV if k in os.environ}
    env.update(PGHOST=p.hostname, PGPORT="5432", PGDATABASE="postgres", PGUSER=p.username,
               PGPASSWORD=password, PGSSLMODE="verify-full", PGSSLROOTCERT=str(ca),
               PGCONNECT_TIMEOUT="12", PGOPTIONS="-c lock_timeout=1500ms -c statement_timeout=60000",
               PGAPPNAME="sss_ops1_maintenance", LC_ALL="C")
    return url, env

CATALOG = """SELECT jsonb_build_object(
 'target_ok',current_database()='postgres' AND session_user='postgres' AND NOT pg_is_in_recovery(),
 'c3_schema',to_regnamespace('industrial_service_private') IS NOT NULL,
 'd4_schema',to_regnamespace('rfqh_assisted_private') IS NOT NULL,
 'constraint',exists(select 1 from pg_constraint where conrelid='public.buyer_rfq_dispatches'::regclass
    and contype='u' and pg_get_constraintdef(oid)='UNIQUE (supplier_id)'),
 'trigger',exists(select 1 from pg_trigger where tgrelid='public.buyer_rfq_negotiation_messages'::regclass
    and tgname='rfqh6_queue_notification_ledger' and tgenabled in ('O','A')),
 'marker',(select md5(prosrc) from pg_proc where oid=to_regprocedure('private.rfqh6_mark_notification_impl(uuid,text,text,text)')),
 'webhook',(select md5(prosrc) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='rfqh_secure' and p.proname='rfqh3_ingest_resend_event_impl' limit 1),
 'marker_guard',exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='private' and p.proname='rfqh6_mark_notification_impl'
      and position('ASSISTED_LEGACY_MARK_DENIED' in p.prosrc)>0),
 'webhook_guard',exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='rfqh_secure' and p.proname='rfqh3_ingest_resend_event_impl'
      and position('rfqh_assisted_private.transport_intents' in p.prosrc)>0),
 'queued',(select count(*) from public.buyer_rfq_dispatch_messages where status='queued'),
 'unsafe_legacy',(select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relname in ('buyer_rfq_negotiation_messages','buyer_rfq_dispatch_messages','buyer_rfq_negotiation_targets')
    and (has_table_privilege('authenticated',c.oid,'UPDATE,DELETE') or has_table_privilege('anon',c.oid,'UPDATE,DELETE')))
);"""
def schema_catalog(env, schema, prefix):
    # Constants from the registered adapter, never a command-provided identifier.
    require((schema,prefix) in (("industrial_service_private","ags_service_"),
                                 ("rfqh_assisted_private","rfqh6_assisted_")), "Invalid catalog scope")
    return read_json(env, f"""select jsonb_build_object(
     'tables',(select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace
       where n.nspname='{schema}' and c.relkind='r'),
     'unsafe_tables',(select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace
       where n.nspname='{schema}' and c.relkind='r' and (not c.relrowsecurity
        or has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE')
        or has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE')
        or has_table_privilege('service_role',c.oid,'SELECT,INSERT,UPDATE,DELETE'))),
     'facades',(select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
       where n.nspname='public' and left(p.proname,length('{prefix}'))='{prefix}'),
     'unsafe_facades',(select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
       where n.nspname='public' and left(p.proname,length('{prefix}'))='{prefix}'
       and (p.prosecdef or not coalesce(p.proconfig @> array['search_path=""'],false)
        or has_function_privilege('service_role',p.oid,'EXECUTE')
        or (case when p.proname='rfqh6_assisted_ingest_resend_event'
          then not has_function_privilege('anon',p.oid,'EXECUTE') or has_function_privilege('authenticated',p.oid,'EXECUTE')
          else not has_function_privilege('authenticated',p.oid,'EXECUTE') or has_function_privilege('anon',p.oid,'EXECUTE') end))),
     'unsafe_private',(select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
       where n.nspname='{schema}' and (has_function_privilege('service_role',p.oid,'EXECUTE')
         or not coalesce(p.proconfig @> array['search_path=""'],false)
         or (has_function_privilege('anon',p.oid,'EXECUTE') and not ('{schema}'='rfqh_assisted_private' and p.proname='ingest'))
         or (has_function_privilege('authenticated',p.oid,'EXECUTE') and
           not (case when '{schema}'='industrial_service_private' then p.proname in
             ('create_request','release_request','buyer_read','processor_read','save_offer','submit_offer','revoke_recipient','buyer_index','candidates','processor_index')
             else p.proname in ('ready','prepare','confirm','reserve','authorize_post','ack') end))))
    );""", label="OPS1 private catalog")

def state(env, history):
    s = read_json(env, CATALOG, label="OPS1 commercial catalog")
    c3 = all(v in history for v in VERSIONS[:2])
    require(c3 or not any(v in history for v in VERSIONS[:2]), "Partial C3 history: stop")
    d4 = VERSIONS[2] in history
    require(s["target_ok"] and s["constraint"] and s["trigger"] and s["unsafe_legacy"]==0
            and s["queued"]==0 and s["c3_schema"]==c3 and s["d4_schema"]==d4
            and (not d4 or c3), "Commercial catalog mismatch or active delivery queue")
    if c3:
        s["c3"] = schema_catalog(env,"industrial_service_private","ags_service_")
        require(s["c3"] == dict(tables=6,unsafe_tables=0,facades=10,unsafe_facades=0,unsafe_private=0),
                "C3 ACL/RLS contract failed")
        s["c3_closed"] = query(env,"select count(*) from industrial_service_private.pilot_admissions;") == "0"
        require(s["c3_closed"], "C3 pilot already active: separate change needed")
    if d4:
        s["d4"] = schema_catalog(env,"rfqh_assisted_private","rfqh6_assisted_")
        require(s["d4"] == dict(tables=7,unsafe_tables=0,facades=7,unsafe_facades=0,unsafe_private=0),
                "D4 ACL/RLS contract failed")
        s["d4_closed"] = query(env,"select ((select count(*) from rfqh_assisted_private.admissions)=0 and "
            "(select count(*) from rfqh_assisted_private.settings where singleton and transport_secret_sha256 is null)=1 "
            "and (select count(*) from rfqh_assisted_private.confirmations)=0 "
            "and (select count(*) from rfqh_assisted_private.transport_intents)=0)::text;") == "true"
        require(s["d4_closed"] and s["marker_guard"] and s["webhook_guard"], "D4 not default-closed or legacy guards absent")
    else:
        require(s["marker"] == "79ea4b5458f86a0516881035d8f5cda8"
                and s["webhook"] == "f29b7781dd76f04d9aee0bfd64fbdfae", "Legacy functions drifted")
    return s

def c1_pending(history):
    require(history.get("20261202140313") == "net_de_auto1_private_intake",
            "Required DE staging migration absent")
    # Staging already received the independent commercial D4 migration.
    # OPS1 selective --include-all can install the exact missing older C1
    # without history repair. All other later versions remain fail closed.
    known_later = {"20261204100919": "rfqh6_assisted_delivery"}
    for version, name in history.items():
        if version > eu_c1.VERSION:
            require(known_later.get(version) == name, "Unrecognized later staging migration")
    if eu_c1.VERSION in history:
        require(history[eu_c1.VERSION] == eu_c1.NAME, "C1 version/name collision")
        return []
    return [eu_c1.FILE]


def batch_state(env, history, cmd):
    if cmd["batch"] == v1_batch.BATCH:
        return v1_batch.production_state(cmd, env, history)
    if cmd["batch"] in CATALOG_ADAPTERS:
        return CATALOG_ADAPTERS[cmd["batch"]].state(env,history,cmd,read_json)
    if cmd["batch"] in autofeed5.REGISTRY:
        return autofeed5.state(env,history,cmd,read_json)
    if cmd["batch"] in identity.REGISTRY:
        return identity.state(env,history,cmd,read_json)
    if cmd["batch"] == eu_release.BATCH:
        require(cmd["target"]=="staging","Integrated staging only")
        return eu_release.state(env,history)
    if cmd["batch"] != NETWORK_C1:
        return state(env, history)
    require(cmd["target"] == "staging", "C1 staging only")
    require(read_json(env,"SELECT to_jsonb(current_database()='postgres' AND session_user='postgres' AND NOT pg_is_in_recovery());") is True,
            "Unexpected staging identity")
    pending = c1_pending(history)
    status = eu_c1.installed_state(env)
    require((status == "missing") == bool(pending), "C1 catalog/history mismatch")
    query(env,eu_c1.transaction(eu_c1.PRECHECK,readonly=True),label="C1 dependency readback")
    if status == "installed":
        query(env,eu_c1.transaction(eu_c1.VERIFY,readonly=True),label="C1 RLS/default-closed readback")
    return {"c1":status,"dependency":"verified","disabled_empty":status=="installed"}


def c1_rehearsal(env, history, files, cmd):
    if cmd["batch"] != NETWORK_C1 or not c1_pending(history):
        return
    require(ledger(env)==history and batch_state(env,history,cmd)["c1"]=="missing",
            "C1 staging drift before rehearsal")
    query(env,eu_c1.transaction(eu_c1.PRECHECK+"\n"+files[eu_c1.FILE].decode("utf-8")+"\n"+eu_c1.VERIFY),
          label="C1 rollback rehearsal")
    require(ledger(env)==history and batch_state(env,history,cmd)["c1"]=="missing",
            "C1 rollback rehearsal did not restore state")


def selective_workspace(url, env, history, files, pending, workspace):
    cli = {k:v for k,v in env.items() if k in BASE_ENV}
    cli.update(SUPABASE_TELEMETRY_DISABLED="1")
    for args, flags in [(["migration","fetch","--help"],["--db-url"]),
                        (["db","push","--help"],["--dry-run","--include-all","--db-url"])]:
        out, err = run(["supabase",*args],cli,cwd=workspace,label="OPS1 CLI help")
        require(all(f in out+err for f in flags), "Pinned CLI missing required flag")
    run(["supabase","init"],cli,cwd=workspace,label="OPS1 CLI init")
    run(["supabase","migration","fetch","--db-url",url],cli,cwd=workspace,label="OPS1 fetch actual history")
    directory = workspace / "supabase" / "migrations"
    fetched = []
    for path in directory.iterdir():
        m = re.fullmatch(r"(\d{14})(?:_[A-Za-z0-9_-]+)?\.sql",path.name)
        require(path.is_file() and not path.is_symlink() and m, "Unexpected fetched migration file")
        fetched.append(m.group(1))
    require(len(fetched)==len(set(fetched)) and set(fetched)==set(history), "Fetched history differs")
    for name in pending:
        path = directory/name
        require(not path.exists(), "Duplicate pending version")
        path.write_bytes(files[name])
    require(ledger(env)==history, "History changed before PLAN")
    if pending:
        out,err=run(["supabase","db","push","--db-url",url,"--include-all","--dry-run"],
                    cli,cwd=workspace,label="OPS1 selective PLAN")
        plan_names(out+"\n"+err,pending)
    require(ledger(env)==history, "History changed during PLAN")
    return cli

def receipt_from(run_id, tooling, mode, target, cmd, directory):
    if auto_staging.is_autonomous(cmd):
        require(mode=="plan" and target=="staging" and run_id==cmd.get("plan_run"),
                "Autonomous receipt scope differs")
        return auto_staging.load_plan(cmd,tooling,directory,api,run,BASE_ENV)
    r = api(f"repos/{REPO}/actions/runs/{run_id}")
    auth=cmd.get("_authorization")
    dispatch = auth in DISPATCH_SCOPES
    if dispatch:
        fixed_target="production" if auth==stock_production.DISPATCH_AUTH else "staging"
        require(mode == "plan" and target == cmd["target"] == fixed_target
                and cmd["batch"] in DISPATCH_SCOPES[auth][1] and dispatch_run_matches(r,run_id,tooling,auth),
                "Untrusted staging dispatch evidence run")
    else:
        # Production and legacy owner-comment receipts have exactly the old trust boundary.
        agent_plan = (cmd.get("batch") == expert1.BATCH and mode == "plan" and target == "production"
                      and r.get("actor", {}).get("id") == expert1.AGENT_COMMENT_USER_ID
                      and r.get("actor", {}).get("login") == expert1.AGENT_LOGIN)
        actor = r.get("actor", {})
        require(r.get("path","").split("@",1)[0]==WORKFLOW and r.get("event")=="issue_comment"
                and r.get("head_branch")=="main" and r.get("head_sha")==tooling
                and r.get("run_attempt")==1
                and (actor.get("id") == OWNER_ID or agent_plan)
                and r.get("repository",{}).get("full_name")==REPO, "Untrusted evidence run")
    require(r.get("status")=="completed" and r.get("conclusion")=="success", "Untrusted evidence run")
    if dispatch:
        when=datetime.fromisoformat(r["created_at"].replace("Z", "+00:00"))
        require(0 <= (datetime.now(timezone.utc)-when).total_seconds() <= 86400,
                "Staging dispatch evidence run expired")
    root=directory / ("receipt-"+str(run_id));root.mkdir(mode=0o700)
    gh_env={k:os.environ[k] for k in (*BASE_ENV,"GH_TOKEN") if k in os.environ}
    run(["gh","run","download",str(run_id),"--repo",REPO,"--name",ARTIFACT,"--dir",str(root)],
        gh_env,label="OPS1 download redacted receipt")
    files=list(root.iterdir())
    require(len(files)==1 and files[0].name=="receipt.json" and files[0].is_file()
            and not files[0].is_symlink() and files[0].stat().st_size<=32768, "Invalid receipt artifact")
    p=json.loads(files[0].read_text())
    require(p.get("schema")==1 and p.get("run_id")==run_id and p.get("tooling")==tooling
            and p.get("mode")==mode and p.get("target")==target and p.get("batch")==cmd["batch"]
            and p.get("sha")==cmd["sha"] and re.fullmatch(DIGEST,p.get("manifest","")),
            "Receipt does not match command")
    if dispatch:
        require(p.get("authorization") == auth, "Unexpected staging dispatch receipt")
    if cmd["batch"] in identity.REGISTRY:
        require(p.get("acceptance") == identity.acceptance_reference(cmd),
                "Identity receipt acceptance changed: obtain a fresh PLAN")
    when=datetime.fromisoformat(p["created_at"])
    require(0 <= (datetime.now(timezone.utc)-when).total_seconds() <= 86400, "Receipt expired")
    return p

def pending_files(files, history):
    for name in files:
        v=name[:14]
        if v in history:
            require(history[v]==name[15:-4], "Registered version has different name")
    return [name for name in files if name[:14] not in history]

def manifest(cmd,tooling,ca,history,status,files,pending,stage_receipt):
    data=dict(schema=1,target=cmd["target"],batch=cmd["batch"],sha=cmd["sha"],
        tooling=tooling,cli=CLI_VERSION,ca=hashlib.sha256(ca.read_bytes()).hexdigest(),
        history=history,catalog=status,files={n:hashlib.sha256(v).hexdigest() for n,v in files.items()},
        pending=pending,staging_receipt=stage_receipt)
    if cmd["batch"] in identity.REGISTRY:
        data["acceptance"] = identity.acceptance_reference(cmd)
    if auto_staging.is_autonomous(cmd):
        data.update(auto_staging.receipt_fields(cmd))
    return digest(data)

def stock_production_evidence(cmd):
    stock_production.authorize(cmd)
    stock_production.hosted_run(api)
    return digest(stock_production.archived_hosted_receipt())

def v1_plan_evidence(cmd, tooling, files, root):
    v1_batch.require_command(cmd)
    scope = v1_batch.staging_scope()
    proof = receipt_from(cmd["staging_run"], tooling, "readback", "staging", scope, root)
    sources = v1_batch.plan_sources(cmd, tooling, api, pinned_file)
    v1_batch.check_readback(proof, tooling, cmd["staging_run"], sources)
    require(files == v1_batch.materialize(sources, {}), "V1 source changed")
    return digest(proof)

def cloud_staging_proof(cmd, tooling, root):
    # Reconciled cloud proof is a new, current-main, read-only receipt.
    # Other batches retain the original exact-main APPLY-receipt checks.
    proof=receipt_from(cmd["staging_run"],tooling,"readback","staging",cmd,root)
    cloud_recovery.check_readback_receipt(proof,tooling,cmd["staging_run"])
    return digest(proof)

def cloud_installed_readback(cmd,tooling,files,root):
    cloud_recovery.authorize(cmd)
    require(cmd["mode"]=="readback" and cmd["target"]=="staging",
            "Cloud reader readback must be staging only")
    # The historic APPLY is not an approval to mutate on today's main.
    # Its exact ID/tooling/manifest are pinned solely as provenance, and
    # the live staging state is revalidated under the current main.
    old=receipt_from(cloud_recovery.ORIGINAL_APPLY_RUN,cloud_recovery.ORIGINAL_TOOLING,
                     "apply","staging",cmd,root)
    cloud_recovery.check_original_apply(old)
    ca=configured_ca(root,os.environ.get("OPS1_DB_CA_PEM"))
    _,env=connection("staging",os.environ.get("OPS1_DB_URL"),ca)
    evidence=cloud_recovery.installed_evidence(env,cmd,read_json,ledger)
    require(command_live()==cmd and candidate(cmd)==files and
            cloud_recovery.installed_evidence(env,cmd,read_json,ledger)==evidence,
            "Cloud reader readback changed")
    installed_digest=digest(evidence)
    original_digest=digest(old)
    receipt=dict(schema=1,run_id=int(os.environ["GITHUB_RUN_ID"]),tooling=tooling,
        mode="readback",target="staging",batch=cloud_recovery.BATCH,sha=cmd["sha"],
        manifest=digest(dict(installed=installed_digest,original=original_digest,
                             tooling=tooling,ca_sha256=hashlib.sha256(ca.read_bytes()).hexdigest(),
                             migration=cloud_recovery.DIGEST)),
        result="installed_verified",pending=[],versions=[cloud_recovery.VERSION],
        history_count=len(evidence["history"]),created_at=datetime.now(timezone.utc).isoformat(),
        authorization=cloud_recovery.READBACK_AUTH,apply_authorized=False,
        source_apply_run=cloud_recovery.ORIGINAL_APPLY_RUN,
        source_apply_manifest=cloud_recovery.ORIGINAL_MANIFEST,
        source_apply_digest=original_digest,installed_state_digest=installed_digest)
    out=Path(os.environ["RUNNER_TEMP"])/"sss-ops1-receipt"
    out.mkdir(mode=0o700)
    (out/"receipt.json").write_text(json.dumps(receipt,sort_keys=True)+"\n")
    print("SSS_OPS1 "+json.dumps(receipt,sort_keys=True))

def cloud_performance_staging_proof(cmd,tooling,root):
    mode=cmd["stage_mode"]
    proof=receipt_from(cmd["staging_run"],tooling,mode,"staging",cmd,root)
    cloud_performance.check_stage_receipt(proof,mode,tooling,cmd["staging_run"])
    return digest(proof)

def cloud_performance_installed_readback(cmd,tooling,files,root):
    cloud_performance.authorize(cmd)
    old_run=cmd["source_apply_run"]
    r=api(f"repos/{REPO}/actions/runs/{old_run}")
    old_tooling=r.get("head_sha") or ""
    require(re.fullmatch(SHA,old_tooling),"Performance APPLY provenance missing")
    ancestry=api(f"repos/{REPO}/compare/{old_tooling}...{tooling}")
    require(ancestry.get("status") in ("identical","ahead") and ancestry.get("behind_by")==0,
            "Performance APPLY tooling is not an ancestor of current protected main")
    old=receipt_from(old_run,old_tooling,"apply","staging",cmd,root)
    cloud_performance.check_stage_receipt(old,"apply",old_tooling,old_run)
    ca=configured_ca(root,os.environ.get("OPS1_DB_CA_PEM"))
    _,env=connection("staging",os.environ.get("OPS1_DB_URL"),ca)
    evidence=cloud_performance.installed_evidence(env,cmd,read_json,ledger)
    require(command_live()==cmd and candidate(cmd)==files and
            cloud_performance.installed_evidence(env,cmd,read_json,ledger)==evidence,
            "Cloud performance installed readback changed")
    installed_digest=digest(evidence)
    original_digest=digest(old)
    receipt=dict(schema=1,run_id=int(os.environ["GITHUB_RUN_ID"]),tooling=tooling,
        mode="readback",target="staging",batch=cloud_performance.BATCH,sha=cmd["sha"],
        manifest=digest(dict(installed=installed_digest,original=original_digest,
                             tooling=tooling,ca_sha256=hashlib.sha256(ca.read_bytes()).hexdigest(),
                             migration=cloud_performance.DIGEST)),
        result="installed_verified",pending=[],versions=[cloud_performance.VERSION],
        history_count=len(evidence["history"]),created_at=datetime.now(timezone.utc).isoformat(),
        authorization=cloud_performance.READBACK_AUTH,apply_authorized=False,
        source_apply_run=old_run,source_apply_digest=original_digest,
        installed_state_digest=installed_digest)
    out=Path(os.environ["RUNNER_TEMP"])/"sss-ops1-receipt"
    out.mkdir(mode=0o700)
    (out/"receipt.json").write_text(json.dumps(receipt,sort_keys=True)+"\n")
    print("SSS_OPS1 "+json.dumps(receipt,sort_keys=True))

def eu_production_staging_readback(cmd,tooling,files,root):
    eu_production.authorize(cmd)
    ca=configured_ca(root,os.environ.get("OPS1_DB_CA_PEM"))
    _,env=connection("staging",os.environ.get("OPS1_DB_URL"),ca)
    evidence=eu_production.staging_evidence(env,cmd,read_json,ledger)
    require(command_live()==cmd and candidate(cmd)==files and
            eu_production.staging_evidence(env,cmd,read_json,ledger)==evidence,
            "EU installed staging readback changed")
    state_digest=digest(evidence)
    receipt=dict(schema=1,run_id=int(os.environ["GITHUB_RUN_ID"]),tooling=tooling,
        mode="readback",target="staging",batch=eu_production.BATCH,sha=cmd["sha"],
        manifest=digest(dict(installed=state_digest,tooling=tooling,ca_sha256=hashlib.sha256(ca.read_bytes()).hexdigest(),
                             files={n:hashlib.sha256(v).hexdigest() for n,v in files.items()})),
        result="installed_verified",pending=[],versions=list(eu_production.VERSIONS),
        history_count=len(evidence["history"]),created_at=datetime.now(timezone.utc).isoformat(),
        authorization=eu_production.READBACK_AUTH,apply_authorized=False,
        historical_staging_run=eu_production.HISTORICAL_STAGING_RUN,
        catalog_signature=evidence["state"]["catalog"]["new_signature"],installed_state_digest=state_digest)
    out=Path(os.environ["RUNNER_TEMP"])/"sss-ops1-receipt"
    out.mkdir(mode=0o700)
    (out/"receipt.json").write_text(json.dumps(receipt,sort_keys=True)+"\n")
    print("SSS_OPS1 "+json.dumps(receipt,sort_keys=True))


def eu_production_plan_rehearsal(cmd,env,history,files,pending,before,stage_receipt,plan=None):
    """Use the existing rollback rehearsal in both separately authorized phases."""
    eu_production.authorize(cmd)
    require(cmd["target"]=="production" and cmd["mode"] in ("plan","apply"),
            "EU rehearsal requires a production PLAN or APPLY")
    if cmd["mode"]=="apply":
        require(isinstance(plan,dict) and isinstance(plan.get("eu_rehearsal_sha256"),str)
                and re.fullmatch(DIGEST,plan["eu_rehearsal_sha256"])
                and plan.get("apply_authorized") is False,
                "EU APPLY requires a successful rollback rehearsal PLAN receipt")
    else:
        require(plan is None,"EU PLAN must not consume an APPLY receipt")
    expected=eu_production.rehearse(env,history,files,pending,before,cmd,query,read_json,ledger)
    require(command_live()==cmd and candidate(cmd)==files and ledger(env)==history
            and batch_state(env,history,cmd)==before,"EU state changed after rollback rehearsal")
    rehearsal_sha=digest(expected)
    if cmd["mode"]=="apply":
        require(plan["eu_rehearsal_sha256"]==rehearsal_sha,
                "EU APPLY rollback rehearsal differs from PLAN")
    return expected,digest(dict(qualified_source=stage_receipt,rehearsed_install=expected))


def execute():
    cmd=command_live()
    tooling, _=trusted_tooling()
    files=candidate(cmd)
    versions=versions_for(cmd['batch'])
    require(os.environ.get("OPS1_ENABLED")=="1", "Dedicated maintenance environment not enabled")
    require(os.environ.get("OPS1_TARGET")==cmd["target"], "Workflow target mismatch")
    with tempfile.TemporaryDirectory(prefix="sss-ops1-") as tmp:
        root=Path(tmp); os.chmod(root,0o700)
        if cmd["batch"]==eu_production.BATCH and cmd["mode"]=="readback":
            eu_production_staging_readback(cmd,tooling,files,root)
            return
        if cmd["batch"]==cloud_performance.BATCH and cmd["mode"]=="readback":
            cloud_performance_installed_readback(cmd,tooling,files,root)
            return
        if cmd["batch"]==cloud_recovery.BATCH and cmd["mode"]=="readback":
            cloud_installed_readback(cmd,tooling,files,root)
            return
        if cmd["batch"] == V1_READBACK:
            import sss_ops1_v1_production_adapter as v1
            require(cmd["mode"] == "readback" and cmd["target"] == "staging",
                    "V1 readback target/mode mismatch")
            ca=configured_ca(root,os.environ.get("OPS1_DB_CA_PEM"))
            _,env=connection("staging",os.environ.get("OPS1_DB_URL"),ca)
            evidence=v1.installed_readback(env,files)
            require(command_live()==cmd and candidate(cmd)==files and
                    v1.installed_readback(env,files)==evidence, "V1 readback changed")
            receipt=dict(schema=1,run_id=int(os.environ["GITHUB_RUN_ID"]),tooling=tooling,
                mode="readback",target="staging",batch=V1_READBACK,sha=cmd["sha"],
                manifest=digest(dict(evidence=evidence,tooling=tooling,ca_sha256=hashlib.sha256(ca.read_bytes()).hexdigest())),
                result="installed_verified",pending=[],versions=list(versions),
                history_count=evidence["history_count"],created_at=datetime.now(timezone.utc).isoformat(),
                authorization="v1-staging-installed-readback-v1",apply_authorized=False,
                source=v1.QUALIFIED,evidence=evidence)
            out=Path(os.environ["RUNNER_TEMP"])/"sss-ops1-receipt"
            out.mkdir(mode=0o700)
            (out/"receipt.json").write_text(json.dumps(receipt,sort_keys=True)+"\n")
            print("SSS_OPS1 "+json.dumps(receipt,sort_keys=True))
            return
        stage_receipt=None
        if cmd["batch"] == v1_batch.BATCH:
            stage_receipt = v1_plan_evidence(cmd, tooling, files, root)
        elif cmd["batch"]==stock_production.BATCH:
            stage_receipt=stock_production_evidence(cmd)
        elif cmd["batch"]==cloud_recovery.BATCH and cmd["target"]=="production":
            stage_receipt=cloud_staging_proof(cmd,tooling,root)
        elif cmd["batch"]==cloud_performance.BATCH and cmd["target"]=="production":
            stage_receipt=cloud_performance_staging_proof(cmd,tooling,root)
        elif cmd["batch"]==eu_production.BATCH and cmd["target"]=="production":
            p=receipt_from(cmd["staging_run"],tooling,"readback","staging",cmd,root)
            eu_production.check_stage_receipt(p,tooling,cmd["staging_run"])
            stage_receipt=digest(p)
        elif cmd["batch"]==comm_cycle2d.BATCH and cmd["target"]=="production":
            stage_receipt=comm_cycle2d.qualified_evidence(cmd,api,tooling)
        elif cmd["batch"]==comm_cycle3.BATCH and cmd["target"]=="production":
            stage_receipt=comm_cycle3.qualified_evidence(cmd,api,tooling,verify_runs)
        elif cmd["batch"]==comm_archive1.BATCH and cmd["target"]=="production":
            stage_receipt=comm_archive1.qualified_evidence(cmd,api,tooling,verify_runs)
        elif cmd["batch"]==geo3_situas.BATCH and cmd["target"]=="production":
            stage_receipt=geo3_situas.qualified_evidence(cmd,api,tooling,verify_runs)
        elif cmd["batch"]==expert1.BATCH and cmd["target"]=="production":
            stage_receipt=expert1.qualified_evidence(cmd,api,tooling)
        elif cmd["target"]=="production":
            p=receipt_from(cmd["staging_run"],tooling,"apply","staging",cmd,root)
            require(p.get("result")=="verified" and p.get("versions")==list(versions),
                    "Staging cutover not verified")
            stage_receipt=digest(p)
        expected_manifest=cmd["manifest"]
        if cmd["mode"]=="apply":
            plan=receipt_from(cmd["plan_run"],tooling,"plan",cmd["target"],cmd,root)
            if cmd["batch"] == v1_batch.BATCH:
                v1_batch.check_plan(cmd, plan, stage_receipt)
            if cmd.get("_authorization") in DISPATCH_SCOPES or auto_staging.is_autonomous(cmd):
                expected_manifest=plan["manifest"]
            require(plan["manifest"]==expected_manifest and plan.get("result")=="planned",
                    "APPLY requires the actual successful PLAN receipt")
        ca=configured_ca(root,os.environ.get("OPS1_DB_CA_PEM"))
        url,env=connection(cmd["target"],os.environ.get("OPS1_DB_URL"),ca)
        history=ledger(env);before=batch_state(env,history,cmd);pending=pending_files(files,history)
        if cmd["batch"] == v1_batch.BATCH:
            require(pending == [n for n, _ in v1_batch.FILES], "V1 requires exactly six pending files")
        if cmd["batch"] in CATALOG_ADAPTERS:
            CATALOG_ADAPTERS[cmd["batch"]].expected_pending(cmd,history,pending)
        if cmd["batch"] in autofeed5.REGISTRY:
            autofeed5.expected_pending(cmd,history,pending)
        if cmd["batch"] in identity.REGISTRY:
            identity.expected_pending(cmd["batch"],history,pending)
        if cmd["target"]=="staging" and cmd["batch"]=="commercial-1676":
            require(all(v in history for v in VERSIONS[:2]), "C3 staging prerequisite missing")
        work=root/"workspace";work.mkdir(mode=0o700)
        cli=selective_workspace(url,env,history,files,pending,work)
        # EU and GEO3 require exact rollback rehearsal on PLAN, not only
        # the CLI dry-run. Recheck on APPLY; no rehearsal changes persist.
        eu_expected=None
        if cmd["batch"] == eu_production.BATCH:
            eu_expected,stage_receipt=eu_production_plan_rehearsal(
                cmd,env,history,files,pending,before,stage_receipt,
                plan if cmd["mode"]=="apply" else None)
        # GEO3 additionally rehearses forward recovery.
        geo3_expected=None
        if cmd["batch"] == geo3_situas.BATCH:
            geo3_expected=geo3_situas.rehearse(env,history,files,pending,before,cmd,query,read_json,ledger)
            require(command_live()==cmd and candidate(cmd)==files and ledger(env)==history
                    and batch_state(env,history,cmd)==before,"GEO3 state changed after rollback rehearsal")
            stage_receipt=digest(dict(qualified_source=stage_receipt,rehearsed_install=geo3_expected))
            if cmd["mode"]=="apply":
                require(plan.get("geo3_rehearsal_sha256")==digest(geo3_expected),
                        "GEO3 APPLY requires an actual matching rollback rehearsal receipt")
        current=manifest(cmd,tooling,ca,history,before,files,pending,stage_receipt)
        if cmd["mode"]=="apply":
            require(current==expected_manifest, "PLAN changed: obtain fresh PLAN")
            require(command_live()==cmd and candidate(cmd)==files and
                    ledger(env)==history and batch_state(env,history,cmd)==before, "State changed before APPLY")
            super_ai1_expected=None
            if cmd["batch"] == v1_batch.BATCH:
                v1_batch.verify_workspace(work/"supabase"/"migrations", files)
            elif cmd["batch"] == eu_production.BATCH:
                super_ai1_expected=eu_expected # already rehearsed, exact manifest now verified
            elif cmd["batch"] == geo3_situas.BATCH:
                super_ai1_expected=geo3_expected # already rehearsed, exact manifest now verified
            elif cmd["batch"] in CATALOG_ADAPTERS:
                super_ai1_expected=CATALOG_ADAPTERS[cmd["batch"]].rehearse(env,history,files,pending,before,cmd,query,read_json,ledger)
            elif cmd["batch"] in autofeed5.REGISTRY:
                autofeed5.rehearse(env,history,files,pending,before,cmd,query,read_json,ledger)
            elif cmd["batch"] in identity.REGISTRY:
                identity.rehearse(env,history,files,pending,before,cmd,query,read_json,ledger)
            elif cmd["batch"]==eu_release.BATCH:
                eu_release.rehearse(env,history,files,pending,before)
            else:
                c1_rehearsal(env,history,files,cmd)
            if (cmd["batch"] in (NETWORK_C1,eu_release.BATCH) or cmd["batch"] in identity.REGISTRY
                    or cmd["batch"] in autofeed5.REGISTRY or cmd["batch"] in CATALOG_ADAPTERS):
                require(command_live()==cmd and candidate(cmd)==files and ledger(env)==history
                        and batch_state(env,history,cmd)==before, "C1 state changed after rehearsal")
            if pending:
                try:
                    run(["supabase","db","push","--db-url",url,"--include-all","--yes"],
                        cli,cwd=work,label="OPS1 selective APPLY",timeout=600)
                except RuntimeError:
                    # Do not attempt cleanup or repeat an uncertain schema change.
                    raise RuntimeError("APPLY uncertain: inspect ledger/catalog, no automatic retry") from None
            expected=dict(history)
            expected.update({n[:14]:n[15:-4] for n in pending})
            final=ledger(env)
            require(final==expected,"Unexpected history after APPLY: stop and reconcile")
            if cmd["batch"] == v1_batch.BATCH:
                after = v1_batch.installed(env, final, before)
            else:
                after=batch_state(env,final,cmd)
            if cmd["batch"] in CATALOG_ADAPTERS:
                CATALOG_ADAPTERS[cmd["batch"]].preserve(super_ai1_expected,after)
                if cmd["batch"] == comm_cycle2d.BATCH:
                    verified = comm_cycle2d.independent_readback(env, final, cmd, read_json, ledger)
                    require(comm_cycle2d.independent_readback(env, final, cmd, read_json, ledger) == verified,
                            "COMM-CYCLE2.D independent readback changed")
                    after = dict(after, readback=verified)
                elif cmd["batch"] == expert1.BATCH:
                    verified = expert1.independent_readback(env, final, cmd, read_json, ledger)
                    require(expert1.independent_readback(env, final, cmd, read_json, ledger) == verified,
                            "EXPERT1 independent readback changed")
                    after = dict(after, readback=verified)
                elif cmd["batch"] == comm_cycle3.BATCH:
                    verified = comm_cycle3.independent_readback(env, final, cmd, read_json, ledger)
                    require(comm_cycle3.independent_readback(env, final, cmd, read_json, ledger) == verified,
                            "COMM-CYCLE3 independent readback changed")
                    after = dict(after, readback=verified)
                elif cmd["batch"] == comm_archive1.BATCH:
                    verified = comm_archive1.independent_readback(env, final, cmd, read_json, ledger)
                    require(comm_archive1.independent_readback(env, final, cmd, read_json, ledger) == verified,
                            "COMM-ARCHIVE1 independent readback changed")
                    after = dict(after, readback=verified)
                elif cmd["batch"] == geo3_situas.BATCH:
                    verified=geo3_situas.independent_readback(env,final,cmd,read_json,ledger)
                    geo3_situas.preserve(geo3_expected,verified)
                    after=dict(after,readback=verified)
            elif cmd["batch"] in autofeed5.REGISTRY:
                autofeed5.preserve(before,after,cmd)
            elif cmd["batch"] in identity.REGISTRY:
                identity.preserve(before,after,cmd["batch"])
            elif cmd["batch"]==eu_release.BATCH:
                eu_release.preserve(before,after)
            result="verified"
        else:
            require(command_live()==cmd and candidate(cmd)==files and
                    ledger(env)==history and batch_state(env,history,cmd)==before, "State changed during PLAN")
            final=history;result="planned"
        # Do not export SQL, rows, connection details, secrets or fetched history.
        receipt=dict(schema=1,run_id=int(os.environ["GITHUB_RUN_ID"]),tooling=tooling,
            mode=cmd["mode"],target=cmd["target"],batch=cmd["batch"],sha=cmd["sha"],
            manifest=current,result=result,pending=[n[:14] for n in pending],
            versions=[v for v in versions if v in final],
            history_count=len(final),created_at=datetime.now(timezone.utc).isoformat())
        if cmd["batch"] == v1_batch.BATCH:
            receipt.update(apply_authorized=False, staging_run=cmd["staging_run"], staging_digest=stage_receipt)
            if cmd["mode"] == "apply":
                receipt.update(plan_run=cmd["plan_run"], installed=after, pending=[])
        if cmd["batch"]==eu_production.BATCH:
            receipt.update(eu_rehearsal_sha256=digest(eu_expected),
                           apply_authorized=False if cmd["mode"]=="plan" else True)
        if cmd["batch"]==geo3_situas.BATCH:
            receipt.update(geo3_rehearsal_sha256=digest(geo3_expected),
                           apply_authorized=False if cmd["mode"]=="plan" else True)
        if cmd.get("_authorization") in DISPATCH_SCOPES:
            receipt["authorization"] = cmd["_authorization"]
        if auto_staging.is_autonomous(cmd):
            receipt.update(auto_staging.receipt_fields(cmd))
        if cmd["batch"] in identity.REGISTRY:
            receipt["acceptance"] = identity.acceptance_reference(cmd)
        out=Path(os.environ["RUNNER_TEMP"])/"sss-ops1-receipt"
        out.mkdir(mode=0o700)
        (out/"receipt.json").write_text(json.dumps(receipt,sort_keys=True)+"\n")
        print("SSS_OPS1 "+json.dumps(receipt,sort_keys=True))

def preflight():
    cmd=command_live();files=candidate(cmd)
    if cmd["batch"] == v1_batch.BATCH:
        with tempfile.TemporaryDirectory(prefix="v1-proof-") as tmp:
            tooling = os.environ["GITHUB_SHA"]
            stage = v1_plan_evidence(cmd, tooling, files, Path(tmp))
            if cmd["mode"] == "apply":
                plan = receipt_from(cmd["plan_run"], tooling, "plan", "production", cmd, Path(tmp))
                v1_batch.check_plan(cmd, plan, stage)
    if cmd["batch"]==stock_production.BATCH:
        stock_production_evidence(cmd)
    with Path(os.environ["GITHUB_OUTPUT"]).open("a") as out:
        out.write("target="+cmd["target"]+"\n")
        out.write("environment="+("staging" if cmd["target"]=="staging" else "sss-production-maintenance")+"\n")
    print("SSS_OPS1 PREFLIGHT PASS "+cmd["target"]+" "+cmd["batch"])

if __name__=="__main__":
    try:
        if sys.argv[1:]==["--preflight"]:preflight()
        elif not sys.argv[1:]:execute()
        else:raise RuntimeError("Unsupported OPS1 mode")
    except RuntimeError as exc:
        # Helper errors are fixed, sanitized categories. Other exceptions never
        # print tracebacks or SQL/URI/receipt input.
        print("SSS_OPS1 STOP: "+str(exc),file=sys.stderr)
        sys.exit(1)
    except Exception:
        print("SSS_OPS1 STOP: validation or runtime failure",file=sys.stderr)
        sys.exit(1)
