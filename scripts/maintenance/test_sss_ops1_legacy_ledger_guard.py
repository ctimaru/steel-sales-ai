import copy
import unittest
import sss_ops1_legacy_ledger_guard as guard

class LegacyLedgerTests(unittest.TestCase):
    def fixture(self):
        groups, names = guard.registered()
        return groups, {"schema": 1, "history_count": 502,
                        "versions": [{"version": v, "entries": 1, "name": n}
                                     for v, n in sorted(names.items())]}

    def test_exact_existing_registry(self):
        groups, snapshot = self.fixture()
        result = guard.classify(snapshot)
        self.assertEqual(len(groups), 8)
        self.assertEqual(result["unique_versions"], 30)
        self.assertEqual(set(result["batches"]), set(groups))
        self.assertTrue(all(b["state"] == "installed_history_only"
                            and not b["apply_authorized"] and not b["catalog_verified"]
                            for b in result["batches"].values()))
        self.assertFalse(result["automatic_admission"])
        self.assertFalse(result["target_verified"])

    def test_missing_package_requires_catalog_review(self):
        groups, snapshot = self.fixture()
        batch = guard.runner.stock.BATCH
        versions = {f[:14] for f in groups[batch]}
        for row in snapshot["versions"]:
            if row["version"] in versions:
                row.update(entries=0, name=None)
        result = guard.classify(snapshot)
        self.assertEqual(result["batches"][batch]["state"], "pending_catalog_review")
        self.assertFalse(result["apply_authorized"])

    def test_partial_and_collision_stop(self):
        groups, snapshot = self.fixture()
        batch = guard.runner.stock.BATCH
        version = groups[batch][0][:14]
        for entries, name in ((0, None), (1, "wrong_name"), (2, "wrong_name")):
            s = copy.deepcopy(snapshot)
            next(r for r in s["versions"] if r["version"] == version).update(entries=entries, name=name)
            self.assertEqual(guard.classify(s)["batches"][batch]["state"], "hold_partial_or_collision")

    def test_duplicate_incomplete_unknown_evidence_stop(self):
        _, snapshot = self.fixture()
        for change in ("duplicate", "missing", "unknown", "bad_total"):
            s = copy.deepcopy(snapshot)
            if change == "duplicate":
                s["versions"].append(s["versions"][0])
            elif change == "missing":
                s["versions"].pop()
            elif change == "unknown":
                s["versions"][0]["version"] = "19000101000000"
            else:
                s["history_count"] = 1
            with self.assertRaises(ValueError):
                guard.classify(s)

    def test_sql_contains_only_registered_metadata(self):
        _, names = guard.registered()
        sql = guard.emit_sql()
        self.assertTrue(all(sql.count("'" + version + "'") == 1 for version in names))
        self.assertIn("supabase_migrations.schema_migrations", sql)
        self.assertNotRegex(sql.lower(), r"\b(insert|update|delete|alter|drop|create|grant|revoke)\b")
        self.assertEqual(sql.count(";"), 1)

if __name__ == "__main__":
    unittest.main()
