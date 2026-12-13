"""OPS1.F.2: protected-main, explicitly allowlisted staging admission.

This module never writes to GitHub or the database. Each batch requires a
separate permit-only protected merge. No arbitrary SQL, target or dispatch.
"""
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import sss_ops1_b2c1_adapter as b
import sss_ops1_super_ai1_tci_e1_adapter as e1
import sss_ops1_super_ai1_tci_e2_adapter as e2
import sss_ops1_super_ai1_tci_e2c_adapter as e2c

REPO = b.REPO
OWNER = "ctimaru"
OWNER_ID = 22219219
AUTH = b.AUTONOMOUS_AUTH
WORKFLOW = ".github/workflows/sss-ops1-autonomous-staging.yml"
WORKFLOW_NAME = "SSS-OPS1 - Autonomous staging admission"
PERMIT = "scripts/maintenance/authorizations/b2c1-consumer-staging-1792.json"
PERMIT_BRANCH = "ops/ops1-f1-authorize-b2c1"
ARTIFACT = "sss-ops1-autonomous-plan"
SHA = r"[a-f0-9]{40}"
DIGEST = r"[a-f0-9]{64}"
RUNID = r"[1-9][0-9]{0,15}"
require = b.require

# Closed registration; keep the already-consumed B2C1 permit unchanged.
# A new module requires an explicit code review and a distinct permit PR.
SCOPES = {
    b.BATCH: (b, PERMIT, PERMIT_BRANCH),
    e1.BATCH: (e1, "scripts/maintenance/authorizations/super-ai1-tci-e1-staging-1791.json",
               "ops/ops1-f2-authorize-super-ai1-tci-e1"),
    e2.BATCH: (e2, "scripts/maintenance/authorizations/super-ai1-tci-e2-staging-1802.json",
               "ops/ops1-f2-authorize-super-ai1-tci-e2"),
    e2c.BATCH: (e2c, "scripts/maintenance/authorizations/super-ai1-tci-e2c-staging-1811.json",
               "ops/ops1-f2-authorize-super-ai1-tci-e2c"),
}
AUTHORIZATIONS = frozenset(adapter.AUTONOMOUS_AUTH for adapter, _, _ in SCOPES.values())

def scope(batch):
    require(isinstance(batch, str) and batch in SCOPES, "Unregistered autonomous batch")
    return SCOPES[batch]

def is_autonomous(cmd):
    return cmd.get("_authorization") in AUTHORIZATIONS

def command_adapter(cmd):
    adapter, _, _ = scope(cmd.get("batch"))
    require(cmd.get("_authorization") == adapter.AUTONOMOUS_AUTH
            and cmd.get("target") == "staging" and cmd.get("sha") == adapter.SOURCE_SHA,
            "Autonomous command scope differs")
    return adapter

def owner(value):
    return isinstance(value,dict) and value.get("login")==OWNER and value.get("id")==OWNER_ID

def utc(value):
    require(isinstance(value,str) and len(value)<=40,"Invalid autonomous timestamp")
    try:
        dt=datetime.fromisoformat(value.replace("Z","+00:00"))
        require(dt.tzinfo is not None,"Autonomous timestamp has no timezone")
        return dt.astimezone(timezone.utc)
    except ValueError:
        raise RuntimeError("Invalid autonomous timestamp") from None

def exact_permit(expires_at, batch=b.BATCH):
    adapter, _, _ = scope(batch)
    return dict(schema=1,authorization=adapter.AUTONOMOUS_AUTH,batch=adapter.BATCH,target="staging",
                source_pr=adapter.PR,source_sha=adapter.SOURCE_SHA,migration=adapter.FILE,
                migration_sha256=adapter.DIGEST,operations=["plan","apply"],
                max_apply=1,extra_budget_eur=0,expires_at=expires_at)

def parse_permit(data, merged_at, now, batch=b.BATCH):
    require(isinstance(data,bytes) and 0<len(data)<=4096,"Invalid autonomous permit size")
    def unique(pairs):
        obj={}
        for k,v in pairs:
            require(k not in obj,"Duplicate autonomous permit field")
            obj[k]=v
        return obj
    try:
        p=json.loads(data,object_pairs_hook=unique)
    except (ValueError,UnicodeError):
        raise RuntimeError("Invalid autonomous permit JSON") from None
    require(isinstance(p,dict) and p==exact_permit(p.get("expires_at"), batch)
            and type(p.get("schema")) is int and type(p.get("max_apply")) is int
            and type(p.get("extra_budget_eur")) is int,"Autonomous permit is outside the registered scope")
    start,end=utc(merged_at),utc(p["expires_at"])
    require(start<=now<end and 0<(end-start).total_seconds()<=7*86400,
            "Autonomous permit expired or lifetime invalid")
    return hashlib.sha256(data).hexdigest()

def one_job(api, run_id, name, tooling, status, conclusion):
    result=api(f"repos/{REPO}/actions/runs/{run_id}/jobs?per_page=100")
    require(result.get("total_count",101)<=100 and result.get("total_count")==len(result.get("jobs",[])),
            "Ambiguous autonomous job evidence")
    matches=[j for j in result["jobs"] if j.get("name")==name]
    require(len(matches)==1,"Autonomous job is missing or ambiguous")
    j=matches[0]
    require(type(j.get("id")) is int and j["id"]>0 and j.get("run_id")==run_id
            and j.get("head_sha")==tooling and j.get("run_attempt")==1
            and j.get("status")==status and j.get("conclusion")==conclusion,
            "Autonomous job provenance or outcome differs")
    return j["id"]

def command(env, event, api, pinned_file, verify_runs, now=None):
    now=now or datetime.now(timezone.utc)
    required=dict(GITHUB_EVENT_NAME="push",GITHUB_REPOSITORY=REPO,
        GITHUB_REF="refs/heads/main",GITHUB_REF_PROTECTED="true",
        GITHUB_ACTOR=OWNER,GITHUB_ACTOR_ID=str(OWNER_ID),
        GITHUB_TRIGGERING_ACTOR=OWNER,GITHUB_RUN_ATTEMPT="1",
        GITHUB_WORKFLOW_REF=f"{REPO}/{WORKFLOW}@refs/heads/main")
    require(all(env.get(k)==v for k,v in required.items()),"Autonomous protected-main event required")
    sha=env.get("GITHUB_SHA",""); rid=env.get("GITHUB_RUN_ID",""); job=env.get("GITHUB_JOB","")
    require(re.fullmatch(SHA,sha) and env.get("GITHUB_WORKFLOW_SHA")==sha
            and re.fullmatch(RUNID,rid) and job in ("preflight","plan","apply"),
            "Autonomous workflow revision or job is invalid")
    rid=int(rid)
    repo=event.get("repository",{}); before=event.get("before","")
    require(repo.get("full_name")==REPO and repo.get("default_branch")=="main"
            and owner(repo.get("owner")) and owner(event.get("sender"))
            and event.get("ref")=="refs/heads/main" and event.get("after")==sha
            and re.fullmatch(SHA,before) and before!="0"*40
            and event.get("forced") is False and event.get("created") is False
            and event.get("deleted") is False,"Autonomous push provenance differs")
    main=api(f"repos/{REPO}/branches/main")
    require(main.get("protected") is True and main.get("commit",{}).get("sha")==sha,
            "Protected main changed: obtain a new authorized release")
    run=api(f"repos/{REPO}/actions/runs/{rid}")
    require(run.get("id")==rid and run.get("event")=="push" and run.get("head_branch")=="main"
            and run.get("head_sha")==sha and run.get("run_attempt")==1
            and run.get("path","").split("@",1)[0]==WORKFLOW and run.get("name")==WORKFLOW_NAME
            and type(run.get("workflow_id")) is int and run["workflow_id"]>0
            and run.get("status")=="in_progress" and owner(run.get("actor"))
            and owner(run.get("triggering_actor"))
            and run.get("repository",{}).get("full_name")==REPO
            and run.get("head_repository",{}).get("full_name")==REPO
            and 0<=(now-utc(run.get("created_at"))).total_seconds()<=7200,
            "Untrusted or stale autonomous run")
    matches=api(f"repos/{REPO}/commits/{sha}/pulls?per_page=100")
    require(isinstance(matches,list) and 0<len(matches)<100,"Ambiguous permit merge provenance")
    pr_ids={p["number"] for p in matches if p.get("merge_commit_sha")==sha and type(p.get("number")) is int}
    require(len(pr_ids)==1,"Autonomous run requires a unique merged permit PR")
    pr_id=next(iter(pr_ids)); p=api(f"repos/{REPO}/pulls/{pr_id}")
    ph=p.get("head",{}); pb=p.get("base",{})
    matches=[entry for entry in SCOPES.values() if ph.get("ref")==entry[2]]
    require(len(matches)==1, "Unregistered autonomous permit branch")
    adapter, permit, permit_branch = matches[0]
    require(p.get("number")==pr_id and p.get("state")=="closed" and p.get("merged") is True
            and p.get("draft") is False and p.get("merge_commit_sha")==sha
            and owner(p.get("merged_by")) and owner(p.get("user"))
            and ph.get("repo",{}).get("full_name")==REPO and ph.get("ref")==permit_branch
            and re.fullmatch(SHA,ph.get("sha",""))
            and pb.get("repo",{}).get("full_name")==REPO and pb.get("ref")=="main"
            and p.get("changed_files")==1,"Permit PR is not the exact owner-merged authorization")
    commit=api(f"repos/{REPO}/git/commits/{sha}")
    require(commit.get("sha")==sha and [x.get("sha") for x in commit.get("parents",[])]==[before,ph["sha"]],
            "Permit requires an ordinary two-parent protected merge")
    changes=api(f"repos/{REPO}/pulls/{pr_id}/files?per_page=100")
    require(isinstance(changes,list) and len(changes)==1 and changes[0].get("filename")==permit
            and changes[0].get("status")=="added" and re.fullmatch(SHA,changes[0].get("sha","")),
            "Only a new one-time permit may trigger autonomous staging")
    blob=changes[0]["sha"]
    data=pinned_file(permit,sha,blob)
    require(data==pinned_file(permit,ph["sha"],blob),"Permit changed during merge")
    permit_hash=parse_permit(data,p.get("merged_at"),now,adapter.BATCH)

    # Qualification of the permit PR is separate from application qualification.
    # Require the normal P0 and this workflow's unprivileged offline gate.
    gates=[b.GATES[0],[run["workflow_id"],WORKFLOW_NAME,WORKFLOW,None]]
    result=api(f"repos/{REPO}/actions/runs?head_sha={ph['sha']}&per_page=100")
    require(result.get("total_count",101)<=100 and result.get("total_count")==len(result.get("workflow_runs",[])),
            "Ambiguous permit CI history")
    verify_runs(result["workflow_runs"],dict(accepted_sha=ph["sha"],branch=permit_branch,gates=gates))
    # Existing P0 workflow remains pinned for both registered batches. Permit changes no executable file.
    pinned_file(b.GATES[0][2],ph["sha"],b.GATES[0][3])
    workflow_meta=api(f"repos/{REPO}/contents/{WORKFLOW}?ref={sha}")
    require(re.fullmatch(SHA,workflow_meta.get("sha","")),"Missing autonomous workflow identity")
    require(pinned_file(WORKFLOW,sha,workflow_meta["sha"])==
            pinned_file(WORKFLOW,ph["sha"],workflow_meta["sha"]),"Permit CI workflow differs")
    # Require the successful offline job on the most recent exact-head workflow.
    eligible=[r for r in result["workflow_runs"] if r.get("workflow_id")==run["workflow_id"]
              and r.get("head_sha")==ph["sha"] and r.get("head_branch")==permit_branch
              and r.get("event")=="pull_request" and r.get("name")==WORKFLOW_NAME
              and r.get("path","").split("@",1)[0]==WORKFLOW
              and r.get("repository",{}).get("full_name")==REPO
              and r.get("head_repository",{}).get("full_name")==REPO]
    require(bool(eligible),"Missing permit offline gate")
    gate=max(eligible,key=lambda r:(r.get("created_at",""),r.get("run_attempt",0),r["id"]))
    require(gate.get("status")=="completed" and gate.get("conclusion")=="success"
            and gate.get("run_attempt")==1,"Permit offline gate must pass on first attempt")
    one_job(api,gate["id"],"offline",ph["sha"],"completed","success")

    mode="apply" if job=="apply" else "plan"
    plan_id=None
    if job=="plan":
        plan_id=one_job(api,rid,"plan",sha,"in_progress",None)
    elif job=="apply":
        plan_id=one_job(api,rid,"plan",sha,"completed","success")
        one_job(api,rid,"apply",sha,"in_progress",None)
    return dict(mode=mode,target="staging",batch=adapter.BATCH,sha=adapter.SOURCE_SHA,
                plan_run=rid if mode=="apply" else None,manifest=None,staging_run=None,
                _authorization=adapter.AUTONOMOUS_AUTH,permit_digest=permit_hash,admission_pr=pr_id,
                plan_job_id=plan_id)

def receipt_fields(cmd):
    adapter = command_adapter(cmd)
    require(type(cmd.get("plan_job_id")) is int and cmd["plan_job_id"]>0
            and type(cmd.get("admission_pr")) is int and cmd["admission_pr"]>0
            and isinstance(cmd.get("permit_digest"),str) and re.fullmatch(DIGEST,cmd["permit_digest"]),
            "Autonomous receipt requires actual PLAN job and permit")
    return dict(authorization=adapter.AUTONOMOUS_AUTH,permit_digest=cmd["permit_digest"],
                admission_pr=cmd["admission_pr"],plan_job_id=cmd["plan_job_id"])

def verify_plan(data, expected_digest, cmd, tooling, run_id, now):
    adapter = command_adapter(cmd)
    require(isinstance(data,bytes) and 0<len(data)<=32768
            and re.fullmatch(DIGEST,expected_digest or "")
            and hashlib.sha256(data).hexdigest()==expected_digest,"Autonomous PLAN artifact digest differs")
    try:
        p=json.loads(data)
    except (ValueError,UnicodeError):
        raise RuntimeError("Invalid autonomous PLAN receipt") from None
    require(isinstance(p,dict) and p.get("schema")==1 and p.get("run_id")==run_id
            and p.get("tooling")==tooling and p.get("mode")=="plan"
            and p.get("target")=="staging" and p.get("batch")==adapter.BATCH
            and p.get("sha")==adapter.SOURCE_SHA and p.get("result")=="planned"
            and p.get("pending")==[adapter.VERSION] and p.get("versions")==[]
            and type(p.get("history_count")) is int and p["history_count"]>0
            and re.fullmatch(DIGEST,p.get("manifest",""))
            and all(p.get(k)==v for k,v in receipt_fields(cmd).items())
            and 0<=(now-utc(p.get("created_at"))).total_seconds()<=7200,
            "Autonomous PLAN receipt is not the current authorized job")
    return p

def load_plan(cmd, tooling, directory, api, run, base_env, env=None, now=None):
    env=os.environ if env is None else env
    now=now or datetime.now(timezone.utc)
    rid=int(env["GITHUB_RUN_ID"])
    require(cmd.get("mode")=="apply" and cmd.get("plan_run")==rid and env.get("GITHUB_JOB")=="apply",
            "Autonomous APPLY must consume its own distinct successful PLAN job")
    require(one_job(api,rid,"plan",tooling,"completed","success")==cmd.get("plan_job_id"),
            "Autonomous PLAN job changed")
    result=api(f"repos/{REPO}/actions/runs/{rid}/artifacts?per_page=100")
    require(result.get("total_count",101)<=100 and result.get("total_count")==len(result.get("artifacts",[])),
            "Ambiguous autonomous artifact listing")
    matches=[a for a in result["artifacts"] if a.get("name")==ARTIFACT]
    require(len(matches)==1,"Missing or duplicate autonomous PLAN artifact")
    a=matches[0]; wr=a.get("workflow_run") or {}
    require(a.get("expired") is False and type(a.get("size_in_bytes")) is int
            and 0<a["size_in_bytes"]<=65536 and wr.get("id")==rid
            and wr.get("head_sha")==tooling,"Autonomous PLAN artifact provenance differs")
    root=directory/"autonomous-plan";root.mkdir(mode=0o700)
    gh_env={k:env[k] for k in (*base_env,"GH_TOKEN") if k in env}
    run(["gh","run","download",str(rid),"--repo",REPO,"--name",ARTIFACT,"--dir",str(root)],
        gh_env,label="OPS1 autonomous download redacted PLAN")
    files=list(root.iterdir())
    require(len(files)==1 and files[0].name=="receipt.json" and files[0].is_file()
            and not files[0].is_symlink() and files[0].stat().st_size<=32768,
            "Unexpected autonomous artifact contents")
    return verify_plan(files[0].read_bytes(),env.get("OPS1_AUTO_PLAN_DIGEST"),cmd,tooling,rid,now)
