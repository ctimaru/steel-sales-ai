"""EU-ENGINE1 exact production promotion; existing RO baseline is NOT replayed.

Fresh installed staging readback, followed by separate owner PLAN/APPLY.
No policy/cap/cron activation or paid AI. The original staging adapter stays unchanged.
"""
from __future__ import annotations

import hashlib
import json
import re

import net_eu_engine1_integrated_stage as eu
import net_de_staging_runner as de
from sss_ops1_autofeed5_adapter import validate_environment

REPO=eu.REPO
BATCH="network-eu-production-1712"
PR=1712
SOURCE_SHA="aa05d527315489b72d00b549b7381f357bedd32a"
MERGE_SHA="7c0cafca9fd1c60c90a54c2994d93e7d1e8fb456"
INTEGRATED_HEAD="073583eec961a1c4a6e8e6893e53b1c7f4949281"
INTEGRATED_RUN=47371314497
HISTORICAL_STAGING_RUN=47377692453
READBACK_AUTH="network-eu-production-staging-readback-v1"
BRANCH=eu.REGISTRY["branch"]
REGISTRY={BATCH:dict(pr=PR,branch=BRANCH,accepted_sha=SOURCE_SHA,targets=["staging","production"])}
require=de.require
# The four older production records have different real version identifiers.
# They are not pending files and we neither repair nor synthesize their history.
PROD_ALIASES={
    "20261118145750":"net_ro1_auto2_private_evidence_register_portable",
    "20261118145757":"net_ro1_auto2_guarded_publisher",
    "20261119091941":"net_ro_overture1_private_discovery",
    "20261119123239":"net_ro_overture4_precision_industrial_only",
}
PORTABLE_ONLY=("20261119010500","20261119011000","20261119095500","20261119172000")
BASELINE={"20260925143133":"p0a_1_platform_superadmin_foundation",
          "20261105151955":"net_ro14c_claimable_web_pilot"}
FILES = {
    "20261202131304_net_ro_auto1_cycle.sql": "249a7be89e981cda525c57c2dbfc5b4fa92fa9c9",
    "20261202140313_net_de_auto1_private_intake.sql": "05684a6315e42ee597dc549817d8f2a8b7a38ea7",
    "20261202142311_net_de_auto1_cycle.sql": "90eee0095d6e95e46bc3c1407cf9a3f887510bec",
    "20261204091029_net_eu_engine1_c1_private_queue.sql": "1f3b3e4a55342bcc2549fd6d770ae255895f19ca",
    "20261204093939_net_eu_engine1_c2_routing.sql": "0977821d79e410f61c3fde3fbf988656816eba9a",
    "20261204100203_net_eu_engine1_d2a_adapter_evidence.sql": "43a456ae63753d3599edb3ba459e58b35ad1a1fc",
    "20261204121059_net_eu_engine1_d2b_de_handoff.sql": "b0472ac56f6f79ad445c034b009a03ad2afdb36f",
    "20261204124709_net_eu_engine1_d2b_ro_handoff.sql": "96e22431fb04189b77180e2c16fb8bb3aab5a9dc",
    "20261204130657_net_eu_engine1_e2_ledger_coordinator.sql": "faa41f3e1bcc86380869f08f4d3910155fe60536",
    "20261204132259_net_eu_engine1_e3_periodic_dispatch.sql": "0337979973a6fc4d763158b69a7b6cf834e946b4",
    "20261204134351_net_eu_engine1_f1_owner_monitor.sql": "2f537ed664291ea6a05a4da66e012adb9fbf3b3b",
    "20261204135810_net_eu_engine1_f2_owner_operations.sql": "8fca2d30769ea536749521c7a7472fa5c8eafb11",
    "20261204141959_net_eu_engine1_f3_owner_intelligence.sql": "c33d16c61005c087d6c3ab9866d9a451c9ecd0c8",
    "20261204152647_net_eu_engine1_g2b_ai_budget.sql": "d6174688f740e71ceafbc4a36071c78918a7d17d"
}
# Only these two immutable historical DE files have a transaction envelope.
# Preserve their original bytes for selective CLI APPLY and strip the envelope
# exclusively for the single enclosing rollback rehearsal.
DE_WRAPPED=frozenset((
    "20261202140313_net_de_auto1_private_intake.sql",
    "20261202142311_net_de_auto1_cycle.sql",
))
VERSIONS=tuple(n[:14] for n in FILES)
STAGE_CATALOG={"new_functions":52,"new_relations":35,"trigger_count":1,"base_functions":4,"base_relations":3,
 "new_signature":"bee7db668d129e722d4e7c4048f696ef77aea9561e631dd8b6575183259dc4d5",
 "base_signature":"a58be88d0115aea69ed9e0c22edec68abc63a717ef7caf6a5993ac76edfcaf1f",
 "mutable_signature":"f4661e28512ca31fc829fe9ce634f4364afff59b59e7c4b76dfe6c80cf96da4d"}
PROD_BEFORE={"new_functions":2,"new_relations":0,"trigger_count":0,"base_functions":4,"base_relations":3,
 "new_signature":"068a7ae14b15d7eec523ddca7682ba1c6261fb99ef911bcd37d90db8b4a42eda",
 "base_signature":"f2e92e6f4f4b33d9d752cab49f49398fdf6545ca4bd2103fd49404324a525107",
 "mutable_signature":"3b038ab5e7a7c321aef638cfeeedceeadd25bc025daf7b1452bcb8ef6e054bd5"}
PROD_AFTER=dict(STAGE_CATALOG,base_signature=PROD_BEFORE["base_signature"])

def authorize(cmd):
    require(cmd.get("batch")==BATCH and cmd.get("sha")==SOURCE_SHA,
            "EU promotion candidate differs")
    if cmd.get("target")=="staging":
        require(cmd.get("mode")=="readback" and all(cmd.get(k) is None for k in ("plan_run","manifest","staging_run")),
                "EU staging is already installed; only fresh readback is authorized")
    else:
        require(cmd.get("target")=="production" and cmd.get("mode") in ("plan","apply")
                and type(cmd.get("staging_run")) is int and cmd["staging_run"]>0,
                "EU production requires current-main staging readback")

def phase(history,target):
    require(all(history.get(v)==n for v,n in BASELINE.items()),"EU baseline missing")
    if target=="staging":
        require(eu.phase(history)=="installed","EU staging installation absent")
    else:
        require(target=="production" and all(history.get(v)==n for v,n in PROD_ALIASES.items())
                and not any(v in history for v in PORTABLE_ONLY),
                "RO production history differs; do not replay portable baseline")
    for name in FILES:
        v=name[:14]
        require(v not in history or history[v]==name[15:-4],"EU version collision")
    found=tuple(v for v in VERSIONS if v in history)
    require(not found or found==VERSIONS,"EU partial install; stop and inspect")
    require(target!="staging" or found==VERSIONS,"EU staging prerequisite absent")
    return "installed" if found else "missing"

def expected_pending(cmd,history,pending):
    authorize(cmd)
    require(cmd["target"]=="production" and phase(history,"production")=="missing"
            and list(pending)==list(FILES),"EU release requires the exact fourteen missing files")

def verified_rehearsal_body(name,data):
    require(name in FILES and isinstance(data,bytes)
            and hashlib.sha1(b"blob "+str(len(data)).encode()+b"\0"+data).hexdigest()==FILES[name],
            "EU immutable SQL mismatch")
    body=de.migration_body(data) if name in DE_WRAPPED else data.decode("utf-8")
    # Keep the existing escape guard after the legacy envelope is removed.
    eu.check_sql(body.encode("utf-8"))
    return body

def verify_file(name,data):
    verified_rehearsal_body(name,data)
    return data

def merged_pr(api,number,sha,branch,main):
    p=api(f"repos/{REPO}/pulls/{number}")
    require(p.get("number")==number and p.get("state")=="closed" and p.get("merged") is True
        and p.get("draft") is False and p.get("merge_commit_sha")==MERGE_SHA
        and p.get("head",{}).get("sha")==sha and p["head"].get("ref")==branch
        and p["head"].get("repo",{}).get("full_name")==REPO and p.get("base",{}).get("ref")=="main"
        and p["base"].get("repo",{}).get("full_name")==REPO,"EU original accepted revision differs")
    for h in (sha,MERGE_SHA):
        ancestry=api(f"repos/{REPO}/compare/{h}...{main}")
        require(ancestry.get("status") in ("identical","ahead") and ancestry.get("behind_by")==0,
                "EU accepted revision absent from main")

def historical_staging_run(api):
    r=api(f"repos/{REPO}/actions/runs/{HISTORICAL_STAGING_RUN}")
    require(r.get("id")==HISTORICAL_STAGING_RUN and r.get("head_sha")==MERGE_SHA
        and r.get("head_branch")=="main" and r.get("event")=="issue_comment"
        and r.get("path","").split("@",1)[0]==".github/workflows/sss-ops1-maintenance.yml"
        and r.get("workflow_id")==440910513 and r.get("actor",{}).get("id")==22219219
        and r.get("run_attempt")==1 and r.get("repository",{}).get("full_name")==REPO
        and r.get("status")=="completed" and r.get("conclusion")=="success",
        "EU original staging APPLY provenance unavailable")
    # Provenance only; never use its expired receipt as authorization.

def candidate(cmd,main_sha,api,pinned_file,verify_runs):
    authorize(cmd)
    merged_pr(api,PR,SOURCE_SHA,BRANCH,main_sha)
    merged_pr(api,1714,INTEGRATED_HEAD,"net-eu-engine1-integrated-staging",main_sha)
    gates={g["workflow_id"]:g["name"] for g in eu.REGISTRY["gates"]}
    paths={}
    for wid,name in gates.items():
        w=api(f"repos/{REPO}/actions/workflows/{wid}")
        path=w.get("path","")
        require(w.get("id")==wid and w.get("name")==name
                and re.fullmatch(r"[.]github/workflows/[A-Za-z0-9_.-]+[.]ya?ml",path),
                "EU original workflow identity differs")
        f=api(f"repos/{REPO}/contents/{path}?ref={SOURCE_SHA}")
        require(f.get("type")=="file" and re.fullmatch(r"[a-f0-9]{40}",f.get("sha","")),
                "EU original workflow unavailable")
        paths[wid]=path
    require(len(set(paths.values()))==len(paths),"EU duplicate workflow identity")
    result=api(f"repos/{REPO}/actions/runs?head_sha={SOURCE_SHA}&per_page=100")
    require(result["total_count"]<=100,"EU ambiguous historical CI")
    eu.verify_runs(result["workflow_runs"],paths)
    path=".github/workflows/net-eu-engine1-integrated-stage.yml"
    pinned_file(path,INTEGRATED_HEAD,"45553f887ccd5b336a4e21f7fa9fe7e052e516bc")
    r=api(f"repos/{REPO}/actions/runs/{INTEGRATED_RUN}")
    require(r.get("id")==INTEGRATED_RUN and r.get("workflow_id")==441088555
        and r.get("name")=="NET-EU-ENGINE1 — Integrated staging release"
        and r.get("path","").split("@",1)[0]==path and r.get("head_sha")==INTEGRATED_HEAD
        and r.get("head_branch")=="net-eu-engine1-integrated-staging" and r.get("event")=="pull_request"
        and r.get("repository",{}).get("full_name")==REPO and r.get("head_repository",{}).get("full_name")==REPO
        and r.get("status")=="completed" and r.get("conclusion")=="success",
        "EU integrated acceptance unavailable")
    historical_staging_run(api)
    if cmd["target"]=="production":
        validate_environment(api)
    # Verify both the full original baseline and the exact missing subset.
    for item in eu.REGISTRY["migrations"]:
        path="supabase/migrations/"+item["name"]
        data=pinned_file(path,SOURCE_SHA,item["blob"])
        require(pinned_file(path,main_sha,item["blob"])==data,"EU original SQL drift on main")
    files={}
    for name,blob in FILES.items():
        path="supabase/migrations/"+name
        data=verify_file(name,pinned_file(path,SOURCE_SHA,blob))
        require(pinned_file(path,INTEGRATED_HEAD,blob)==data
                and pinned_file(path,main_sha,blob)==data,"EU promoted SQL differs")
        files[name]=data
    return files

def relation(where):
    return """SELECT coalesce(jsonb_agg(jsonb_build_object('schema',n.nspname,'name',c.relname,'kind',c.relkind,'owner',pg_get_userbyid(c.relowner),'rls',c.relrowsecurity,'force_rls',c.relforcerowsecurity,'options',c.reloptions,'acl',(SELECT jsonb_agg(x ORDER BY x) FROM unnest(c.relacl::text[]) x),'view',CASE WHEN c.relkind='v' THEN pg_get_viewdef(c.oid,true) END,'columns',(SELECT jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,pg_get_expr(d.adbin,d.adrelid),a.attidentity,a.attgenerated) ORDER BY a.attnum) FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped),'constraints',(SELECT jsonb_agg(jsonb_build_array(k.conname,pg_get_constraintdef(k.oid,true),k.convalidated) ORDER BY k.conname) FROM pg_constraint k WHERE k.conrelid=c.oid),'indexes',(SELECT jsonb_agg(pg_get_indexdef(i.indexrelid) ORDER BY pg_get_indexdef(i.indexrelid)) FROM pg_index i WHERE i.indrelid=c.oid),'policies',(SELECT jsonb_agg(jsonb_build_array(p.polname,p.polcmd,p.polpermissive,pg_get_expr(p.polqual,p.polrelid),pg_get_expr(p.polwithcheck,p.polrelid)) ORDER BY p.polname) FROM pg_policy p WHERE p.polrelid=c.oid)) ORDER BY n.nspname,c.relname),'[]'::jsonb) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='private' AND c.relkind IN ('r','v') AND ("""+where+")"

def routine(where):
    return """SELECT coalesce(jsonb_agg(jsonb_build_object('schema',n.nspname,'name',p.proname,'args',pg_get_function_identity_arguments(p.oid),'definition',md5(pg_get_functiondef(p.oid)),'owner',pg_get_userbyid(p.proowner),'acl',(SELECT jsonb_agg(x ORDER BY x) FROM unnest(p.proacl::text[]) x)) ORDER BY n.nspname,p.proname,pg_get_function_identity_arguments(p.oid)),'[]'::jsonb) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname IN ('public','private') AND p.prokind='f' AND ("""+where+")"

NEW_R="c.relname LIKE 'net_eu_engine1_%' OR c.relname LIKE 'net_ro_auto1_%' OR c.relname LIKE 'net_de_%'"
NEW_F="p.proname LIKE 'net_eu_engine1_%' OR p.proname LIKE 'net_ro_auto1_%' OR p.proname LIKE 'net_de_%' OR p.proname IN ('net_ro_overture1_stage','net_ro1_auto2_publish_verified')"
OLD_R="c.relname IN ('net_ro1_domain_verification_evidence','net_ro_overture_leads','network_ro14c_publication_links')"
OLD_F="p.proname IN ('network_ro14c_publish_pilot','is_platform_superadmin','net_ro1_auto2_unchecked_queue')"
MUTABLE_F="p.proname IN ('net_ro_overture1_stage','net_ro1_auto2_publish_verified')"
TRIGGER_SQL="SELECT coalesce(jsonb_agg(pg_get_triggerdef(t.oid,true) ORDER BY t.tgname),'[]'::jsonb) FROM pg_trigger t WHERE t.tgrelid=to_regclass('private.network_ro14c_publication_links') AND t.tgname='net_eu_engine1_ro_publication_fence' AND NOT t.tgisinternal AND t.tgenabled IN ('O','A')"
CATALOG_SQL=f"""WITH c AS (SELECT ({relation(NEW_R)}) nr, ({routine(NEW_F)}) nf, ({relation(OLD_R)}) br, ({routine(OLD_F)}) bf, ({routine(MUTABLE_F)}) mf, ({TRIGGER_SQL}) tr)
SELECT jsonb_build_object('new_relations',jsonb_array_length(nr),'new_functions',jsonb_array_length(nf),'new_signature',encode(sha256(convert_to(jsonb_build_array(nr,nf,tr)::text,'UTF8')),'hex'),'base_relations',jsonb_array_length(br),'base_functions',jsonb_array_length(bf),'base_signature',encode(sha256(convert_to(jsonb_build_array(br,bf)::text,'UTF8')),'hex'),'mutable_signature',encode(sha256(convert_to(mf::text,'UTF8')),'hex'),'trigger_count',jsonb_array_length(tr)) FROM c"""

# Compare the actual existing RO/DE rows, not just totals. Never export row data.
DATA_RELATIONS=(
    ("companies","public.network_companies","id","country_code IN ('RO','DE')"),
    ("seeds","private.network_web_research_seeds","id","country_code IN ('RO','DE')"),
    ("links","private.network_ro14c_publication_links","research_id","true"),
    ("evidence","private.net_ro1_domain_verification_evidence","seed_id","true"),
    ("leads","private.net_ro_overture_leads","dataset_release,canonical_domain","true"),
)

def data_sql():
    parts=[]
    for key,table,order,where in DATA_RELATIONS:
        parts.append(f"'{key}',(SELECT jsonb_build_object('count',count(*),'digest',encode(sha256(convert_to(coalesce(jsonb_agg(to_jsonb(t) ORDER BY {order})::text,'[]'),'UTF8')),'hex')) FROM {table} t WHERE {where})")
    return "SELECT jsonb_build_object("+",".join(parts)+")"

def validate_catalog(c,target,present):
    require(target in ("production","staging"),"Unknown EU target")
    expected=STAGE_CATALOG if target=="staging" else PROD_AFTER if present else PROD_BEFORE
    if c!=expected or (target=="staging" and not present):
        # Log only the fixed aggregate fingerprint fields and bounded values,
        # never raw catalog definitions, unexpected keys, or database rows.
        phase="installed" if present else "missing"
        differences=[]
        if isinstance(c,dict):
            for key,value in expected.items():
                if key not in c:
                    observed="missing"
                elif c[key]==value:
                    continue
                elif type(value) is int and type(c[key]) is int and 0<=c[key]<=1000000:
                    observed=str(c[key])
                elif isinstance(value,str) and isinstance(c[key],str) and re.fullmatch(r"[a-f0-9]{64}",c[key]):
                    observed=c[key]
                else:
                    observed="invalid"
                differences.append(f"{key}:expected={value},observed={observed}")
            if c.keys()-expected.keys():
                differences.append("unexpected_fields")
        else:
            differences.append("invalid_catalog")
        require(False,"EU catalog fingerprint differs from accepted state "
                f"({target}/{phase}): "+("; ".join(differences) or "phase_mismatch"))
    return c

def installed_sql(target,*,readonly=True):
    sql=eu.verify_sql()
    if target=="production":
        # Precisely retain the existing historical RO ledger/evidence rows.
        # Every original empty-new-table, policy, ACL/RLS and fence check remains.
        original=eu.quoted([x for x in eu.TABLES if x not in eu.POLICIES]+[x for x in eu.NATIVE if x!="net_ro_auto1_policy"])
        retained={"network_ro14c_publication_links","net_ro1_domain_verification_evidence"}
        expected=eu.quoted([x for x in eu.TABLES if x not in eu.POLICIES]+[x for x in eu.NATIVE if x!="net_ro_auto1_policy" and x not in retained])
        anchor="FOREACH obj IN ARRAY ARRAY["+original+"] LOOP"
        require(sql.count(anchor)==1,"EU historical row-preservation anchor changed")
        sql=sql.replace(anchor,"FOREACH obj IN ARRAY ARRAY["+expected+"] LOOP")
        sql+="""
DO $prod_de$
BEGIN
 IF EXISTS(SELECT 1 FROM private.net_de_overture_leads)
 OR EXISTS(SELECT 1 FROM private.net_de_review_jobs)
 OR EXISTS(SELECT 1 FROM private.net_de_review_attempts)
 THEN RAISE EXCEPTION 'New production DE queues must remain empty'; END IF;
END
$prod_de$;
"""
    # The integrated DE claim takes a route lock that increments lock_version
    # even with the cycle disabled. Never invoke that write-capable probe in
    # READBACK. Its original assertion is retained inside the rollback rehearsal.
    de_sql=de.verify_de_sql()
    if readonly:
        anchor="\n     OR private.net_de_cycle_claim(6)->>'status'<>'disabled'"
        require(de_sql.count(anchor)==1,"EU DE disabled probe anchor changed")
        de_sql=de_sql.replace(anchor,"")
    return de.catalog_guard_sql()+"\n"+sql+"\n"+de_sql

def state(env,history,cmd,read_json):
    authorize(cmd)
    target=cmd["target"]
    present=phase(history,target)=="installed"
    require(de.catalog_state(env)=="restored","EU shared catalog differs")
    c=validate_catalog(read_json(env,CATALOG_SQL+";"),target,present)
    require(read_json(env,"SELECT to_jsonb(current_database()='postgres' AND session_user='postgres' AND current_user='postgres' AND NOT pg_is_in_recovery() AND to_regclass('cron.job') IS NOT NULL);") is True,
            "EU target database identity differs")
    require(read_json(env,eu.CRON_SQL)==0,"EU schedule already exists")
    if present:
        require(read_json(env,installed_sql(target)+"\nSELECT 'true'::jsonb;") is True,
                "EU installed disabled-state acceptance failed")
    return dict(installed=present,catalog=c,data=read_json(env,data_sql()+";"))

def rehearse(env,history,files,pending,before,cmd,query,read_json,ledger):
    expected_pending(cmd,history,pending)
    print("EU rehearsal checkpoint: before_rehearsal",flush=True)
    require(set(files)==set(FILES) and ledger(env)==history
            and state(env,history,cmd,read_json)==before,"EU production changed before rehearsal")
    sql="BEGIN;\nSET LOCAL search_path=public,pg_catalog;\nSET LOCAL lock_timeout='3s'; SET LOCAL statement_timeout='90s';\n"
    sql+="\n".join(verified_rehearsal_body(n,files[n]) for n in FILES)
    # Keep the complete operational check, but restore the route-lock counter
    # before comparing the post-migration state. No probe runs during readback.
    sql+="\nSAVEPOINT eu_disabled_probe;\n"+installed_sql("production",readonly=False)
    sql+="\nROLLBACK TO SAVEPOINT eu_disabled_probe;\nRELEASE SAVEPOINT eu_disabled_probe;\n"
    sql+=installed_sql("production")+"\n"+CATALOG_SQL+";\n"+data_sql()+";\nROLLBACK;\n"
    out=query(env,sql,label="EU fourteen-file production rollback rehearsal")
    rows=[json.loads(line) for line in out.splitlines() if line.strip()]
    require(len(rows)==2,"EU rehearsal evidence incomplete")
    # query returned only after the enclosing ROLLBACK. The first
    # fingerprint describes the temporary installed schema, not a live APPLY.
    print("EU rehearsal checkpoint: temporary_catalog",flush=True)
    c=validate_catalog(rows[0],"production",True)
    print("EU rehearsal checkpoint: post_rollback",flush=True)
    require(rows[1]==before["data"] and ledger(env)==history
            and state(env,history,cmd,read_json)==before,"EU existing rows or rollback state changed")
    return dict(installed=True,catalog=c,data=rows[1])

def preserve(expected,after):
    require(expected is not None and after==expected and after.get("installed") is True,
            "EU installed state differs from rollback rehearsal")

def staging_evidence(env,cmd,read_json,ledger):
    authorize(cmd)
    require(cmd["target"]=="staging","EU installed readback is staging only")
    history=ledger(env)
    result=state(env,history,cmd,read_json)
    require(result["installed"] and ledger(env)==history,"EU staging installed state changed")
    return dict(history=history,state=result)

def check_stage_receipt(p,tooling,run_id):
    require(p.get("schema")==1 and p.get("run_id")==run_id and p.get("tooling")==tooling
        and p.get("mode")=="readback" and p.get("target")=="staging" and p.get("batch")==BATCH
        and p.get("sha")==SOURCE_SHA and p.get("result")=="installed_verified"
        and p.get("authorization")==READBACK_AUTH and p.get("apply_authorized") is False
        and p.get("pending")==[] and p.get("versions")==list(VERSIONS)
        and p.get("historical_staging_run")==HISTORICAL_STAGING_RUN
        and p.get("catalog_signature")==STAGE_CATALOG["new_signature"]
        and type(p.get("history_count")) is int and p["history_count"]>=480
        and isinstance(p.get("installed_state_digest"),str) and re.fullmatch(r"[a-f0-9]{64}",p["installed_state_digest"]),
        "EU current-main installed staging evidence differs")
