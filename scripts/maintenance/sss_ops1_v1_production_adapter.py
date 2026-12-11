"""V1 production-shaped qualification adapter. No hosted write/apply route.

Preserve the exact existing production reader ACL, rather than revoke grants
needed by other features. Only the six dependency-guard lines may differ.
The original immutable migration files and staging adapters stay untouched.
Generated SQL variants are local rehearsal material, not migration authority.
"""
from __future__ import annotations

import hashlib
import json
from pathlib import Path
import re

import super_ai1_e1b2_cutover_contract as cut
import super_ai1_e1b2_runtime_contract as runtime
import super_ai1_e1b2_ledger_contract as ledger
import sss_ops1_super_ai1_picker_adapter as picker
import sss_ops1_super_ai1_runtime_adapter as core
import sss_ops1_runner as ops

ROOT=cut.ROOT
DOC=ROOT/"docs/operations/super-ai1-v1-production"
QUALIFIED="c2c3711ad729f7a4895e9829f1b5344255ea7297"
BASELINE="d1fffe3c4df8a6f46f63dc2673fe41c07d8d715f"
PICKER_PROD="20261118093720"
PICKER_STAGE="20261118091500"
SOURCES=(
 ("20261202124930_agents1_c3b2_service_persistence.sql","30d152dc2c2039d589d17df442a6e9e1c10d184f"),
 ("20261202130838_agents1_c3b3_service_workspace.sql","d2cec801d77c6152fe5852e83a583cd18afd129c"),
 ("20261204100919_rfqh6_assisted_delivery.sql","31023c14bafa72fd67287d3ff7d7d81aa0749197"),
 ("20261209195316_super_ai1_e1b2c52_inert_ledger.sql","54717ba9aaf1339314b66ea5086b2fb980d678b9"),
 ("20261210153524_super_ai1_e1b2c52_private_runtime.sql","6d3def54c55cd6a2a541bda1d01c21882d1c5ad2"),
 ("20261211092222_super_ai1_e1b2c2_protected_boundary.sql","9c29bc4f9526009791d0f5f664fd2d294a01d672"),
)
READERS=(
 "private.netpro1b_allowed_for(uuid,text,text)",
 "private.netpro1b_europe_country(text)",
 "private.netpro1b_module_role(text)",
)
EXACT_ACL=[["authenticated","postgres","EXECUTE",False],
           ["postgres","postgres","EXECUTE",False],
           ["service_role","postgres","EXECUTE",False]]
ACL_SQL="""(select coalesce(jsonb_agg(jsonb_build_array(
 case when a.grantee=0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end,
 pg_get_userbyid(a.grantor),a.privilege_type,a.is_grantable)
 order by case when a.grantee=0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end,
 pg_get_userbyid(a.grantor),a.privilege_type,a.is_grantable),'[]'::jsonb)
 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a)"""
ACL_PREDICATE="("+ACL_SQL.replace("\n"," ")+" = '"+json.dumps(EXACT_ACL,separators=(",",":"))+"'::jsonb)"
require=ops.require

def verify(data,blob):
    require(isinstance(data,bytes) and ledger.git_blob(data)==blob,"V1 frozen source drift")
    return data

def pinned_sources(historical):
    out={}
    for i,(name,blob) in enumerate(SOURCES):
        directory=(historical/"supabase/migrations" if i<3 else ROOT/"supabase/staging-only/migrations")
        out[name]=verify((directory/name).read_bytes(),blob)
    require(hashlib.sha256(out[SOURCES[3][0]]).hexdigest()=="5e0951a172c493a1e2456d8dd6821c76ead20fc526195af69b95fd4840eba11e","Ledger digest drift")
    require(hashlib.sha256(out[SOURCES[4][0]]).hexdigest()==cut.CORE_DIGEST,"Core digest drift")
    cut.verify_file(out[SOURCES[5][0]])
    return out

def production_variant(kind,data):
    require(kind in ("runtime","boundary"),"Unknown production source")
    i=4 if kind=="runtime" else 5
    verify(data,SOURCES[i][1])
    lines=data.decode("utf-8").splitlines(keepends=True)
    before=list(lines)
    seen=set()
    for j,line in enumerate(lines):
        for sig in READERS:
            if "to_regprocedure('"+sig+"')" not in line:
                continue
            if kind=="runtime":
                if "E1B2_RUNTIME_DEPENDENCY: "+sig not in line:continue
                old="has_function_privilege('service_role',p.oid,'EXECUTE')=false"
                new="has_function_privilege('service_role',p.oid,'EXECUTE')=true and "+ACL_PREDICATE
            else:
                if "A44_READER_SOURCE_ACL_DRIFT: "+sig not in line:continue
                old=("not has_function_privilege('service_role',p.oid,'execute') and not exists"
                     "(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) e "
                     "where e.grantee<>p.proowner and (e.grantee<> (select oid from pg_roles where rolname='authenticated') "
                     "or not true or e.is_grantable))")
                new="has_function_privilege('service_role',p.oid,'execute') and "+ACL_PREDICATE
            require(sig not in seen and line.count(old)==1,"Exact reader guard changed")
            lines[j]=line.replace(old,new,1);seen.add(sig)
    require(seen==set(READERS) and sum(x!=y for x,y in zip(before,lines))==3,"Unexpected production adaptation")
    result="".join(lines).encode()
    if kind=="runtime":
        require(runtime.expected_routines(result,hashlib.sha256(result).hexdigest())
                ==runtime.expected_routines(data,cut.CORE_DIGEST),"Runtime body or authority changed")
    else:
        # The immutable boundary validator is intentionally not relaxed.
        # Only the three fixed guard lines may differ; compare every other byte.
        for sig in READERS:
            require(sum(1 for a,b in zip(before,lines) if a!=b and "A44_READER_SOURCE_ACL_DRIFT: "+sig in a)==1,
                    "Unexpected boundary change")
        cut.verify_file(data)
    return result

def picker_history(history,profile):
    require(profile in ("production","staging"),"Unknown V1 profile")
    version=PICKER_PROD if profile=="production" else PICKER_STAGE
    require(history.get(version)==picker.NAME
            and [v for v,n in history.items() if n==picker.NAME]==[version]
            and (PICKER_STAGE if profile=="production" else PICKER_PROD) not in history,
            "Historical picker identity mismatch")
    return version

def reader_sql():
    sigs=",".join(cut.lit(s) for s in READERS)
    return """SELECT jsonb_object_agg(v.sig,case when p.oid is null then null else jsonb_build_object(
      'body',md5(p.prosrc),'owner',pg_get_userbyid(p.proowner),'definer',p.prosecdef,
      'volatility',p.provolatile::text,'config',p.proconfig,
      'auth',has_function_privilege('authenticated',p.oid,'execute'),
      'anon',has_function_privilege('anon',p.oid,'execute'),
      'service',has_function_privilege('service_role',p.oid,'execute'),
      'acl',"""+ACL_SQL+""") end) FROM unnest(array["""+sigs+"""]) v(sig)
      LEFT JOIN pg_proc p ON p.oid=to_regprocedure(v.sig);"""

def validate_readers(rows):
    require(isinstance(rows,dict) and set(rows)==set(READERS),"Missing production reader inventory")
    for sig in READERS:
        body,definer,volatility,*_=core.DEPENDENCIES[sig]
        want=dict(body=body,owner="postgres",definer=definer,volatility=volatility,
                  config=['search_path=""'],auth=True,anon=False,service=True,acl=EXACT_ACL)
        require(rows[sig]==want,"Production reader ACL/body differs: "+sig)
    return rows

def validate_production_probe(probe):
    expected=[dict(kind="runtime",signature=s,difference="service_role") for s in READERS]
    require(isinstance(probe,dict) and probe.get("contract")=="super-ai1-v1-production-readiness-v1"
            and probe.get("apply_authorized") is False and probe.get("decision")=="REVIEW_ONLY_NO_APPLY"
            and probe.get("read_only") is True and probe.get("db_identity") is True
            and probe.get("chain_versions_present")==0 and probe.get("chain_names_present")==0
            and probe.get("production_picker")==1 and probe.get("staging_picker")==0
            and probe.get("legacy_queued")==0 and probe.get("active_dispatches")==0
            and probe.get("legacy_constraint") is True and probe.get("legacy_trigger") is True
            and probe.get("unsafe_legacy")==0 and probe.get("boundary_initial_matches")==49
            and probe.get("runtime_prerequisite_matches")==8
            and sorted(probe.get("differences",[]),key=lambda d:d["signature"])==sorted(expected,key=lambda d:d["signature"]),
            "Production initial catalog or queue drift")
    return probe

def validate_staging_probe(probe):
    zeros=("service_admissions","assisted_admissions","assisted_confirmations","assisted_intents",
           "boundary_admissions","confirmations","claims","verified_events","result_receipts","verified_intents")
    require(isinstance(probe,dict) and probe.get("contract")=="super-ai1-v1-staging-installed-v1"
            and probe.get("decision")=="INSTALLED_READBACK_ONLY_NOT_OPS1_RECEIPT"
            and probe.get("apply_authorized") is False and probe.get("read_only") is True and probe.get("db_identity") is True
            and probe.get("chain_exact")==6 and probe.get("staging_picker")==1
            and probe.get("functions_exact")==49 and probe.get("functions_mismatched")==0
            and probe.get("core_functions")==25 and probe.get("boundary_triggers")==11
            and probe.get("assisted_closed")==1 and all(probe.get(k)==0 for k in zeros),
            "Installed staging evidence drift")
    return probe

def review_plan(sources,production,readers,staging):
    """Pure review result. Never an executable/signed OPS1 PLAN or APPLY."""
    require(set(sources)=={n for n,_ in SOURCES},"Unexpected migration set")
    for name,blob in SOURCES:verify(sources[name],blob)
    validate_production_probe(production)
    validate_readers(readers)
    validate_staging_probe(staging)
    variants={k:production_variant(k,sources[SOURCES[i][0]]) for k,i in (("runtime",4),("boundary",5))}
    return dict(schema=1,contract="v1-production-source-review-v1",application=QUALIFIED,
                apply_authorized=False,registered_batch=False,mode="review_only",
                sources={n:hashlib.sha256(sources[n]).hexdigest() for n,_ in SOURCES},
                variants={k:hashlib.sha256(v).hexdigest() for k,v in variants.items()},
                production_digest=ops.digest(production),reader_digest=ops.digest(readers),
                staging_digest=ops.digest(staging),decision="REQUIRES_ISOLATED_REHEARSAL_AND_PROTECTED_PLAN")


# Protected staging evidence for the exact merged qualification. This scope
# can only attest already-installed objects. It never writes migration history.
QUALIFICATION_MERGE = "8060e6560cb28c6bc9549f96185e4870b09f84ca"
QUALIFICATION_HEAD = "46b6d8d1c7f890d91f7be53c298581b8a8155d2a"
READBACK_PROBE = "50c67b3140970de7321935afab116c4997d406b3"
QUALIFICATION_RUNS = ((48829352884,438545245),(48829352852,358887567),
                      (48829352992,442157659),(48829352868,441088555),
                      (48829352949,440910513))

def readback_candidate(cmd, main_sha, api, pinned_file):
    require(cmd["batch"] == ops.V1_READBACK and cmd["mode"] == "readback"
            and cmd["target"] == "staging" and cmd["sha"] == QUALIFICATION_HEAD,
            "V1 installed readback scope mismatch")
    repo=ops.REPO
    p=api(f"repos/{repo}/pulls/1779")
    require(p.get("state")=="closed" and p.get("merged") is True
            and not p.get("draft") and p.get("merge_commit_sha")==QUALIFICATION_MERGE
            and p["head"]["sha"]==QUALIFICATION_HEAD
            and p["head"]["ref"]=="ops/super-ai1-v1-production-cutover"
            and p["head"]["repo"]["full_name"]==repo and p["base"]["ref"]=="main"
            and p["base"]["repo"]["full_name"]==repo,"V1 qualification changed")
    require(api(f"repos/{repo}/compare/{QUALIFICATION_MERGE}...{main_sha}").get("status")
            in ("identical","ahead"),"V1 qualification not on protected main")
    for run_id,workflow_id in QUALIFICATION_RUNS:
        run=api(f"repos/{repo}/actions/runs/{run_id}")
        require(run.get("id")==run_id and run.get("workflow_id")==workflow_id
                and run.get("head_sha")==QUALIFICATION_HEAD
                and run.get("head_branch")=="ops/super-ai1-v1-production-cutover"
                and run.get("event")=="pull_request" and run.get("status")=="completed"
                and run.get("conclusion")=="success"
                and (run.get("repository") or {}).get("full_name")==repo
                and (run.get("head_repository") or {}).get("full_name")==repo,
                "V1 exact qualification run invalid")
    files={}
    for i,(name,blob) in enumerate(SOURCES):
        path=("supabase/migrations/" if i<3 else "supabase/staging-only/migrations/")+name
        files[name]=verify(pinned_file(path,QUALIFIED,blob),blob)
        if i>=3:
            require(pinned_file(path,main_sha,blob)==files[name],"V1 staging source drift")
    probe_path="docs/operations/super-ai1-v1-production/staging-installed.sql"
    require(pinned_file(probe_path,main_sha,READBACK_PROBE)==(DOC/"staging-installed.sql").read_bytes(),
            "V1 readback probe changed")
    return files

def installed_readback(env,files):
    require(set(files)=={name for name,_ in SOURCES},"Unexpected installed readback source set")
    for name,blob in SOURCES:
        verify(files[name],blob)
    history=ops.ledger(env)
    picker_history(history,"staging")
    for name,_ in SOURCES:
        version,logical_name=name[:-4].split("_",1)
        require(history.get(version)==logical_name
                and [v for v,n in history.items() if n==logical_name]==[version],
                "Installed staging migration identity changed")
    data=(DOC/"staging-installed.sql").read_bytes()
    verify(data,READBACK_PROBE)
    probe=validate_staging_probe(json.loads(ops.query(env,data.decode("utf-8"),label="V1 installed staging readback")))
    require(ops.ledger(env)==history,"V1 staging history changed during readback")
    return dict(history_count=len(history),history_digest=ops.digest(history),
                catalog_digest=ops.digest(probe),source=QUALIFIED,
                source_digests={n:hashlib.sha256(files[n]).hexdigest() for n,_ in SOURCES},
                exact_functions=49,core=25,triggers=11,apply_authorized=False)
