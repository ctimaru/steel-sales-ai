"""Exact historical DISTINTA2 recovery, STAGING ONLY.

Reuses the original merged migration, not generated SQL or arbitrary paths.
Historical production version is a hard stop, never a history repair.
The protected runner still requires a genuine owner dispatch and PLAN receipt.
"""
import json
import hashlib
import re
import sss_ops1_super_ai1_adapter as pilot

REPO=pilot.REPO
BATCH="super-ai1-picker-recovery-1428"
VERSION="20261118091500"
HISTORICAL="20261118093720"
NAME="distinta2_supplier_picker"
FILE=VERSION+"_"+NAME+".sql"
PATH="supabase/migrations/"+FILE
BLOB="ae3d59f347bb1e0fc612a98cd468501dcdabd5e8"
SOURCE_SHA="b2acb7c85939267d66ebbf50b462a1c97e70cda0"
SOURCE_MERGE="b6cd1e97934bf52940e5dd0ac67e591a86f3cd06"
BRANCH="feat/distinta2-a-chi-lo-chiedi"
DISPATCH_WORKFLOW,DISPATCH_AUTH=pilot.DISPATCH_WORKFLOW,pilot.DISPATCH_AUTH
GATES=[
 [358887567,"P0 Required Gate",".github/workflows/p0-required-gate.yml","835f308a4d501c2820a80b55eb97e7b3867b1bf2"],
 [379501427,"DEMOTEST2.3 Chrome Real Multi-Account Acceptance",".github/workflows/demotest2-3-chrome-auth.yml","ab4f79036e652b9e0680aa28a1b18c28a20a5fe3"],
 [396102467,"FLOW1 Search to Supplier Response Acceptance",".github/workflows/product-flow1-e2e.yml","0e5670127d43cf9fffc2af83eaa7a336f5b8427a"],
 [388781003,"UI-SYSTEM2 Action Contrast Guard",".github/workflows/ui-system2-action-contrast.yml","c632c7afe433a9c5c1f27707d97a5a75ca19a0a5"],
]
RUNS=(44277703338,44277703389,44277703684,44277703324)
REGISTRY={BATCH:dict(pr=1428,branch=BRANCH,accepted_sha=SOURCE_SHA,targets=["staging"],gates=GATES)}
ROUTINES={
 "private.distinta2_line_family_keys(uuid)":("e6bb6aa3a8fd6dabbb9930517089184e",True,"s"),
 "private.distinta2_supplier_picker_impl(uuid)":("73f696892854e7c27ef5ddd24f3ba4b3",True,"s"),
 "public.distinta2_supplier_picker(uuid)":("2d23319b9351417db51617407da5e615",False,"s"),
 "private.distinta2_remove_supplier_impl(uuid,uuid)":("b27d996aebf095175b15bfca8ee55314",True,"v"),
 "public.distinta2_remove_supplier(uuid,uuid)":("44c9c2705893d1c663cdd25f269dbfeb",False,"v"),
}
TABLES=("public.buyer_rfq_campaigns","public.buyer_rfq_suppliers","public.buyer_rfq_dispatches",
 "public.buyer_rfq_dispatch_messages","public.buyer_rfq_quotes","public.buyer_rfq_events","public.buyer_distinta_lines",
 "public.network_saved_companies","public.network_companies","public.network_company_products","public.network_product_families",
 "public.network_company_role_assignments","public.network_company_roles","public.contacts","public.companies")
DEPENDENCIES={
 "private.rfqh2_best_network_contact(uuid)":"d1f644a79c396f4899cd9b81cd371a32",
 "private.rfqh2_linked_supplier_organization(uuid,uuid)":"1d7a44f67db387cd42a628adcd55874d",
 "private.pa1_3_network_access_allowed_for(uuid)":"55a1fb7056ee7f36826fdb9b2fb4ed03",
 "private.rfqh2_supplier_candidates_impl(uuid,text,integer)":"fe645f627065b4d3acef12a0f3ee76e5",
 "private.rfqh2_add_supplier_impl(uuid,text,text,text,uuid,uuid,uuid,uuid,uuid)":"168493878d6b9b160980c814b675dfe6",
}
TARGET_SQL="SELECT to_jsonb(current_database()='postgres' AND session_user='postgres' AND current_user='postgres' AND NOT pg_is_in_recovery());"
def require(ok,msg):
    if not ok: raise RuntimeError(msg)

def authorize(cmd):
    require(cmd.get("batch")==BATCH and cmd.get("target")=="staging"
            and cmd.get("sha")==SOURCE_SHA and cmd.get("_authorization")==DISPATCH_AUTH,
            "Picker recovery requires protected staging owner dispatch")

def verify_file(data):
    require(isinstance(data,bytes) and hashlib.sha1(b"blob "+str(len(data)).encode()+b"\0"+data).hexdigest()==BLOB,
            "Picker canonical migration bytes changed")
    text=data.decode("utf-8")
    require(not re.search(r"^\s*(BEGIN|COMMIT|ROLLBACK);",text,re.M|re.I),"Picker migration outer transaction changed")
    return data

def candidate(cmd,main_sha,api,pinned_file,verify_runs):
    authorize(cmd)
    p=api(f"repos/{REPO}/pulls/1428")
    require(p.get("number")==1428 and p.get("state")=="closed" and p.get("merged") is True
            and p.get("merge_commit_sha")==SOURCE_MERGE
            and p.get("head",{}).get("sha")==SOURCE_SHA and p["head"].get("ref")==BRANCH
            and p["head"].get("repo",{}).get("full_name")==REPO and p.get("base",{}).get("ref")=="main",
            "Original DISTINTA2 accepted PR changed")
    cmp=api(f"repos/{REPO}/compare/{SOURCE_MERGE}...{main_sha}")
    require(cmp.get("status") in ("identical","ahead") and cmp.get("behind_by")==0,
            "Original DISTINTA2 merge not on protected main")
    latest=api(f"repos/{REPO}/actions/runs?head_sha={SOURCE_SHA}&per_page=100")
    require(latest.get("total_count",101)<=100,"Ambiguous picker acceptance history")
    verify_runs(latest["workflow_runs"],REGISTRY[BATCH])
    for run_id,gate in zip(RUNS,GATES):
        r=api(f"repos/{REPO}/actions/runs/{run_id}")
        require(r.get("id")==run_id and r.get("run_attempt")==1 and r.get("workflow_id")==gate[0],
                "Original picker CI identity changed")
        verify_runs([r],{**REGISTRY[BATCH],"gates":[gate]})
        pinned_file(gate[2],SOURCE_SHA,gate[3])
    jobs=api(f"repos/{REPO}/actions/runs/{RUNS[0]}/jobs?per_page=100")
    require(any(j.get("name")=="supabase foundation" and j.get("conclusion")=="success"
                and any(s.get("name")=="Run Foundation + P1 acceptance suite" and s.get("conclusion")=="success" for s in j.get("steps",[]))
                for j in jobs.get("jobs",[])),"Original SQL acceptance unavailable")
    data=verify_file(pinned_file(PATH,SOURCE_SHA,BLOB))
    require(data==pinned_file(PATH,SOURCE_MERGE,BLOB)==pinned_file(PATH,main_sha,BLOB),
            "Canonical picker bytes differ from merged source")
    return {FILE:data}

def installed(history):
    require(isinstance(history,dict) and HISTORICAL not in history
            and all(name!=NAME or version==VERSION for version,name in history.items())
            and (VERSION not in history or history[VERSION]==NAME),
            "Picker history collision or historical production version")
    return VERSION in history

def values(keys):
    return ",".join("('"+k+"')" for k in keys)

def catalog_sql():
    return """WITH wanted(signature) AS (VALUES """+values(ROUTINES)+"""),
 deps(signature) AS (VALUES """+values(DEPENDENCIES)+"""),
 relations(name) AS (VALUES """+values(TABLES)+""")
 SELECT jsonb_build_object(
 'routines',(SELECT jsonb_object_agg(w.signature,CASE WHEN p.oid IS NULL THEN NULL ELSE jsonb_build_object(
   'body',md5(p.prosrc),'owner',pg_get_userbyid(p.proowner),'definer',p.prosecdef,'volatility',p.provolatile,
   'config',to_jsonb(p.proconfig),'acl',p.proacl::text,
   'auth',has_function_privilege('authenticated',p.oid,'execute'),'anon',has_function_privilege('anon',p.oid,'execute'),
   'service',has_function_privilege('service_role',p.oid,'execute'),
   'public',exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.grantee=0 and a.privilege_type='EXECUTE')) END)
  FROM wanted w LEFT JOIN pg_proc p ON p.oid=to_regprocedure(w.signature)),
 'deps',(SELECT jsonb_object_agg(d.signature,CASE WHEN p.oid IS NULL THEN NULL ELSE jsonb_build_object(
   'body',md5(p.prosrc),'owner',pg_get_userbyid(p.proowner),'acl',p.proacl::text,'definer',p.prosecdef) END)
  FROM deps d LEFT JOIN pg_proc p ON p.oid=to_regprocedure(d.signature)),
 'relations',(SELECT jsonb_object_agg(r.name,CASE WHEN c.oid IS NULL THEN NULL ELSE jsonb_build_object(
   'owner',pg_get_userbyid(c.relowner),'rls',c.relrowsecurity,'acl',c.relacl::text) END)
  FROM relations r LEFT JOIN pg_class c ON c.oid=to_regclass(r.name)),
 'counts',jsonb_build_object(
   'campaigns',(SELECT count(*) FROM public.buyer_rfq_campaigns),
   'suppliers',(SELECT count(*) FROM public.buyer_rfq_suppliers),
   'dispatches',(SELECT count(*) FROM public.buyer_rfq_dispatches),
   'messages',(SELECT count(*) FROM public.buyer_rfq_dispatch_messages),
   'events',(SELECT count(*) FROM public.buyer_rfq_events),
   'queued',(SELECT count(*) FROM public.buyer_rfq_dispatches WHERE status='queued'),
   'queued_messages',(SELECT count(*) FROM public.buyer_rfq_dispatch_messages WHERE status='queued'))
 );"""

def validate_catalog(c,present):
    require(isinstance(c,dict) and set(c)=={"routines","deps","relations","counts"},"Picker catalog shape changed")
    require(set(c["routines"])==set(ROUTINES) and set(c["deps"])==set(DEPENDENCIES)
            and set(c["relations"])==set(TABLES) and all(c["relations"].values()),"Picker dependencies missing")
    for k,h in DEPENDENCIES.items():
        d=c["deps"][k]
        require(d is not None and d["body"]==h and d["owner"]=="postgres" and d["definer"] is True,
                "Picker prerequisite source/owner drift")
    require(c["counts"]["queued"]==0 and c["counts"]["queued_messages"]==0,"Picker recovery requires empty dispatch queue")
    for signature,(body,definer,volatility) in ROUTINES.items():
        r=c["routines"][signature]
        if not present:
            require(r is None,"Picker routine exists without canonical history")
        else:
            public=signature.startswith("public.")
            acl="{postgres=X/postgres,authenticated=X/postgres"+(",service_role=X/postgres" if public else "")+"}"
            # ACL order is not authority: compare the exact grant set.
            require(r is not None and r["body"]==body and r["owner"]=="postgres"
                    and r["definer"] is definer and r["volatility"]==volatility
                    and r["config"]==['search_path=""'] and r["auth"] is True
                    and r["anon"] is False and r["public"] is False and r["service"] is public
                    and set((r["acl"] or "").strip("{}").split(","))==set(acl.strip("{}").split(",")),
                    "Picker installed source/ACL drift")

def snapshot(history,catalog):
    present=installed(history)
    validate_catalog(catalog,present)
    return {"installed":present,"catalog":catalog}

def state(env,history,cmd,read_json):
    authorize(cmd)
    require(read_json(env,TARGET_SQL) is True,"Picker staging target identity mismatch")
    return snapshot(history,read_json(env,catalog_sql()))

def expected_pending(cmd,history,pending):
    authorize(cmd)
    require(pending==([] if installed(history) else [FILE]),"Picker recovery pending scope changed")

def rehearse(env,history,files,pending,before,cmd,query,read_json,ledger):
    expected_pending(cmd,history,pending)
    require(set(files)=={FILE} and ledger(env)==history and state(env,history,cmd,read_json)==before,"Picker state drift")
    data=verify_file(files[FILE])
    if not pending:return before
    out=query(env,"BEGIN;\n"+data.decode("utf-8")+"\n"+catalog_sql()+"\nROLLBACK;\n",label="Picker rollback rehearsal")
    rows=[json.loads(line) for line in out.splitlines() if line.startswith("{")]
    require(len(rows)==1,"Picker rehearsal readback invalid")
    expected=snapshot(history|{VERSION:NAME},rows[0])
    require(all(expected["catalog"][k]==before["catalog"][k] for k in ("deps","relations","counts")),
            "Picker recovery modifies unrelated catalog or business counts")
    require(ledger(env)==history and state(env,history,cmd,read_json)==before,"Picker rollback failed to restore baseline")
    return expected

def preserve(expected,after):
    require(expected is not None and after.get("installed") is True and after==expected,
            "Picker APPLY differs from rollback rehearsal")
