"""One exact GEO3 production migration; no generic SQL or recovery dispatch."""
from __future__ import annotations

import hashlib
import json
import re

import sss_ops1_geo3_situas_contract as contract

REPO = "ctimaru/steel-sales-ai"
BATCH = "geo3-situas-production-1876"
PR = 1876
BRANCH = "fix-netux3a-situas-reviewed-preview"
SOURCE_SHA = "a73d0051bfd4d194fc23acbcca50fe32f4cd4a24"
BASE_SHA = "fc1c79f4232b1482a35e40c9755265789e759ece"
VERSION = "20261228084203"
NAME = "geo3_situas_reference_cutover"
FILE = f"{VERSION}_{NAME}.sql"
PATH = f"supabase/migrations/{FILE}"
PINS = {
    PATH: ("5079e9b85620d8cfbb8273499cf0f12190a2021d","a8263d5babb76850470cca183cfd150ed7cb90ef02ebcbcce33a444009a5c761"),
    "docs/operations/geo3-situas-reference-preflight.sql": ("1e18796862990e0ad1ecd8c1e113b140c57b2631","d0b9dbc5926b7e52d7d5264fd45a53c3653fb4beb8d58b4dc423c05f9a87a30c"),
    "docs/operations/geo3-situas-reference-ops1-state.sql": ("756e0bbbaa3937bd2ba7fc009c22e0b5f0fe67da","b05ec7247c73d6fc71cb38f58066d7b1f1cc4964949862d19bf24bc601d79b1b"),
    "docs/operations/geo3-situas-reference-ops1-post.sql": ("82d543f7995fb98f951d2edb1dbd071dd8ab42e0","734c198e8d5b4c15af21c348ebe42af81f8cbe375453827aa49dc224b8fc7a10"),
    "docs/operations/geo3-situas-reference-recovery-qualified.sql": ("5ab4860c5cbf39dc3c2ecdc4be390ba138db346d","a7ca78de24d9e665b409a2efb0e239f1e943cdc7e15f62c1be7ec91193ec9397"),
}
P0 = 358887567
GATES = [
    [P0,"P0 Required Gate",".github/workflows/p0-required-gate.yml","80f41478fefc93bd8296187450ad9ef3bccf4e2a"],
    [431857632,"COMPANY-UX2 Chrome Responsive Acceptance",".github/workflows/company-ux2-responsive.yml","93ed7d9eab3941ed01473ac818d299ab6f1754a2"],
    [440910513,"SSS-OPS1 - Protected maintenance and release evidence",".github/workflows/sss-ops1-maintenance.yml","fbba9346cd96df6093358b020b989f24abf1a0c3"],
    [386566825,"NET-UX3A — ISTAT 2026 Official Reference",".github/workflows/netux3a-istat-official-reference.yml","05af317f25e53df73e7e8daa6625d98071842a05"],
    [438545245,"SSS Maintenance Runner - DE staging",".github/workflows/sss-maintenance-staging.yml","9a99c768c8b4330ee6417a7b7a13783c3464a113"],
]
REGISTRY = {BATCH:dict(pr=PR,branch=BRANCH,accepted_sha=SOURCE_SHA,targets=["production"],gates=GATES)}
TOOLING = {".github/workflows/sss-ops1-maintenance.yml",
           "scripts/maintenance/sss_ops1_runner.py",
           "scripts/maintenance/sss_ops1_geo3_situas_adapter.py",
           "scripts/maintenance/test_sss_ops1_geo3_situas_adapter.py",
           "scripts/maintenance/sss_ops1_geo3_situas_contract.py",
           "scripts/maintenance/test_sss_ops1_geo3_situas_contract.py"}
SQL = {}
require = contract.require


def authorize(cmd):
    require(cmd.get("batch")==BATCH and cmd.get("sha")==SOURCE_SHA
            and cmd.get("target")=="production" and cmd.get("mode") in ("plan","apply"),
            "GEO3 exact production batch only")
    require(type(cmd.get("staging_run")) is int and cmd["staging_run"]>0,
            "GEO3 requires the exact source P0 run")
    if cmd["mode"]=="apply":
        require(type(cmd.get("plan_run")) is int and cmd["plan_run"]>0
                and isinstance(cmd.get("manifest"),str) and re.fullmatch(r"[a-f0-9]{64}",cmd["manifest"]) is not None,
                "GEO3 requires the authorized PLAN receipt")


def verify_file(path,data):
    blob,digest=PINS[path]
    require(isinstance(data,bytes) and hashlib.sha1(("blob "+str(len(data))+"\0").encode()+data).hexdigest()==blob
            and hashlib.sha256(data).hexdigest()==digest,
            "GEO3 exact source bytes changed")
    return data


def source_pr(api,main_sha):
    p=api(f"repos/{REPO}/pulls/{PR}")
    require(p.get("number")==PR and p.get("state")=="open" and p.get("draft") is True
            and p.get("merged") is False and p.get("mergeable") is True
            and p.get("head",{}).get("sha")==SOURCE_SHA and p["head"].get("ref")==BRANCH
            and p["head"].get("repo",{}).get("full_name")==REPO
            and p.get("base",{}).get("ref")=="main" and p["base"].get("repo",{}).get("full_name")==REPO
            and p["base"].get("sha")==main_sha,"GEO3 draft, head or base changed")
    delta=api(f"repos/{REPO}/compare/{BASE_SHA}...{main_sha}")
    require(delta.get("status")=="ahead" and delta.get("behind_by")==0
            and len(delta.get("files",[]))==len(TOOLING)
            and {x["filename"] for x in delta["files"]}==TOOLING,
            "GEO3 protected base changed outside exact registration; requalify")


def qualified_runs(api):
    r=api(f"repos/{REPO}/actions/runs?head_sha={SOURCE_SHA}&per_page=100")
    require(r.get("total_count",101)<=100,"GEO3 ambiguous CI history")
    return r["workflow_runs"]


def candidate(cmd,main_sha,api,pinned_file,verify_runs):
    authorize(cmd)
    SQL.clear()
    source_pr(api,main_sha)
    verify_runs(qualified_runs(api),REGISTRY[BATCH])
    for _,_,path,blob in GATES:
        pinned_file(path,SOURCE_SHA,blob)
    # The pure contract installed in main must match the source head verbatim.
    for path,blob in (("scripts/maintenance/sss_ops1_geo3_situas_contract.py","056185a02a3dcfc6da3fc6b4833ae8611d764d56"),
                      ("scripts/maintenance/test_sss_ops1_geo3_situas_contract.py","39fc49aa33b677f7ab98c431606e6b42e16c3ce4")):
        require(pinned_file(path,SOURCE_SHA,blob)==pinned_file(path,main_sha,blob),
                "GEO3 registered contract differs from candidate")
    qualified={path:verify_file(path,pinned_file(path,SOURCE_SHA,blob))
               for path,(blob,_) in PINS.items()}
    SQL.update(qualified)
    return {FILE:qualified[PATH]}


def qualified_evidence(cmd,api,tooling,verify_runs):
    authorize(cmd)
    rows=qualified_runs(api)
    verify_runs(rows,REGISTRY[BATCH])
    trusted={(gid,name,path) for gid,name,path,_ in GATES}
    proof={}
    for run in sorted(rows,key=lambda r:(r.get("created_at",""),r.get("run_attempt",0),r["id"])):
        key=(run.get("workflow_id"),run.get("name"),run.get("path","").split("@",1)[0])
        if (key in trusted and run.get("head_sha")==SOURCE_SHA and run.get("head_branch")==BRANCH
                and run.get("event")=="pull_request"
                and (run.get("repository") or {}).get("full_name")==REPO
                and (run.get("head_repository") or {}).get("full_name")==REPO):
            proof[key[0]]=[run["id"],run.get("run_attempt",1)]
    rid=cmd["staging_run"]
    require(proof.get(P0,[None])[0]==rid,"GEO3 must bind successful exact P0 run")
    jobs=api(f"repos/{REPO}/actions/runs/{rid}/jobs?per_page=100")
    require(jobs.get("total_count",101)<=100 and any(j.get("name")=="required" and j.get("conclusion")=="success"
            for j in jobs.get("jobs",[])),"GEO3 required P0 job absent")
    return hashlib.sha256(json.dumps(dict(batch=BATCH,sha=SOURCE_SHA,tooling=tooling,
            runs=proof,pins=PINS),sort_keys=True).encode()).hexdigest()


def installed(history):
    require(VERSION not in history or history[VERSION]==NAME,"GEO3 version collision")
    require(all(v==VERSION or name!=NAME for v,name in history.items()),"GEO3 name collision")
    return VERSION in history


def expected_pending(cmd,history,pending):
    authorize(cmd)
    require(bool(history) and max(history)<VERSION and not installed(history) and list(pending)==[FILE],
            "GEO3 requires precisely one pending version")


def sql(name):
    path=f"docs/operations/geo3-situas-reference-{name}.sql"
    require(path in SQL,"GEO3 pinned source has not been qualified")
    return verify_file(path,SQL[path])


def state(env,history,cmd,read_json):
    authorize(cmd)
    present=installed(history)
    current=read_json(env,sql("ops1-state").decode())
    if not present:
        contract.validate_before(read_json(env,sql("preflight").decode()),current)
        return dict(installed=False,state=current)
    contract.common(current)
    expected=dict(reference_digest=contract.AFTER_REF,legacy_rows=0,situas_rows=7894,
                  reader_digest=contract.AFTER_READERS,archive_table=True,restore_table=True,
                  private_owner_rls_count=2,batches=2,staging=15788,situas_batch=1)
    require(contract.strict_dict_match({k:current[k] for k in expected},expected),
            "GEO3 unexpected installed reference")
    post=read_json(env,sql("ops1-post").decode())
    require(contract.strict_dict_match(post,contract.POST_FIXED|dict(restore_receipts=0,valid_restore_receipts=0)),
            "GEO3 unexpected installed archive/stage/restore receipt")
    return dict(installed=True,state=current,post=post)


def rehearse(env,history,files,pending,before,cmd,query,read_json,ledger):
    expected_pending(cmd,history,pending)
    require(set(files)=={FILE} and ledger(env)==history
            and state(env,history,cmd,read_json)==before,"GEO3 rehearsal baseline drift")
    rehearsal=contract.rehearsal_sql(sql("ops1-state"),verify_file(PATH,files[FILE]),
                                     sql("ops1-post"),sql("recovery-qualified"))
    rehearsal=rehearsal.replace("BEGIN; ","BEGIN; SET LOCAL search_path=public,pg_catalog; ",1)
    out=query(env,rehearsal,label="GEO3 activation and recovery rollback rehearsal")
    require(ledger(env)==history,"GEO3 rehearsal modified migration history")
    unchanged=state(env,history,cmd,read_json)
    require(unchanged==before,"GEO3 rehearsal did not restore baseline/schema")
    return dict(installed=True,**contract.validate_rehearsal(before["state"],out,unchanged["state"]))


def preserve(expected,after):
    require(expected is not None and after==expected and after.get("installed") is True,
            "GEO3 installed result differs from exact rehearsal")


def independent_readback(env,history,cmd,read_json,ledger):
    require(installed(history) and ledger(env)==history,"GEO3 exact ledger entry absent or changed")
    return state(env,history,cmd,read_json)
