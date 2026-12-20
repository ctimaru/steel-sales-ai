"""TCI.E.2 immutable staging-only installation. No invocation of the review helper."""
import hashlib
import re
import sss_ops1_super_ai1_tci_e1_adapter as e1
import sss_ops1_super_ai1_runtime_adapter as proof
import super_ai1_e1b2_cutover_contract as cut

REPO = e1.REPO
BATCH = "super-ai1-tci-e2-staging-1802"
PR = 1802
BRANCH = "review/super-ai1-tci-e2-scoped-review"
SOURCE_SHA = "040bca63fa6d1c861f6a375971b2c212668b566f"
MERGE_SHA = "fa929014b616f5e14d8099900b5ffe64ef90f11e"
PACKAGE_PR = 1804
PACKAGE_BRANCH = "review/tci-e2-staging-package"
PACKAGE_SHA = "35028847de3001e0642a7e7b146c80a5e4a9b2e6"
# Keep original generation and current aligned package qualification distinct.
PACKAGE_MERGE_HEAD = "975af7d2efbace1aa1226838be5f55e762c4563b"
VERSION = "20261213135605"
NAME = "super_ai1_tci_e2_scoped_review"
FILE = VERSION + "_" + NAME + ".sql"
PATH = "supabase/staging-only/migrations/" + FILE
SOURCE_PATH = "docs/operations/super-ai1-trusted-contact/scoped-review-candidate.sql"
TEST_PATH = "scripts/maintenance/test_super_ai1_tci_e2_scoped_review.py"
TEST_BLOB = "7ce1fa9dada14b77111b046a612b1dbc3c5d16d1"
BLOB = "ef82a113fe9470db9fb0208357bd1e69b88f2ed2"
DIGEST = "6634b18da98a37a5c7c20d0902ee214b57fa7ef5b2cacb7b4ee2bd0d54622809"
BODY = "ee3f83d43c047b92d140eecedbe95d74"
WORKFLOW = ".github/workflows/super-ai1-tci-e2-disposable.yml"
WORKFLOW_NAME = "SUPER-AI1 TCI.E.2 scoped official contact review"
GATES = [
    [452328018, WORKFLOW_NAME, WORKFLOW, "9c2fb379dd5eb47749b8b6419d36cad2010cfb03"],
    [358887567, "P0 Required Gate", ".github/workflows/p0-required-gate.yml", "80f41478fefc93bd8296187450ad9ef3bccf4e2a"],
]
PACKAGE_GATES = [[*GATES[0][:3], "2e7f6a4645e4b9fbe53d800abadebc3ee4d898b4"], GATES[1]]
RUNS = (49117446147, 49117445962)
PACKAGE_RUNS = (49118003779, 49118003736)
PACKAGE_ALIGNED_GATES = [[*GATES[0][:3], "54e18214445c38f41d171f8046c1fac3647fa433"], GATES[1]]
PACKAGE_ALIGNED_RUNS = (49118994816, 49118994769)
ARTIFACT = 16678280961
ARCHIVE_DIGEST = "sha256:fac15b7dc2448089f9913e1aa325ec29dddff20cd392592ce796c33b6d49a24e"
AUTONOMOUS_AUTH = "super-ai1-tci-e2-registered-main-release-v1"
REGISTRY = {BATCH: dict(pr=PR, branch=BRANCH, accepted_sha=SOURCE_SHA, targets=["staging"], gates=GATES)}
SIG = "private.super_ai1_tci_review_company_contacts(uuid[],boolean)"
require = cut.require
STEPS = ("Exact candidate scope and source checks",
         "Disposable historical staging baseline",
         "Reproduce frozen commercial boundary",
         "Verify installed canonical mailbox dependencies and rollback",
         "Scoped first-party review, atomic denial and canonical resolver",
         "Destroy disposable local database")

def authorize(cmd):
    require(cmd.get("batch") == BATCH and cmd.get("target") == "staging"
            and cmd.get("sha") == SOURCE_SHA and cmd.get("mode") in ("plan", "apply")
            and cmd.get("_authorization") == AUTONOMOUS_AUTH
            and type(cmd.get("admission_pr")) is int and cmd["admission_pr"] > 0
            and isinstance(cmd.get("permit_digest"), str)
            and re.fullmatch(r"[a-f0-9]{64}", cmd["permit_digest"]) is not None
            and (cmd["mode"] == "plan" or
                 (type(cmd.get("plan_job_id")) is int and cmd["plan_job_id"] > 0)),
            "TCI E2 requires exact one-time protected staging admission")

def verify_file(data):
    require(isinstance(data, bytes) and len(data) == 9784
            and hashlib.sha256(data).hexdigest() == DIGEST
            and hashlib.sha1(b"blob " + str(len(data)).encode() + b"\0" + data).hexdigest() == BLOB,
            "TCI E2 immutable SQL mismatch")
    return data

def merged_pr(api, pr, branch, sha, main_sha):
    p = api(f"repos/{REPO}/pulls/{pr}")
    merged = p.get("merge_commit_sha") or ""
    require(p.get("number") == pr and p.get("state") == "closed" and p.get("merged") is True
            and p.get("draft") is False and re.fullmatch(r"[a-f0-9]{40}", merged) is not None
            and p.get("head", {}).get("sha") == sha and p["head"].get("ref") == branch
            and p["head"].get("repo", {}).get("full_name") == REPO
            and p.get("base", {}).get("ref") == "main" and p["base"].get("repo", {}).get("full_name") == REPO,
            "TCI E2 source/package PR must be exactly qualified and merged")
    cmp = api(f"repos/{REPO}/compare/{merged}...{main_sha}")
    require(cmp.get("status") in ("identical", "ahead") and cmp.get("behind_by") == 0,
            "TCI E2 source/package merge not on protected main")
    return merged

def qualify(api, pinned_file, verify_runs, sha, branch, gates, runs):
    scope = dict(accepted_sha=sha, branch=branch, gates=gates)
    latest = api(f"repos/{REPO}/actions/runs?head_sha={sha}&per_page=100")
    require(latest.get("total_count", 101) <= 100, "Ambiguous TCI E2 qualification history")
    verify_runs(latest["workflow_runs"], scope)
    for rid, g in zip(runs, gates):
        run = api(f"repos/{REPO}/actions/runs/{rid}")
        proof.exact_run(run, rid, g[0], g[1], sha, branch, "pull_request", g[2])
        verify_runs([run], {**scope, "gates": [g]})
        pinned_file(g[2], sha, g[3])

def candidate(cmd, main_sha, api, pinned_file, verify_runs):
    authorize(cmd)
    merged = merged_pr(api, PR, BRANCH, SOURCE_SHA, main_sha)
    require(merged == MERGE_SHA, "TCI E2 source merge identity differs")
    pkg_merge = merged_pr(api, PACKAGE_PR, PACKAGE_BRANCH, PACKAGE_MERGE_HEAD, main_sha)
    lineage = api(f"repos/{REPO}/compare/{PACKAGE_SHA}...{PACKAGE_MERGE_HEAD}")
    require(lineage.get("status") == "ahead" and lineage.get("behind_by") == 0,
            "TCI E2 aligned package lost original generator ancestry")
    qualify(api, pinned_file, verify_runs, SOURCE_SHA, BRANCH, GATES, RUNS)
    qualify(api, pinned_file, verify_runs, PACKAGE_SHA, PACKAGE_BRANCH, PACKAGE_GATES, PACKAGE_RUNS)
    qualify(api, pinned_file, verify_runs, PACKAGE_MERGE_HEAD, PACKAGE_BRANCH,
            PACKAGE_ALIGNED_GATES, PACKAGE_ALIGNED_RUNS)
    proof.exact_job(api, PACKAGE_ALIGNED_RUNS[0], "rehearsal", STEPS + (
        "Requalify original immutable staging package after base alignment",))
    proof.exact_job(api, RUNS[0], "rehearsal", STEPS, 151090863873)
    proof.exact_job(api, PACKAGE_RUNS[0], "rehearsal",
        STEPS + ("Generate official staging-only migration from qualified source",
                 "Retain staging-only migration and manifest"), 151092618715)
    artifact = api(f"repos/{REPO}/actions/artifacts/{ARTIFACT}")
    require(artifact.get("id") == ARTIFACT and artifact.get("name") == "tci-e2-staging-review"
            and artifact.get("digest") == ARCHIVE_DIGEST and artifact.get("expired") is False
            and artifact.get("workflow_run", {}).get("id") == PACKAGE_RUNS[0]
            and artifact["workflow_run"].get("head_sha") == PACKAGE_SHA,
            "TCI E2 exact CI artifact provenance missing")
    for sha in (SOURCE_SHA, PACKAGE_SHA, PACKAGE_MERGE_HEAD, merged, pkg_merge, main_sha):
        pinned_file(TEST_PATH, sha, TEST_BLOB)
    data = verify_file(pinned_file(PATH, main_sha, BLOB))
    require(all(data == pinned_file(SOURCE_PATH, sha, BLOB)
                for sha in (SOURCE_SHA, PACKAGE_SHA, PACKAGE_MERGE_HEAD, merged, pkg_merge, main_sha))
            and data == (cut.ROOT / PATH).read_bytes()
            and not (cut.ROOT / "supabase/migrations" / FILE).exists(),
            "TCI E2 frozen source or staging-only location differs")
    return {FILE: data}

def installed(history):
    require(e1.installed(history), "TCI E1 exact dependency missing")
    require(VERSION not in history or history[VERSION] == NAME, "TCI E2 version collision")
    require(all(n != NAME or v == VERSION for v, n in history.items()), "TCI E2 name collision")
    return VERSION in history

def catalog_sql():
    # Keep every E1 catalog and pending-cohort assertion. Exclude only the
    # newly installed signature from its whole-function preservation hash;
    # the new signature is independently checked below. No function invocation.
    prior = e1.catalog_sql().rstrip(";")
    needle = "and p.oid not in(select to_regprocedure(s) from unnest(array["
    require(prior.count(needle) == 1, "TCI E1 catalog contract changed")
    prior = prior.replace(needle,
        "and p.oid is distinct from to_regprocedure(" + cut.lit(SIG) + ") " + needle)
    return """SELECT jsonb_build_object('prior',(""" + prior + """),
      'review',(select jsonb_build_object(
        'body',md5(p.prosrc),'definition',md5(pg_get_functiondef(p.oid)),
        'owner',pg_get_userbyid(p.proowner),'definer',p.prosecdef,
        'acl',p.proacl::text,'volatility',p.provolatile::text,'config',p.proconfig,
        'strict',p.proisstrict,'set_returning',p.proretset,'kind',p.prokind::text,
        'language',l.lanname,'returns',format_type(p.prorettype,null),
        'argnames',p.proargnames,'defaults',pg_get_expr(p.proargdefaults,0),
        'parallel',p.proparallel::text,'leakproof',p.proleakproof,
        'anon',has_function_privilege('anon',p.oid,'execute'),
        'authenticated',has_function_privilege('authenticated',p.oid,'execute'),
        'service',has_function_privilege('service_role',p.oid,'execute'))
        from pg_proc p join pg_language l on l.oid=p.prolang
        where p.oid=to_regprocedure(""" + cut.lit(SIG) + """)));"""

def validate(c, present):
    require(isinstance(c, dict) and set(c) == {"prior", "review"},
            "TCI E2 catalog unavailable")
    prior = e1.validate(c["prior"], True)
    h = c["review"]
    if not present:
        require(h is None, "TCI E2 helper unexpectedly present")
    else:
        require(isinstance(h, dict) and re.fullmatch(r"[a-f0-9]{32}", h.get("definition", "")) is not None
                and {k: v for k,v in h.items() if k != "definition"} == dict(
                    body=BODY,owner="postgres",definer=False,acl="{postgres=X/postgres}",
                    volatility="v",config=['search_path=""'],strict=False,set_returning=False,
                    kind="f",language="plpgsql",returns="jsonb",
                    argnames=["p_contact_ids","p_apply"],defaults="false",
                    parallel="u",leakproof=False,anon=False,authenticated=False,service=False),
                "TCI E2 exact review body, signature or authority drift")
    return dict(prior=prior, review=h)

def state(env, history, cmd, read_json):
    authorize(cmd)
    present = installed(history)
    return dict(installed=present, catalog=validate(read_json(env, catalog_sql()), present))

def expected_pending(cmd, history, pending):
    authorize(cmd)
    require(not installed(history) and pending == [FILE], "TCI E2 requires exactly one new staging migration")

def rehearse(env, history, files, pending, before, cmd, query, read_json, ledger):
    expected_pending(cmd, history, pending)
    require(set(files) == {FILE} and ledger(env) == history
            and state(env, history, cmd, read_json) == before, "TCI E2 pre-rehearsal drift")
    data = verify_file(files[FILE])
    out = query(env, "BEGIN;\nSET LOCAL search_path=public,pg_catalog;\n" + data.decode("utf-8")
                + "\n" + catalog_sql() + "\nROLLBACK;\n", label="TCI E2 exact staging rollback rehearsal")
    rows = cut.runtime.ledger.parse_rows(out)
    require(len(rows) == 1, "TCI E2 rehearsal catalog invalid")
    c = validate(rows[0], True)
    require(c["prior"] == before["catalog"]["prior"],
            "TCI E2 altered unrelated catalog, evidence, contacts or transport")
    require(ledger(env) == history and state(env, history, cmd, read_json) == before,
            "TCI E2 rollback failed to restore baseline")
    return dict(installed=True, catalog=c)

def preserve(expected, after):
    require(expected is not None and after.get("installed") is True and expected == after,
            "TCI E2 APPLY differs from exact rollback rehearsal")
