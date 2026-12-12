"""COMPANY-UX2.D.3: exact staging-only OPS1 package; never activates production."""
import json
import time

REPO = "ctimaru/steel-sales-ai"
BATCH = "stock-1656"
PR = 1656
BRANCH = "company-ux2-d3-bulk-stock-import"
SOURCE_SHA = "7b433902731d0bde6e1589ce0e4bebb6f63082c5"
SOURCE_BASE = "822b00932e9bd8731b2cfde3f894b20b9116814d"
DISPATCH_WORKFLOW = ".github/workflows/sss-ops1-stock-staging.yml"
DISPATCH_AUTH = "stock-owner-workflow-dispatch-v1"
# Original source paths and canonical ledger names are deliberately distinct.
SOURCES = (
    ("20261111143253_netprofile_ux1b_inventory.sql", "20261111135000_netprofile_ux1b_inventory.sql", "ef19998777c2ad781cc9f676e6b0fb9a362ed0ec"),
    ("20261111144542_netprofile_ux1b_pending_review_drafts.sql", "20261111150000_netprofile_ux1b_pending_review_drafts.sql", "8f492e2efa6f4165d8e6ad67a70047033b488c30"),
    ("20261201122900_company_ux2d3_stock_import.sql", "20261201122900_company_ux2d3_stock_import.sql", "2d42f9133eaf7677f51f2f2dc633715534fb26ed"),
)
FILES = tuple(x[0] for x in SOURCES)
VERSIONS = tuple(x[:14] for x in FILES)
GATES = [
    [431857632, "COMPANY-UX2 Chrome Responsive Acceptance", ".github/workflows/company-ux2-responsive.yml", "93ed7d9eab3941ed01473ac818d299ab6f1754a2"],
    [358887567, "P0 Required Gate", ".github/workflows/p0-required-gate.yml", "7ed61385dce2e63be3ce8ba47a4687d837191cc3"],
    [396102467, "FLOW1 Search to Supplier Response Acceptance", ".github/workflows/product-flow1-e2e.yml", "0e5670127d43cf9fffc2af83eaa7a336f5b8427a"],
    [413547487, "NET-UX-FILTERS1 Chrome Responsive Acceptance", ".github/workflows/net-ux-filters1-responsive.yml", "45df20300355a1199bf30278bf183e2c7fa0c692"],
    [388781003, "UI-SYSTEM2 Action Contrast Guard", ".github/workflows/ui-system2-action-contrast.yml", "c632c7afe433a9c5c1f27707d97a5a75ca19a0a5"],
]
RUNS = (48763061469, 48763061478, 48763061374, 48763061406, 48763061526)
REGISTRY = {BATCH: dict(pr=PR, branch=BRANCH, accepted_sha=SOURCE_SHA, targets=["staging"], gates=GATES)}
TESTS = (
    ("supabase/tests/netprofile_ux1b_inventory.sql", "de534d9974f1f09a3bada2494583474b4463904a"),
    ("supabase/tests/netprofile_ux1b_pending_drafts.sql", "0eaa981419ed77f2483688f50403932b1bc8a15d"),
    ("supabase/tests/company_ux2d3_stock_import.sql", "7f461fc5607efb5fdb32c98f59cd3188a2ef9111"),
)
# Source prosrc fingerprints (legacy bodies independently matched production).
TWO = "uuid, uuid"
UPSERT = "uuid, uuid, uuid, text, text, text, text, text, numeric, text, text, date, text"
THREE = "uuid, uuid, jsonb"
FUNCTIONS = {
    "private.netprofile_ux1b_can_manage": (TWO, "3ef9e769a85c8b07e22492b460832775", True, True),
    "private.netprofile_ux1b_manage_impl": (TWO, "673471a0a58f302d87990dc006bf4c89", True, True),
    "private.netprofile_ux1b_public_impl": (TWO, "3c779df847879d3cf5cd7ee0470047a1", True, True),
    "private.netprofile_ux1b_upsert_impl": (UPSERT, "05cfc8d6caae3da87ed5b2642eb8e873", True, True),
    "public.netprofile_ux1b_manage": (TWO, "3149da0c58831312b545d92f02764b1e", False, True),
    "public.netprofile_ux1b_public": (TWO, "ea12141c5f9a2a33a7f6803b1939b4d5", False, True),
    "public.netprofile_ux1b_upsert": (UPSERT, "ddfb7b349dd7af19187cef0bcf041b09", False, True),
    "private.netprofile_ux1b_publication_guard": ("", "b09fd3fdfa3ae78ccdd912279f9ae015", True, False),
    "private.company_ux2d3_import_drafts_impl": (THREE, "cfb3fba387664d58fed7eff79349cfc1", True, True),
    "public.company_ux2d3_import_drafts": (THREE, "881413097e02b15c6e0cf6fc0c2c4ea6", False, True),
}
DEPS = {
    "private.m7_user_can_manage_network_company(uuid,uuid)": "b2831ece7d698257133834ab900d79ba",
    "private.netux11_require_active_company(uuid)": "d1bd42aa16c82ddc520a1e805da66218",
}
RELATIONS = ("private.netprofile_ux1b_inventory", "private.netprofile_ux1b_events")
BASE_RELATIONS = ("auth.users", "public.organizations", "public.organization_memberships", "public.organization_network_company_links", "public.network_company_claims", "public.network_companies")


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def authorize(cmd):
    require(cmd.get("batch") == BATCH and cmd.get("target") == "staging"
            and cmd.get("sha") == SOURCE_SHA and cmd.get("_authorization") == DISPATCH_AUTH
            and cmd.get("mode") in ("plan", "apply"), "Stock requires protected staging owner dispatch")


# GitHub may return mergeable=null while computing the merge commit.
# Retry only that documented pending state; never accept missing or false.
MERGEABILITY_DELAYS = (1, 2, 4, 8)


def accepted_source(api):
    for delay in (*MERGEABILITY_DELAYS, None):
        p = api(f"repos/{REPO}/pulls/{PR}")
        require(isinstance(p, dict), "Stock source PR response invalid")
        require(p.get("number") == PR, "Stock source PR number mismatch")
        require(p.get("state") == "open", "Stock source PR not open")
        require(p.get("draft") is False, "Stock source PR draft state not false")
        require(p.get("merged") is False, "Stock source PR merged state not false")
        head, base = p.get("head"), p.get("base")
        require(isinstance(head, dict) and isinstance(base, dict), "Stock source refs missing")
        require(head.get("sha") == SOURCE_SHA, "Stock source head SHA mismatch")
        require(head.get("ref") == BRANCH, "Stock source head branch mismatch")
        require(isinstance(head.get("repo"), dict) and head["repo"].get("full_name") == REPO,
                "Stock source head repository mismatch")
        require(base.get("ref") == "main", "Stock source base branch mismatch")
        require(isinstance(base.get("repo"), dict) and base["repo"].get("full_name") == REPO,
                "Stock source base repository mismatch")
        require("mergeable" in p, "Stock source mergeability missing")
        if p["mergeable"] is True:
            return p
        require(p["mergeable"] is None, "Stock source mergeability not true")
        require(delay is not None, "Stock source mergeability unresolved after bounded checks")
        time.sleep(delay)


def candidate(cmd, main_sha, api, pinned_file, verify_runs):
    authorize(cmd)
    accepted_source(api)
    cmp = api(f"repos/{REPO}/compare/{SOURCE_BASE}...{main_sha}")
    require(cmp.get("status") in ("identical", "ahead") and cmp.get("behind_by") == 0,
            "Stock base not on protected main")
    latest = api(f"repos/{REPO}/actions/runs?head_sha={SOURCE_SHA}&per_page=100")
    require(latest.get("total_count", 101) <= 100, "Ambiguous Stock CI history")
    verify_runs(latest["workflow_runs"], REGISTRY[BATCH])
    for rid, gate in zip(RUNS, GATES):
        run = api(f"repos/{REPO}/actions/runs/{rid}")
        require(run.get("id") == rid and run.get("run_attempt") == 1, "Stock exact source run changed")
        verify_runs([run], {**REGISTRY[BATCH], "gates": [gate]})
        pinned_file(gate[2], SOURCE_SHA, gate[3])
    for path, blob in TESTS:
        pinned_file(path, SOURCE_SHA, blob)
    files = {}
    for canonical, source, blob in SOURCES:
        path = "supabase/migrations/" + source
        data = pinned_file(path, SOURCE_SHA, blob)
        if canonical != source:
            require(data == pinned_file(path, main_sha, blob), "Stock historical source changed on main")
        files[canonical] = data
    return files


def installed(history):
    for canonical, source, _ in SOURCES:
        v, name = canonical[:14], canonical[15:-4]
        require(v not in history or history[v] == name, "Stock version collision")
        require(all(n != name or k == v for k, n in history.items()), "Stock name collision")
        require(source == canonical or source[:14] not in history, "Stock historical alias already present")
    present = [v in history for v in VERSIONS]
    require(all(present) or not any(present), "Partial Stock history: reconcile before retry")
    return all(present)


def expected_pending(cmd, history, pending):
    authorize(cmd)
    require(not installed(history) and list(pending) == list(FILES), "Stock requires exactly three pending versions")


def literals(items):
    return ",".join("'" + x + "'" for x in items)


def catalog_sql(present):
    dep_values = ",".join("('%s')" % x for x in DEPS)
    row_counts = ("jsonb_build_array((select count(*) from private.netprofile_ux1b_inventory),"
                  "(select count(*) from private.netprofile_ux1b_events))") if present else "'[]'::jsonb"
    return f"""SELECT jsonb_build_object(
 'target_ok',current_database()='postgres' AND session_user='postgres' AND NOT pg_is_in_recovery(),
 'base_ok',(select bool_and(to_regclass(s) is not null) from unnest(array[{literals(BASE_RELATIONS)}]) s),
 'dependencies',(select jsonb_object_agg(sig,md5(pg_get_functiondef(to_regprocedure(sig)))) from (values {dep_values}) d(sig)),
 'routines',(select coalesce(jsonb_agg(jsonb_build_object('name',n.nspname||'.'||p.proname,
  'signature',oidvectortypes(p.proargtypes),'hash',md5(p.prosrc),'definer',p.prosecdef,
  'owner',pg_get_userbyid(p.proowner),'settings',p.proconfig,
  'anon',has_function_privilege('anon',p.oid,'execute'),
  'authenticated',has_function_privilege('authenticated',p.oid,'execute')) order by n.nspname,p.proname,p.oid),'[]'::jsonb)
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname||'.'||p.proname in ({literals(FUNCTIONS)})),
 'tables',(select coalesce(jsonb_agg(jsonb_build_object('name',n.nspname||'.'||c.relname,
  'kind',c.relkind,'rls',c.relrowsecurity,'owner',pg_get_userbyid(c.relowner),
  'anon',has_table_privilege('anon',c.oid,'select,insert,update,delete,truncate,references,trigger'),
  'authenticated',has_table_privilege('authenticated',c.oid,'select,insert,update,delete,truncate,references,trigger')) order by c.relname),'[]'::jsonb)
  from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname||'.'||c.relname in ({literals(RELATIONS)})),
 'guard',(select count(*) from pg_trigger where tgrelid=to_regclass('private.netprofile_ux1b_inventory')
   and tgname='netprofile_ux1b_before_publish' and tgtype=23 and tgenabled='O' and not tgisinternal
   and tgfoid=to_regprocedure('private.netprofile_ux1b_publication_guard()')),
 'rows',{row_counts});"""


def validate(c, present):
    require(c.get("target_ok") is True and c.get("base_ok") is True and c.get("dependencies") == DEPS,
            "Stock staging identity or dependency drift")
    if not present:
        require(c.get("routines") == [] and c.get("tables") == [] and c.get("guard") == 0 and c.get("rows") == [],
                "Stock catalog/history mismatch before installation")
        return c
    routines, tables = c.get("routines", []), c.get("tables", [])
    require(len(routines) == len(FUNCTIONS) and {r.get("name") for r in routines} == set(FUNCTIONS), "Stock routine inventory mismatch")
    for r in routines:
        sig, h, definer, auth = FUNCTIONS[r["name"]]
        require((r.get("signature"), r.get("hash"), r.get("definer"), r.get("authenticated")) == (sig, h, definer, auth)
                and r.get("owner") == "postgres" and r.get("settings") == ['search_path=""'] and r.get("anon") is False,
                "Stock routine body or ACL mismatch")
    require(len(tables) == 2 and {t.get("name") for t in tables} == set(RELATIONS)
            and all(t.get("kind") == "r" and t.get("rls") is True and t.get("owner") == "postgres"
                    and t.get("anon") is False and t.get("authenticated") is False for t in tables), "Stock table ACL or RLS mismatch")
    require(c.get("guard") == 1 and c.get("rows") == [0, 0], "Stock publication guard or empty initial state mismatch")
    return c


def state(env, history, cmd, read_json):
    authorize(cmd)
    present = installed(history)
    return {"installed": present, "catalog": validate(read_json(env, catalog_sql(present)), present)}


def rehearse(env, history, files, pending, before, cmd, query, read_json, ledger):
    expected_pending(cmd, history, pending)
    require(list(files) == list(FILES) and ledger(env) == history and state(env, history, cmd, read_json) == before,
            "Stock pre-rehearsal drift")
    sql = "BEGIN;\nSET LOCAL search_path=public,pg_catalog;\n" + "\n".join(files[x].decode("utf-8") for x in FILES)
    sql += "\n" + catalog_sql(True) + "\nROLLBACK;\n"
    expected = {"installed": True, "catalog": validate(json.loads(query(env, sql, label="Stock exact rollback rehearsal")), True)}
    require(ledger(env) == history and state(env, history, cmd, read_json) == before, "Stock rehearsal did not restore baseline")
    return expected


def preserve(expected, after):
    require(expected is not None and after.get("installed") is True and expected == after,
            "Stock APPLY differs from exact rollback rehearsal")
