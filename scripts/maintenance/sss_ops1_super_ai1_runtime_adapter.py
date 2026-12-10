"""C.5.2.B2.A private runtime, protected STAGING ONLY.

Only the frozen 24-function package from exact accepted source and original
B2 browser/SQL evidence. No legacy rewrites, public/QA entry points, grants
or commercial activation. The owner still must dispatch distinct PLAN/APPLY.
"""
import hashlib
import re
from pathlib import Path
import sss_ops1_super_ai1_adapter as pilot
import sss_ops1_super_ai1_picker_adapter as picker
import sss_ops1_super_ai1_ledger_adapter as storage
import super_ai1_e1b2_runtime_contract as contract

REPO=pilot.REPO
BATCH="super-ai1-runtime-1758"
PR=1758
VERSION="20261210153524"
NAME="super_ai1_e1b2c52_private_runtime"
FILE=VERSION+"_"+NAME+".sql"
PATH="supabase/staging-only/migrations/"+FILE
BLOB="6d3def54c55cd6a2a541bda1d01c21882d1c5ad2"
DIGEST="1360ce1ef34c40e7adfbb3958b458fff592a8df5d3b2222c1498613d204e3044"
SOURCE_SHA="537664c7888ec5fdda2d5a32498d7c23a978d184"
BRANCH="docs/super-ai1-e1b2-runtime-ops1"
WORKFLOW=".github/workflows/super-ai1-e1b2-runtime-source.yml"
GATES=[
 [448604595,"SUPER-AI1.B2.A - frozen private runtime source acceptance",WORKFLOW,"aa491f80ff52d5545638851a6b2f4ff792bbf108"],
 [358887567,"P0 Required Gate",".github/workflows/p0-required-gate.yml","7ed61385dce2e63be3ce8ba47a4687d837191cc3"],
]
RUNS=(48584000976,48584000933)
MAINTENANCE_RUN=48584000923
B2_SHA="48cdf3332eed47e8184d1aa632171ee2484255ad"
B2_RUN=48582151271
B2_WORKFLOW=".github/workflows/super-ai1-e1b2-runtime-package.yml"
B2_BRANCH="docs/super-ai1-e1b2-runtime-package"
SOURCE_FILES=(
 ("scripts/maintenance/super_ai1_e1b2_runtime_contract.py","4ac82c62c0085832af7b28ae754407d0b6839356"),
 ("scripts/maintenance/test_super_ai1_e1b2_runtime_contract.py","eb15bb036b6c9161487c44bce56a83c4c8414003"),
 ("scripts/maintenance/test_super_ai1_e1b2_runtime_source.py","59322b69af806ddad27f3d6ece32cd8753bcfca9"),
 (WORKFLOW,GATES[0][3]),
)
DISPATCH_WORKFLOW,DISPATCH_AUTH=pilot.DISPATCH_WORKFLOW,pilot.DISPATCH_AUTH
REGISTRY={BATCH:dict(pr=PR,branch=BRANCH,accepted_sha=SOURCE_SHA,targets=["staging"],gates=GATES)}
require=contract.require

def authorize(cmd):
    require(cmd.get("batch")==BATCH and cmd.get("target")=="staging"
            and cmd.get("sha")==SOURCE_SHA and cmd.get("_authorization")==DISPATCH_AUTH,
            "Private runtime requires protected staging owner dispatch")

def verify_file(data):
    require(isinstance(data,bytes) and len(data)==82981
            and contract.ledger.git_blob(data)==BLOB
            and hashlib.sha256(data).hexdigest()==DIGEST,
            "Private runtime immutable bytes changed")
    contract.expected_routines(data,DIGEST)
    return data

def exact_run(r,run_id,workflow_id,name,sha,branch,event,path=None):
    require(r.get("id")==run_id and r.get("run_attempt")==1
            and r.get("workflow_id")==workflow_id and r.get("name")==name
            and r.get("head_sha")==sha and r.get("head_branch")==branch
            and r.get("event")==event
            and (path is None or r.get("path","").split("@",1)[0]==path)
            and r.get("repository",{}).get("full_name")==REPO
            and r.get("head_repository",{}).get("full_name")==REPO
            and r.get("status")=="completed" and r.get("conclusion")=="success",
            "Private runtime exact acceptance run not green")

def exact_job(api,run_id,name,steps,job_id=None):
    jobs=api(f"repos/{REPO}/actions/runs/{run_id}/jobs?per_page=100")
    require(jobs.get("total_count")==1 and len(jobs.get("jobs",[]))==1,
            "Unexpected private runtime acceptance jobs")
    j=jobs["jobs"][0]
    require(j.get("name")==name and j.get("status")=="completed"
            and j.get("conclusion")=="success" and (job_id is None or j.get("id")==job_id)
            and all(any(s.get("name")==step and s.get("conclusion")=="success"
                        for s in j.get("steps",[])) for step in steps),
            "Private runtime acceptance steps incomplete")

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
            "Private runtime source PR not exactly accepted and merged")
    cmp=api(f"repos/{REPO}/compare/{merged}...{main_sha}")
    require(cmp.get("status") in ("identical","ahead") and cmp.get("behind_by")==0,
            "Private runtime source merge not on protected main")
    latest=api(f"repos/{REPO}/actions/runs?head_sha={SOURCE_SHA}&per_page=100")
    require(latest.get("total_count",101)<=100,"Ambiguous runtime acceptance history")
    verify_runs(latest["workflow_runs"],REGISTRY[BATCH])
    for rid,g in zip(RUNS,GATES):
        r=api(f"repos/{REPO}/actions/runs/{rid}")
        exact_run(r,rid,g[0],g[1],SOURCE_SHA,BRANCH,"pull_request",g[2])
        verify_runs([r],{**REGISTRY[BATCH],"gates":[g]})
        pinned_file(g[2],SOURCE_SHA,g[3])
    exact_run(api(f"repos/{REPO}/actions/runs/{MAINTENANCE_RUN}"),MAINTENANCE_RUN,
              438545245,"SSS Maintenance Runner - DE staging",SOURCE_SHA,BRANCH,"pull_request")
    exact_job(api,RUNS[0],"source",("Exact accepted B2 evidence and immutable source checks",
             "Start disposable database and install only prerequisite ledger through local CLI",
             "Frozen package independent rollback and exact catalog preservation"))
    exact_run(api(f"repos/{REPO}/actions/runs/{B2_RUN}"),B2_RUN,448574139,
              "SUPER-AI1.E.1.B.2.C.5.2.B2 - exact private runtime package acceptance",
              B2_SHA,B2_BRANCH,"push",B2_WORKFLOW)
    exact_job(api,B2_RUN,"isolated",("Generate the exact split runtime without duplicate ledger DDL",
             "Install private package separately, verify dependencies ACL rollback replay and unchanged legacy, then test disposable remainder",
             "Real browser exact review and signed loopback receipts"),149278537589)
    for path,blob in SOURCE_FILES:
        data=pinned_file(path,SOURCE_SHA,blob)
        require(data==pinned_file(path,merged,blob)==pinned_file(path,main_sha,blob),
                "Private runtime accepted source contract changed")
    data=verify_file(pinned_file(PATH,SOURCE_SHA,BLOB))
    require(data==pinned_file(PATH,merged,BLOB)==pinned_file(PATH,main_sha,BLOB),
            "Private runtime accepted source bytes changed")
    require(data==(contract.ledger.ROOT/PATH).read_bytes(),"Local tooling package differs from protected source")
    return {FILE:data}

def installed(history):
    require(storage.installed(history),"Private ledger prerequisite missing")
    require(VERSION not in history or history[VERSION]==NAME,"Runtime migration version collision")
    require(all(name!=NAME or v==VERSION for v,name in history.items()),"Runtime migration name collision")
    return VERSION in history

# Exact dependency tuples are independently read during PLAN, not only
# during APPLY's rollback rehearsal. These are the immutable B2 package gates.
DEPENDENCIES={
 "private.netpro1b_allowed_for(uuid,text,text)":("6cb56d82f27e3164fffc4e23a96dc6b9",True,"s",True,False,False),
 "private.netpro1b_europe_country(text)":("50683aba38557125f6b3d8dd92f60608",False,"i",True,False,False),
 "private.netpro1b_module_role(text)":("38885f6a2f29f379f9aca6467b23733c",False,"i",True,False,False),
 "private.office_write_denied(uuid,text)":("b1bd73878784111df6a852ae9b184cc6",True,"s",True,False,True),
 "private.pa1_3_network_access_allowed_for(uuid)":("55a1fb7056ee7f36826fdb9b2fb4ed03",True,"s",True,False,True),
 "private.rfqh2_best_network_contact(uuid)":("d1f644a79c396f4899cd9b81cd371a32",True,"s",False,False,False),
 "private.rfqh3_launch_campaign_impl(uuid,timestamptz,text,jsonb)":("3319a96ccd636d3e0000eee3e1096bf8",True,"v",True,False,False),
 "private.rfqh3_log_event(uuid,uuid,uuid,uuid,text,jsonb,uuid)":("287ce33850138bb94a49f5145849f215",True,"v",False,False,False),
 "private.rfqh3_mark_dispatch_result_impl(uuid,boolean,text,text)":("cfd0bfb98e5b4a29434aed279d57873e",True,"v",True,False,False),
 "public.lr5_account_lifecycle_state()":("c532788949af08c2dc32a42a4bb3f609",False,"s",True,False,True),
 "public.lr5_current_legal_acceptance_state()":("ddc188b0d8efce1a0e4545e628c5599c",False,"s",True,False,True),
}
def dependency_sql():
    sigs=",".join("'"+s+"'" for s in DEPENDENCIES)
    return """SELECT jsonb_object_agg(v.sig,case when p.oid is null then null else
      jsonb_build_array(md5(p.prosrc),p.prosecdef,p.provolatile::text,
        has_function_privilege('authenticated',p.oid,'EXECUTE'),
        has_function_privilege('anon',p.oid,'EXECUTE'),
        has_function_privilege('service_role',p.oid,'EXECUTE'),
        pg_get_userbyid(p.proowner),p.proconfig) end)
      FROM unnest(array["""+sigs+"""]) v(sig)
      LEFT JOIN pg_proc p ON p.oid=to_regprocedure(v.sig);"""

def validate_dependencies(actual):
    expected={s:list(v)+["postgres",['search_path=""']] for s,v in DEPENDENCIES.items()}
    require(isinstance(actual,dict) and set(actual)==set(expected),
            "Private runtime missing canonical dependency inventory")
    for s,v in expected.items():
        require(actual[s]==v,"Private runtime canonical dependency drift: "+s)
    return actual

def state(env,history,cmd,read_json):
    authorize(cmd)
    present=installed(history)
    expected=contract.expected_routines(verify_file((contract.ledger.ROOT/PATH).read_bytes()),DIGEST)
    dependency=picker.snapshot(history,read_json(env,picker.catalog_sql()))
    require(dependency["installed"] is True,"Picker recovery not verified")
    return dict(installed=present,catalog=contract.validate(read_json(env,contract.catalog_sql()),expected,present),
                picker=dependency,canonical=validate_dependencies(read_json(env,dependency_sql())))

def expected_pending(cmd,history,pending):
    authorize(cmd)
    require(not installed(history) and pending==[FILE],"Private runtime requires exactly one new staging migration")

def rehearse(env,history,files,pending,before,cmd,query,read_json,ledger):
    expected_pending(cmd,history,pending)
    require(set(files)=={FILE} and ledger(env)==history
            and state(env,history,cmd,read_json)==before,"Private runtime pre-rehearsal drift")
    data=verify_file(files[FILE])
    out=query(env,"BEGIN;\nSET LOCAL search_path=public,pg_catalog;\n"+data.decode("utf-8")
              +"\n"+contract.catalog_sql()+"\nROLLBACK;\n",label="Private runtime exact rollback rehearsal")
    rows=contract.ledger.parse_rows(out)
    require(len(rows)==1,"Private runtime rehearsal catalog invalid")
    c=contract.validate(rows[0],contract.expected_routines(data,DIGEST),True)
    contract.preserve(before["catalog"],c)
    require(ledger(env)==history and state(env,history,cmd,read_json)==before,
            "Private runtime rollback failed to restore baseline")
    return {"installed":True,"catalog":c,"picker":before["picker"],"canonical":before["canonical"]}

def preserve(expected,after):
    require(expected is not None and after.get("installed") is True and after==expected,
            "Private runtime APPLY differs from exact rollback rehearsal")
