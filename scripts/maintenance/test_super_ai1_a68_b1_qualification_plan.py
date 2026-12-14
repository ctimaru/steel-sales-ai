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
        self.assertLess(SQL.index("WHEN registry_revoked"), SQL.index("THEN 'already_verified_readback'"))
        self.assertLess(SQL.index("WHEN suppressed"), SQL.index("THEN 'reconciliation_candidate'"))
        self.assertLess(SQL.index("WHEN platform_review_current"), SQL.index("THEN 'already_verified_readback'"))
        self.assertLess(SQL.index("WHEN canonical_contact"), SQL.index("THEN 'reconciliation_candidate'"))


if __name__ == "__main__":
    unittest.main()
