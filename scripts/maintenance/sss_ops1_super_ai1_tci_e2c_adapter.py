"""TCI.E.2.C: immutable display-only staging installation via OPS1.
No contact review, admission issuance, invocation, delivery or production.
Preserve existing canonical routines, ACL, schema and business data.
"""
import hashlib
import re
import sss_ops1_super_ai1_tci_e2_adapter as e2
import sss_ops1_super_ai1_runtime_adapter as proof
import super_ai1_e1b2_cutover_contract as cut

REPO=e2.REPO
BATCH="super-ai1-tci-e2c-staging-1811"
PR=1811
BRANCH="review/tci-e2c-staging-package"
SOURCE_SHA="8129b595d3485a532eef3ba0d90e5abae12a901c"
MERGE_SHA="2e4c76989bc9c1972f346470b6ea527cad94f0ce"
VERSION="20261213145946"
NAME="super_ai1_tci_commercial_preview"
FILE=VERSION+"_"+NAME+".sql"
PATH="supabase/staging-only/migrations/"+FILE
BLOB="e054ded056853801eb6ce6f29cffc813fc3f63a7"
DIGEST="70d259697f433829a242423a6b16065b53e8de21aea54fee9f4d6b15839fa849"
C1="docs/operations/super-ai1-trusted-contact/commercial-preview-candidate.sql"
C2="docs/operations/super-ai1-trusted-contact/authenticated-preview-candidate.sql"
C1_BLOB="dd0ae4f5b3717da9b0917d73bfe80aea05204bee"
C2_BLOB="c8965a463d98366ce4c9f2304f73c40a557870ca"
C1_MERGE="39d111861a947b5f7b72805f656b0aa64b262285"
V1_SHA="a7706a524fae254df48c5c7870912dfed51028a6"
V1_MERGE="a5b9edb40b15de086f162f1a8ea1d6b10c04713b"
V1_BRANCH="review/tci-e2c-authenticated-preview"
V1_BASE="release/super-ai1-v1-integrated"
GATES=[
 [452378472,"SUPER-AI1 TCI.E.2.C.3 immutable staging preview package",".github/workflows/super-ai1-tci-e2c-staging-package.yml","dbff8699acef8308173932ff4892ec113e0cde1e"],
 [358887567,"P0 Required Gate",".github/workflows/p0-required-gate.yml","7ed61385dce2e63be3ce8ba47a4687d837191cc3"],
]
RUNS=(49124806288,49123717155)
V1_GATES=[
 [452374004,"SUPER-AI1 TCI.E.2.C.2 authenticated commercial preview acceptance",".github/workflows/super-ai1-tci-e2c-authenticated-preview.yml","7cb70b6fdde4dd147143b7f3f389e0027eda6ddd"],
 [388781003,"UI-SYSTEM2 Action Contrast Guard",".github/workflows/ui-system2-action-contrast.yml","c632c7afe433a9c5c1f27707d97a5a75ca19a0a5"],
 [379501427,"DEMOTEST2.3 Chrome Real Multi-Account Acceptance",".github/workflows/demotest2-3-chrome-auth.yml","68990a9312bf66da5cfa2f4fa92d8edc2150afe4"],
 [396102467,"FLOW1 Search to Supplier Response Acceptance",".github/workflows/product-flow1-e2e.yml","f805af4f43d0d0bf97a65ea6eab427947fb7c902"],
]
V1_RUNS=(49123676732,49123676740,49123676731,49123676733)
ARTIFACT=16679839259
ARCHIVE_DIGEST="sha256:24c9bfa155e9e5daab9287506fb013a73ebb52940679e11f4b1882503083e295"
AUTONOMOUS_AUTH="super-ai1-tci-e2c-registered-main-release-v1"
REGISTRY={BATCH:dict(pr=PR,branch=BRANCH,accepted_sha=SOURCE_SHA,targets=["staging"],gates=GATES)}
require=cut.require
SHA32=re.compile(r"[a-f0-9]{32}")
PILOT="625b96a3-c1bd-4af7-ab90-22126ba584c0"

DEPENDENCIES={
 "private.super_ai1_e1b2_hash(text)":("1881510a32a0f28d73664791c070266e","236cd9bcfba9baf207c8bc532b2ed1a1",False,False),
 "private.super_ai1_e1b2_session()":("94f929d18845baa6e0e36c1945a519bb","97f24bf56d3830af722fa7a546cc68ad",False,False),
 "private.super_ai1_e1b2_owner_scope_at(uuid,boolean)":("5d2184cf8990e8eae0a717c16017182e","0c604e2f2f9a1ef0cebc4de4027053c9",False,False),
 "private.super_ai1_e1b2_producer_eligible_at(uuid,uuid,uuid,text,boolean)":("5e896c157f423af1a39e65134e650433","ebca29c48dbf7b7e6a4604120c687df5",False,False),
 "private.super_ai1_e1b2_review_projection(uuid)":("896a618b60282f25aa66176af4b4f07a","98dff26366bca2d4a16e496213ff5c42",False,False),
 "private.super_ai1_tci_auto_company_contact(uuid,uuid,text)":("c7ba53cd14bd452808f25b58de65e8fe","05bfa3c73a1f1a09d2003ee90d5f7a0d",False,False),
 "private.super_ai1_tci_review_company_contacts(uuid[],boolean)":("ee3f83d43c047b92d140eecedbe95d74","15ed6d6c5a7b130263d510a71ae3a0eb",False,False),
 "private.super_ai1_c1_require_admission(uuid,text,boolean)":("cfb157f33fedb0bb5a83afca1c4007ca","9d1dfb28a0f614b626f7f64869dd25c4",False,False),
 "private.super_ai1_c2_pin_guard()":("f92a4c65c44d45605bb9c214cd54c19b","61027a1203048cf6aedf3e74fae0b59f",False,False),
 "private.super_ai1_c1_project_impl(text,uuid)":("956e6e0e8b5481e214114862c99fa2ae","456c4984772afd8b1ec73399089f3dd6",True,True),
 "private.super_ai1_c1_prepare_impl(text,uuid,text,timestamptz,text,jsonb,jsonb)":("7073f0e737682bf6d230ab60b9173b78","b97573f886330ea2eae86672ef47afa6",True,True),
 "private.super_ai1_c1_confirm_impl(text,uuid,text)":("1486e6534608441a421db1e98ae82ae0","493a342db60b2dfe0aaa308aa9d6dbb6",True,True),
 "public.super_ai1_c1_project(text,uuid)":("ecd127a4d0d6d668e0c9f78474c5eb8d","c18cf0b1566b8397c4ce117b0bf051a6",False,True),
 "public.super_ai1_c1_prepare(text,uuid,text,timestamptz,text,jsonb,jsonb)":("c2153b90e7014f67b4ac2843667284ed","9ef3dccc8177baac9a735e5c063400a8",False,True),
 "public.super_ai1_c1_confirm(text,uuid,text)":("1f4f88d11663d3dc0e626f1971a16b02","a5983eef5996f2dafa7817f20881ef59",False,True),
}
NEW={
 "private.super_ai1_tci_preview_payload(uuid,uuid[],jsonb)":("preview_payload","plpgsql","i",False,False,["p_rfq","p_expected_supplier_ids","p_projection"]),
 "private.super_ai1_tci_commercial_preview(uuid,uuid[])":("commercial_preview","plpgsql","v",False,False,["p_rfq","p_expected_supplier_ids"]),
 "private.super_ai1_tci_commercial_preview_impl(text,uuid,uuid[])":("preview_impl","plpgsql","v",True,True,["p_secret","p_rfq","p_expected_supplier_ids"]),
 "public.super_ai1_tci_commercial_preview(text,uuid,uuid[])":("preview","sql","v",False,True,["p_secret","p_rfq","p_expected_supplier_ids"]),
}
TABLES=("private.super_ai1_c1_admissions","private.super_ai1_e1b2_confirmations",
 "private.netcontact1_verified_company_mailboxes","public.network_contacts",
 "public.network_data_assertions","public.network_data_governance_events",
 "public.buyer_rfq_campaigns","public.buyer_rfq_suppliers","public.buyer_distinta_lines",
 "public.buyer_rfq_dispatches","public.buyer_rfq_dispatch_messages","public.buyer_rfq_email_suppressions",
 "rfqh_assisted_private.transport_intents","rfqh_assisted_private.review_grants")

def authorize(cmd):
    require(cmd.get("batch")==BATCH and cmd.get("target")=="staging"
      and cmd.get("sha")==SOURCE_SHA and cmd.get("mode") in ("plan","apply")
      and cmd.get("_authorization")==AUTONOMOUS_AUTH
      and type(cmd.get("admission_pr")) is int and cmd["admission_pr"]>0
      and isinstance(cmd.get("permit_digest"),str) and re.fullmatch(r"[a-f0-9]{64}",cmd["permit_digest"])
      and (cmd["mode"]=="plan" or (type(cmd.get("plan_job_id")) is int and cmd["plan_job_id"]>0)),
      "TCI preview requires exact one-time staging admission")

def verify_file(data):
    require(isinstance(data,bytes) and len(data)==9144 and hashlib.sha256(data).hexdigest()==DIGEST
      and hashlib.sha1(b"blob "+str(len(data)).encode()+b"\0"+data).hexdigest()==BLOB,
      "TCI preview immutable SQL mismatch")
    return data

def candidate(cmd,main_sha,api,pinned_file,verify_runs):
    authorize(cmd)
    merged=e2.merged_pr(api,PR,BRANCH,SOURCE_SHA,main_sha)
    require(merged==MERGE_SHA,"TCI preview package merge changed")
    p=api(f"repos/{REPO}/pulls/{PR}")
    require(p.get("merged_by",{}).get("id")==22219219,"TCI preview package owner mismatch")
    c1=api(f"repos/{REPO}/pulls/1809")
    require(c1.get("merged") is True and c1.get("merge_commit_sha")==C1_MERGE
      and c1.get("base",{}).get("ref")=="main" and c1.get("merged_by",{}).get("id")==22219219,
      "TCI C1 exact merge missing")
    c=api(f"repos/{REPO}/compare/{C1_MERGE}...{main_sha}")
    require(c.get("status") in ("identical","ahead") and c.get("behind_by")==0,"TCI C1 ancestry differs")
    v=api(f"repos/{REPO}/pulls/1810")
    require(v.get("state")=="closed" and v.get("merged") is True and v.get("draft") is False
      and v.get("merge_commit_sha")==V1_MERGE and v.get("merged_by",{}).get("id")==22219219
      and v.get("head",{}).get("sha")==V1_SHA and v["head"].get("ref")==V1_BRANCH
      and v["head"].get("repo",{}).get("full_name")==REPO and v.get("base",{}).get("ref")==V1_BASE
      and v["base"].get("repo",{}).get("full_name")==REPO,"TCI V1 exact qualified merge differs")
    mc=api(f"repos/{REPO}/git/commits/{V1_MERGE}")
    require([x.get("sha") for x in mc.get("parents",[])]==["1b3982c978eb4ac13a8540b7c97ac5271cef4087",V1_SHA],
      "TCI V1 merge parent mismatch")
    e2.qualify(api,pinned_file,verify_runs,SOURCE_SHA,BRANCH,GATES,RUNS)
    e2.qualify(api,pinned_file,verify_runs,V1_SHA,V1_BRANCH,V1_GATES,V1_RUNS)
    proof.exact_job(api,RUNS[0],"package",(
      "Require exact merged source and completed authenticated gates",
      "Freeze only the four qualified staging routines",
      "Retain immutable staging-only SQL and manifest"),151114057641)
    proof.exact_job(api,V1_RUNS[0],"acceptance",(
      "Install exact local TCI dependencies and new preview candidates",
      "Synthetic first-party contact, genuine Auth and typed preview denial checks",
      "Compile exact integrated app with no provider credentials",
      "Actual display-only browser acceptance, invalidation and revocation",
      "Destroy disposable DB and remove temporary credentials"),151110476516)
    a=api(f"repos/{REPO}/actions/artifacts/{ARTIFACT}")
    require(a.get("id")==ARTIFACT and a.get("name")=="tci-e2c-staging-preview" and
      a.get("digest")==ARCHIVE_DIGEST and a.get("expired") is False and
      a.get("workflow_run",{}).get("id")==RUNS[0] and a["workflow_run"].get("head_sha")==SOURCE_SHA,
      "TCI preview artifact provenance missing")
    one=pinned_file(C1,C1_MERGE,C1_BLOB)
    two=pinned_file(C2,V1_SHA,C2_BLOB)
    require(one==pinned_file(C1,V1_SHA,C1_BLOB)==pinned_file(C1,V1_MERGE,C1_BLOB)==pinned_file(C1,main_sha,C1_BLOB)
      and two==pinned_file(C2,V1_MERGE,C2_BLOB),"TCI preview source changed")
    data=verify_file(pinned_file(PATH,main_sha,BLOB))
    require(data==one+b"\n"+two and data==(cut.ROOT/PATH).read_bytes()
      and not (cut.ROOT/"supabase/migrations"/FILE).exists(),"TCI preview exact staging source differs")
    return {FILE:data}

def installed(history):
    require(e2.installed(history),"TCI E2 exact dependency missing")
    require(VERSION not in history or history[VERSION]==NAME,"TCI preview version collision")
    require(all(n!=NAME or v==VERSION for v,n in history.items()),"TCI preview name collision")
    return VERSION in history

def body_hashes():
    data=verify_file((cut.ROOT/PATH).read_bytes()).decode("utf8")
    hashes={}
    for sig,(tag,*_) in NEW.items():
        marker="$"+tag+"$"
        require(data.count(marker)==2,"TCI preview source body delimiters differ")
        hashes[sig]=hashlib.md5(data.split(marker)[1].encode("utf8")).hexdigest()
    return hashes

def routine_catalog(sigs):
    return """(select jsonb_object_agg(v.sig,case when p.oid is null then null else jsonb_build_object(
      'body',md5(p.prosrc),'definition',md5(pg_get_functiondef(p.oid)),
      'owner',pg_get_userbyid(p.proowner),'definer',p.prosecdef,'acl',p.proacl::text,
      'volatility',p.provolatile::text,'config',p.proconfig,'strict',p.proisstrict,
      'set_returning',p.proretset,'kind',p.prokind::text,'language',l.lanname,
      'returns',format_type(p.prorettype,null),'argnames',p.proargnames,
      'defaults',pg_get_expr(p.proargdefaults,0),'parallel',p.proparallel::text,'leakproof',p.proleakproof,
      'anon',has_function_privilege('anon',p.oid,'execute'),
      'authenticated',has_function_privilege('authenticated',p.oid,'execute'),
      'service',has_function_privilege('service_role',p.oid,'execute')) end)
      from unnest(array["""+",".join(cut.lit(s) for s in sigs)+"""]) v(sig)
      left join pg_proc p on p.oid=to_regprocedure(v.sig) left join pg_language l on l.oid=p.prolang)"""

def catalog_sql():
    sigs=",".join(cut.lit(s) for s in NEW)
    table_hashes=",".join(cut.lit(t)+", (select md5(coalesce(string_agg(to_jsonb(x)::text,'|' order by to_jsonb(x)::text),'')) from "+t+" x)" for t in TABLES)
    schemas="('private','public','rfqh_secure','rfqh_assisted_private','industrial_service_private')"
    return """select jsonb_build_object(
      'dependencies',"""+routine_catalog(DEPENDENCIES)+""",
      'new',"""+routine_catalog(NEW)+""",
      'preserve',jsonb_build_object(
        'routines',(select md5(coalesce(string_agg(n.nspname||'.'||p.proname||':'||pg_get_functiondef(p.oid)||':'||coalesce(p.proacl::text,''),'|' order by n.nspname,p.proname,oidvectortypes(p.proargtypes)),'')) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
           where p.prokind='f' and n.nspname in """+schemas+""" and p.oid not in(select to_regprocedure(s) from unnest(array["""+sigs+"""]) s where to_regprocedure(s) is not null)),
        'relations',(select md5(coalesce(string_agg(to_jsonb(c)::text,'|' order by c.oid),'')) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in """+schemas+""" and c.relkind in ('r','p','v','m','S','f')),
        'policies',(select md5(coalesce(string_agg(to_jsonb(p)::text,'|' order by p.schemaname,p.tablename,p.policyname),'')) from pg_policies p),
        'triggers',(select md5(coalesce(string_agg(pg_get_triggerdef(t.oid)||':'||t.tgenabled::text,'|' order by t.oid),'')) from pg_trigger t where not t.tgisinternal),
        'constraints',(select md5(coalesce(string_agg(pg_get_constraintdef(c.oid),'|' order by c.oid),'')) from pg_constraint c join pg_namespace n on n.oid=c.connamespace where n.nspname in """+schemas+"""),
        'columns',(select md5(coalesce(string_agg(to_jsonb(a)::text,'|' order by a.attrelid,a.attnum),'')) from pg_attribute a join pg_class c on c.oid=a.attrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname in """+schemas+""" and c.relkind in ('r','p','v','m','f') and a.attnum>0),
        'data',jsonb_build_object("""+table_hashes+""")),
      'pilot',jsonb_build_object(
        'draft',(select count(*) from public.buyer_rfq_campaigns where id='"""+PILOT+"""'::uuid and status='draft' and launched_at is null and marketplace_request_id is null),
        'admissions',(select count(*) from private.super_ai1_c1_admissions where rfq_id='"""+PILOT+"""'::uuid),
        'dispatches',(select count(*) from public.buyer_rfq_dispatches where rfq_id='"""+PILOT+"""'::uuid),
        'confirmations',(select count(*) from private.super_ai1_e1b2_confirmations where rfq_id='"""+PILOT+"""'::uuid),
        'transport_intents',(select count(*) from rfqh_assisted_private.transport_intents)));"""

def acl(authenticated):
    return "{postgres=X/postgres,authenticated=X/postgres}" if authenticated else "{postgres=X/postgres}"

def validate(c,present):
    require(isinstance(c,dict) and set(c)=={"dependencies","new","preserve","pilot"},"TCI preview catalog unavailable")
    require(set(c["dependencies"])==set(DEPENDENCIES) and set(c["new"])==set(NEW),"TCI preview inventory differs")
    for sig,(body,definition,definer,authenticated) in DEPENDENCIES.items():
        m=c["dependencies"][sig]
        require(isinstance(m,dict) and m.get("body")==body and m.get("definition")==definition
          and m.get("owner")=="postgres" and m.get("definer") is definer and m.get("acl")==acl(authenticated)
          and m.get("anon") is False and m.get("authenticated") is authenticated and m.get("service") is False,
          "TCI preview canonical dependency drift: "+sig)
    hashes=body_hashes()
    for sig,(_,language,volatility,definer,authenticated,args) in NEW.items():
        m=c["new"][sig]
        if not present:
            require(m is None,"TCI preview routine unexpectedly present")
        else:
            expected=dict(body=hashes[sig],owner="postgres",definer=definer,acl=acl(authenticated),
                volatility=volatility,config=['search_path=""'],strict=False,set_returning=False,kind="f",
                language=language,returns="jsonb",argnames=args,defaults=None,parallel="u",leakproof=False,
                anon=False,authenticated=authenticated,service=False)
            require(isinstance(m,dict) and isinstance(m.get("definition"),str) and SHA32.fullmatch(m["definition"])
              and {k:v for k,v in m.items() if k!="definition"}==expected,"TCI preview exact routine or authority differs: "+sig)
    p=c["preserve"]
    require(isinstance(p,dict) and set(p)=={"routines","relations","policies","triggers","constraints","columns","data"}
      and all(isinstance(p[k],str) and SHA32.fullmatch(p[k]) for k in p if k!="data")
      and set(p["data"])==set(TABLES) and all(isinstance(x,str) and SHA32.fullmatch(x) for x in p["data"].values()),
      "TCI preview preservation fingerprint missing")
    require(c["pilot"]==dict(draft=1,admissions=0,dispatches=0,confirmations=0,transport_intents=0),
      "TCI preview pilot not in exact unadmitted draft state")
    return c

def state(env,history,cmd,read_json):
    authorize(cmd)
    return dict(installed=installed(history),catalog=validate(read_json(env,catalog_sql()),installed(history)))

def expected_pending(cmd,history,pending):
    authorize(cmd)
    require(not installed(history) and pending==[FILE],"TCI preview requires exactly one new staging migration")

def rehearse(env,history,files,pending,before,cmd,query,read_json,ledger):
    expected_pending(cmd,history,pending)
    require(set(files)=={FILE} and ledger(env)==history and state(env,history,cmd,read_json)==before,
      "TCI preview pre-rehearsal drift")
    data=verify_file(files[FILE])
    out=query(env,"BEGIN;\nSET LOCAL search_path=public,pg_catalog;\n"+data.decode("utf8")+"\n"+catalog_sql()+"\nROLLBACK;\n",
      label="TCI preview exact staging rollback rehearsal")
    rows=cut.runtime.ledger.parse_rows(out)
    require(len(rows)==1,"TCI preview rehearsal catalog unavailable")
    c=validate(rows[0],True)
    require({k:v for k,v in c.items() if k!="new"}=={k:v for k,v in before["catalog"].items() if k!="new"},
      "TCI preview changed pre-existing schema, privileges or data")
    require(ledger(env)==history and state(env,history,cmd,read_json)==before,"TCI preview rollback incomplete")
    return dict(installed=True,catalog=c)

def preserve(expected,after):
    require(expected is not None and after.get("installed") is True and expected==after,
      "TCI preview APPLY differs from exact rollback rehearsal")
