"""AUTOFEED5 exact-batch adapter. No generic SQL, owner spoofing or crawler activation.

Recovery is staging-only. Phase1 uses the existing OPS1 receipt-bound PLAN/APPLY
and requires the same reviewed migration on staging before production.
"""
from __future__ import annotations

import copy
import hashlib
import json
import re

REPO = "ctimaru/steel-sales-ai"
RECOVERY = "autofeed5-recovery-1724"
PHASE1 = "autofeed5-phase1-1719"
PHASE2 = "autofeed5-phase2-1774"
PHASE2_VERSION = "20261211133612"
PHASE2_NAME = "net_it_autofeed5_phase2"
PHASE2_FILE = PHASE2_VERSION+"_"+PHASE2_NAME+".sql"
PHASE2_BLOB = "68cd64988f557ddfd97706a5f0e19e0061684b84"
PHASE2_DIGEST = "f625596b51baec739cdcf85b0abf7aa646a4cb5e7e54390c050e73566130298e"
PHASE2_INSTALLED_HASH = "edbd691e7fc894a78bfdd06561d9adaf"
PHASE1_AUDIT = "https://github.com/ctimaru/steel-sales-ai/blob/1d814e0adc9723b5bcf49e6f992da7824068ca31/services/worker/audits/net_it_mass13_phase1_20261205_gers.csv"
RECOVERY_VERSION = "20261205160618"
RECOVERY_NAME = "net_it_autofeed5_staging_baseline"
RECOVERY_FILE = RECOVERY_VERSION+"_"+RECOVERY_NAME+".sql"
RECOVERY_PATH = "supabase/staging-only/migrations/"+RECOVERY_FILE
RECOVERY_SOURCE = "scripts/maintenance/net_it_autofeed5_staging_baseline.sql"
RECOVERY_BLOB = "833ca44be9766d31520e6250e726858364b90d17"
RECOVERY_DIGEST = "927ab2b375a185051631157d7061145a4a0f1fb75714bb9dc23bf5242a1442ac"
RECOVERY_MERGE = "ade1002671005b5be2739bc8ff124474609fdd90"
PHASE1_VERSION = "20261205114850"
PHASE1_NAME = "net_it_autofeed5_phase1"
PHASE1_FILE = PHASE1_VERSION+"_"+PHASE1_NAME+".sql"
PHASE1_BLOB = "f2b334b94c26e307a757ba4fac66e9a646232e4a"
PHASE1_DIGEST = "9ea57de62af2c96f358dda812b91e3302774c971c0741643d4875dabaa66ac93"
LEGACY_HASH = "c07034db4585993653aaa59cda5e3407"
INSTALLED_HASH = "ae629ffdaa6f2dd763b7fcef4b7b4bf7"
STAGE = "private.net_it_seed1_stage_impl(uuid,jsonb)"
POLICY = "private.net_it_seed1_policy_active()"
PUBLIC = "public.net_it_autofeed_stage(uuid,jsonb)"
CLAIM = "private.net_it_seed1_claim_batch_impl(integer)"
SOURCE = "https://docs.overturemaps.org/guides/places/#sss-autofeed-v1"
AUDIT = "https://github.com/ctimaru/steel-sales-ai/blob/43858b12afc681cffc4005357d989b633ec74015/services/worker/audits/net_it_mass12_national_20261130_gers.csv"
RELEASE = "2026-11-18.0"
REVIEW_BOT = "chatgpt-codex-connector[bot]"
REVIEW_BOT_ID = 199175422
P0 = [358887567,"P0 Required Gate",".github/workflows/p0-required-gate.yml","7ed61385dce2e63be3ce8ba47a4687d837191cc3"]
REGISTRY = {
    RECOVERY: dict(pr=1724, branch="net-it-autofeed5-staging-recovery-20261205",
        accepted_sha="ba3799ed655d01dbffca25d6df597dd81e8f92f0", targets=["staging"],
        review_comment=7439372629, merged_sha=RECOVERY_MERGE, gates=[
            P0,
            [442059890,"AUTOFEED5.C2 - Staging baseline offline acceptance",".github/workflows/net-it-autofeed5-staging-baseline.yml","5ebda06222baaa3d2a646a03f2a2a1ba92ae900c"],
            [438545245,"SSS Maintenance Runner - DE staging",".github/workflows/sss-maintenance-staging.yml","9a99c768c8b4330ee6417a7b7a13783c3464a113"]]),
    PHASE1: dict(pr=1719, branch="net-it-autofeed5b-phase1-20261205",
        accepted_sha="71605b7b9bb1022820fbc28745a269fda33405a1",
        targets=["staging","production"], review_comment=7437909412, gates=[
            P0,
            [441947528,"NET-IT-AUTOFEED5 phase1 acceptance",".github/workflows/net-it-autofeed5-phase1.yml","24bde974d3adb69bc69e56c769dab00a46b5bd9c"],
            [440646026,"NET-EU-ENGINE1.B — Offline discovery acceptance",".github/workflows/net-eu-engine1-b-acceptance.yml","73b68a6cd0243760e72baa12a976c9fc40f6466c"],
            [431857632,"COMPANY-UX2 Chrome Responsive Acceptance",".github/workflows/company-ux2-responsive.yml","54a81ae0f298155fe676efc4775860783f69c6e7"]]),
    PHASE2: dict(pr=1774, branch="fix/crawler-recovery1-mass13-phase2-20261211",
        accepted_sha="61590bee83f6de615194c3f21917be3a45555eb6", targets=["staging","production"], gates=[
            P0,
            [441947528,"NET-IT-AUTOFEED5 phase1 acceptance",".github/workflows/net-it-autofeed5-phase1.yml","24bde974d3adb69bc69e56c769dab00a46b5bd9c"],
            [449852709,"NET-IT-AUTOFEED5 phase2 acceptance",".github/workflows/net-it-autofeed5-phase2.yml","f710f6f54aa2402d0e5b2c5e04907a3f8030a5df"],
            [440646026,"NET-EU-ENGINE1.B — Offline discovery acceptance",".github/workflows/net-eu-engine1-b-acceptance.yml","73b68a6cd0243760e72baa12a976c9fc40f6466c"],
            [431857632,"COMPANY-UX2 Chrome Responsive Acceptance",".github/workflows/company-ux2-responsive.yml","54a81ae0f298155fe676efc4775860783f69c6e7"]]),
}
# Exact common schema/constraint and ACL fingerprints verified on both databases.
TABLES = {
    "private.net_it_seed1_index_sources": ("ce4404b6b61e3d00ec5384984c2077fa","583800e5b86125ef3f71d924795f2056","{postgres=arwdDxtm/postgres}"),
    "private.net_it_seed1_domains": ("625983503bba5397b87b98dcc9cbb0b4","e0f9ed48c2432900e46c33ad34c989ea","{postgres=arwdDxtm/postgres}"),
    "private.net_it_overture_provenance": ("14ef8f20b9248460638c3b4d95430ba3","b2c66a00b5064fd1811a941c414f10e7","{postgres=arwdDxtm/postgres,service_role=r/postgres}"),
    "private.network_web_research_seeds": ("635c77e5208f200aab9c356ab2863ed6","56d18f0f24d669ef1a8cfe39faec1484","{postgres=arwdDxtm/postgres,service_role=arw/postgres}"),
}
ACL_PRIV = "{postgres=X/postgres}"
ACL_SERVICE = "{postgres=X/postgres,service_role=X/postgres}"
PRIVS = "SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER"


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def versions_for(batch):
    require(batch in REGISTRY,"Unknown AUTOFEED5 batch")
    return ({RECOVERY: RECOVERY_VERSION, PHASE1: PHASE1_VERSION, PHASE2: PHASE2_VERSION}[batch],)


def filename(batch):
    return {RECOVERY: RECOVERY_FILE, PHASE1: PHASE1_FILE, PHASE2: PHASE2_FILE}[batch]


def authorize(cmd):
    require(cmd["batch"] in REGISTRY and cmd["target"] in REGISTRY[cmd["batch"]]["targets"],
            "AUTOFEED5 target not authorized")


def validate_environment(api):
    path=f"repos/{REPO}/environments/sss-production-maintenance"
    e=api(path)
    p=e.get("deployment_branch_policy") or {}
    require(e.get("name")=="sss-production-maintenance" and p.get("custom_branch_policies") is True
            and p.get("protected_branches") is False,"Dedicated production environment not restricted")
    policy=api(path+"/deployment-branch-policies?per_page=100")
    rows=policy.get("branch_policies") or []
    require(policy.get("total_count")==1 and len(rows)==1 and rows[0].get("name")=="main"
            and rows[0].get("type")=="branch","Production environment branch rules drifted")


def verify_review(batch, api):
    b=REGISTRY[batch]
    if batch==PHASE2:
        # Only the unique genuine review of the fixed, registered exact head.
        # Historical phase1 and recovery receipt IDs remain pinned.
        rows=api(f"repos/{REPO}/issues/{b['pr']}/comments?per_page=100")
        require(isinstance(rows,list) and len(rows)<100,"AUTOFEED5 ambiguous review history")
        matches=[]
        for row in rows:
            if row.get("user",{}).get("login")!=REVIEW_BOT or row.get("user",{}).get("id")!=REVIEW_BOT_ID:
                continue
            for mark in re.findall(r"<!-- codex-review-state:v1 (.*?) -->",row.get("body","")):
                try:
                    review=json.loads(mark)["code_review"]
                except (ValueError,TypeError,KeyError):
                    raise RuntimeError("AUTOFEED5 review evidence invalid") from None
                if review.get("commit_sha")==b["accepted_sha"]:
                    matches.append(row)
        require(len(matches)==1 and type(matches[0].get("id")) is int and matches[0]["id"]>0,
                "AUTOFEED5 exact-head phase2 review missing or ambiguous")
        receipt_id=matches[0]["id"]
    else:
        receipt_id=b["review_comment"]
    c=api(f"repos/{REPO}/issues/comments/{receipt_id}")
    require(c.get("id")==receipt_id and
            c.get("issue_url")==f"https://api.github.com/repos/{REPO}/issues/{b['pr']}" and
            c.get("user",{}).get("login")==REVIEW_BOT and
            c.get("user",{}).get("id")==REVIEW_BOT_ID,"AUTOFEED5 trusted review missing")
    marks=re.findall(r"<!-- codex-review-state:v1 (.*?) -->",c.get("body",""))
    require(len(marks)==1,"AUTOFEED5 ambiguous review")
    try:
        r=json.loads(marks[0])["code_review"]
    except (ValueError,TypeError,KeyError):
        raise RuntimeError("AUTOFEED5 review evidence invalid") from None
    require(r.get("commit_sha")==b["accepted_sha"] and r.get("status")=="completed"
            and r.get("has_any_findings") is False and r.get("has_unresolved_findings") is False,
            "AUTOFEED5 exact-head review not clean")
    reviews=api(f"repos/{REPO}/pulls/{b['pr']}/reviews?per_page=100")
    require(isinstance(reviews,list) and len(reviews)<100,"AUTOFEED5 ambiguous reviews")
    latest={}
    for review in sorted(reviews,key=lambda r:(r.get("submitted_at") or "",r.get("id",0))):
        if review.get("state") in ("APPROVED","CHANGES_REQUESTED","DISMISSED"):
            latest[review.get("user",{}).get("login")]=review
    require(not any(r.get("state")=="CHANGES_REQUESTED" for r in latest.values()),
            "AUTOFEED5 changes requested")
    q="""query($number:Int!) {
      repository(owner:"ctimaru",name:"steel-sales-ai") {
        pullRequest(number:$number) {
          reviewThreads(first:100) { pageInfo { hasNextPage } nodes { isResolved } }
        }
      }
    }"""
    data=api("graphql","-f","query="+q,"-F","number="+str(b["pr"]))
    threads=data.get("data",{}).get("repository",{}).get("pullRequest",{}).get("reviewThreads",{})
    require(threads.get("pageInfo",{}).get("hasNextPage") is False
            and isinstance(threads.get("nodes"),list)
            and all(x.get("isResolved") is True for x in threads["nodes"]),
            "AUTOFEED5 unresolved or ambiguous review threads")


def candidate(cmd,main_sha,pr,api,pinned_file,verify_runs):
    authorize(cmd)
    batch=cmd["batch"];b=REGISTRY[batch]
    require(cmd["sha"]==b["accepted_sha"] and pr["number"]==b["pr"],
            "AUTOFEED5 candidate scope changed")
    if batch==RECOVERY:
        require(pr["state"]=="closed" and pr["merged"] is True
                and pr["merge_commit_sha"]==RECOVERY_MERGE,"AUTOFEED5 recovery not merged")
        compare=api(f"repos/{REPO}/compare/{RECOVERY_MERGE}...{main_sha}")
        require(compare.get("status") in ("identical","ahead"),"Recovery absent from protected main")
    else:
        require(pr["state"]=="open" and not pr["merged"],"AUTOFEED5 feed candidate changed")
    if cmd["target"]=="production":
        validate_environment(api)
    verify_review(batch,api)
    result=api(f"repos/{REPO}/actions/runs?head_sha={cmd['sha']}&per_page=100")
    require(result["total_count"]<=100,"AUTOFEED5 ambiguous CI history")
    verify_runs(result["workflow_runs"],b)
    for _,_,path,blob in b["gates"]:
        pinned_file(path,cmd["sha"],blob)
    if batch==RECOVERY:
        data=pinned_file(RECOVERY_SOURCE,cmd["sha"],RECOVERY_BLOB)
        require(data==pinned_file(RECOVERY_SOURCE,main_sha,RECOVERY_BLOB)
                ==pinned_file(RECOVERY_PATH,main_sha,RECOVERY_BLOB)
                and hashlib.sha256(data).hexdigest()==RECOVERY_DIGEST,"AUTOFEED5 recovery bytes drifted")
    elif batch==PHASE2:
        data=pinned_file("supabase/migrations/"+PHASE2_FILE,cmd["sha"],PHASE2_BLOB)
        require(hashlib.sha256(data).hexdigest()==PHASE2_DIGEST,"AUTOFEED5 phase2 bytes drifted")
    else:
        data=pinned_file("supabase/migrations/"+PHASE1_FILE,cmd["sha"],PHASE1_BLOB)
        require(hashlib.sha256(data).hexdigest()==PHASE1_DIGEST,"AUTOFEED5 phase1 bytes drifted")
    return {filename(batch):data}


def phase(history,cmd):
    authorize(cmd)
    for version,name in ((RECOVERY_VERSION,RECOVERY_NAME),(PHASE1_VERSION,PHASE1_NAME),(PHASE2_VERSION,PHASE2_NAME)):
        require(version not in history or history[version]==name,"AUTOFEED5 version/name collision")
    recovered=RECOVERY_VERSION in history
    installed=PHASE1_VERSION in history
    if cmd["target"]=="production":
        require(not recovered and cmd["batch"] in (PHASE1,PHASE2),"Staging recovery must never enter production")
    elif cmd["batch"]==RECOVERY:
        require(not installed,"Recovery cannot run after phase1")
    else:
        require(recovered,"Staging recovery receipt/history missing")
    if cmd["batch"]==PHASE2:
        require(installed,"MASS13 phase1 prerequisite missing")
    else:
        require(PHASE2_VERSION not in history,"Historical AUTOFEED5 batch superseded")
    return recovered,installed


def quoted(values):
    return ",".join("'"+v+"'" for v in values)


def catalog_sql(cmd,history):
    recovered,installed=phase(history,cmd)
    production=cmd["target"]=="production"
    present=recovered or production
    # Fixed SQL only. Never interpolate caller-supplied SQL/identifiers.
    relation_names=quoted(TABLES)
    if present:
        policy_sql="""jsonb_build_object(
          'safe',EXISTS(SELECT 1 FROM pg_class WHERE oid=to_regclass('private.net_it_seed1_policy')
             AND relrowsecurity AND pg_get_userbyid(relowner)='postgres'
             AND relacl::text='{postgres=arwdDxtm/postgres}'
             AND NOT has_table_privilege('anon',oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
             AND NOT has_table_privilege('authenticated',oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
             AND NOT has_table_privilege('service_role',oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')),
          'rows',(SELECT count(*) FROM private.net_it_seed1_policy),
          'active',private.net_it_seed1_policy_active(),
          'inert',EXISTS(SELECT 1 FROM private.net_it_seed1_policy WHERE singleton AND NOT enabled
             AND authorized_by IS NULL AND authorized_at IS NULL AND expires_at IS NULL
             AND owner_note IS NULL),
          'digest',(SELECT md5(row_to_json(p)::text) FROM private.net_it_seed1_policy p WHERE singleton),
          'crawl_cap',(SELECT daily_crawl_cap FROM private.net_it_seed1_policy WHERE singleton))"""
    else:
        policy_sql="NULL"
    if production:
        audit=PHASE1_AUDIT if cmd["batch"]==PHASE2 else AUDIT
        cursor="zpm.it" if cmd["batch"]==PHASE2 else "zvmeccanica.com"
        source_sql=f"""(SELECT jsonb_build_object(
          'ready',enabled AND added_by IS NOT NULL AND source_kind='other' AND max_links=300
            AND last_result #>> '{{autofeed_checkpoint,audit_url}}'='{audit}'
            AND last_result #>> '{{autofeed_checkpoint,release}}'='{RELEASE}'
            AND last_result #>> '{{autofeed_checkpoint,after_domain}}'='{cursor}',
          'digest',md5(jsonb_build_array(id,added_by,enabled,source_kind,max_links,min_interval_hours,
              last_result->'autofeed_checkpoint')::text))
          FROM private.net_it_seed1_index_sources WHERE source_url='{SOURCE}')"""
        queue_sql="""jsonb_build_array((SELECT count(*) FROM private.net_it_seed1_domains
          WHERE status IN ('staged','claimed')))"""
    else:
        source_sql="NULL"
        queue_sql="""jsonb_build_array((SELECT count(*) FROM private.net_it_seed1_index_sources),
          (SELECT count(*) FROM private.net_it_seed1_domains),
          (SELECT count(*) FROM private.net_it_overture_provenance))"""
    return f"""
SELECT jsonb_build_object(
 'target_ok',current_database()='postgres' AND session_user='postgres'
     AND current_user='postgres' AND NOT pg_is_in_recovery(),
 'schema_safe',has_schema_privilege('service_role','private','USAGE')
     AND NOT has_schema_privilege('anon','private','USAGE'),
 'relations',(SELECT jsonb_object_agg(name,CASE WHEN c.oid IS NULL THEN NULL ELSE jsonb_build_object(
    'cols',(SELECT md5(coalesce(string_agg(format('%s:%s:%s:%s',a.attname,format_type(a.atttypid,a.atttypmod),
        a.attnotnull,coalesce(pg_get_expr(d.adbin,d.adrelid),'')),'|' ORDER BY a.attnum),''))
      FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum
      WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped),
    'constraints',(SELECT md5(coalesce(string_agg(conname||':'||pg_get_constraintdef(oid),'|' ORDER BY conname),''))
      FROM pg_constraint WHERE conrelid=c.oid),
    'acl',c.relacl::text,'safe',c.relkind='r' AND c.relrowsecurity AND pg_get_userbyid(c.relowner)='postgres'
      AND NOT has_table_privilege('anon',c.oid,'{PRIVS}')
      AND NOT has_table_privilege('authenticated',c.oid,'{PRIVS}')) END)
      FROM unnest(ARRAY[{relation_names}]) name LEFT JOIN pg_class c ON c.oid=to_regclass(name)),
 'dependencies',(SELECT count(*) FROM (VALUES
   ('public.network_companies','website_domain','text'),
   ('public.network_company_discovery_candidates','canonical_domain','text'),
   ('public.network_netfast3_suppressed_domains','domain','text'),
   ('auth.users','id','uuid')) x(rel,col,typ) JOIN pg_attribute a
     ON a.attrelid=to_regclass(x.rel) AND a.attname=x.col AND NOT a.attisdropped
     AND format_type(a.atttypid,a.atttypmod)=x.typ),
 'policy_present',to_regclass('private.net_it_seed1_policy') IS NOT NULL,
 'policy',{policy_sql},
 'routine_count',(SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname IN ('private','public') AND (p.proname LIKE 'net_it_seed1_%' OR p.proname LIKE 'net_it_autofeed%')),
 'routines',(SELECT jsonb_object_agg(name,CASE WHEN p.oid IS NULL THEN NULL ELSE jsonb_build_object(
    'hash',md5(pg_get_functiondef(p.oid)), 'acl',p.proacl::text,'owner',pg_get_userbyid(p.proowner),
    'definer',p.prosecdef,'fixed_path',p.proconfig=ARRAY['search_path=""'],
    'anon',has_function_privilege('anon',p.oid,'EXECUTE'),
    'authenticated',has_function_privilege('authenticated',p.oid,'EXECUTE'),
    'service',has_function_privilege('service_role',p.oid,'EXECUTE')) END)
    FROM unnest(ARRAY[{quoted((POLICY,STAGE,PUBLIC))}]) name LEFT JOIN pg_proc p ON p.oid=to_regprocedure(name)),
 'claim_hash',(SELECT md5(pg_get_functiondef(p.oid)) FROM pg_proc p WHERE p.oid=to_regprocedure('{CLAIM}')),
 'source',{source_sql},'queue',{queue_sql}
);"""


def validate_catalog(cmd,history,c):
    recovered,installed=phase(history,cmd)
    production=cmd["target"]=="production"
    present=recovered or production
    require(c.get("target_ok") is True and c.get("schema_safe") is True and c.get("dependencies")==4,
            "AUTOFEED5 identity or prerequisite mismatch")
    require(set(c["relations"])==set(TABLES),"AUTOFEED5 incomplete table inventory")
    for name,(cols,cons,acl) in TABLES.items():
        require(c["relations"][name]==dict(cols=cols,constraints=cons,acl=acl,safe=True),
                "AUTOFEED5 prerequisite table drift")
    require(c.get("policy_present") is present and set(c["routines"])=={POLICY,STAGE,PUBLIC},
            "AUTOFEED5 catalog/history mismatch")
    if not present:
        require(c.get("policy") is None and c.get("routine_count")==0
                and all(v is None for v in c["routines"].values()),
                "AUTOFEED5 partial staging recovery")
    else:
        for name,h,definer,service in (
            (POLICY,"8e854eceb6a6b340a9d0d17b678e5884",True,False),
            (STAGE,PHASE2_INSTALLED_HASH if cmd["batch"]==PHASE2 and PHASE2_VERSION in history else (INSTALLED_HASH if installed else LEGACY_HASH),True,True),
            (PUBLIC,"8ea1e7f6a60c928efc5a24fe971950b6",False,True)):
            require(c["routines"][name]==dict(hash=h,acl=ACL_SERVICE if service else ACL_PRIV,
                owner="postgres",definer=definer,fixed_path=True,anon=False,authenticated=False,service=service),
                "AUTOFEED5 routine definition or ACL drift")
        p=c["policy"]
        require(p["safe"] is True and p["rows"]==1,"AUTOFEED5 unsafe policy")
        if production:
            require(p["active"] is True and p["crawl_cap"]==5000 and p["inert"] is False
                    and c["claim_hash"]=="6302ab87d273e2d5d16c21d18cff0753"
                    and isinstance(c.get("source"),dict) and c["source"]["ready"] is True
                    and c["queue"]==[0],"AUTOFEED5 production policy, source, claim or queue changed")
        else:
            require(p["inert"] is True and p["active"] is False and c["routine_count"]==3,
                    "AUTOFEED5 staging is not default closed")
    if not production:
        require(c["queue"]==[0,0,0] and c["source"] is None and c["claim_hash"] is None,
                "AUTOFEED5 staging contains operational data or claim routine")
    result=dict(recovered=present,installed=installed,catalog=c)
    if cmd["batch"]==PHASE2:
        result["phase2_installed"]=PHASE2_VERSION in history
    return result


def state(env,history,cmd,read_json):
    return validate_catalog(cmd,history,read_json(env,catalog_sql(cmd,history),label="AUTOFEED5 fixed read-only catalog"))


def expected_pending(cmd,history,pending):
    phase(history,cmd)
    expected=filename(cmd["batch"])
    # An already-verified staging install may refresh its receipt after main
    # changes or receipt expiry. No migration bytes are reapplied.
    if cmd["target"]=="staging" and expected[:14] in history:
        require(list(pending)==[],"AUTOFEED5 staging version already installed; do not replay")
    else:
        require(expected[:14] not in history and list(pending)==[expected],
                "AUTOFEED5 requires the exact entirely pending migration; no replay")


def preserve(before,after,cmd):
    if cmd["batch"]==PHASE2:
        require(before["installed"] is True and after["installed"] is True and after["phase2_installed"] is True,
                "AUTOFEED5 phase2 prerequisites or installed state changed")
        if before["phase2_installed"]:
            require(cmd["target"]=="staging" and before==after,"AUTOFEED5 installed phase2 state changed")
            return
        expected=copy.deepcopy(before)
        require(expected["catalog"]["routines"][STAGE]["hash"]==INSTALLED_HASH,
                "AUTOFEED5 phase2 baseline hash changed")
        expected["catalog"]["routines"][STAGE]["hash"]=PHASE2_INSTALLED_HASH
        expected["phase2_installed"]=True
        require(expected==after,"AUTOFEED5 phase2 unexpected catalog, policy, source or queue change")
        return
    require(after["recovered"] is True,"AUTOFEED5 recovery not verified")
    if cmd["target"]=="staging" and ((cmd["batch"]==RECOVERY and before["recovered"])
            or (cmd["batch"]==PHASE1 and before["installed"])):
        require(before==after,"AUTOFEED5 installed staging state changed")
        return
    a=copy.deepcopy(before["catalog"]);b=copy.deepcopy(after["catalog"])
    if cmd["batch"]==RECOVERY:
        require(before["recovered"] is False and after["installed"] is False,
                "AUTOFEED5 unexpected recovery phase")
        for key in ("policy_present","policy","routine_count","routines"):
            a.pop(key);b.pop(key)
    else:
        require(before["installed"] is False and after["installed"] is True,
                "AUTOFEED5 unexpected installed phase")
        require(a["routines"][STAGE]["hash"]==LEGACY_HASH and b["routines"][STAGE]["hash"]==INSTALLED_HASH,
                "AUTOFEED5 stage hash transition invalid")
        a["routines"][STAGE]["hash"]=INSTALLED_HASH
    require(a==b,"AUTOFEED5 unexpected policy, ACL, source, queue or dependency change")


def rehearsal_sql(data,batch):
    digest={RECOVERY:RECOVERY_DIGEST,PHASE1:PHASE1_DIGEST,PHASE2:PHASE2_DIGEST}[batch]
    require(hashlib.sha256(data).hexdigest()==digest,"AUTOFEED5 rehearsal bytes drifted")
    sql=data.decode("utf-8")
    if batch in (PHASE1,PHASE2):
        # Exact reviewed file has one outer BEGIN/COMMIT; remove only these for
        # a disposable/hosted STAGING rollback rehearsal, never for CLI APPLY.
        sql,n=re.subn(r"(?m)^BEGIN;\r?$","",sql,count=1)
        require(n==1,"AUTOFEED5 unexpected phase1 transaction")
        sql,n=re.subn(r"(?m)^COMMIT;\r?$","",sql,count=1)
        require(n==1,"AUTOFEED5 unexpected phase1 transaction")
    require(not re.search(r"(?mi)^\s*(BEGIN|COMMIT|ROLLBACK|ABORT|END TRANSACTION|START TRANSACTION)\s*;\s*$|^\s*\\[!a-z]",sql),
            "AUTOFEED5 migration escapes rehearsal transaction")
    return sql


def rehearse(env,history,files,pending,before,cmd,query,read_json,ledger):
    expected_pending(cmd,history,pending)
    require(ledger(env)==history and state(env,history,cmd,read_json)==before,
            "AUTOFEED5 state drift before APPLY")
    # Production is not used as a test database. Only staging performs the
    # rollback DDL rehearsal; production is receipt-bound and applies exact SQL.
    if cmd["target"]=="production" or not pending:
        return
    name=pending[0];future={**history,name[:14]:name[15:-4]}
    sql=rehearsal_sql(files[name],cmd["batch"])
    out=query(env,"BEGIN;\nSET LOCAL search_path=public,pg_catalog;\n"+sql+"\n"
              +catalog_sql(cmd,future)+"\nROLLBACK;\n",label="AUTOFEED5 staging rollback rehearsal")
    after=validate_catalog(cmd,future,json.loads(out.splitlines()[-1]))
    preserve(before,after,cmd)
    require(ledger(env)==history and state(env,history,cmd,read_json)==before,
            "AUTOFEED5 rollback did not restore baseline")
