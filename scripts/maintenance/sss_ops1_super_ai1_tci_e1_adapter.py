"""TCI.E.1 exact staging-only registration. No publication or transport activation.

Reuse the protected owner dispatch and canonical D.1/cutover validation.
Only the four specifically qualified routine definitions may differ.
"""
import copy
import hashlib
import re
import sss_ops1_super_ai1_tci_adapter as tci
import sss_ops1_super_ai1_runtime_adapter as proof
import super_ai1_e1b2_cutover_contract as cut

REPO = tci.REPO
BATCH = "super-ai1-tci-e1-staging-1791"
PR = 1791
BRANCH = "review/super-ai1-tci-e1-trusted-contact-admission"
SOURCE_SHA = "db672c4cc8daec83f43ec19ecc4b567c1f243b03"
VERSION = "20261213120804"
NAME = "super_ai1_tci_e1_trusted_contact"
FILE = VERSION + "_" + NAME + ".sql"
PATH = "supabase/staging-only/migrations/" + FILE
SOURCE_PATH = "docs/operations/super-ai1-trusted-contact/admission-candidate.sql"
TEST_PATH = "scripts/maintenance/test_super_ai1_tci_e1_admission.py"
BLOB = "2b58b14a4a6adbe00c45e803d06c0d4c8024494e"
DIGEST = "0e3e89e11096a7f6107bdfc8370f04d05294a64da49eaf522480a60e53e2f154"
TEST_BLOB = "a8341f483e70a1731d27ceb2a194de3e75d5122c"
WORKFLOW = ".github/workflows/super-ai1-tci-e1-disposable.yml"
GATES = [
    [452226465, "SUPER-AI1 TCI.E.1 trusted supplier admission", WORKFLOW, "10eed4bb2dfc3857aa2c3bfcf5a9d4346c8f7a37"],
    [358887567, "P0 Required Gate", ".github/workflows/p0-required-gate.yml", "7ed61385dce2e63be3ce8ba47a4687d837191cc3"],
]
RUNS = (49107710146, 49107710142)
MAINTENANCE_RUN = 49107710118
QUAL_SHA = "770e77a09e6f3cdc686e74214077670d1e87780b"
QUAL_RUN = 49107367427
QUAL_JOB = 151058957572
QUAL_WORKFLOW_BLOB = "f9a18d03fbf23ac6eba12ec985d67066864819b1"
DISPATCH_WORKFLOW, DISPATCH_AUTH = tci.DISPATCH_WORKFLOW, tci.DISPATCH_AUTH
AUTONOMOUS_AUTH = "super-ai1-tci-e1-registered-main-release-v1"
REGISTRY = {BATCH: dict(pr=PR, branch=BRANCH, accepted_sha=SOURCE_SHA, targets=["staging"], gates=GATES)}
require = cut.require
PICKER = "private.distinta2_supplier_picker_impl(uuid)"
SEARCH = "private.rfqh2_supplier_candidates_impl(uuid,text,integer)"
ELIGIBLE = "private.super_ai1_e1b2_producer_eligible_at(uuid,uuid,uuid,text,boolean)"
RUNTIME_ELIGIBLE = "private.super_ai1_e1b2_producer_eligible_at(uuid, uuid, uuid, text, boolean)"
HELPER = "private.super_ai1_tci_auto_company_contact(uuid,uuid,text)"
# Exact source-derived body and pg_get_functiondef fingerprints. The
# replacement definitions originate from the verified hosted catalog.
OLD = {
    PICKER: ("8bac3047f2bede139e6dca2f8afee3b3", "a26df44703650bfe54379d28d33e0995"),
    SEARCH: ("435a0782bc521f2eb6d034823d718c71", "5eba6de79fe2539153cf8c2b1beacc70"),
    ELIGIBLE: ("bde8ea6266d03cd4dae86279924731a9", "4faaefe941081ba52d01d94e8461fac7"),
}
NEW = {
    PICKER: ("66729bbd5e3b58919a71bb2105291f92", "8248f06e8c24f4a6ec395c63181dc735"),
    SEARCH: ("4c5c2e584bf808a5adf42407a1694042", "aeec9df15cf92bf28c994c7aede01119"),
    ELIGIBLE: ("5e896c157f423af1a39e65134e650433", "ebca29c48dbf7b7e6a4604120c687df5"),
}
HELPER_BODY = "c7ba53cd14bd452808f25b58de65e8fe"
HASH = re.compile(r"[a-f0-9]{32}")
STEPS = ("Exact candidate scope and source checks",
         "Disposable historical staging baseline",
         "Reproduce frozen commercial boundary",
         "Verify installed canonical mailbox dependencies and rollback",
         "Exact shared contact criterion, relational negative cases and rollback",
         "Retain immutable reviewed SQL and manifest",
         "Destroy disposable local database")

def authorize(cmd):
    require(cmd.get("batch") == BATCH and cmd.get("target") == "staging"
            and cmd.get("sha") == SOURCE_SHA and cmd.get("mode") in ("plan", "apply")
            and (cmd.get("_authorization") == DISPATCH_AUTH or
                (cmd.get("_authorization") == AUTONOMOUS_AUTH
                 and type(cmd.get("admission_pr")) is int and cmd["admission_pr"] > 0
                 and isinstance(cmd.get("permit_digest"), str)
                 and re.fullmatch(r"[a-f0-9]{64}", cmd["permit_digest"]) is not None
                 and (cmd.get("mode") == "plan" or
                      (type(cmd.get("plan_job_id")) is int and cmd["plan_job_id"] > 0)))),
            "TCI E1 requires exact protected staging admission")

def verify_file(data):
    require(isinstance(data, bytes) and len(data) == 35786
            and hashlib.sha256(data).hexdigest() == DIGEST
            and hashlib.sha1(b"blob " + str(len(data)).encode() + b"\0" + data).hexdigest() == BLOB,
            "TCI E1 immutable SQL mismatch")
    return data

def candidate(cmd, main_sha, api, pinned_file, verify_runs):
    authorize(cmd)
    p = api(f"repos/{REPO}/pulls/{PR}")
    merged = p.get("merge_commit_sha") or ""
    require(p.get("number") == PR and p.get("state") == "closed" and p.get("merged") is True
            and not p.get("draft") and re.fullmatch(r"[a-f0-9]{40}", merged) is not None
            and p.get("head", {}).get("sha") == SOURCE_SHA and p["head"].get("ref") == BRANCH
            and p["head"].get("repo", {}).get("full_name") == REPO
            and p.get("base", {}).get("ref") == "main" and p["base"].get("repo", {}).get("full_name") == REPO,
            "TCI E1 source PR must be exactly qualified and merged")
    cmp = api(f"repos/{REPO}/compare/{merged}...{main_sha}")
    require(cmp.get("status") in ("identical", "ahead") and cmp.get("behind_by") == 0,
            "TCI E1 source merge not on protected main")
    latest = api(f"repos/{REPO}/actions/runs?head_sha={SOURCE_SHA}&per_page=100")
    require(latest.get("total_count", 101) <= 100, "Ambiguous TCI E1 CI history")
    verify_runs(latest["workflow_runs"], REGISTRY[BATCH])
    for rid, g in zip(RUNS, GATES):
        r = api(f"repos/{REPO}/actions/runs/{rid}")
        proof.exact_run(r, rid, g[0], g[1], SOURCE_SHA, BRANCH, "pull_request", g[2])
        verify_runs([r], {**REGISTRY[BATCH], "gates": [g]})
        pinned_file(g[2], SOURCE_SHA, g[3])
    proof.exact_run(api(f"repos/{REPO}/actions/runs/{MAINTENANCE_RUN}"), MAINTENANCE_RUN,
        438545245, "SSS Maintenance Runner - DE staging", SOURCE_SHA, BRANCH, "pull_request")
    proof.exact_job(api, RUNS[0], "rehearsal",
        STEPS + ("Validate immutable staging-only SQL against qualified source",))
    proof.exact_run(api(f"repos/{REPO}/actions/runs/{QUAL_RUN}"), QUAL_RUN,
        GATES[0][0], GATES[0][1], QUAL_SHA, BRANCH, "pull_request", WORKFLOW)
    proof.exact_job(api, QUAL_RUN, "rehearsal",
        STEPS + ("Materialize reviewed staging-only SQL for protected registration",), QUAL_JOB)
    pinned_file(WORKFLOW, QUAL_SHA, QUAL_WORKFLOW_BLOB)
    pinned_file(TEST_PATH, QUAL_SHA, TEST_BLOB)
    pinned_file(TEST_PATH, SOURCE_SHA, TEST_BLOB)
    data = verify_file(pinned_file(PATH, SOURCE_SHA, BLOB))
    require(data == pinned_file(SOURCE_PATH, QUAL_SHA, BLOB)
            == pinned_file(SOURCE_PATH, SOURCE_SHA, BLOB)
            == pinned_file(PATH, merged, BLOB) == pinned_file(PATH, main_sha, BLOB)
            == (cut.ROOT / PATH).read_bytes(),
            "TCI E1 qualified frozen source changed")
    require(not (cut.ROOT / "supabase/migrations" / FILE).exists(),
            "TCI E1 staging-only SQL in default migrations")
    return {FILE: data}

def installed(history):
    require(tci.installed(history), "TCI D1 exact dependency prerequisite missing")
    require(VERSION not in history or history[VERSION] == NAME, "TCI E1 version collision")
    require(all(n != NAME or v == VERSION for v, n in history.items()), "TCI E1 name collision")
    return VERSION in history

def catalog_sql():
    sigs = ",".join(cut.lit(s) for s in sorted([*OLD, HELPER]))
    boundary = tci.catalog_sql(True).rstrip(";")
    return """SELECT jsonb_build_object(
      'boundary',(""" + boundary + """),
      'targets',(select jsonb_object_agg(v.sig,case when p.oid is null then null else jsonb_build_object(
        'body',md5(p.prosrc),'definition',md5(pg_get_functiondef(p.oid)),
        'oid',case when v.sig='""" + HELPER + """' then null else p.oid::text end,
        'owner',pg_get_userbyid(p.proowner),'definer',p.prosecdef,
        'acl',p.proacl::text,'volatility',p.provolatile::text,'config',p.proconfig,
        'strict',p.proisstrict,'set_returning',p.proretset,'kind',p.prokind::text,
        'language',l.lanname,'returns',format_type(p.prorettype,null),
        'anon',has_function_privilege('anon',p.oid,'execute'),
        'authenticated',has_function_privilege('authenticated',p.oid,'execute'),
        'service',has_function_privilege('service_role',p.oid,'execute')) end)
        from unnest(array[""" + sigs + """]) v(sig)
        left join pg_proc p on p.oid=to_regprocedure(v.sig) left join pg_language l on l.oid=p.prolang),
      'unaffected',(select md5(coalesce(string_agg(n.nspname||'.'||p.proname||':'||pg_get_functiondef(p.oid)
        ||':'||coalesce(p.proacl::text,''),'|' order by n.nspname,p.proname,oidvectortypes(p.proargtypes)),'')) from pg_proc p
        join pg_namespace n on n.oid=p.pronamespace where p.prokind='f'
        and n.nspname in ('private','public','rfqh_secure','rfqh_assisted_private','industrial_service_private')
        and p.oid not in(select to_regprocedure(s) from unnest(array[""" + sigs + """]) s where to_regprocedure(s) is not null)),
      'policies',(select md5(coalesce(string_agg(to_jsonb(p)::text,'|' order by p.schemaname,p.tablename,p.policyname),'')) from pg_policies p),
      'triggers',(select md5(coalesce(string_agg(pg_get_triggerdef(t.oid)||':'||t.tgenabled::text,'|' order by t.oid),'')) from pg_trigger t where not t.tgisinternal),
      'data_fingerprints',jsonb_build_array(
        (select md5(coalesce(string_agg(to_jsonb(x)::text,'|' order by x.company_id,x.email),'')) from private.netcontact1_verified_company_mailboxes x),
        (select md5(coalesce(string_agg(to_jsonb(x)::text,'|' order by x.id),'')) from public.network_contacts x),
        (select md5(coalesce(string_agg(to_jsonb(x)::text,'|' order by x.id),'')) from public.network_data_assertions x),
        (select md5(coalesce(string_agg(to_jsonb(x)::text,'|' order by x.id),'')) from public.network_data_governance_events x)),
      'pilot',(select jsonb_build_object(
        'matched',count(*),'companies',count(distinct m.company_id),
        'first_party',count(*) filter(where a.asserted_value->>'evidence_scope'='first_party_exact'),
        'third_party',count(*) filter(where a.asserted_value->>'evidence_scope'='third_party_exact'))
        from private.netcontact1_verified_company_mailboxes m
        join public.network_companies c on c.id=m.company_id
        join public.network_data_assertions a on a.id=m.source_assertion_id
        join public.network_contacts nc on nc.company_id=m.company_id and nc.email=m.email
        join public.network_data_assertions src on src.id=nc.source_assertion_id
        where m.company_id in ('51000000-0000-5000-8000-000000000001',
          '51100000-0000-5000-8000-000000000001','51100000-0000-5000-8000-000000000002')
        and c.country_code='IT' and c.publication_status='published' and c.archived_at is null
        and m.revoked_at is null and a.review_state='accepted'
        and a.entity_id=m.company_id and a.asserted_value->>'email'=m.email
        and a.source_reference=m.source_reference and src.entity_id=m.company_id
        and src.asserted_value->>'verification_assertion_id'=a.id::text
        and src.source_reference=m.source_reference and nc.source_reference=m.source_reference
        and nc.publication_status='pending_review' and nc.archived_at is null
        and nc.verification_status='unverified' and nc.privacy_reviewed_at is null
        and nc.privacy_reviewed_by is null and nc.privacy_review_actor_type is null
        and not exists(select 1 from public.buyer_rfq_email_suppressions s where s.email_normalized=m.email))
    );"""

def validate_targets(targets, present):
    require(set(targets) == {*OLD, HELPER}, "TCI E1 target inventory mismatch")
    for sig, hashes in (NEW if present else OLD).items():
        a = targets[sig]
        reviewed = sig != ELIGIBLE
        expected = dict(body=hashes[0], definition=hashes[1], owner="postgres",
            definer=reviewed, acl="{postgres=X/postgres,authenticated=X/postgres}" if reviewed else "{postgres=X/postgres}",
            volatility="s", config=['search_path=""'], strict=False, set_returning=False,
            kind="f", language="plpgsql", returns="jsonb" if reviewed else "boolean",
            anon=False, authenticated=reviewed, service=False)
        require(isinstance(a, dict) and isinstance(a.get("oid"), str) and a["oid"].isdigit()
                and {k: v for k, v in a.items() if k != "oid"} == expected,
                "TCI E1 exact consumer definition or ACL drift: " + sig)
    h = targets[HELPER]
    if not present:
        require(h is None, "TCI E1 helper unexpectedly present")
    else:
        require(isinstance(h, dict) and HASH.fullmatch(h.get("definition", "")) is not None
            and {k: v for k, v in h.items() if k != "definition"} == dict(
                body=HELPER_BODY, oid=None, owner="postgres", definer=False,
                acl="{postgres=X/postgres}", volatility="s", config=['search_path=""'],
                strict=False, set_returning=False, kind="f", language="sql",
                returns="boolean", anon=False, authenticated=False, service=False),
            "TCI E1 helper exact body or authority drift")

def validate(c, present):
    require(isinstance(c, dict), "TCI E1 catalog unavailable")
    validate_targets(c["targets"], present)
    require(c["pilot"] == dict(matched=3, companies=3, first_party=2, third_party=1)
            and c["boundary"]["registry"]["rows"] == 3,
            "TCI E1 requires the exact still-pending evidence cohort")
    for k in ("unaffected", "policies", "triggers"):
        require(isinstance(c[k], str) and HASH.fullmatch(c[k]), "Missing TCI E1 preservation fingerprint")
    require(len(c["data_fingerprints"]) == 4 and all(HASH.fullmatch(x) for x in c["data_fingerprints"]),
            "Missing TCI E1 data fingerprints")

    # Validate all original boundary metadata and all six D.1 dependencies.
    # Explicitly verify the actual changed body/definition in every catalog
    # representation before projecting only the three qualified differences
    # onto the previous contract. Never project an unverified body or ACL.
    b = copy.deepcopy(c["boundary"])
    commercial = b["commercial"]
    # The scoped eligibility routine belongs to the separate private runtime
    # inventory, not the 49-entry boundary inventory. Validate both catalogs.
    for sig in (PICKER, SEARCH):
        hashes = (NEW if present else OLD)[sig]
        require(commercial["functions"][sig]["body"] == hashes[0],
                "TCI E1 inconsistent boundary body: " + sig)
    runtime = commercial["core"]["runtime"][RUNTIME_ELIGIBLE]
    storage = commercial["core"]["storage"]["routines"][RUNTIME_ELIGIBLE]
    hashes = (NEW if present else OLD)[ELIGIBLE]
    require(runtime["body"] == hashes[0] and runtime["definition"] == hashes[1]
            and storage["hash"] == hashes[1] and storage["safe"] is True,
            "TCI E1 inconsistent private runtime definition")
    for sig in (PICKER, SEARCH):
        commercial["functions"][sig]["body"] = OLD[sig][0]
    runtime["body"], runtime["definition"] = OLD[ELIGIBLE]
    storage["hash"] = OLD[ELIGIBLE][1]
    # The exact three pending records were added after D.1 installation.
    # The real count and full fingerprints are checked above and preserved.
    b["registry"]["rows"] = 0
    preserved = tci.validate(b, True)
    # Whole-function fingerprints in the previous contract include the
    # authorized delta. Replace ONLY those with the narrower fingerprint
    # that excludes the four exact signatures; all other fields are kept.
    del preserved["unchanged_functions"]
    del preserved["commercial"]["core"]["storage"]["legacy_hash"]
    return dict(targets=c["targets"], preserved=preserved, pilot=c["pilot"],
        registry_rows=3, unaffected=c["unaffected"], policies=c["policies"],
        triggers=c["triggers"], data_fingerprints=c["data_fingerprints"])

def state(env, history, cmd, read_json):
    authorize(cmd)
    present = installed(history)
    return dict(installed=present, catalog=validate(read_json(env, catalog_sql()), present))

def expected_pending(cmd, history, pending):
    authorize(cmd)
    require(not installed(history) and pending == [FILE], "TCI E1 requires exactly one new staging migration")

def rehearse(env, history, files, pending, before, cmd, query, read_json, ledger):
    expected_pending(cmd, history, pending)
    require(set(files) == {FILE} and ledger(env) == history
            and state(env, history, cmd, read_json) == before, "TCI E1 pre-rehearsal drift")
    data = verify_file(files[FILE])
    out = query(env, "BEGIN;\nSET LOCAL search_path=public,pg_catalog;\n" + data.decode("utf-8")
                + "\n" + catalog_sql() + "\nROLLBACK;\n", label="TCI E1 exact staging rollback rehearsal")
    rows = cut.runtime.ledger.parse_rows(out)
    require(len(rows) == 1, "TCI E1 rehearsal catalog invalid")
    c = validate(rows[0], True)
    old = before["catalog"]
    require({k: v for k, v in old.items() if k != "targets"} ==
            {k: v for k, v in c.items() if k != "targets"}
            and all(old["targets"][s]["oid"] == c["targets"][s]["oid"] for s in OLD),
            "TCI E1 altered unrelated catalog, evidence, data or routine identities")
    require(ledger(env) == history and state(env, history, cmd, read_json) == before,
            "TCI E1 rollback failed to restore baseline")
    return {"installed": True, "catalog": c}

def preserve(expected, after):
    require(expected is not None and after.get("installed") is True and expected == after,
            "TCI E1 APPLY differs from exact rollback rehearsal")
