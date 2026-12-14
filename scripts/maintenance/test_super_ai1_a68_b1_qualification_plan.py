"""Offline contract checks and optional PostgreSQL SELECT-only classifier tests."""
import pathlib
import re
import unittest
import shutil
import subprocess
import os

ROOT = pathlib.Path(__file__).resolve().parents[2]
SQL = (ROOT / "supabase/review/super_ai1_a68_b1_contact_qualification_plan.sql").read_text()


class PlanTest(unittest.TestCase):
    def test_read_only_contract(self):
        body = re.sub(r"--[^\n]*", "", SQL)
        self.assertNotRegex(body, r"(?i)\b(insert\s+into|update\s+\w+\s+set|delete\s+from|create\s+(function|table)|alter\s+table|grant\s+execute|truncate)\b")
        self.assertIn("'apply_authorized',false", body)
        self.assertIn("'rfq_authorized',false", body)
        self.assertIn("count(DISTINCT contact_id)=count(*)", body)
        self.assertIn("count(DISTINCT company_id)=count(*)", body)
        self.assertIn("c.company_id=r.company_id", body)
        self.assertIn("v.revoked_at IS NOT NULL", body)
        self.assertIn("a.id=v.source_assertion_id", body)
        self.assertIn("privacy_reviewed_at>=v.verified_at", body)

    def test_fail_closed_order(self):
        # Both success dispositions follow every fail-closed guard. The
        # reconciliation candidate is the CASE fallback (ELSE), not a WHEN.
        classifier = SQL.split("-- BEGIN QUALIFICATION CLASSIFIER", 1)[1].split(
            "-- END QUALIFICATION CLASSIFIER", 1)[0]
        verified = "WHEN verification_status='verified' THEN 'already_verified_readback'"
        candidate = "ELSE 'reconciliation_candidate'"
        self.assertEqual(classifier.count(verified), 1)
        self.assertEqual(classifier.count(candidate), 1)
        guards = [
            "WHEN identity_ready IS NOT TRUE THEN 'identity_unavailable'",
            "WHEN company_channel IS NOT TRUE THEN 'company_channel_required'",
            "WHEN valid_mailbox IS NOT TRUE THEN 'invalid_mailbox'",
            "WHEN verification_status IS NULL OR verification_status NOT IN ('unverified','pending','verified')",
            "WHEN suppressed IS NOT FALSE THEN 'suppressed'",
            "WHEN active_producer IS NOT TRUE THEN 'producer_role_required'",
            "WHEN linked_company IS NOT FALSE THEN 'linked_company_separate_route'",
            "WHEN registry_present IS NOT TRUE THEN 'source_registration_required'",
            "WHEN registry_revoked IS NOT FALSE THEN 'source_revoked'",
            "WHEN registry_recent IS NOT TRUE THEN 'source_refresh_required'",
            "WHEN exact_source_proof IS NOT TRUE THEN 'source_identity_review_required'",
            "WHEN platform_review_current IS NOT TRUE THEN 'platform_review_required'",
            "WHEN canonical_contact IS NOT TRUE THEN 'canonical_contact_mismatch'",
        ]
        for guard in guards:
            self.assertEqual(classifier.count(guard), 1, guard)
            self.assertLess(classifier.index(guard), classifier.index(verified), guard)
            self.assertLess(classifier.index(guard), classifier.index(candidate), guard)
        self.assertLess(classifier.index(verified), classifier.index(candidate))
        self.assertRegex(classifier, r"ELSE 'reconciliation_candidate'\s+END AS disposition")


if __name__ == "__main__":
    unittest.main()
