"""B.2.A.4 — bind the reviewed reader-only recovery to protected OPS1.

No provider, new writer permissions, production path, source data copy, or
account provisioning. Registration on main and a distinct actual owner
dispatch are the authorization; the source draft is offline evidence only.
"""
import json

import super_ai1_b2a3_adapter as reviewed
import super_ai1_b2a2_release as release
import sss_ops1_super_ai1_adapter as pilot

REPO = pilot.REPO
BATCH, VERSION, NAME, FILE, PATH = (reviewed.BATCH, reviewed.VERSION, reviewed.NAME,
                                    reviewed.FILENAME, reviewed.PATH)
SOURCE_SHA = "28a47883610426179f73df54f2e74cae5a67ce1f"
SOURCE_BASE = "955d31e3ee60c71b5112dbe577e66600db5a7755"
SOURCE_MERGE = "f6ef4560362acc704dba9f95af9eb5600ea9ae9f"
BRANCH = "docs/super-ai1-a-industrial-agent-foundation"
DISPATCH_WORKFLOW, DISPATCH_AUTH = pilot.DISPATCH_WORKFLOW, pilot.DISPATCH_AUTH
GATES = [
    [445594995,"SUPER-AI1.B.2.A.1 - PostgreSQL recovery rehearsal",
     ".github/workflows/super-ai1-b2a1-rehearsal.yml","a2d1b8b4f9473e6a66e7047833ecf9113c7c5571"],
    [445611658,"SUPER-AI1.B.2.A.2 - offline staging release package",
     ".github/workflows/super-ai1-b2a2-package.yml","0aba9cc824cfe4cdb40037386d79af8e64bf5500"],
    [445624632,"SUPER-AI1.B.2.A.3 and C.1 - adapter and catalog acceptance",
     ".github/workflows/super-ai1-b2a3-c1-acceptance.yml","c5fd26119a99ec365ae39b842a50ef8bd232132c"],
    [358887567,"P0 Required Gate",
     ".github/workflows/p0-required-gate.yml","7ed61385dce2e63be3ce8ba47a4687d837191cc3"],
]
RUNS = (48114152639,48114152555,48114152629,48114152637)
REGISTRY = {BATCH:dict(pr=1733,branch=BRANCH,accepted_sha=SOURCE_SHA,targets=["staging"],gates=GATES)}
PINNED = {
    PATH: reviewed.BLOB,
    "scripts/maintenance/super_ai1_b2a2_release.py":"65db2b99bbe415745070a9f8e196ee21031c05e5",
    "scripts/maintenance/super_ai1_b2a3_adapter.py":"fa2d5f76e79feffb845bde3b4edf9399319f0aaf",
    "scripts/maintenance/super_ai1_b2a3_catalog.sql":"d1d3ec761bc5ff863eb617554cb8758e409ed5c0",
    "scripts/maintenance/super_ai1_b2a3_empty.sql":"da181d4dec2bb00f8fe2f39a57466bc6552abd77",
    "scripts/maintenance/test_super_ai1_b2a3_adapter.py":"a0e30f55057fc35e353774d7a4b155130d1442bb",
    "scripts/maintenance/fixtures/super_ai1_b2a1_base.sql":"1664b9ff05d8f7ce4ba9c1e330c2a85501379708",
    "scripts/maintenance/fixtures/super_ai1_b2a1_lifecycle.sql":"22e1ea76cbc3d059d982b5d513da827912cb7fc3",
}
TARGET_SQL = """SELECT to_jsonb(current_database()='postgres' AND session_user='postgres'
                   AND current_user='postgres' AND NOT pg_is_in_recovery());"""
EMPTY = {"contract":"super-ai1-b2a3-empty-v1","empty":True}

def require(ok,msg):
    if not ok:
        raise RuntimeError(msg)

def authorize(cmd):
    require(cmd.get("batch")==BATCH and cmd.get("target")=="staging"
            and cmd.get("sha")==SOURCE_SHA and cmd.get("_authorization")==DISPATCH_AUTH,
            "SUPER-AI1 reader recovery requires protected staging dispatch")

def candidate(cmd,main_sha,api,pinned_file,verify_runs):
    authorize(cmd)
    p=api(f"repos/{REPO}/pulls/1733")
    require(p.get("number")==1733 and p.get("head",{}).get("sha")==SOURCE_SHA
            and p["head"].get("ref")==BRANCH and p["head"].get("repo",{}).get("full_name")==REPO,
            "SUPER-AI1 reviewed reader candidate changed")
    latest=api(f"repos/{REPO}/actions/runs?head_sha={SOURCE_SHA}&per_page=100")
    require(latest.get("total_count",101)<=100,"Ambiguous reader CI history")
    verify_runs(latest["workflow_runs"],REGISTRY[BATCH])
    for run_id,gate in zip(RUNS,GATES):
        r=api(f"repos/{REPO}/actions/runs/{run_id}")
        require(r.get("id")==run_id and r.get("run_attempt")==1
                and r.get("workflow_id")==gate[0],"Reader source run changed")
        verify_runs([r],{**REGISTRY[BATCH],"gates":[gate]})
    for run_id,names in ((RUNS[0],{"disposable-postgres"}),(RUNS[1],{"offline-package"}),
                         (RUNS[2],{"adapter","catalog"})):
        j=api(f"repos/{REPO}/actions/runs/{run_id}/jobs?per_page=100")
        require(j.get("total_count")==len(names) and {x.get("name") for x in j["jobs"]}==names
                and all(x.get("status")=="completed" and x.get("conclusion")=="success" for x in j["jobs"]),
                "Reader recovery required job not accepted")
    merged=api(f"repos/{REPO}/commits/{SOURCE_MERGE}")
    require([p.get("sha") for p in merged.get("parents",[])]==[SOURCE_BASE,SOURCE_SHA],
            "Reader recovery fixture ancestry changed")
    for _,_,path,blob in GATES:
        require(pinned_file(path,SOURCE_SHA,blob)==pinned_file(path,SOURCE_MERGE,blob),
                "Reader source workflow changed")
    files={}
    for path,blob in PINNED.items():
        data=pinned_file(path,SOURCE_SHA,blob)
        require(data==pinned_file(path,SOURCE_MERGE,blob)==pinned_file(path,main_sha,blob),
                "Reader recovery registered bytes drift")
        if path==PATH:
            reviewed.verify_file(data)
            files[FILE]=data
    return files

def installed(history):
    release.validate_history(history)
    require(VERSION not in history or history[VERSION]==NAME,"Reader recovery version collision")
    require(pilot.installed(history),"Dedicated pilot ledger must be installed first")
    return VERSION in history

def snapshot(history,catalog,emptiness,pilot_catalog):
    present=installed(history)
    reviewed.validate_catalog(catalog,present)
    require(emptiness==EMPTY if present else emptiness is None,"Reader stores are not empty")
    prior=pilot.validate_catalog(history,pilot_catalog)
    require(prior["installed"],"Dedicated pilot ledger is not installed")
    return {"installed":present,"catalog":catalog,"empty":emptiness,"pilot":prior}

def state(env,history,cmd,read_json):
    authorize(cmd)
    present=installed(history)
    require(read_json(env,TARGET_SQL) is True,"Reader recovery target identity mismatch")
    catalog=read_json(env,reviewed.catalog_sql())
    reviewed.validate_catalog(catalog,present)
    emptiness=read_json(env,reviewed.empty_sql()) if present else None
    return snapshot(history,catalog,emptiness,read_json(env,pilot.catalog_sql(True)))

def expected_pending(cmd,history,pending):
    authorize(cmd)
    require(pending==([] if installed(history) else [FILE]),"Reader recovery pending scope changed")

def rehearse(env,history,files,pending,before,cmd,query,read_json,ledger):
    expected_pending(cmd,history,pending)
    require(ledger(env)==history and state(env,history,cmd,read_json)==before,"Reader recovery state drift")
    data=files[FILE]
    reviewed.verify_file(data)
    if not pending:
        return before
    reviewed.validate_plan("staging",history,pending,before["catalog"],data)
    # The original immutable package deliberately has no outer BEGIN/COMMIT;
    # all DDL is rolled back here, before the separate exact selective APPLY.
    out=query(env,"BEGIN;\n"+data.decode("utf-8")+"\n"+reviewed.catalog_sql()+"\n"+
              reviewed.empty_sql()+"\n"+pilot.catalog_sql(True)+"\nROLLBACK;\n",
              label="SUPER-AI1 reader rollback rehearsal")
    rows=[json.loads(line) for line in out.splitlines() if line.startswith("{")]
    require(len(rows)==3,"Reader recovery rehearsal readback invalid")
    future=history|{VERSION:NAME}
    reviewed.validate_apply("staging",history,future,before["catalog"],rows[0],rows[1],data)
    expected=snapshot(future,*rows)
    require(expected["pilot"]==before["pilot"],"Reader recovery changes installed pilot ACL or state")
    require(ledger(env)==history and state(env,history,cmd,read_json)==before,
            "Reader rollback failed to restore baseline")
    return expected

def preserve(expected,after):
    require(expected is not None and after.get("installed") is True and after==expected,
            "Reader recovery APPLY catalog differs from rollback rehearsal")
