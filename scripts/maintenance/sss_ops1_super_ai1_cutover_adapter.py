"""A4.4 protected STAGING ONLY adapter; no activation, no generic SQL authority.

Exact source PR, exact successful source/qualification CI and immutable bytes
must be on protected main. PLAN and APPLY remain separate owner dispatches.
"""
import re
import sss_ops1_super_ai1_adapter as pilot
import sss_ops1_super_ai1_runtime_adapter as previous
import super_ai1_e1b2_cutover_contract as contract

REPO=pilot.REPO
BATCH="super-ai1-cutover-1763"
PR=1763
VERSION,NAME,FILE,PATH,BLOB,DIGEST=(contract.VERSION,contract.NAME,contract.FILE,contract.PATH,contract.BLOB,contract.DIGEST)
SOURCE_SHA="fa46ba72e0eaa699d333ad02bd6c007f709426be"
BRANCH="docs/super-ai1-e1b2-cutover-source"
WORKFLOW=".github/workflows/super-ai1-e1b2-cutover-source.yml"
GATES=[
 [449599130,"SUPER-AI1.B2.C2.A4.4 - frozen cutover source acceptance",WORKFLOW,"e5a87b55b9ce48a01d72027bd9590c167784ee2a"],
 [358887567,"P0 Required Gate",".github/workflows/p0-required-gate.yml","7ed61385dce2e63be3ce8ba47a4687d837191cc3"]
]
RUNS=(48754656529,48754656218)
MAINTENANCE_RUN=48754656096
QUAL_RUN=48753043982
QUAL_SHA="6d0a62058252867b2b5f5db0f5dcaa0a439a9b65"
QUAL_BRANCH="docs/super-ai1-e1b2-protected-cutover"
QUAL_WORKFLOW=".github/workflows/super-ai1-e1b2-a44-protected-cutover.yml"
QUAL_BLOB="c207e8db6badf742d2df870850b6f950214382dd"
SOURCE_FILES=(
 (WORKFLOW,GATES[0][3]),
 ("scripts/maintenance/super_ai1_e1b2_cutover_contract.py","a23200eefc8f56b039eb31b053ab73a8e12e6790"),
 ("scripts/maintenance/super_ai1_e1b2_cutover_inventory.json",contract.INVENTORY_BLOB),
 ("scripts/maintenance/test_super_ai1_e1b2_cutover_source.py","d4d1942565f1750b8d6e1cd63ad7cd7dfef0bc69")
)
DISPATCH_WORKFLOW,DISPATCH_AUTH=pilot.DISPATCH_WORKFLOW,pilot.DISPATCH_AUTH
REGISTRY={BATCH:dict(pr=PR,branch=BRANCH,accepted_sha=SOURCE_SHA,targets=["staging"],gates=GATES)}
require=contract.require

def authorize(cmd):
    require(cmd.get("batch")==BATCH and cmd.get("target")=="staging"
            and cmd.get("sha")==SOURCE_SHA and cmd.get("_authorization")==DISPATCH_AUTH,
            "Commercial boundary requires protected staging owner dispatch")

def verify_file(data):
    return contract.verify_file(data)

def qualification(api,pinned_file):
    previous.exact_run(api(f"repos/{REPO}/actions/runs/{QUAL_RUN}"),QUAL_RUN,449589635,
       "SUPER-AI1.B2.C2.A4.4 - protected staging cutover qualification",QUAL_SHA,QUAL_BRANCH,"push",QUAL_WORKFLOW)
    pinned_file(QUAL_WORKFLOW,QUAL_SHA,QUAL_BLOB)
    j=api(f"repos/{REPO}/actions/runs/{QUAL_RUN}/jobs?per_page=100")
    jobs={v["name"]:v for v in j.get("jobs",[])}
    require(j.get("total_count")==3 and set(jobs)=={"isolated","application","policy"} and
            all(v.get("status")=="completed" and v.get("conclusion")=="success" for v in jobs.values()) and
            {k:v.get("id") for k,v in jobs.items()}=={"isolated":149873376175,"application":149873376852,"policy":149873376716},
            "A4.4 qualification jobs not exactly accepted")
    steps={v["name"]:v["conclusion"] for v in jobs["isolated"].get("steps",[])}
    require(all(steps.get(k)=="success" for k in (
      "Generate the review package with pinned Supabase CLI and exact source gates",
      "Scoped canonical readers plus full RFQ regressions and ordinary PO isolation over loopback",
      "Real browser positive confirmation, claim and signed synthetic receipts",
      "Retain only the tested review SQL and source manifest, never credentials",
      "Destroy disposable database including synthetic audit records")),"A4.4 qualification missing required evidence")

def candidate(cmd,main_sha,api,pinned_file,verify_runs):
    authorize(cmd)
    p=api(f"repos/{REPO}/pulls/{PR}")
    merged=p.get("merge_commit_sha","")
    require(p.get("number")==PR and p.get("state")=="closed" and p.get("merged") is True
            and not p.get("draft") and re.fullmatch(r"[a-f0-9]{40}",merged or "") is not None
            and p.get("head",{}).get("sha")==SOURCE_SHA and p["head"].get("ref")==BRANCH
            and p["head"].get("repo",{}).get("full_name")==REPO
            and p["base"].get("ref")=="main" and p["base"].get("repo",{}).get("full_name")==REPO,
            "Commercial boundary source PR not exactly accepted and merged")
    cmp=api(f"repos/{REPO}/compare/{merged}...{main_sha}")
    require(cmp.get("status") in ("identical","ahead") and cmp.get("behind_by")==0,
            "Commercial boundary source merge not on protected main")
    latest=api(f"repos/{REPO}/actions/runs?head_sha={SOURCE_SHA}&per_page=100")
    require(latest.get("total_count",101)<=100,"Ambiguous boundary CI history")
    verify_runs(latest["workflow_runs"],REGISTRY[BATCH])
    for rid,g in zip(RUNS,GATES):
        r=api(f"repos/{REPO}/actions/runs/{rid}")
        previous.exact_run(r,rid,g[0],g[1],SOURCE_SHA,BRANCH,"pull_request",g[2])
        verify_runs([r],{**REGISTRY[BATCH],"gates":[g]})
        pinned_file(g[2],SOURCE_SHA,g[3])
    previous.exact_run(api(f"repos/{REPO}/actions/runs/{MAINTENANCE_RUN}"),MAINTENANCE_RUN,
         438545245,"SSS Maintenance Runner - DE staging",SOURCE_SHA,BRANCH,"pull_request")
    previous.exact_job(api,RUNS[0],"source",(
        "Exact A4.4 successful qualification and frozen source contract",
        "Start exact disposable accepted historical baseline",
        "Exact two rollbacks then selective CLI apply and independent readback",
        "Destroy disposable database"),149878904397)
    qualification(api,pinned_file)
    for path,blob in SOURCE_FILES:
        data=pinned_file(path,SOURCE_SHA,blob)
        require(data==pinned_file(path,merged,blob)==pinned_file(path,main_sha,blob)
                ==(contract.ROOT/path).read_bytes(),"Boundary source contract changed")
    data=verify_file(pinned_file(PATH,SOURCE_SHA,BLOB))
    require(data==pinned_file(PATH,merged,BLOB)==pinned_file(PATH,main_sha,BLOB)
            ==contract.frozen(),"Boundary immutable source changed")
    return {FILE:data}

def installed(history):
    require(previous.installed(history),"Private runtime prerequisite missing")
    require(history.get("20261204100919")=="rfqh6_assisted_delivery"
            and history.get("20261118091500")=="distinta2_supplier_picker",
            "Assisted delivery or canonical picker prerequisite missing")
    require(VERSION not in history or history[VERSION]==NAME,"Boundary migration version collision")
    require(all(name!=NAME or v==VERSION for v,name in history.items()),"Boundary migration name collision")
    return VERSION in history

def state(env,history,cmd,read_json):
    authorize(cmd)
    present=installed(history)
    data=contract.frozen()
    return dict(installed=present,catalog=contract.validate(read_json(env,contract.catalog_sql(present)),data,present))

def expected_pending(cmd,history,pending):
    authorize(cmd)
    require(not installed(history) and pending==[FILE],"Boundary requires exactly one new staging migration")

def rehearse(env,history,files,pending,before,cmd,query,read_json,ledger):
    expected_pending(cmd,history,pending)
    require(set(files)=={FILE} and ledger(env)==history
            and state(env,history,cmd,read_json)==before,"Boundary pre-rehearsal drift")
    data=verify_file(files[FILE])
    out=query(env,"BEGIN;\nSET LOCAL search_path=public,pg_catalog;\n"+data.decode("utf-8")
              +"\n"+contract.catalog_sql(True)+"\nROLLBACK;\n",label="Boundary exact rollback rehearsal")
    rows=contract.runtime.ledger.parse_rows(out)
    require(len(rows)==1,"Boundary rehearsal catalog invalid")
    c=contract.validate(rows[0],data,True)
    contract.preserve(before["catalog"],c)
    require(ledger(env)==history and state(env,history,cmd,read_json)==before,
            "Boundary rollback failed to restore baseline")
    return {"installed":True,"catalog":c}

def preserve(expected,after):
    require(expected is not None and after.get("installed") is True and expected==after,
            "Boundary APPLY differs from exact rollback rehearsal")
