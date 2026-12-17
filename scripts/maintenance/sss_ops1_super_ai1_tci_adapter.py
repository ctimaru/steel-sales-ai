"""TCI.D.1 exact dependency registration: staging-only, no recipient admission.
Reuse the existing protected owner dispatch and selective PLAN/APPLY runner.
The qualified source must be merged before this adapter can accept a command.
"""
import copy
import hashlib
import re
import sss_ops1_super_ai1_adapter as pilot
import sss_ops1_super_ai1_cutover_adapter as previous
import sss_ops1_super_ai1_runtime_adapter as proof
import super_ai1_e1b2_cutover_contract as cut

REPO = pilot.REPO
BATCH = "super-ai1-tci-staging-1789"
PR = 1789
BRANCH = "review/super-ai1-tci-bc-evidence-contract"
SOURCE_SHA = "bca11c05cc33cc9918174efa3aff5c36e785068f"
VERSION = "20261213103236"
NAME = "super_ai1_tci_staging_dependencies"
FILE = VERSION + "_" + NAME + ".sql"
PATH = "supabase/staging-only/migrations/" + FILE
BLOB = "8c3de4c70fbf8927661f439d8b057465d35adff1"
DIGEST = "4af0757b9429cb7af16c227d22227c0afc012750ed85341646162eb029a1bb9f"
WORKFLOW = ".github/workflows/super-ai1-tci-disposable.yml"
GATES = [
    [451568995, "SUPER-AI1 TCI.D.1 disposable database rehearsal", WORKFLOW, "e0297d4f219819855fe38b9233dff7943c8d5750"],
    [358887567, "P0 Required Gate", ".github/workflows/p0-required-gate.yml", "7ed61385dce2e63be3ce8ba47a4687d837191cc3"],
]
RUNS = (49099178174, 49099178188)
MAINTENANCE_RUN = 49099178202
DISPATCH_WORKFLOW, DISPATCH_AUTH = pilot.DISPATCH_WORKFLOW, pilot.DISPATCH_AUTH
REGISTRY = {BATCH: dict(pr=PR, branch=BRANCH, accepted_sha=SOURCE_SHA, targets=["staging"], gates=GATES)}
require = cut.require
LR4 = "private.lr4_review_contact_privacy_impl(uuid,text,text,timestamptz,text,boolean)"
OLD_LR4 = "4163b3b17434db3b400efc36416d95dc"
BODIES = {
    LR4: "55eb55caba9dec4e1637b05ec0870075",
    "private.netcontact1_domain_matches(text,text)": "9f604313b765eddafb754830d06d116a",
    "private.netcontact1_verify_company_mailbox(uuid,text,text)": "faf0bf19600bb7f1ce48406232cc98f4",
    "private.netcontact1_stage_verified_company_mailbox(uuid,text)": "b97482b11a15efe4cbcb8fbd040a6cb6",
    "private.netcontact1_auto_review_verified_company_mailboxes(integer,text,boolean)": "08a2b43b31375178194afe3aeaf8eded",
    "private.netcontact1_revoke_company_mailbox(uuid,text,text)": "1d70cafb7636c904c288a51f8e5b3c30",
}
REGISTRY_COLUMNS = ["company_id","email","source_reference","source_assertion_id","verified_at","revoked_at","revoked_reason","updated_at"]
OLD_TIMING = "CHECK ((((privacy_reviewed_at IS NULL) AND (privacy_reviewed_by IS NULL) AND (privacy_review_expires_at IS NULL)) OR ((privacy_reviewed_at IS NOT NULL) AND (privacy_reviewed_by IS NOT NULL) AND (privacy_review_expires_at IS NOT NULL) AND (privacy_review_expires_at > privacy_reviewed_at))))"
NEW_TIMING = "CHECK ((((privacy_reviewed_at IS NULL) AND (privacy_reviewed_by IS NULL) AND (privacy_review_expires_at IS NULL) AND (privacy_review_actor_type IS NULL)) OR ((privacy_reviewed_at IS NOT NULL) AND (privacy_review_expires_at IS NOT NULL) AND (privacy_review_expires_at > privacy_reviewed_at) AND (((privacy_review_actor_type = 'platform'::text) AND (privacy_reviewed_by IS NOT NULL)) OR ((privacy_review_actor_type = 'system'::text) AND (privacy_reviewed_by IS NULL))))))"
NEW_ACTOR = "CHECK (((privacy_review_actor_type IS NULL) OR (privacy_review_actor_type = ANY (ARRAY['platform'::text, 'system'::text]))))"
REVIEW_TIMING = "network_contacts_lr4_review_timing_check"
REVIEW_ACTOR = "network_contacts_lr4_review_actor_type_check"

def authorize(cmd):
    require(cmd.get("batch") == BATCH and cmd.get("target") == "staging"
            and cmd.get("sha") == SOURCE_SHA and cmd.get("_authorization") == DISPATCH_AUTH
            and cmd.get("mode") in ("plan","apply"),
            "TCI requires the exact protected staging owner dispatch")

def verify_file(data):
    require(isinstance(data, bytes) and len(data) == 24023
            and hashlib.sha256(data).hexdigest() == DIGEST
            and hashlib.sha1(b"blob " + str(len(data)).encode() + b"\0" + data).hexdigest() == BLOB,
            "TCI immutable SQL mismatch")
    return data

def candidate(cmd, main_sha, api, pinned_file, verify_runs):
    authorize(cmd)
    p = api(f"repos/{REPO}/pulls/{PR}")
    merged = p.get("merge_commit_sha") or ""
    require(p.get("number") == PR and p.get("state") == "closed" and p.get("merged") is True
            and not p.get("draft") and re.fullmatch(r"[a-f0-9]{40}", merged) is not None
            and p.get("head",{}).get("sha") == SOURCE_SHA and p["head"].get("ref") == BRANCH
            and p["head"].get("repo",{}).get("full_name") == REPO
            and p.get("base",{}).get("ref") == "main" and p["base"].get("repo",{}).get("full_name") == REPO,
            "TCI source PR must be exactly qualified and merged")
    cmp = api(f"repos/{REPO}/compare/{merged}...{main_sha}")
    require(cmp.get("status") in ("identical","ahead") and cmp.get("behind_by") == 0,
            "TCI source merge not on protected main")
    latest = api(f"repos/{REPO}/actions/runs?head_sha={SOURCE_SHA}&per_page=100")
    require(latest.get("total_count",101) <= 100,"Ambiguous TCI CI history")
    verify_runs(latest["workflow_runs"], REGISTRY[BATCH])
    for rid,g in zip(RUNS,GATES):
        r = api(f"repos/{REPO}/actions/runs/{rid}")
        proof.exact_run(r,rid,g[0],g[1],SOURCE_SHA,BRANCH,"pull_request",g[2])
        verify_runs([r],{**REGISTRY[BATCH],"gates":[g]})
        pinned_file(g[2],SOURCE_SHA,g[3])
    proof.exact_run(api(f"repos/{REPO}/actions/runs/{MAINTENANCE_RUN}"),MAINTENANCE_RUN,
        438545245,"SSS Maintenance Runner - DE staging",SOURCE_SHA,BRANCH,"pull_request")
    proof.exact_job(api,RUNS[0],"rehearsal",(
        "Pinned source and selective dependency contract",
        "Disposable historical staging baseline",
        "Reproduce frozen commercial boundary",
        "Canonical exact mailbox lifecycle and rollback",
        "Validate immutable staging-only migration against qualified source",
        "Retain only reviewed migration bytes and manifest",
        "Destroy disposable local database"))
    data = verify_file(pinned_file(PATH,SOURCE_SHA,BLOB))
    require(data == pinned_file(PATH,merged,BLOB) == pinned_file(PATH,main_sha,BLOB)
            == (cut.ROOT / PATH).read_bytes(), "TCI frozen source changed")
    return {FILE:data}

def installed(history):
    require(previous.installed(history),"TCI protected commercial boundary prerequisite missing")
    require(VERSION not in history or history[VERSION] == NAME,"TCI version collision")
    require(all(n != NAME or v == VERSION for v,n in history.items()),"TCI name collision")
    return VERSION in history

def catalog_sql(present):
    sigs = ",".join(cut.lit(s) for s in sorted(BODIES))
    commercial = cut.catalog_sql(True).rstrip(";")
    rows = "(select count(*) from private.netcontact1_verified_company_mailboxes)" if present else "null::bigint"
    return """SELECT jsonb_build_object(
      'commercial',(""" + commercial + """),
      'routines',(select jsonb_object_agg(v.sig,case when p.oid is null then null else jsonb_build_object(
        'body',md5(p.prosrc),'owner',pg_get_userbyid(p.proowner),'definer',p.prosecdef,
        'volatility',p.provolatile::text,'config',p.proconfig,
        'acl',(select coalesce(jsonb_agg(jsonb_build_array(
          case when a.grantee=0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end,
          pg_get_userbyid(a.grantor),a.privilege_type,a.is_grantable)
          order by case when a.grantee=0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end,
          pg_get_userbyid(a.grantor),a.privilege_type,a.is_grantable),'[]'::jsonb)
          from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a),
        'anon',has_function_privilege('anon',p.oid,'execute'),
        'authenticated',has_function_privilege('authenticated',p.oid,'execute'),
        'service',has_function_privilege('service_role',p.oid,'execute')) end)
        from unnest(array[""" + sigs + """]) v(sig) left join pg_proc p on p.oid=to_regprocedure(v.sig)),
      'actor_column',exists(select 1 from pg_attribute where attrelid='public.network_contacts'::regclass
        and attname='privacy_review_actor_type' and not attisdropped and atttypid='text'::regtype and not attnotnull),
      'review_constraints',(select coalesce(jsonb_object_agg(conname,pg_get_constraintdef(oid)),'{}'::jsonb)
        from pg_constraint where conrelid='public.network_contacts'::regclass
        and conname in ('network_contacts_lr4_review_timing_check','network_contacts_lr4_review_actor_type_check') and convalidated),
      'registry',(select jsonb_build_object(
        'safe',c.relkind='r' and c.relrowsecurity and pg_get_userbyid(c.relowner)='postgres'
          and not exists(select 1 from pg_policy x where x.polrelid=c.oid)
          and not exists(select 1 from pg_attribute x where x.attrelid=c.oid and x.attacl is not null)
          and not exists(select 1 from unnest(array['anon','authenticated']) r where
            has_table_privilege(r,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
            or has_any_column_privilege(r,c.oid,'SELECT,INSERT,UPDATE,REFERENCES'))
          and not exists(select 1 from aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) a
             where a.grantee<>c.relowner and
               (pg_get_userbyid(a.grantee) is distinct from 'service_role'
                or a.privilege_type not in ('SELECT','INSERT','UPDATE')
                or a.is_grantable or a.grantor<>c.relowner))
          and has_table_privilege('service_role',c.oid,'SELECT')
          and has_table_privilege('service_role',c.oid,'INSERT')
          and has_table_privilege('service_role',c.oid,'UPDATE')
          and not has_table_privilege('service_role',c.oid,'DELETE,TRUNCATE,REFERENCES,TRIGGER'),
        'columns',(select jsonb_agg(a.attname order by a.attnum) from pg_attribute a
          where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
        'constraints',(select count(*) from pg_constraint x where x.conrelid=c.oid and x.convalidated),
        'primary_key',exists(select 1 from pg_constraint x where x.conrelid=c.oid and x.contype='p'
          and x.conkey=array[1,2]::smallint[]),
        'foreign_keys', (select count(*) from pg_constraint x where x.conrelid=c.oid and x.contype='f'
          and ((x.conkey=array[1]::smallint[] and x.confrelid='public.network_companies'::regclass and x.confdeltype='c')
            or (x.conkey=array[4]::smallint[] and x.confrelid='public.network_data_assertions'::regclass and x.confdeltype='a'))),
        'index_ready',exists(select 1 from pg_index i join pg_class ic on ic.oid=i.indexrelid where i.indrelid=c.oid
          and ic.relname='netcontact1_verified_company_mailboxes_source_assertion_id_idx'
          and i.indisvalid and i.indisready and i.indkey::text='4' and i.indpred is null),
        'rows',""" + rows + """)
        from pg_class c where c.oid=to_regclass('private.netcontact1_verified_company_mailboxes')),
      'unchanged_functions',(select md5(coalesce(string_agg(n.nspname||'.'||p.proname||':'||pg_get_functiondef(p.oid)
        ||':'||coalesce(p.proacl::text,''),'|' order by n.nspname,p.proname,oidvectortypes(p.proargtypes)),'')) from pg_proc p
        join pg_namespace n on n.oid=p.pronamespace where p.prokind='f'
        and n.nspname in ('private','public','rfqh_secure','rfqh_assisted_private')
        and p.oid not in (select to_regprocedure(s) from unnest(array[""" + sigs + """]) s where to_regprocedure(s) is not null)),
      'unchanged_contacts_schema',(select md5(coalesce(string_agg(format('%s:%s:%s:%s',a.attname,
        format_type(a.atttypid,a.atttypmod),a.attnotnull,coalesce(pg_get_expr(d.adbin,d.adrelid),'')),
        '|' order by a.attnum),'')) from pg_attribute a left join pg_attrdef d
        on d.adrelid=a.attrelid and d.adnum=a.attnum
        where a.attrelid='public.network_contacts'::regclass and a.attnum>0 and not a.attisdropped and a.attname<>'privacy_review_actor_type'),
      'unchanged_contacts_constraints',(select md5(coalesce(string_agg(conname||':'||pg_get_constraintdef(oid),'|' order by conname),''))
        from pg_constraint where conrelid='public.network_contacts'::regclass
        and conname not in ('network_contacts_lr4_review_timing_check','network_contacts_lr4_review_actor_type_check')),
      'counts',jsonb_build_object(
        'reviewed',(select count(*) from public.network_contacts where privacy_reviewed_at is not null or privacy_reviewed_by is not null),
        'companies',(select count(*) from public.network_companies),
        'contacts',(select count(*) from public.network_contacts),
        'assertions',(select count(*) from public.network_data_assertions),
        'governance',(select count(*) from public.network_data_governance_events),
        'auth_users',(select count(*) from auth.users),
        'service_admissions',(select count(*) from industrial_service_private.pilot_admissions))
    );"""

def validate(c, present):
    require(isinstance(c,dict),"TCI catalog unavailable")
    commercial = cut.validate(c["commercial"],cut.frozen(),True)
    # These two whole-function fingerprints necessarily include LR4 and the
    # five new helpers. Replace them with the narrower exact exclusion above;
    # all other commercial/trigger/ACL/storage fingerprints remain mandatory.
    commercial = copy.deepcopy(commercial)
    del commercial["unaffected"]
    del commercial["core"]["legacy_all"]
    require(c["counts"]["reviewed"]==0 and c["counts"]["service_admissions"]==0,
            "TCI staging baseline changed: reviews or admissions exist")
    require(set(c["routines"])==set(BODIES),"TCI routine inventory missing")
    for sig,h in BODIES.items():
        a = c["routines"][sig]
        if not present and sig!=LR4:
            require(a is None,"TCI dependency unexpectedly exists")
            continue
        roles = ["authenticated","postgres","service_role"] if sig==LR4 else ["postgres","service_role"]
        want = dict(body=h if present or sig!=LR4 else OLD_LR4,owner="postgres",definer=sig==LR4,
                    volatility="i" if ".netcontact1_domain_matches(" in sig else "v",
                    config=['search_path=""'],acl=[[r,"postgres","EXECUTE",False] for r in roles],
                    anon=False,authenticated=sig==LR4,service=True)
        require(a==want,"TCI exact routine or ACL drift: "+sig)
    require(c["actor_column"] is present,"TCI actor column drift")
    constraints = {REVIEW_TIMING: NEW_TIMING if present else OLD_TIMING}
    if present:
        constraints[REVIEW_ACTOR] = NEW_ACTOR
    require(c["review_constraints"]==constraints,"TCI privacy constraint drift")
    require(c["registry"]==(
        dict(safe=True,columns=REGISTRY_COLUMNS,constraints=3,primary_key=True,
             foreign_keys=2,index_ready=True,rows=0) if present else None),
            "TCI registry absent, partial, populated or unsafe")
    for k in ("unchanged_functions","unchanged_contacts_schema","unchanged_contacts_constraints"):
        require(isinstance(c[k],str) and re.fullmatch(r"[a-f0-9]{32}",c[k]),"Missing TCI preservation fingerprint")
    return {**c,"commercial":commercial}

def state(env,history,cmd,read_json):
    authorize(cmd)
    present=installed(history)
    return dict(installed=present,catalog=validate(read_json(env,catalog_sql(present)),present))

def expected_pending(cmd,history,pending):
    authorize(cmd)
    require(not installed(history) and pending==[FILE],"TCI requires exactly one new staging migration")

def rehearse(env,history,files,pending,before,cmd,query,read_json,ledger):
    expected_pending(cmd,history,pending)
    require(set(files)=={FILE} and ledger(env)==history
            and state(env,history,cmd,read_json)==before,"TCI pre-rehearsal drift")
    data=verify_file(files[FILE])
    out=query(env,"BEGIN;\nSET LOCAL search_path=public,pg_catalog;\n"+data.decode("utf-8")
              +"\n"+catalog_sql(True)+"\nROLLBACK;\n",label="TCI exact staging rollback rehearsal")
    rows=cut.runtime.ledger.parse_rows(out)
    require(len(rows)==1,"TCI rehearsal catalog invalid")
    c=validate(rows[0],True)
    b=before["catalog"]
    require(all(b[k]==c[k] for k in ("commercial","counts","unchanged_functions",
                "unchanged_contacts_schema","unchanged_contacts_constraints")),
            "TCI changed unrelated commercial, Network or data state")
    require(ledger(env)==history and state(env,history,cmd,read_json)==before,
            "TCI rollback did not restore baseline")
    return {"installed":True,"catalog":c}

def preserve(expected,after):
    require(expected is not None and after.get("installed") is True and expected==after,
            "TCI APPLY differs from exact rollback rehearsal")
