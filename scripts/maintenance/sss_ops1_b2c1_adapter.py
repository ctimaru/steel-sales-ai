"""Exact B2C1 staging-only registration. No account admission or application deployment.

The isolated application draft is not installation authority. Only this
protected-main registration and the existing owner dispatch can authorize
a scoped PLAN/APPLY, after exact source CI and immutable byte verification.
"""
import hashlib
import json

REPO = "ctimaru/steel-sales-ai"
BATCH = "b2c1-consumer-staging-1792"
PR = 1792
BRANCH = "feat/b2c1-b1-personal-consumer-foundation"
SOURCE_SHA = "03db141a182778a7ae7f26a0fbc27e492cd7aebb"
SOURCE_BASE = "7a342034fcce984f4ff2cc1d979d3aed843fa4dc"
VERSION = "20261213120251"
NAME = "b2c1_personal_consumer_preview"
FILE = VERSION + "_" + NAME + ".sql"
PATH = "supabase/staging-only/migrations/" + FILE
SOURCE = "docs/architecture/b2c1-b1-preview-schema.sql"
BLOB = "faa95ea5da6aae6a00d27efa34218b4c47253d78"
DIGEST = "b22caf9d1c3c4b07de3741702d449cdbcb329027ef2539662b6274c1d26ab9d0"
DISPATCH_WORKFLOW = ".github/workflows/sss-ops1-b2c1-staging.yml"
DISPATCH_AUTH = "b2c1-owner-workflow-dispatch-v1"
AUTONOMOUS_AUTH = "b2c1-registered-main-release-v1"
GATES = [
    [358887567, "P0 Required Gate", ".github/workflows/p0-required-gate.yml", "7ed61385dce2e63be3ce8ba47a4687d837191cc3"],
    [452235404, "B2C1 preview schema - generate exact migration", ".github/workflows/b2c1-preview-schema-generate.yml", "6b60057572ca936ec2a324312e9f8a335ff50a3c"],
    [388781003, "UI-SYSTEM2 Action Contrast Guard", ".github/workflows/ui-system2-action-contrast.yml", "c632c7afe433a9c5c1f27707d97a5a75ca19a0a5"],
    [379598113, "PERF2.1 Mobile UX & Payload Acceptance", ".github/workflows/perf2-1-mobile-acceptance.yml", "eec6409807a1ad8046bd4c2a630321c218594d8a"],
    [379539819, "DEMOTEST2.4 Production Smoke — Anonymous Read-Only", ".github/workflows/demotest2-4-production-smoke.yml", "5be5930cd1fda0ec60dec87e402b73c8dc04f3e0"],
]
RUNS = (49107098539, 49107098580, 49107098497, 49107098484, 49107098476)
REGISTRY = {BATCH: dict(pr=PR, branch=BRANCH, accepted_sha=SOURCE_SHA, targets=["staging"], gates=GATES)}
TESTS = {
    "supabase/tests/b2c1_consumer_projects.sql": "bf956125d11c54d327c465fb48ea45698bb7974e",
    "supabase/tests/lr5_registration_account_compliance.sql": "5dd7589fd8637372878a79ab74af8298dc2906c3",
}
DEP_HASHES = {
    "public.lr5_account_lifecycle_state()": "c532788949af08c2dc32a42a4bb3f609",
    "public.lr5_current_legal_acceptance_state()": "ddc188b0d8efce1a0e4545e628c5599c",
}
TABLES = {
    "b2c1_preview_admissions": (["user_id", "created_at"], [], {"b2c1_admission_self": "r"}, False),
    "b2c1_personal_projects": (["id","owner_user_id","title","created_at"], ["owner_user_id","title"], {"b2c1_projects_self_select":"r","b2c1_projects_self_insert":"a"}, False),
    "b2c1_personal_materials": (["id","project_id","owner_user_id","shape","method","side_a_mm","side_b_mm","thickness_mm","length_m","pieces","created_at"],
        ["id","project_id","owner_user_id","shape","method","side_a_mm","side_b_mm","thickness_mm","length_m","pieces"], {"b2c1_material_select":"r","b2c1_material_insert":"a","b2c1_material_delete":"d"}, True),
}


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def authorize(cmd):
    require(cmd.get("batch") == BATCH and cmd.get("target") == "staging"
            and cmd.get("sha") == SOURCE_SHA and cmd.get("mode") in ("plan","apply")
            and (cmd.get("_authorization") == DISPATCH_AUTH or
                (cmd.get("_authorization") == AUTONOMOUS_AUTH
                 and type(cmd.get("admission_pr")) is int and cmd["admission_pr"]>0
                 and isinstance(cmd.get("permit_digest"),str) and len(cmd["permit_digest"])==64
                 and all(x in "0123456789abcdef" for x in cmd["permit_digest"]))),
            "B2C1 requires exact protected staging admission")


def verify_file(data):
    require(isinstance(data, bytes) and hashlib.sha256(data).hexdigest() == DIGEST
            and hashlib.sha1(("blob "+str(len(data))+"\0").encode()+data).hexdigest() == BLOB,
            "B2C1 immutable migration digest mismatch")
    return data


def candidate(cmd, main_sha, api, pinned_file, verify_runs):
    authorize(cmd)
    p = api(f"repos/{REPO}/pulls/{PR}")
    require(p.get("number") == PR and p.get("state") == "open" and p.get("merged") is False
            and p.get("head",{}).get("sha") == SOURCE_SHA and p["head"].get("ref") == BRANCH
            and p["head"].get("repo",{}).get("full_name") == REPO
            and p.get("base",{}).get("ref") == "main" and p["base"].get("repo",{}).get("full_name") == REPO,
            "B2C1 isolated source changed; requalification required")
    ancestry = api(f"repos/{REPO}/compare/{SOURCE_BASE}...{main_sha}")
    require(ancestry.get("status") in ("identical","ahead") and ancestry.get("behind_by") == 0,
            "B2C1 qualified base not on main")
    latest = api(f"repos/{REPO}/actions/runs?head_sha={SOURCE_SHA}&per_page=100")
    require(latest.get("total_count",101) <= 100, "Ambiguous B2C1 CI history")
    verify_runs(latest["workflow_runs"], REGISTRY[BATCH])
    for rid, gate in zip(RUNS,GATES):
        run = api(f"repos/{REPO}/actions/runs/{rid}")
        require(run.get("id") == rid and run.get("run_attempt") == 1, "B2C1 exact run changed")
        verify_runs([run], {**REGISTRY[BATCH],"gates":[gate]})
        pinned_file(gate[2],SOURCE_SHA,gate[3])
    jobs = api(f"repos/{REPO}/actions/runs/{RUNS[0]}/jobs?per_page=100")
    require(jobs.get("total_count",101) <= 100, "Ambiguous B2C1 job evidence")
    by_name = {j["name"]:j for j in jobs["jobs"]}
    for name in ("frontend","supabase foundation","required"):
        job = by_name.get(name,{})
        require(job.get("status")=="completed" and job.get("conclusion")=="success", "B2C1 required job not green: "+name)
    steps = {s["name"]:s for s in by_name["supabase foundation"].get("steps",[])}
    for name in ("Run Foundation + P1 acceptance suite","Real local JWT / PostgREST two-tenant authorization acceptance","Verify tenant helper and lint"):
        require(steps.get(name,{}).get("conclusion")=="success","B2C1 SQL qualification step missing")
    for path,blob in TESTS.items():
        pinned_file(path,SOURCE_SHA,blob)
    data = verify_file(pinned_file(SOURCE,SOURCE_SHA,BLOB))
    require(data == pinned_file(PATH,main_sha,BLOB), "B2C1 protected migration differs from reviewed source")
    return {FILE:data}


def installed(history):
    require(VERSION not in history or history[VERSION] == NAME, "B2C1 version collision")
    require(all(n != NAME or v == VERSION for v,n in history.items()), "B2C1 name collision")
    return VERSION in history


def expected_pending(cmd, history, pending):
    authorize(cmd)
    require(not installed(history) and list(pending)==[FILE], "B2C1 requires exactly one new staging migration")


def catalog_sql(present):
    names = ",".join("'"+n+"'" for n in TABLES)
    deps = ",".join("'"+n+"'" for n in DEP_HASHES)
    rows = """jsonb_build_object(
        'b2c1_preview_admissions',(select count(*) from public.b2c1_preview_admissions),
        'b2c1_personal_projects',(select count(*) from public.b2c1_personal_projects),
        'b2c1_personal_materials',(select count(*) from public.b2c1_personal_materials))""" if present else "'{}'::jsonb"
    return """SELECT jsonb_build_object(
      'target_ok',current_database()='postgres' AND session_user='postgres' AND current_user='postgres' AND NOT pg_is_in_recovery(),
      'dependencies',(select jsonb_object_agg(d.sig,case when p.oid is null then null else jsonb_build_object(
          'body',md5(p.prosrc),'owner',pg_get_userbyid(p.proowner),'definer',p.prosecdef,
          'settings',p.proconfig,'authenticated',has_function_privilege('authenticated',p.oid,'EXECUTE')) end)
        from unnest(array["""+deps+"""]) d(sig) left join pg_proc p on p.oid=to_regprocedure(d.sig)),
      'tables',(select coalesce(jsonb_object_agg(c.relname,jsonb_build_object(
        'owner',pg_get_userbyid(c.relowner),'kind',c.relkind,'rls',c.relrowsecurity,
        'anon_denied',not has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
            and not has_any_column_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,REFERENCES'),
        'public_denied',not exists(select 1 from aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) a where a.grantee=0)
            and not exists(select 1 from pg_attribute a cross join lateral aclexplode(a.attacl) x where a.attrelid=c.oid and x.grantee=0),
        'no_other_auth',not has_table_privilege('authenticated',c.oid,'INSERT,UPDATE,TRUNCATE,REFERENCES,TRIGGER')
            and not has_any_column_privilege('authenticated',c.oid,'UPDATE,REFERENCES'),
        'auth_select',has_table_privilege('authenticated',c.oid,'SELECT'),
        'auth_delete',has_table_privilege('authenticated',c.oid,'DELETE'),
        'columns',(select jsonb_agg(a.attname order by a.attnum) from pg_attribute a
            where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
        'insert_columns',(select coalesce(jsonb_agg(a.attname order by a.attnum),'[]'::jsonb) from pg_attribute a
            where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped
              and has_column_privilege('authenticated',c.oid,a.attnum,'INSERT')),
        'column_defs',(select md5(string_agg(format('%s:%s:%s:%s',a.attname,format_type(a.atttypid,a.atttypmod),
            a.attnotnull,coalesce(pg_get_expr(d.adbin,d.adrelid),'')),'|' order by a.attnum))
            from pg_attribute a left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum
            where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
        'policies',(select coalesce(jsonb_object_agg(p.polname,jsonb_build_object(
            'command',p.polcmd::text,'roles',(select jsonb_agg(case when x=0 then 'PUBLIC' else pg_get_userbyid(x) end order by x) from unnest(p.polroles) x),
            'permissive',p.polpermissive,'using',pg_get_expr(p.polqual,p.polrelid),'check',pg_get_expr(p.polwithcheck,p.polrelid))), '{}'::jsonb)
            from pg_policy p where p.polrelid=c.oid),
        'constraints',(select coalesce(jsonb_object_agg(x.conname,pg_get_constraintdef(x.oid)), '{}'::jsonb)
            from pg_constraint x where x.conrelid=c.oid and x.convalidated),
        'indexes',(select coalesce(jsonb_agg(pg_get_indexdef(i.indexrelid) order by pg_get_indexdef(i.indexrelid)),'[]'::jsonb)
            from pg_index i where i.indrelid=c.oid and i.indisvalid and i.indisready),
        'triggers',(select coalesce(jsonb_object_agg(t.tgname,pg_get_triggerdef(t.oid)),'{}'::jsonb)
            from pg_trigger t where t.tgrelid=c.oid and not t.tgisinternal and t.tgenabled='O')
       )), '{}'::jsonb) from pg_class c join pg_namespace n on n.oid=c.relnamespace
       where n.nspname='public' and c.relname in ("""+names+""")),
      'material_limit',(select jsonb_build_object('owner',pg_get_userbyid(p.proowner),'definer',p.prosecdef,
         'settings',p.proconfig,'body',md5(p.prosrc),'anon',has_function_privilege('anon',p.oid,'EXECUTE'),
         'authenticated',has_function_privilege('authenticated',p.oid,'EXECUTE'))
         from pg_proc p where p.oid=to_regprocedure('public.b2c1_material_limit()')),
      'rows',"""+rows+"""
    );"""


def validate(c, present):
    require(isinstance(c,dict) and c.get("target_ok") is True,"B2C1 staging identity unavailable")
    deps = c.get("dependencies") or {}
    require(set(deps)==set(DEP_HASHES),"B2C1 missing LR5 dependencies")
    for sig,h in DEP_HASHES.items():
        require(deps[sig]==dict(body=h,owner="postgres",definer=False,settings=['search_path=""'],authenticated=True),
                "B2C1 LR5 dependency or ACL drift: "+sig)
    tables = c.get("tables")
    if not present:
        require(tables=={} and c.get("material_limit") is None and c.get("rows")=={},
                "B2C1 catalog/history mismatch or partial install")
        return c
    require(isinstance(tables,dict) and set(tables)==set(TABLES) and c.get("rows")=={n:0 for n in TABLES},
            "B2C1 incomplete or nonempty initial schema")
    for name,(columns,insert,policies,delete) in TABLES.items():
        row=tables[name]
        require(row.get("owner")=="postgres" and row.get("kind")=="r" and row.get("rls") is True
                and all(row.get(k) is True for k in ("anon_denied","public_denied","no_other_auth","auth_select"))
                and row.get("auth_delete") is delete and row.get("columns")==columns and row.get("insert_columns")==insert,
                "B2C1 unexpected table shape or grants: "+name)
        actual=row.get("policies") or {}
        require(set(actual)==set(policies) and all(actual[k]["command"]==v and actual[k]["roles"]==["authenticated"]
                and actual[k]["permissive"] is True for k,v in policies.items()),"B2C1 unexpected RLS policy: "+name)
        require(bool(row.get("constraints")) and bool(row.get("indexes")) and bool(row.get("column_defs")),
                "B2C1 missing catalog evidence: "+name)
        require(set(row.get("triggers") or {})==({"b2c1_material_limit"} if delete else set()),"B2C1 unexpected trigger: "+name)
    guard=c.get("material_limit") or {}
    require(guard.get("owner")=="postgres" and guard.get("definer") is False
            and guard.get("settings")==['search_path=""'] and guard.get("anon") is False
            and guard.get("authenticated") is False and bool(guard.get("body")),"B2C1 unsafe material guard")
    return c


def state(env,history,cmd,read_json):
    authorize(cmd)
    present=installed(history)
    return dict(installed=present,catalog=validate(read_json(env,catalog_sql(present)),present))


def rehearse(env,history,files,pending,before,cmd,query,read_json,ledger):
    expected_pending(cmd,history,pending)
    require(set(files)=={FILE} and ledger(env)==history and state(env,history,cmd,read_json)==before,"B2C1 pre-rehearsal drift")
    data=verify_file(files[FILE])
    out=query(env,"BEGIN;\nSET LOCAL search_path=public,pg_catalog;\n"+data.decode("utf-8")+
              "\n"+catalog_sql(True)+"\nROLLBACK;\n",label="B2C1 exact staging rollback rehearsal")
    after=validate(json.loads(out),True)
    require(after["dependencies"]==before["catalog"]["dependencies"] and ledger(env)==history
            and state(env,history,cmd,read_json)==before,"B2C1 rollback or dependency preservation failed")
    return dict(installed=True,catalog=after)


def preserve(expected,after):
    require(expected is not None and after.get("installed") is True and expected==after,
            "B2C1 APPLY differs from exact rollback rehearsal")
