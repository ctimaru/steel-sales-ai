"""A.6.8.B.1.A: source-contract checks and reproducible SELECT-only fixture.

The fixture uses fictitious CTE rows, not application tables. It tests the
actual candidate predicate after changing only relation/argument names.
It is not proof of installed DDL, authenticated review or RFQ admission.
Print the fixture with --emit-fixture for a separately authorized read-only
PostgreSQL session where the canonical domain matcher is already installed.
"""
import re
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


if __name__ == "__main__":
    if sys.argv[1:] == ["--emit-fixture"]:
        print(fixture_query())
    else:
        unittest.main()
