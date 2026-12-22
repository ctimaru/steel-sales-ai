"""A.6.8.B.1.A: source-contract checks and reproducible SELECT-only fixture.

The fixture uses fictitious CTE rows, not application tables. It tests the
actual candidate predicate after changing only relation/argument names.
It is not proof of installed DDL, authenticated review or RFQ admission.
Print the fixture with --emit-fixture for a separately authorized read-only
PostgreSQL session where the canonical domain matcher is already installed.
"""
import json
import os
import re
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DOC = ROOT / "docs/operations/super-ai1-trusted-contact"
CANDIDATE = DOC / "existing-reviewed-contact-candidate.sql"
FIXTURE = DOC / "existing-reviewed-contact-fixtures.sql"
E1 = DOC / "admission-candidate.sql"
SIGNATURE = "private.super_ai1_tci_existing_reviewed_company_contact"
CURRENT = "private.super_ai1_tci_company_contact_current"
ORIGINAL = "private.super_ai1_tci_auto_company_contact"
START = "CREATE OR REPLACE FUNCTION private.distinta2_supplier_picker_impl"
RELATIONS = {
    "public.network_contacts": "fixture_contacts",
    "public.network_companies": "fixture_companies",
    "private.netcontact1_verified_company_mailboxes": "fixture_registry",
    "public.network_data_assertions": "fixture_assertions",
    "public.network_data_governance_events": "fixture_events",
    "public.buyer_rfq_email_suppressions": "fixture_suppressions",
}
ARGS = {"p_company_id": "x.request_company",
        "p_contact_id": "x.request_contact", "p_email": "x.request_email"}


def predicate():
    source = CANDIDATE.read_text()
    start = source.index("create function " + SIGNATURE + "(")
    a = source.index("  select exists (", start)
    b = source.index("\n$function$;", a)
    body = source[a:b].strip().removesuffix(";")
    if not body.startswith("select exists (") or not body.endswith(")"):
        raise ValueError("unexpected predicate shape")
    return body


def fixture_query():
    body = predicate()
    for table, fixture in RELATIONS.items():
        body = body.replace(table, fixture)
    for arg, fixture in ARGS.items():
        body = re.sub(r"\b" + arg + r"\b", fixture, body)
    template = FIXTURE.read_text()
    if template.count("__CANDIDATE_PREDICATE__") != 1:
        raise ValueError("fixture marker must occur exactly once")
    return template.replace("__CANDIDATE_PREDICATE__", body)


class ExistingReviewedContact(unittest.TestCase):
    def test_exact_consumer_delta(self):
        old = E1.read_text()
        new = CANDIDATE.read_text()
        old = old[old.index(START):]
        actual = new[new.index(START):]
        self.assertEqual(old.count(ORIGINAL + "("), 3)
        self.assertEqual(actual, old.replace(ORIGINAL + "(", CURRENT + "("))
        self.assertEqual(len(re.findall(r"(?im)^CREATE OR REPLACE FUNCTION private\.", actual)), 3)

    def test_private_read_only_extension(self):
        sql = CANDIDATE.read_text()
        code = re.sub(r"(?m)^\s*--.*$", "", sql)
        self.assertEqual(len(re.findall(r"(?im)^create function private\.", code)), 2)
        self.assertNotRegex(code, r"(?i)\b(?:insert\s+into|update\s+public\.|delete\s+from|grant\s+execute)\b")
        self.assertNotRegex(code, r"(?im)^create (?:or replace )?function public\.")
        self.assertNotIn("create or replace function " + ORIGINAL, code.lower())
        for name in (SIGNATURE, CURRENT):
            self.assertIn("revoke all on function " + name + "(uuid,uuid,text)\n  from public,anon,authenticated,service_role;", sql)
        self.assertIn("current_user <> 'postgres' or session_user <> 'postgres'", sql)
        self.assertIn("coalesce(" + ORIGINAL + "(p_company_id,p_contact_id,p_email),false)", sql)

    def test_exact_provenance_receipt(self):
        p = predicate()
        for guard in (
            "nc.verification_status='unverified'",
            "v.revoked_at is null", "a.review_state='accepted'",
            "a.asserted_value->>'evidence_scope'='first_party_exact'",
            "nc.privacy_review_note='TCI.E2.EXISTING source_assertion='||v.source_assertion_id::text",
            "g.actor_user_id=nc.privacy_reviewed_by",
            "g.note=nc.privacy_review_note",
            "g.before_state->>'publication_status'='published'",
            "g.before_state->>'privacy_classification'='company_channel'",
            "g.after_state->'privacy_review_expires_at'=to_jsonb(nc.privacy_review_expires_at)",
            "nc.privacy_review_expires_at>now()",
            "v.verified_at<=nc.privacy_reviewed_at",
        ):
            self.assertIn(guard, p)

    def test_fixture_boundaries(self):
        query = fixture_query()
        self.assertNotIn("__CANDIDATE_PREDICATE__", query)
        for table in RELATIONS:
            self.assertNotIn(table, query)
        for arg in ARGS:
            self.assertNotRegex(query, r"\b" + arg + r"\b")
        self.assertIn("private.netcontact1_domain_matches(", query)
        self.assertEqual(len(re.findall(r"\(\d+,'[^']+',(?:true|false)\)", FIXTURE.read_text())), 24)
        self.assertIn("SELECT n,scenario,expected,actual FROM results ORDER BY n;", query)
        code = re.sub(r"(?m)^\s*--.*$", "", query)
        self.assertNotRegex(code, r"(?i)\b(?:insert\s+into|update\s+\w+\s+set|delete\s+from|create\s+function)\b")


    @unittest.skipUnless(os.environ.get("SUPER_AI1_TCI_EXISTING_LOCAL_REHEARSAL") == "1",
                         "explicit disposable loopback database only")
    def test_installed_ddl_catalog_and_rollback(self):
        self.assertEqual(os.environ.get("CI"), "true")
        import test_super_ai1_tci_rehearsal as tci
        import test_super_ai1_tci_e1_admission as e1
        self.assertEqual(subprocess.check_output(
            ["git", "rev-parse", "HEAD"], cwd=ROOT / "candidate", text=True).strip(),
            tci.BASELINE)
        env = {"PATH": os.environ["PATH"], "HOME": os.environ["HOME"], "LC_ALL": "C",
               "PGHOST": "127.0.0.1", "PGPORT": "54322", "PGUSER": "postgres",
               "PGPASSWORD": "postgres", "PGDATABASE": "postgres", "PGSSLMODE": "disable",
               "PGCONNECT_TIMEOUT": "5", "PGOPTIONS": "-c lock_timeout=1500 -c statement_timeout=90000 -c timezone=UTC"}

        def query(sql):
            p = subprocess.run(["psql", "-X", "-qAt", "-w", "-v", "ON_ERROR_STOP=1",
                                "-v", "VERBOSITY=default"], env=env, input=sql,
                               text=True, capture_output=True, timeout=120)
            self.assertEqual(p.returncode, 0, p.stderr[-1800:])
            return p.stdout.strip()

        suffix = "(uuid,uuid,text)"
        new = [SIGNATURE + suffix, CURRENT + suffix]
        consumers = list(e1.TARGETS)
        sigs = ",".join(e1.literal(s) for s in sorted(consumers + new))
        catalog = """SELECT jsonb_build_object(
          'targets',(SELECT jsonb_object_agg(v.sig,CASE WHEN p.oid IS NULL THEN NULL ELSE
            jsonb_build_object('definition',pg_get_functiondef(p.oid),
              'owner',pg_get_userbyid(p.proowner),'definer',p.prosecdef,
              'acl',p.proacl::text,'volatility',p.provolatile::text,'config',p.proconfig,
              'anon',has_function_privilege('anon',p.oid,'execute'),
              'authenticated',has_function_privilege('authenticated',p.oid,'execute'),
              'service',has_function_privilege('service_role',p.oid,'execute')) END)
            FROM unnest(array[""" + sigs + """]) v(sig)
            LEFT JOIN pg_proc p ON p.oid=to_regprocedure(v.sig)),
          'unaffected',(SELECT md5(coalesce(string_agg(n.nspname||'.'||p.proname||':'||
            pg_get_functiondef(p.oid)||':'||coalesce(p.proacl::text,''),'|' ORDER BY
            n.nspname,p.proname,oidvectortypes(p.proargtypes)),'')) FROM pg_proc p
            JOIN pg_namespace n ON n.oid=p.pronamespace WHERE p.prokind='f'
              AND n.nspname IN ('private','public','rfqh_secure','rfqh_assisted_private')
              AND p.oid NOT IN (SELECT to_regprocedure(s) FROM unnest(array[""" + sigs + """]) s
                WHERE to_regprocedure(s) IS NOT NULL)),
          'triggers',(SELECT md5(coalesce(string_agg(pg_get_triggerdef(t.oid)||':'||t.tgenabled::text,'|' ORDER BY t.oid),'')) FROM pg_trigger t WHERE NOT t.tgisinternal),
          'policies',(SELECT md5(coalesce(string_agg(to_jsonb(p)::text,'|' ORDER BY p.schemaname,p.tablename,p.policyname),'')) FROM pg_policies p),
          'history',(SELECT jsonb_object_agg(version,name) FROM supabase_migrations.schema_migrations),
          'auth_users',(SELECT count(*) FROM auth.users),
          'counts',jsonb_build_array(
            (SELECT count(*) FROM public.network_companies),
            (SELECT count(*) FROM public.network_contacts),
            (SELECT count(*) FROM public.network_data_assertions),
            (SELECT count(*) FROM public.network_data_governance_events),
            (SELECT count(*) FROM private.netcontact1_verified_company_mailboxes),
            (SELECT count(*) FROM public.buyer_rfq_campaigns),
            (SELECT count(*) FROM public.buyer_rfq_suppliers),
            (SELECT count(*) FROM private.super_ai1_c1_admissions),
            (SELECT count(*) FROM rfqh_assisted_private.transport_intents),
            (SELECT count(*) FROM public.buyer_rfq_dispatches),
            (SELECT count(*) FROM public.buyer_rfq_dispatch_messages)));"""

        def read():
            return json.loads(query("BEGIN READ ONLY;\n" + catalog + "\nROLLBACK;"))

        before = read()
        self.assertEqual(before["auth_users"], 0)
        self.assertTrue(all(before["targets"][sig] is None for sig in new))
        self.assertTrue(all(before["targets"][sig] is not None for sig in consumers))
        self.assertEqual(query("SELECT to_regprocedure('private.super_ai1_tci_review_company_contacts(uuid[],boolean)') IS NOT NULL;"), "t")
        # Run the previously authored 24-case SELECT-only fixture on this
        # exact local baseline, not a hosted project or a guessed function.
        cases = query("BEGIN READ ONLY;\n" + fixture_query() + "\nROLLBACK;").splitlines()
        self.assertEqual(len(cases), 24)
        for row in cases:
            _, scenario, expected, actual = row.split("|")
            self.assertEqual(actual, expected, scenario)
        # Now execute the full candidate DDL, check the installed definitions
        # and compare the entire relevant catalog before/after/after rollback.
        after = json.loads(query("BEGIN;\nSET LOCAL search_path=public,pg_catalog;\n"
                                 + CANDIDATE.read_text() + "\n" + catalog + "\nROLLBACK;"))
        for k in ("unaffected", "triggers", "policies", "history", "auth_users", "counts"):
            self.assertEqual(after[k], before[k], k)
        for sig in consumers:
            old, actual = before["targets"][sig], after["targets"][sig]
            self.assertEqual(old["definition"].count(ORIGINAL + "("), 1, sig)
            self.assertEqual(actual["definition"], old["definition"].replace(
                ORIGINAL + "(", CURRENT + "("), sig)
            self.assertEqual({k:v for k,v in old.items() if k != "definition"},
                             {k:v for k,v in actual.items() if k != "definition"}, sig)
        for sig in new:
            actual = after["targets"][sig]
            self.assertEqual(actual["owner"], "postgres", sig)
            self.assertFalse(actual["definer"] or actual["anon"] or actual["authenticated"] or actual["service"], sig)
            self.assertEqual(actual["acl"], "{postgres=X/postgres}", sig)
            self.assertEqual(actual["config"], ['search_path=""'], sig)
            self.assertEqual(actual["volatility"], "s", sig)
        self.assertEqual(read(), before)
        print("TCI_EXISTING_DDL_PASS: 24 fixture cases; two private helpers, exact three consumer deltas, unchanged ACLs/policies/triggers/ledger/data, complete rollback")


if __name__ == "__main__":
    if sys.argv[1:] == ["--emit-fixture"]:
        print(fixture_query())
    else:
        unittest.main()
