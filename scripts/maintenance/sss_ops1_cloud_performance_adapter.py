"""Exact successor to the installed Cloud Recovery reader; one corrective migration."""
from __future__ import annotations

import hashlib
import json
import re

import sss_ops1_cloud_recovery_adapter as original

REPO = original.REPO
BATCH = "crawler-cloud-reader-performance-1838"
PR = 1838
BRANCH = "fix/crawler-cloud-reader-performance"
SOURCE_SHA = "ef17a514ac70aa54092dfc3d35c232be74ef96b8"
VERSION = "20261215135255"
NAME = "crawler_recovery1_cloud_reader_performance"
FILE = VERSION+"_"+NAME+".sql"
PATH = "supabase/migrations/"+FILE
BLOB = "a904d9facb001bd8e5884a01bcb9174acf1dabea"
DIGEST = "2fb7c48f4770fb755a34f160bbe50e039171e4c56f046bbaf78eec04c54f91bf"
NEW_BODY = "9b5e17081b4da32d5771533bcfa4c864"
GATES = [
    [358887567,"P0 Required Gate",".github/workflows/p0-required-gate.yml","80f41478fefc93bd8296187450ad9ef3bccf4e2a"],
    [414524337,"NET-IT-AUTO2 — Hourly first-party identity review",".github/workflows/net-it-auto2-reviewer.yml","c4c8eee07c9e5a220a2debef356bb2f195742808"],
    [390546333,"SUPA-LEDGER1 — Global Migration History Audit (read-only)",".github/workflows/supa-ledger1-history-audit.yml","69f1df9ec32d5b7df828b37ae6371829581e68b6"],
    [431857632,"COMPANY-UX2 Chrome Responsive Acceptance",".github/workflows/company-ux2-responsive.yml","93ed7d9eab3941ed01473ac818d299ab6f1754a2"],
]
REGISTRY = {BATCH:dict(pr=PR,branch=BRANCH,accepted_sha=SOURCE_SHA,targets=["staging","production"],gates=GATES)}
READBACK_AUTH = "cloud-reader-performance-staging-readback-v1"
# Validate within a stricter budget than the actual 8s API limit.
READBACK = "SET LOCAL statement_timeout='6s';\n"+original.READBACK
require = original.require


def positive_run(value):
    return type(value) is int and value>0


def authorize(cmd):
    require(cmd.get("batch")==BATCH and cmd.get("sha")==SOURCE_SHA
            and cmd.get("target") in ("staging","production")
            and cmd.get("mode") in ("plan","apply","readback"),
            "Cloud performance scope changed")
    if cmd["mode"]=="readback":
        require(cmd["target"]=="staging" and positive_run(cmd.get("source_apply_run"))
                and all(cmd.get(k) is None for k in ("staging_run","plan_run","manifest","stage_mode")),
                "Performance readback requires only historical staging APPLY provenance")
    elif cmd["target"]=="production":
        require(positive_run(cmd.get("staging_run")) and cmd.get("stage_mode") in ("apply","readback")
                and cmd.get("source_apply_run") is None,"Performance production requires verified staging evidence")
    else:
        require(all(cmd.get(k) is None for k in ("source_apply_run","stage_mode","staging_run")),
                "Unexpected staging evidence arguments")


def parse(p,runid,digest_pattern):
    action,target,batch,sha=p[:4]
    mode={"SSS_OPS1_PLAN":"plan","SSS_OPS1_APPLY":"apply","SSS_OPS1_READBACK":"readback"}[action]
    cmd=dict(mode=mode,target=target,batch=batch,sha=sha,plan_run=None,manifest=None,staging_run=None)
    tail=p[4:]
    if mode=="readback":
        require(len(tail)==1 and re.fullmatch(runid,tail[0]),"Performance readback requires a staging APPLY run ID")
        cmd["source_apply_run"]=int(tail[0])
    else:
        if mode=="apply":
            require(len(tail)>=2 and re.fullmatch(runid,tail[0]) and re.fullmatch(digest_pattern,tail[1]),
                    "Invalid performance PLAN receipt")
            cmd.update(plan_run=int(tail[0]),manifest=tail[1])
            tail=tail[2:]
        if target=="production":
            readback=len(tail)==2 and tail[0]=="READBACK"
            require((len(tail)==1 or readback) and re.fullmatch(runid,tail[-1]),
                    "Performance production requires staging APPLY or current-main READBACK")
            cmd.update(staging_run=int(tail[-1]),stage_mode="readback" if readback else "apply")
        else:
            require(not tail,"Unexpected performance staging arguments")
    authorize(cmd)
    return cmd


def verify_file(data):
    require(isinstance(data,bytes) and hashlib.sha256(data).hexdigest()==DIGEST
            and hashlib.sha1(("blob "+str(len(data))+"\0").encode()+data).hexdigest()==BLOB,
            "Cloud performance immutable migration differs")
    return data


def candidate(cmd,main_sha,api,pinned_file,verify_runs):
    authorize(cmd)
    p=api(f"repos/{REPO}/pulls/{PR}")
    require(p.get("number")==PR and p.get("state")=="closed" and p.get("merged") is True
            and p.get("draft") is False and p.get("head",{}).get("sha")==SOURCE_SHA
            and p["head"].get("ref")==BRANCH and p["head"].get("repo",{}).get("full_name")==REPO
            and p.get("base",{}).get("ref")=="main" and p["base"].get("repo",{}).get("full_name")==REPO,
            "Cloud performance source must be merged unchanged")
    merged=p.get("merge_commit_sha") or ""
    require(re.fullmatch(r"[a-f0-9]{40}",merged),"Cloud performance merge receipt absent")
    for sha in (SOURCE_SHA,merged):
        ancestry=api(f"repos/{REPO}/compare/{sha}...{main_sha}")
        require(ancestry.get("status") in ("identical","ahead") and ancestry.get("behind_by")==0,
                "Cloud performance revision absent from main")
    if cmd["target"]=="production":
        original.validate_environment(api)
    runs=api(f"repos/{REPO}/actions/runs?head_sha={SOURCE_SHA}&per_page=100")
    require(runs.get("total_count",101)<=100,"Cloud performance ambiguous CI evidence")
    verify_runs(runs["workflow_runs"],REGISTRY[BATCH])
    for _,_,path,blob in GATES:
        pinned_file(path,SOURCE_SHA,blob)
    data=verify_file(pinned_file(PATH,SOURCE_SHA,BLOB))
    require(pinned_file(PATH,main_sha,BLOB)==data,"Cloud performance differs on main")
    pinned_file(original.PATH,main_sha,original.BLOB)
    pinned_file(GATES[1][2],main_sha,GATES[1][3])
    return {FILE:data}


def installed(history):
    require(original.installed(history),"Cloud performance predecessor ledger absent")
    require(VERSION not in history or history[VERSION]==NAME,"Cloud performance version collision")
    require(all(v==VERSION or name!=NAME for v,name in history.items()),"Cloud performance name collision")
    return VERSION in history


def expected_pending(cmd,history,pending):
    authorize(cmd)
    require(cmd["mode"] in ("plan","apply") and not installed(history) and list(pending)==[FILE],
            "Cloud performance requires exactly one new migration")


def expected_routines(present):
    result=original.expected_routines(True)
    if present:
        result[original.PRIVATE]["body"]=NEW_BODY
    return result


def validate_catalog(c,target,present):
    require(isinstance(c,dict) and c.get("new")==expected_routines(present),
            "Cloud performance predecessor, routine or grants drift")
    # Reuse every original catalog/ACL/target/guard fingerprint unchanged.
    original.validate_catalog(dict(c,new=original.expected_routines(True)),target,True)
    return c


def state(env,history,cmd,read_json):
    authorize(cmd)
    present=installed(history)
    c=validate_catalog(read_json(env,original.catalog_sql()),cmd["target"],present)
    # The known slow predecessor is never invoked by this admission.
    if present:
        original.validate_readback(read_json(env,READBACK),cmd["target"])
    return dict(installed=present,catalog=c)


def rehearse(env,history,files,pending,before,cmd,query,read_json,ledger):
    expected_pending(cmd,history,pending)
    require(set(files)=={FILE} and ledger(env)==history
            and state(env,history,cmd,read_json)==before,"Cloud performance state changed")
    data=verify_file(files[FILE])
    out=query(env,"BEGIN;\nSET LOCAL search_path=public,pg_catalog;\n"+data.decode("utf8")+
              "\n"+original.catalog_sql()+"\n"+READBACK+"\nROLLBACK;\n",label="Cloud performance rollback rehearsal")
    rows=[json.loads(line) for line in out.splitlines() if line.strip()]
    require(len(rows)==2,"Cloud performance rehearsal evidence incomplete")
    c=validate_catalog(rows[0],cmd["target"],True)
    original.validate_readback(rows[1],cmd["target"])
    require({k:v for k,v in c.items() if k!="new"}==
            {k:v for k,v in before["catalog"].items() if k!="new"} and ledger(env)==history
            and state(env,history,cmd,read_json)==before,"Cloud performance rollback or dependency drift")
    return dict(installed=True,catalog=c)


def preserve(expected,after):
    require(expected is not None and after.get("installed") is True and expected==after,
            "Cloud performance install differs from rollback rehearsal")


def installed_evidence(env,cmd,read_json,ledger):
    authorize(cmd)
    require(cmd["mode"]=="readback" and cmd["target"]=="staging",
            "Performance readback is staging only")
    history=ledger(env)
    require(installed(history),"Cloud performance installed migration absent")
    verified=state(env,history,cmd,read_json)
    require(verified["installed"] is True and ledger(env)==history,
            "Cloud performance installed state changed during readback")
    return dict(history=history,installed=verified)


def check_stage_receipt(p,mode,tooling,run_id):
    require(isinstance(p,dict) and p.get("schema")==1 and positive_run(run_id)
            and p.get("run_id")==run_id and p.get("tooling")==tooling
            and p.get("batch")==BATCH and p.get("sha")==SOURCE_SHA
            and p.get("target")=="staging" and p.get("mode")==mode
            and p.get("versions")==[VERSION] and type(p.get("history_count")) is int
            and p["history_count"]>=506 and re.fullmatch(r"[a-f0-9]{64}",p.get("manifest","")),
            "Cloud performance staging receipt differs")
    if mode=="apply":
        require(p.get("result")=="verified" and p.get("pending")==[VERSION],
                "Cloud performance staging APPLY not verified")
    else:
        require(mode=="readback" and p.get("result")=="installed_verified" and p.get("pending")==[]
                and p.get("authorization")==READBACK_AUTH and p.get("apply_authorized") is False
                and positive_run(p.get("source_apply_run"))
                and all(isinstance(p.get(k),str) and re.fullmatch(r"[a-f0-9]{64}",p[k])
                        for k in ("source_apply_digest","installed_state_digest")),
                "Cloud performance installed-state receipt not verified")
