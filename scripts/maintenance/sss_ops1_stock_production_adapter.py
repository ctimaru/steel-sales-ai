"""C.6.2.C: exact one-migration Stock production batch on existing OPS1."""
import json
import re
import hashlib
from pathlib import Path
import sss_ops1_stock_adapter as stock

REPO=stock.REPO
BATCH="stock-1656-production"
DISPATCH_WORKFLOW=".github/workflows/sss-ops1-stock-production.yml"
DISPATCH_AUTH="stock-production-owner-dispatch-v1"
SOURCE_SHA=stock.SOURCE_SHA
FILE=stock.FILES[-1]
BLOB=stock.SOURCES[-1][2]
VERSIONS=(FILE[:14],)
REGISTRY={BATCH:{**stock.REGISTRY[stock.BATCH],"targets":["production"]}}
HOSTED_RUN=48986640415
HOSTED_JOB=150671619506
HOSTED_TOOLING="70dbde4cdedc0c85ea33410d81dc7e4a508c6ce1"
HOSTED_WORKFLOW=".github/workflows/sss-stock-hosted-acceptance.yml"
# Exact redacted two-line log excerpt retrieved from the completed historical
# hosted job, retained in reviewed tooling rather than downloading a
# historical redirected log from the production credential-bearing process.
HOSTED_RECEIPT_PATH=Path(__file__).resolve().parents[2]/"docs/operations/stock-c62b-hosted-receipt.log"
HOSTED_PINS={
    HOSTED_WORKFLOW:"2c9e7861e37ab545acba255c0e34c418ae4442ad",
    "scripts/maintenance/sss_stock_hosted_acceptance.py":"25b132c3eaabfe6a35c6d7f5ba2cdcdefcbb3529",
    "apps/web/tests/stock-c62b-hosted-browser.mjs":"3377d688392cd2cf7702eeb2ee1b7de38357ef69",
}
# Same helper definition modulo formatting; exact observed production hash.
DEPS={**stock.DEPS,"private.m7_user_can_manage_network_company(uuid,uuid)":"f19d6724309cfc5cdb9f804725e570ba"}
NEW_NAMES={"private.company_ux2d3_import_drafts_impl","public.company_ux2d3_import_drafts"}
require=stock.require

def authorize(cmd):
    require(cmd.get("batch")==BATCH and cmd.get("target")=="production"
            and cmd.get("sha")==SOURCE_SHA and cmd.get("_authorization")==DISPATCH_AUTH
            and cmd.get("mode") in ("plan","apply") and cmd.get("staging_run")==HOSTED_RUN,
            "Stock production requires exact protected owner dispatch and hosted acceptance")

def owner(x):
    return isinstance(x,dict) and x.get("login")=="ctimaru" and x.get("id")==22219219

def hosted_run(api):
    r=api(f"repos/{REPO}/actions/runs/{HOSTED_RUN}")
    require(r.get("id")==HOSTED_RUN and r.get("workflow_id")==449902470
            and r.get("event")=="workflow_dispatch" and r.get("run_attempt")==1
            and r.get("head_branch")=="main" and r.get("head_sha")==HOSTED_TOOLING
            and r.get("path","").split("@",1)[0]==HOSTED_WORKFLOW
            and r.get("status")=="completed" and r.get("conclusion")=="success"
            and owner(r.get("actor")) and owner(r.get("triggering_actor"))
            and (r.get("repository") or {}).get("full_name")==REPO
            and (r.get("head_repository") or {}).get("full_name")==REPO,
            "Exact Stock hosted acceptance not verified")
    jobs=api(f"repos/{REPO}/actions/runs/{HOSTED_RUN}/jobs?per_page=100")
    require(jobs.get("total_count",101)<=100,"Ambiguous Stock hosted jobs")
    matching=[j for j in jobs["jobs"] if j.get("id")==HOSTED_JOB and j.get("name")=="hosted"]
    require(len(matching)==1 and matching[0].get("status")=="completed"
            and matching[0].get("conclusion")=="success"
            and any(s.get("name")=="Exact protected preview, genuine synthetic Auth, Stock import and retirement"
                    and s.get("status")=="completed" and s.get("conclusion")=="success"
                    for s in matching[0].get("steps",[])),
            "Stock hosted acceptance job not verified")

def hosted_receipt(log):
    # Historical product qualification, not an APPLY authorization.
    # The current production PLAN is separately bound to current tooling,
    # manifest and the runner's 24-hour receipt limit.
    require(isinstance(log,str) and len(log)<=4_000_000,"Stock hosted log unavailable")
    lines=[line.split("STOCK_HOSTED_ACCEPTANCE ",1)[1] for line in log.splitlines()
           if "STOCK_HOSTED_ACCEPTANCE {" in line]
    require(len(lines)==1,"Exact Stock hosted receipt missing or ambiguous")
    r=json.loads(lines[0])
    fixed=dict(apply_run=48773948604,archived=6,catalog_status_aborted=0,cleanup_verified=True,
               contract="stock-c62b-hosted-v1",csv=4,denials=6,
               deployment="dpl_3hnfhCtHwssLfmehUj9bbpV9jZXv",direct_profile_logins=4,
               notification_status_aborted=0,replays=4,run_id=HOSTED_RUN,source=SOURCE_SHA,
               status="pass",target="staging",tooling=HOSTED_TOOLING,viewports=[1440,768,390,320],xlsx=2,
               hashes=["f83b84e31c4da1d8e6c81af4737e1cb1c3d14e94a92ca47c5910120030b4ec1b",
                       "fca87fd4eada502c101a43b98064b4dbaa963afb2d6b5d4523d56496eeaf9f27",
                       "8d7e2915150dd6da1e5f3b2c919813d09de7087e026f075f23fb269b2b9fe16c",
                       "525e341dc6b530ad5f2e6e1ae6361988d6ceb937ddb23ffdf2869d288cc777a1",
                       "91ce692865fd415edad8b3ea06a8fd1b76eb0224feec52b87ca35f0f6f641d59",
                       "c0e7984709a64a5c6b6afe6e2774e2b1eb3575ebca15083fe09ec0d874af3b6e"])
    require(r==fixed,"Stock hosted receipt incomplete or changed")
    return r

def archived_hosted_receipt():
    # Historical evidence is not current authorization. hosted_run() must
    # still verify the exact GitHub run/job/step, and candidate() pins the
    # original source and hosted tooling. Every receipt field, including
    # all six screenshot hashes, is compared to the frozen original.
    p=HOSTED_RECEIPT_PATH
    require(p.is_file() and not p.is_symlink() and 0<p.stat().st_size<=4096,
            "Archived Stock hosted receipt missing or invalid")
    try:
        log=p.read_text(encoding="utf-8")
        lines=log.splitlines()
        require(len(lines)==2
                and lines[0]=="2026-12-12T14:41:10.0592457Z IDENTITY_B6C3_RETIRE_PASS zero active fixture access; audit rows retained"
                and lines[1].startswith("2026-12-12T14:41:10.0600750Z STOCK_HOSTED_ACCEPTANCE {"),
                "Archived Stock hosted receipt provenance changed")
        return hosted_receipt(log)
    except (OSError,ValueError,TypeError):
        raise RuntimeError("Archived Stock hosted receipt unreadable") from None

def candidate(cmd,main_sha,api,pinned_file,verify_runs):
    authorize(cmd)
    stock.accepted_source(api)
    for ancestor in (stock.SOURCE_BASE,HOSTED_TOOLING):
        cmp=api(f"repos/{REPO}/compare/{ancestor}...{main_sha}")
        require(cmp.get("status") in ("identical","ahead") and cmp.get("behind_by")==0,
                "Stock accepted tooling or source base not on main")
    latest=api(f"repos/{REPO}/actions/runs?head_sha={SOURCE_SHA}&per_page=100")
    require(latest.get("total_count",101)<=100,"Ambiguous Stock CI history")
    verify_runs(latest["workflow_runs"],stock.REGISTRY[stock.BATCH])
    for rid,gate in zip(stock.RUNS,stock.GATES):
        r=api(f"repos/{REPO}/actions/runs/{rid}")
        require(r.get("id")==rid and r.get("run_attempt")==1,"Stock exact source CI changed")
        verify_runs([r],{**stock.REGISTRY[stock.BATCH],"gates":[gate]})
        pinned_file(gate[2],SOURCE_SHA,gate[3])
    for path,blob in stock.TESTS:pinned_file(path,SOURCE_SHA,blob)
    for path,blob in HOSTED_PINS.items():pinned_file(path,HOSTED_TOOLING,blob)
    hosted_run(api)
    for canonical,source,blob in stock.SOURCES[:-1]:
        path="supabase/migrations/"+source
        require(pinned_file(path,SOURCE_SHA,blob)==pinned_file(path,main_sha,blob),
                "Stock prerequisite source drift")
    return {FILE:pinned_file("supabase/migrations/"+FILE,SOURCE_SHA,BLOB)}

def installed(history):
    for canonical,source,_ in stock.SOURCES:
        v,name=canonical[:14],canonical[15:-4]
        require(v not in history or history[v]==name,"Stock production version collision")
        require(all(n!=name or k==v for k,n in history.items()),"Stock production name collision")
        require(source==canonical or source[:14] not in history,"Stock historical alias present")
    require(all(v in history for v in stock.VERSIONS[:2]),"Stock production prerequisites missing")
    return VERSIONS[0] in history

def expected_pending(cmd,history,pending):
    authorize(cmd)
    require(not installed(history) and list(pending)==[FILE],
            "Stock production requires exactly the one missing import version")

def catalog_sql():
    base=stock.catalog_sql(True).strip().rstrip(";")
    names=stock.literals(stock.FUNCTIONS)
    tables=stock.literals(stock.RELATIONS)
    return f"""SELECT jsonb_build_object(
      'catalog',({base}),
      'acl',(SELECT coalesce(jsonb_object_agg(n.nspname||'.'||p.proname,
          (SELECT coalesce(jsonb_agg(jsonb_build_array(
             CASE WHEN a.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END,
             pg_get_userbyid(a.grantor),a.privilege_type,a.is_grantable)
             ORDER BY CASE WHEN a.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END,
             pg_get_userbyid(a.grantor),a.privilege_type,a.is_grantable),'[]'::jsonb)
           FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a)),'{{}}'::jsonb)
         FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
         WHERE n.nspname||'.'||p.proname IN ({names})),
      'defaults',(SELECT coalesce(jsonb_agg(jsonb_build_array(coalesce(n.nspname,'global'),d.defaclacl::text)
        ORDER BY n.nspname,d.defaclrole),'[]'::jsonb) FROM pg_default_acl d LEFT JOIN pg_namespace n ON n.oid=d.defaclnamespace
        WHERE d.defaclrole='postgres'::regrole AND d.defaclobjtype='f'
        AND (n.nspname IN ('public','private') OR d.defaclnamespace=0)),
      'shape',jsonb_build_object(
        'columns',(SELECT md5(coalesce(jsonb_agg(jsonb_build_array(n.nspname,c.relname,a.attnum,a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull)
          ORDER BY n.nspname,c.relname,a.attnum)::text,'[]')) FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid
          JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname||'.'||c.relname IN ({tables}) AND a.attnum>0 AND NOT a.attisdropped),
        'constraints',(SELECT md5(coalesce(jsonb_agg(jsonb_build_array(c.relname,k.conname,pg_get_constraintdef(k.oid)) ORDER BY c.relname,k.conname)::text,'[]'))
          FROM pg_constraint k JOIN pg_class c ON c.oid=k.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname||'.'||c.relname IN ({tables})),
        'indexes',(SELECT md5(coalesce(jsonb_agg(pg_get_indexdef(i.indexrelid) ORDER BY pg_get_indexdef(i.indexrelid))::text,'[]'))
          FROM pg_index i JOIN pg_class c ON c.oid=i.indrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname||'.'||c.relname IN ({tables})),
        'triggers',(SELECT md5(coalesce(jsonb_agg(jsonb_build_array(pg_get_triggerdef(t.oid),t.tgenabled) ORDER BY c.relname,t.tgname)::text,'[]'))
          FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname||'.'||c.relname IN ({tables}) AND NOT t.tgisinternal),
        'policies',(SELECT md5(coalesce(jsonb_agg(to_jsonb(p) ORDER BY p.tablename,p.policyname)::text,'[]')) FROM pg_policies p
          WHERE p.schemaname||'.'||p.tablename IN ({tables})),
        'table_acl',(SELECT md5(coalesce(jsonb_agg(jsonb_build_array(c.relname,c.relacl::text,c.relforcerowsecurity) ORDER BY c.relname)::text,'[]'))
          FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname||'.'||c.relname IN ({tables}))
      ));"""

def acl_for(name):
    roles=["postgres"]
    if stock.FUNCTIONS[name][3]:roles.append("authenticated")
    if name!="private.company_ux2d3_import_drafts_impl":roles.append("service_role")
    return [[r,"postgres","EXECUTE",False] for r in sorted(roles)]

def validate(data,present):
    require(isinstance(data,dict) and set(data)=={"catalog","acl","defaults","shape"},
            "Stock production catalog unavailable")
    c=data["catalog"]
    require(c.get("target_ok") is True and c.get("base_ok") is True and c.get("dependencies")==DEPS,
            "Stock production target or dependency drift")
    names=set(stock.FUNCTIONS) if present else set(stock.FUNCTIONS)-NEW_NAMES
    rows=c.get("routines",[])
    require(len(rows)==len(names) and {r.get("name") for r in rows}==names,
            "Stock production routine inventory mismatch")
    for r in rows:
        sig,h,definer,auth=stock.FUNCTIONS[r["name"]]
        require((r.get("signature"),r.get("hash"),r.get("definer"),r.get("authenticated"))==(sig,h,definer,auth)
                and r.get("owner")=="postgres" and r.get("settings")==['search_path=""'] and r.get("anon") is False,
                "Stock production routine body or grants drift")
    require(data["acl"]=={n:acl_for(n) for n in names},"Stock production exact function ACL drift")
    tables=c.get("tables",[])
    require(len(tables)==2 and {t.get("name") for t in tables}==set(stock.RELATIONS)
            and all(t.get("kind")=="r" and t.get("rls") is True and t.get("owner")=="postgres"
                    and t.get("anon") is False and t.get("authenticated") is False for t in tables),
            "Stock production table ACL or RLS drift")
    require(c.get("guard")==1 and c.get("rows")==[0,0],"Stock production guard or initial empty state changed")
    require(set(data["shape"])=={"columns","constraints","indexes","triggers","policies","table_acl"}
            and all(isinstance(h,str) and re.fullmatch(r"[a-f0-9]{32}",h) for h in data["shape"].values()),
            "Stock production structural fingerprint missing")
    require(isinstance(data["defaults"],list),"Stock production default grants unavailable")
    return data

def state(env,history,cmd,read_json):
    authorize(cmd)
    present=installed(history)
    return {"installed":present,"catalog":validate(read_json(env,catalog_sql()),present)}

def rehearse(env,history,files,pending,before,cmd,query,read_json,ledger):
    expected_pending(cmd,history,pending)
    require(list(files)==[FILE] and ledger(env)==history and state(env,history,cmd,read_json)==before,
            "Stock production changed before rehearsal")
    raw=files[FILE]
    require(hashlib.sha1(f"blob {len(raw)}\0".encode()+raw).hexdigest()==BLOB,"Stock import source drift")
    sql="BEGIN;\nSET LOCAL search_path=public,pg_catalog;\n"+raw.decode("utf-8")+"\n"+catalog_sql()+"\nROLLBACK;\n"
    expected={"installed":True,"catalog":validate(json.loads(query(env,sql,label="Stock production rollback rehearsal")),True)}
    prior=before["catalog"];after=expected["catalog"]
    require(all(prior[k]==after[k] for k in ("defaults","shape"))
            and all(prior["catalog"][k]==after["catalog"][k] for k in ("target_ok","base_ok","dependencies","tables","guard","rows"))
            and prior["catalog"]["routines"]==[r for r in after["catalog"]["routines"] if r["name"] not in NEW_NAMES]
            and prior["acl"]=={k:v for k,v in after["acl"].items() if k not in NEW_NAMES},
            "Stock rehearsal changed existing writer or data")
    require(ledger(env)==history and state(env,history,cmd,read_json)==before,"Stock rollback did not restore baseline")
    return expected

def preserve(expected,after):
    require(expected is not None and after.get("installed") is True and after==expected,
            "Stock production APPLY differs from exact rollback rehearsal")
