"""C.5.2 inert commercial storage, protected STAGING ONLY.

Only the exact reviewed and merged private DDL is eligible. No runtime
functions (except the private timestamp trigger), grants, data or activation.
The owner still must dispatch distinct PLAN and APPLY through OPS1.
"""
import hashlib
import re
import sss_ops1_super_ai1_adapter as pilot
import sss_ops1_super_ai1_picker_adapter as picker
import super_ai1_e1b2_ledger_contract as contract

REPO=pilot.REPO
BATCH="super-ai1-ledger-1754"
VERSION="20261209195316"
NAME=contract.NAME
FILE=VERSION+"_"+NAME+".sql"
PATH="supabase/staging-only/migrations/"+FILE
BLOB="54717ba9aaf1339314b66ea5086b2fb980d678b9"
DIGEST="5e0951a172c493a1e2456d8dd6821c76ead20fc526195af69b95fd4840eba11e"
SOURCE_SHA="8a8051ef59a1ff606ad0750821a109e7a5701f3a"
BRANCH="feat/super-ai1-e1b2-inert-ledger"
PR=1754
WORKFLOW=".github/workflows/super-ai1-e1b2-inert-ledger.yml"
CONTRACT="scripts/maintenance/super_ai1_e1b2_ledger_contract.py"
TEST="scripts/maintenance/test_super_ai1_e1b2_inert_ledger.py"
CONTRACT_BLOB="7810140405c6a681f11cf3b7f274fd78d5a3a928"
TEST_BLOB="f7d25640ec515916f88c6da502df2e29615d97c4"
GATES=[
 [447435689,"SUPER-AI1.E.1.B.2.C.5.2 - inert private commercial ledger",WORKFLOW,"5362a5249076ad4b2869f0d6c79878f566e843ee"],
 [358887567,"P0 Required Gate",".github/workflows/p0-required-gate.yml","7ed61385dce2e63be3ce8ba47a4687d837191cc3"],
]
RUNS=(48392117716,48392117722)
MAINTENANCE_RUN=48392117715
DISPATCH_WORKFLOW,DISPATCH_AUTH=pilot.DISPATCH_WORKFLOW,pilot.DISPATCH_AUTH
REGISTRY={BATCH:dict(pr=PR,branch=BRANCH,accepted_sha=SOURCE_SHA,targets=["staging"],gates=GATES)}
require=contract.require

def authorize(cmd):
    require(cmd.get("batch")==BATCH and cmd.get("target")=="staging"
            and cmd.get("sha")==SOURCE_SHA and cmd.get("_authorization")==DISPATCH_AUTH,
            "Inert ledger requires protected staging owner dispatch")

def verify_file(data):
    require(isinstance(data,bytes) and contract.git_blob(data)==BLOB
            and hashlib.sha256(data).hexdigest()==DIGEST,"Inert ledger immutable bytes changed")
    require(not re.search(r"^\s*(BEGIN|COMMIT|ROLLBACK);",data.decode("utf-8"),re.M|re.I),
            "Inert ledger outer transaction changed")
    return data

def exact_run(r,run_id,workflow_id,name):
    require(r.get("id")==run_id and r.get("run_attempt")==1
            and r.get("workflow_id")==workflow_id and r.get("name")==name
            and r.get("head_sha")==SOURCE_SHA and r.get("head_branch")==BRANCH
            and r.get("event")=="pull_request"
            and r.get("repository",{}).get("full_name")==REPO
            and r.get("head_repository",{}).get("full_name")==REPO
            and r.get("status")=="completed" and r.get("conclusion")=="success",
            "Inert ledger exact acceptance run not green")

def candidate(cmd,main_sha,api,pinned_file,verify_runs):
    authorize(cmd)
    p=api(f"repos/{REPO}/pulls/{PR}")
    merged=p.get("merge_commit_sha","")
    require(p.get("number")==PR and p.get("state")=="closed" and p.get("merged") is True
            and re.fullmatch(r"[a-f0-9]{40}",merged or "") is not None
            and p.get("head",{}).get("sha")==SOURCE_SHA and p["head"].get("ref")==BRANCH
            and p["head"].get("repo",{}).get("full_name")==REPO
            and p.get("base",{}).get("ref")=="main"
            and p["base"].get("repo",{}).get("full_name")==REPO,
            "Inert ledger source PR not exactly accepted and merged")
    cmp=api(f"repos/{REPO}/compare/{merged}...{main_sha}")
    require(cmp.get("status") in ("identical","ahead") and cmp.get("behind_by")==0,
            "Inert ledger accepted source merge not on protected main")
    latest=api(f"repos/{REPO}/actions/runs?head_sha={SOURCE_SHA}&per_page=100")
    require(latest.get("total_count",101)<=100,"Ambiguous inert ledger acceptance history")
    verify_runs(latest["workflow_runs"],REGISTRY[BATCH])
    for run_id,gate in zip(RUNS,GATES):
        r=api(f"repos/{REPO}/actions/runs/{run_id}")
        exact_run(r,run_id,gate[0],gate[1])
        verify_runs([r],{**REGISTRY[BATCH],"gates":[gate]})
        pinned_file(gate[2],SOURCE_SHA,gate[3])
    maintenance=api(f"repos/{REPO}/actions/runs/{MAINTENANCE_RUN}")
    exact_run(maintenance,MAINTENANCE_RUN,438545245,"SSS Maintenance Runner - DE staging")
    jobs=api(f"repos/{REPO}/actions/runs/{RUNS[0]}/jobs?per_page=100")
    require(jobs.get("total_count")==1 and len(jobs.get("jobs",[]))==1,
            "Unexpected inert ledger acceptance jobs")
    job=jobs["jobs"][0]
    require(job.get("name")=="inert-ledger" and job.get("status")=="completed"
            and job.get("conclusion")=="success"
            and all(any(s.get("name")==step and s.get("conclusion")=="success" for s in job.get("steps",[]))
                for step in ("Fetch exact accepted source without running it",
                             "Generate or verify exact staging-only migration filename",
                             "Start disposable database with canonical history",
                             "Exact storage, access denial, replay constraints and rollback")),
            "Inert ledger disposable acceptance incomplete")
    for path,blob in ((CONTRACT,CONTRACT_BLOB),(TEST,TEST_BLOB),(WORKFLOW,GATES[0][3])):
        source=pinned_file(path,SOURCE_SHA,blob)
        require(source==pinned_file(path,merged,blob)==pinned_file(path,main_sha,blob),
                "Inert ledger accepted contract changed")
    blobs={path:blob for path,blob,_,_ in contract.SOURCES}
    expected=contract.extract(lambda path:pinned_file(path,contract.SOURCE_SHA,blobs[path]))
    data=verify_file(pinned_file(PATH,SOURCE_SHA,BLOB))
    require(data==expected==pinned_file(contract.REVIEW,SOURCE_SHA,BLOB)
            ==pinned_file(PATH,merged,BLOB)==pinned_file(PATH,main_sha,BLOB)
            ==pinned_file(contract.REVIEW,main_sha,BLOB),
            "Inert ledger differs from exact reviewed storage")
    return {FILE:data}

def installed(history):
    require(isinstance(history,dict) and history.get(picker.VERSION)==picker.NAME
            and picker.HISTORICAL not in history,"Verified picker recovery prerequisite missing")
    require(VERSION not in history or history[VERSION]==NAME,"Inert ledger migration version collision")
    require(all(name!=NAME or version==VERSION for version,name in history.items()),
            "Inert ledger migration name collision")
    return VERSION in history

def state(env,history,cmd,read_json):
    authorize(cmd)
    present=installed(history)
    # Revalidate the recovered picker and its canonical dependencies; this
    # remains a metadata/aggregate read, not a second recovery operation.
    dependency=picker.snapshot(history,read_json(env,picker.catalog_sql()))
    require(dependency["installed"] is True,"Picker recovery not verified")
    # Always inspect absence/partial state before counting the new tables.
    catalog=read_json(env,contract.catalog_sql(False))
    if present:
        require(set(catalog["tables"])==contract.TABLES,"Inert ledger partial table state")
        catalog=read_json(env,contract.catalog_sql(True))
    return {"installed":present,"catalog":contract.validate(catalog,present),"picker":dependency}

def expected_pending(cmd,history,pending):
    authorize(cmd)
    # No automatic repeat/reapply, including an already installed package.
    require(not installed(history) and pending==[FILE],"Inert ledger requires exactly one new pending migration")

def rehearse(env,history,files,pending,before,cmd,query,read_json,ledger):
    expected_pending(cmd,history,pending)
    require(set(files)=={FILE} and ledger(env)==history
            and state(env,history,cmd,read_json)==before,"Inert ledger pre-rehearsal drift")
    data=verify_file(files[FILE])
    out=query(env,"BEGIN;\nSET LOCAL search_path=public,pg_catalog;\n"+data.decode("utf-8")
              +"\n"+contract.catalog_sql(True)+"\nROLLBACK;\n",label="Inert commercial ledger rollback rehearsal")
    rows=contract.parse_rows(out)
    require(len(rows)==1,"Inert ledger rehearsal readback invalid")
    c=contract.validate(rows[0],True)
    contract.preserve(before["catalog"],c)
    require(ledger(env)==history and state(env,history,cmd,read_json)==before,
            "Inert ledger rollback failed to restore baseline")
    return {"installed":True,"catalog":c,"picker":before["picker"]}

def preserve(expected,after):
    require(expected is not None and after.get("installed") is True and after==expected,
            "Inert ledger APPLY differs from exact rollback rehearsal")
