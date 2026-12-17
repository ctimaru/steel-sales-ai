#!/usr/bin/env python3
"""Identity staging-only PLAN/APPLY with independent review by default.
Single-founder acceptance is a separately recorded, exact-scope governance
path for the two registered releases, not an independent review.
No production scope or AI activation.
"""
from __future__ import annotations

import hashlib
import json
import re
from datetime import datetime, timezone

IDENTITY_SHA = "ec7c6a4123c4bb43d217748a565fba50a9c84d58"
RECOVERY_SHA = "3c11a1973528e8a44fa9c516ef1b246f5ef2c6b0"
RECOVERY_BLOB = "b7c0243dbef1621fd06e59dbff3818f5d0d42de5"
RECOVERY_PATH = "supabase/review/company_identity_b6b1_staging_baseline.sql"
RECOVERY_VERSION = "20261205133136"
RECOVERY_NAME = "company_identity_b6b1_staging_baseline"
RECOVERY_FILE = RECOVERY_VERSION + "_" + RECOVERY_NAME + ".sql"
RECOVERY_OFFICIAL_PATH = "supabase/staging-only/migrations/" + RECOVERY_FILE
RECOVERY_SHA256 = "2a874de58d6250f0b463ee3c8a6c2a4de6f7da3e1d6ed0e578e15c92727db638"
RECOVERY_GENERATION_RUN = 47525451956
REPO = "ctimaru/steel-sales-ai"
RECOVERY = "identity-recovery-1720"
ENGINE = "identity-engine-1717"
MIGRATIONS = (
    ("20261204155137_company_identity_b1_crosswalk.sql", "5ed3ceab6356a4d4efc685be2d4a97fd46b03967"),
    ("20261204160651_company_identity_b23_owner_corrections.sql", "926b07677e1c0b2be9b49306851bb232e144e536"),
    ("20261204161844_company_identity_b4_evidence.sql", "5adbd333966dcf31c2df20b8d6781b1b4345a19b"),
    ("20261204163748_company_identity_b4b_shared_budget.sql", "bd2fd08d37cc6c16da242129a047fe7ac1939544"),
    ("20261204165530_company_identity_b5a_governed_update.sql", "ee975bc45259eb3b4f635cafe76a04da1aa2929e"),
    ("20261205105950_company_identity_b5b_claim_refresh.sql", "4a00115e1b56c0c1051320f700198fef6c00997e"),
)
# Evidence run IDs, not owner approval or executable release authorization.
GATES = {
    RECOVERY: ((358887567, 47523698868), (442012456, 47523698991)),
    ENGINE: ((388781003, 47513588471), (441083382, 47513588460),
             (441100424, 47513588457), (441113084, 47513588497),
             (358887567, 47513588490), (413547487, 47513588475),
             (379598113, 47513588467), (431857632, 47513588468)),
}
RELEASES = {
    RECOVERY: (1720, "feat/identity-b6b1-selective-recovery", RECOVERY_SHA),
    ENGINE: (1717, "feat/sss-consolidation1-a4b4-evidence-verification", IDENTITY_SHA),
}
TABLES = ("private.net_pipeline1b2_publication_ledger", "private.net_it_auto2_discards")
ROUTINES = ("private.company_ux2c1_require_owner(uuid,uuid)",
            "private.company_ux2c1_decision_immutable_guard()",
            "private.net_it_legal_name_quality_ok(text)", "private.net_vat1_it_vat_ok(text)")
ROUTINE_SIGNATURES = {
    ROUTINES[0]: ("168b6e7ea4fbc844795143598b203a8d", True, "s"),
    ROUTINES[1]: ("9a7ef8556d13e6a3b8081f69d0b01736", False, "v"),
    ROUTINES[2]: ("a452bc8d4d7c1a43fe9a415e28b6856e", False, "i"),
    ROUTINES[3]: ("395952ac869ebd3bab9b3e95cc0e1335", False, "i"),
}
SECONDARY = ("public.network_company_discovery_candidates", "public.network_companies",
             "private.net_it_auto2_evidence", "public.organization_memberships",
             "public.organization_network_company_links", "public.network_company_claims")
SECONDARY_ROUTINES = ("private.m7_user_can_manage_network_company(uuid,uuid)", "auth.uid()")
IDENTITY_TABLES = tuple("private.company_identity_" + x for x in (
    "owner_corrections", "owner_decisions", "b4_assessments", "b4b_requests", "b4b_advisories",
    "b5a_transitions", "b5b_refresh_requests", "b5b_refresh_dispatches", "b5b_refresh_results"))
PUBLIC_FACADES = (
    "public.company_identity_b1_resolve(uuid)",
    "public.company_identity_b23_submit(uuid,uuid,uuid,text,text,text,text,text,text)",
    "public.company_identity_b23_decide(uuid,uuid,uuid,uuid,text,text)",
    "public.company_identity_b23_list(uuid,uuid,integer,uuid)",
    "public.company_identity_b5b_request(uuid,uuid,uuid,uuid)",
    "public.company_identity_b5b_list(uuid,uuid,integer,uuid)",
)
AUTH_IMPLS = tuple(x.replace("public.","private.").replace("(","_impl(") for x in PUBLIC_FACADES)
GATE_NAMES = {
    358887567: "P0 Required Gate",
    442012456: "IDENTITY B6.B2 - selective recovery rehearsal",
    388781003: "UI-SYSTEM2 Action Contrast Guard",
    441083382: "COMPANY-IDENTITY B1 — Canonical crosswalk acceptance",
    441100424: "COMPANY-IDENTITY B2/B3 — Owner correction and ledger",
    441113084: "COMPANY-IDENTITY B4 — Evidence verification acceptance",
    413547487: "NET-UX-FILTERS1 Chrome Responsive Acceptance",
    379598113: "PERF2.1 Mobile UX & Payload Acceptance",
    431857632: "COMPANY-UX2 Chrome Responsive Acceptance",
}
REGISTRY = {
    key: {"pr": pr, "branch": branch, "accepted_sha": sha, "targets": ["staging"]}
    for key, (pr, branch, sha) in RELEASES.items()
}


def versions_for(batch):
    require(batch in RELEASES, "Unknown Identity batch")
    return (RECOVERY_VERSION,) if batch == RECOVERY else tuple(name[:14] for name, _ in MIGRATIONS)


BUDGET_VERSION = "20261204152647"
BUDGET_NAME = "net_eu_engine1_g2b_ai_budget"


def require(ok, message):
    if not ok:
        raise ValueError(message)


def verify_blob(data, expected):
    require(isinstance(data, bytes), "Expected raw file bytes")
    actual = hashlib.sha1(b"blob " + str(len(data)).encode() + b"\0" + data).hexdigest()
    require(actual == expected, "Identity file blob drift")


def verify_files(batch, files):
    expected = dict(MIGRATIONS) if batch == ENGINE else {RECOVERY_PATH: RECOVERY_BLOB}
    require(batch in RELEASES and tuple(files) == tuple(expected), "Wrong ordered Identity file scope")
    for path, digest in expected.items():
        verify_blob(files[path], digest)


def verify_evidence(batch, records):
    """Check frozen historic evidence; live acceptance must also pin definitions
    and check the latest run via the protected runner before authorization."""
    require(batch in RELEASES, "Unknown Identity batch")
    _, branch, sha = RELEASES[batch]
    expected = dict(GATES[batch])
    found = {}
    for run in records:
        wid = run.get("workflow_id")
        if wid not in expected:
            continue
        require(wid not in found, "Ambiguous Identity evidence")
        require(run.get("id") == expected[wid] and run.get("head_sha") == sha
                and run.get("head_branch") == branch and run.get("event") == "pull_request"
                and run.get("repository", {}).get("full_name") == REPO
                and run.get("head_repository", {}).get("full_name") == REPO
                and run.get("status") == "completed" and run.get("conclusion") == "success",
                "Identity evidence not exact or green")
        found[wid] = run
    require(set(found) == set(expected), "Missing Identity evidence")


def migration_phase(history):
    require(history.get(BUDGET_VERSION) == BUDGET_NAME, "Shared budget prerequisite missing")
    present = []
    for name, _ in MIGRATIONS:
        version = name[:14]
        if version in history:
            require(history[version] == name[15:-4], "Identity migration history collision")
            present.append(version)
    require(len(present) in (0, len(MIGRATIONS)), "Partial Identity history; reconcile")
    return "installed" if present else "missing"


def _quoted(values):
    # All identifiers supplied here are frozen constants, not operator inputs.
    return ",".join("'" + value + "'" for value in values)


def catalog_sql(*, recovered=False, installed=False):
    """One read-only inventory; no rows of business data or raw definitions."""
    relations = _quoted(TABLES)
    routines = _quoted(ROUTINES)
    # Exact constant identifiers only; never interpolate command-provided SQL.
    emptiness = (" AND ".join("NOT EXISTS (SELECT 1 FROM "+t+")"
                  for t in TABLES + (IDENTITY_TABLES if installed else ()))
                 if recovered else "true")
    return f"""
SELECT jsonb_build_object(
 'target_ok', current_database()='postgres' AND session_user='postgres'
   AND current_user='postgres' AND NOT pg_is_in_recovery(),
 'recovery_tables', (SELECT coalesce(jsonb_object_agg(x,
   CASE WHEN c.oid IS NULL THEN NULL ELSE jsonb_build_object(
   'rls',c.relrowsecurity,'owner',pg_get_userbyid(c.relowner),
   'private_acl', NOT EXISTS (SELECT 1 FROM unnest(ARRAY['anon','authenticated','service_role']) r
   WHERE has_table_privilege(r,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')),
   'constraints',(SELECT count(*) FROM pg_constraint WHERE conrelid=c.oid)) END),'{{}}'::jsonb)
   FROM unnest(ARRAY[{relations}]) x LEFT JOIN pg_class c ON c.oid=to_regclass(x)),
 'recovery_routines', (SELECT coalesce(jsonb_object_agg(x,
   CASE WHEN p.oid IS NULL THEN NULL ELSE jsonb_build_object(
   'owner',pg_get_userbyid(p.proowner),
   'body_md5',md5(p.prosrc),'definer',p.prosecdef,'volatility',p.provolatile,
   'fixed_path',p.proconfig=ARRAY['search_path=""'],
   'private_acl',NOT EXISTS (SELECT 1 FROM unnest(ARRAY['anon','authenticated','service_role']) r
   WHERE has_function_privilege(r,p.oid,'EXECUTE'))) END),'{{}}'::jsonb)
   FROM unnest(ARRAY[{routines}]) x LEFT JOIN pg_proc p ON p.oid=to_regprocedure(x)),
 'secondary', (SELECT count(*) FROM unnest(ARRAY[{_quoted(SECONDARY)}]) x WHERE to_regclass(x) IS NOT NULL)
   + (SELECT count(*) FROM unnest(ARRAY[{_quoted(SECONDARY_ROUTINES)}]) x WHERE to_regprocedure(x) IS NOT NULL),
 'identity_tables', (SELECT count(*) FROM unnest(ARRAY[{_quoted(IDENTITY_TABLES)}]) x WHERE to_regclass(x) IS NOT NULL),
 'identity_table_safe', (SELECT count(*) FROM unnest(ARRAY[{_quoted(IDENTITY_TABLES)}]) x
   JOIN pg_class c ON c.oid=to_regclass(x) WHERE c.relrowsecurity
   AND pg_get_userbyid(c.relowner)='postgres'
   AND NOT EXISTS (SELECT 1 FROM unnest(ARRAY['anon','authenticated','service_role']) r
   WHERE has_table_privilege(r,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'))
   AND EXISTS(SELECT 1 FROM pg_trigger t WHERE t.tgrelid=c.oid AND NOT t.tgisinternal
     AND t.tgname LIKE '%immutable%' AND t.tgenabled IN ('O','A'))),
 'identity_public', (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='public' AND p.proname LIKE 'company_identity_%'),
 'identity_public_safe', (SELECT count(*) FROM unnest(ARRAY[{_quoted(PUBLIC_FACADES)}]) x
   JOIN pg_proc p ON p.oid=to_regprocedure(x)
   WHERE NOT p.prosecdef AND p.proconfig=ARRAY['search_path=""']
   AND has_function_privilege('authenticated',p.oid,'EXECUTE')
   AND NOT has_function_privilege('anon',p.oid,'EXECUTE')
   AND NOT has_function_privilege('service_role',p.oid,'EXECUTE')),
 'identity_private_unsafe', (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='private' AND p.proname LIKE 'company_identity_%'
   AND (has_function_privilege('anon',p.oid,'EXECUTE') OR has_function_privilege('service_role',p.oid,'EXECUTE')
    OR (has_function_privilege('authenticated',p.oid,'EXECUTE')
      AND p.oid NOT IN (SELECT to_regprocedure(x)::oid FROM unnest(ARRAY[{_quoted(AUTH_IMPLS)}]) x WHERE to_regprocedure(x) IS NOT NULL)))),
 'budget_purpose', EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid=to_regclass('private.net_eu_engine1_ai_trials')
   AND attname='purpose' AND NOT attisdropped AND attnotnull),
 'empty_new_ledgers', ({emptiness}),
 'budget_closed', ((SELECT count(*)=1 FROM private.net_eu_engine1_ai_policy WHERE singleton AND NOT enabled AND active_trial IS NULL AND NOT overrun)
   AND NOT EXISTS (SELECT 1 FROM private.net_eu_engine1_ai_trials)
   AND NOT EXISTS (SELECT 1 FROM private.net_eu_engine1_ai_reservations)
   AND NOT EXISTS (SELECT 1 FROM private.net_eu_engine1_ai_policy_events))
);
"""


def validate_catalog(batch, history, state):
    require(batch in RELEASES, "Unknown Identity batch")
    require(state.get("target_ok") is True and state.get("secondary") == 8 and state.get("budget_closed") is True,
            "Identity target or secondary dependencies invalid")
    phase = migration_phase(history)
    tables, routines = state["recovery_tables"], state["recovery_routines"]
    require(set(tables) == set(TABLES) and set(routines) == set(ROUTINES),
            "Incomplete recovery inventory")
    present = sum(value is not None for value in (*tables.values(), *routines.values()))
    require(present in (0, 6), "Partial recovery catalog; reconcile")
    require(RECOVERY_VERSION not in history or history[RECOVERY_VERSION] == RECOVERY_NAME,
            "Recovery version/name collision")
    require((present == 6) == (RECOVERY_VERSION in history), "Recovery catalog/history mismatch")
    if present:
        for index, name in enumerate(TABLES):
            v = tables[name]
            require(v["rls"] is True and v["private_acl"] is True and v["owner"] == "postgres"
                    and v["constraints"] == (4, 5)[index], "Recovery table fence drift")
        for name, v in routines.items():
            require(v["private_acl"] is True and v["owner"] == "postgres" and v["fixed_path"] is True
                    and (v["body_md5"],v["definer"],v["volatility"]) == ROUTINE_SIGNATURES[name],
                    "Recovery routine fence drift")
    require(state.get("identity_tables") == (len(IDENTITY_TABLES) if phase == "installed" else 0),
            "Identity catalog/history mismatch")
    installed = phase == "installed"
    require(state.get("identity_table_safe") == (len(IDENTITY_TABLES) if installed else 0)
            and state.get("identity_public") == (len(PUBLIC_FACADES) if installed else 0)
            and state.get("identity_public_safe") == (len(PUBLIC_FACADES) if installed else 0)
            and state.get("identity_private_unsafe") == 0
            and state.get("budget_purpose") is installed
            and state.get("empty_new_ledgers") is True,
            "Identity security/default-closed catalog drift")
    if batch == ENGINE:
        require(present == 6, "Recovery must be verified before Identity")
    else:
        require(phase == "missing", "Recovery cannot run after Identity installation")
    return {"recovery": "present" if present else "missing", "identity": phase,
            "catalog": state}


def authorize(batch, target, mode):
    """Only registered staging batches; generic OPS1 requires an actual PLAN receipt for APPLY."""
    require(batch in RELEASES and target == "staging" and mode in ("plan","apply"),
            "Identity candidate is staging only")


OWNER_LOGIN = "ctimaru"
OWNER_ID = 22219219
OWNER_ACCEPTANCE_TOKEN = "SINGLE_FOUNDER_NO_INDEPENDENT_REVIEW"
OWNER_ACCEPTANCE_TTL = 86400


def acceptance_reference(cmd):
    """Receipt-visible provenance, never a claim of independent review."""
    cid = cmd.get("owner_acceptance_id")
    if cid is None:
        return {"method": "independent_review"}
    require(cmd.get("batch") in RELEASES and cmd.get("target") == "staging"
            and type(cid) is int and 0 < cid < 10**16,
            "Invalid single-founder acceptance reference")
    return {"method": "single_founder", "comment_id": cid}


def verify_owner_acceptance(cmd, main_sha, pr, api, now=None):
    ref = acceptance_reference(cmd)
    require(ref["method"] == "single_founder", "Single-founder acceptance missing")
    number, _, sha = RELEASES[cmd["batch"]]
    require(re.fullmatch(r"[a-f0-9]{40}", main_sha) is not None
            and cmd["sha"] == sha and pr["number"] == number
            and pr.get("user", {}).get("login") == OWNER_LOGIN
            and pr.get("user", {}).get("id") == OWNER_ID,
            "Single-founder scope or ownership changed")
    cid = ref["comment_id"]
    # The caller already authenticated and re-read the separate live owner
    # issue_comment event; do not allow that command to stand in for acceptance.
    command_id = cmd.get("_owner_command_id")
    require(type(command_id) is int and command_id > 0 and command_id != cid
            and isinstance(cmd.get("_owner_command_created"), str),
            "Separate authenticated owner command required")
    c = api(f"repos/{REPO}/issues/comments/{cid}")
    expected = f"SSS_OPS1_ACCEPT staging {cmd['batch']} {sha} {main_sha} {OWNER_ACCEPTANCE_TOKEN}"
    require(c.get("id") == cid
            and c.get("issue_url") == f"https://api.github.com/repos/{REPO}/issues/{number}"
            and c.get("body") == expected and c.get("author_association") == "OWNER"
            and c.get("user", {}).get("login") == OWNER_LOGIN
            and c.get("user", {}).get("id") == OWNER_ID
            and c.get("created_at") == c.get("updated_at")
            and isinstance(c.get("created_at"), str),
            "Single-founder acceptance missing, edited, or wrong scope")
    try:
        created = datetime.fromisoformat(c["created_at"].replace("Z","+00:00"))
        command_at = datetime.fromisoformat(cmd["_owner_command_created"].replace("Z","+00:00"))
        current = now or datetime.now(timezone.utc)
        valid = (0 < (command_at-created).total_seconds() <= OWNER_ACCEPTANCE_TTL
                 and 0 <= (current-created).total_seconds() <= OWNER_ACCEPTANCE_TTL
                 and command_at <= current)
    except (ValueError,TypeError):
        valid = False
    require(valid, "Single-founder acceptance expired or not prior to command")
    # Explicitly reject unresolved inline review findings as well as the
    # active CHANGES_REQUESTED reviews checked by the common gate.
    query = """query($number:Int!) {
      repository(owner:"ctimaru",name:"steel-sales-ai") {
        pullRequest(number:$number) {
          reviewThreads(first:100) { pageInfo { hasNextPage } nodes { isResolved } }
        }
      }
    }"""
    result = api("graphql","-f","query="+query,"-F","number="+str(number))
    threads = result.get("data",{}).get("repository",{}).get("pullRequest",{}).get("reviewThreads",{})
    require(threads.get("pageInfo",{}).get("hasNextPage") is False
            and isinstance(threads.get("nodes"),list)
            and all(x.get("isResolved") is True for x in threads["nodes"]),
            "Unresolved or ambiguous Identity review threads")


def verify_release_acceptance(cmd, main_sha, pr, api):
    number, _, sha = RELEASES[cmd["batch"]]
    reviews = api(f"repos/{REPO}/pulls/{number}/reviews?per_page=100")
    require(isinstance(reviews, list) and len(reviews) < 100, "Ambiguous review history")
    latest = {}
    for review in sorted(reviews, key=lambda x: (x.get("submitted_at") or "", x.get("id",0))):
        login = review.get("user",{}).get("login")
        if login and login != pr.get("user",{}).get("login") and review.get("state") in (
                "APPROVED","CHANGES_REQUESTED","DISMISSED"):
            latest[login] = review
    require(not any(x.get("state") == "CHANGES_REQUESTED" for x in latest.values()),
            "Outstanding Identity changes requested")
    if acceptance_reference(cmd)["method"] == "single_founder":
        verify_owner_acceptance(cmd, main_sha, pr, api)
    else:
        require(any(x.get("state") == "APPROVED" and x.get("commit_id") == sha for x in latest.values()),
                "Independent exact-head Identity review required")


def candidate(cmd, main_sha, pr, api, pinned_file):
    """Called only by protected OPS1 after live owner event validation."""
    batch = cmd["batch"]
    authorize(batch, cmd["target"], cmd["mode"])
    number, branch, sha = RELEASES[batch]
    require(cmd["sha"] == sha and pr["number"] == number and pr["state"] == "open"
            and not pr["draft"] and not pr["merged"], "Identity release not accepted")
    verify_release_acceptance(cmd, main_sha, pr, api)
    # Resolve exact workflow ID to its named definition at the immutable accepted SHA.
    paths = {}
    for wid, _ in GATES[batch]:
        w = api(f"repos/{REPO}/actions/workflows/{wid}")
        path = w.get("path","")
        require(w.get("id") == wid and w.get("name") == GATE_NAMES[wid]
                and re.fullmatch(r"[.]github/workflows/[A-Za-z0-9_.-]+[.]ya?ml",path),
                "Identity workflow identity drift")
        f = api(f"repos/{REPO}/contents/{path}?ref={sha}")
        require(f.get("type") == "file" and re.fullmatch(r"[a-f0-9]{40}",f.get("sha","")),
                "Missing exact workflow definition")
        pinned_file(path,sha,f["sha"])
        paths[wid] = path
    require(len(set(paths.values())) == len(paths), "Duplicate workflow path")
    result = api(f"repos/{REPO}/actions/runs?head_sha={sha}&per_page=100")
    require(result["total_count"] <= 100, "Ambiguous Identity CI")
    latest_runs = {}
    for run in sorted(result["workflow_runs"],key=lambda x: (x.get("created_at",""),x.get("run_attempt",0),x.get("id",0))):
        wid = run.get("workflow_id")
        if wid in paths and run.get("name") == GATE_NAMES[wid] and run.get("path","").split("@",1)[0] == paths[wid]:
            latest_runs[wid] = run
    verify_evidence(batch,latest_runs.values())
    if batch == RECOVERY:
        source = pinned_file(RECOVERY_PATH,sha,RECOVERY_BLOB)
        official = pinned_file(RECOVERY_OFFICIAL_PATH,main_sha,RECOVERY_BLOB)
        require(official == source and hashlib.sha256(official).hexdigest() == RECOVERY_SHA256,
                "CLI-generated recovery migration drift")
        return {RECOVERY_FILE: official}
    files = {name: pinned_file("supabase/migrations/"+name,sha,blob) for name,blob in MIGRATIONS}
    verify_files(batch,files)
    return files


def state(env, history, cmd, read_json):
    authorize(cmd["batch"],cmd["target"],cmd["mode"])
    # All catalog checks are read-only; the generic runner repeats these around PLAN.
    recovered = RECOVERY_VERSION in history
    installed = migration_phase(history) == "installed"
    return validate_catalog(cmd["batch"],history,
                            read_json(env,catalog_sql(recovered=recovered,installed=installed)))


def expected_pending(batch, history, pending):
    require(batch in RELEASES, "Unknown Identity batch")
    wanted = [RECOVERY_FILE] if batch == RECOVERY else [name for name, _ in MIGRATIONS]
    require(not any(name[:14] in history for name in wanted) and list(pending)==wanted,
            "Identity requires exact entirely pending batch; no replay or partial repair")


def rehearse(env, history, files, pending, before, cmd, query, read_json, ledger):
    """DDL is rehearsed inside a transaction, never committed here.
    The same final catalog acceptance is used for rehearsal and actual APPLY.
    No fixture, source fetch, pilot, or business-row write is executed.
    """
    expected_pending(cmd["batch"],history,pending)
    require(ledger(env)==history and state(env,history,cmd,read_json)==before,
            "Identity state drift before rehearsal")
    future = dict(history)
    future.update({name[:14]:name[15:-4] for name in pending})
    statements = []
    for name in pending:
        sql=files[name].decode("utf-8")
        require(not re.search(r"(?mi)^\s*(BEGIN|COMMIT|ROLLBACK|ABORT|START TRANSACTION)\s*;\s*$|^\s*\\[!a-z]",sql),
                "Identity migration escapes rehearsal transaction")
        statements.append(sql)
    actual = query(env,"BEGIN;\nSET LOCAL search_path=public,pg_catalog;\n"
                   +"\n".join(statements)+"\n"
                   +catalog_sql(recovered=True,installed=cmd["batch"]==ENGINE)
                   +"\nROLLBACK;\n", label="Identity rollback rehearsal")
    validate_catalog(cmd["batch"],future,json.loads(actual.splitlines()[-1]))
    require(ledger(env)==history and state(env,history,cmd,read_json)==before,
            "Identity rehearsal failed to restore original catalog")


def preserve(before, after, batch):
    require(after["recovery"]=="present" and after["identity"]==("installed" if batch==ENGINE else "missing"),
            "Identity post-apply phase mismatch")
    if batch==ENGINE:
        for key in ("recovery_tables","recovery_routines","secondary","budget_closed"):
            require(before["catalog"][key]==after["catalog"][key],
                    "Identity changed recovery or shared budget unexpectedly")
