import unittest
import sss_ops1_identity_adapter as a


class IdentityAdapterTests(unittest.TestCase):
    def setUp(self):
        self.history = {a.BUDGET_VERSION: a.BUDGET_NAME}
        self.state = {"target_ok": True, "secondary": 8, "identity_tables": 0,
                      "recovery_tables": dict.fromkeys(a.TABLES),
                      "recovery_routines": dict.fromkeys(a.ROUTINES)}

    def recovered(self):
        for i, t in enumerate(a.TABLES):
            self.state["recovery_tables"][t] = {"rls": True, "private_acl": True,
                                                "owner": "postgres", "constraints": (4,5)[i]}
        for f in a.ROUTINES:
            self.state["recovery_routines"][f] = {"private_acl": True, "owner": "postgres"}

    def test_recovery_before_engine(self):
        self.assertEqual(a.validate_catalog(a.RECOVERY, self.history, self.state)["recovery"], "missing")
        with self.assertRaises(ValueError):
            a.validate_catalog(a.ENGINE, self.history, self.state)
        self.recovered()
        self.assertEqual(a.validate_catalog(a.ENGINE, self.history, self.state)["recovery"], "present")
        with self.assertRaises(ValueError):
            a.validate_catalog(a.RECOVERY, self.history, self.state)

    def test_partial_catalog(self):
        self.recovered()
        self.state["recovery_routines"][a.ROUTINES[0]] = None
        with self.assertRaises(ValueError):
            a.validate_catalog(a.ENGINE, self.history, self.state)

    def test_security_drift(self):
        self.recovered()
        for key in ("rls", "private_acl"):
            self.state["recovery_tables"][a.TABLES[0]][key] = False
            with self.assertRaises(ValueError):
                a.validate_catalog(a.ENGINE, self.history, self.state)
            self.state["recovery_tables"][a.TABLES[0]][key] = True
        self.state["recovery_routines"][a.ROUTINES[0]]["private_acl"] = False
        with self.assertRaises(ValueError):
            a.validate_catalog(a.ENGINE, self.history, self.state)

    def test_partial_history_and_wrong_name(self):
        with self.assertRaises(ValueError):
            a.migration_phase({})
        name = a.MIGRATIONS[0][0]
        self.history[name[:14]] = name[15:-4]
        with self.assertRaises(ValueError):
            a.migration_phase(self.history)
        self.history[name[:14]] = "wrong"
        with self.assertRaises(ValueError):
            a.migration_phase(self.history)

    def test_catalog_history_mismatch(self):
        self.recovered()
        for name, _ in a.MIGRATIONS:
            self.history[name[:14]] = name[15:-4]
        with self.assertRaises(ValueError):
            a.validate_catalog(a.ENGINE, self.history, self.state)
        self.state["identity_tables"] = len(a.IDENTITY_TABLES)
        self.assertEqual(a.validate_catalog(a.ENGINE, self.history, self.state)["identity"], "installed")

    def test_no_authorization(self):
        for batch in (a.RECOVERY, a.ENGINE, "unknown"):
            for target in ("staging", "production"):
                for mode in ("plan", "apply"):
                    with self.assertRaises(ValueError):
                        a.authorize(batch, target, mode)

    def test_blob_and_scope(self):
        with self.assertRaises(ValueError):
            a.verify_files(a.RECOVERY, {a.RECOVERY_PATH: b"tampered"})
        with self.assertRaises(ValueError):
            a.verify_files(a.ENGINE, {})

    def test_frozen_evidence(self):
        for batch, gates in a.GATES.items():
            _, branch, sha = a.RELEASES[batch]
            records = [dict(workflow_id=wid, id=rid, head_sha=sha, head_branch=branch,
                            event="pull_request", repository={"full_name": a.REPO},
                            head_repository={"full_name": a.REPO}, status="completed",
                            conclusion="success") for wid, rid in gates]
            a.verify_evidence(batch, records)
            with self.assertRaises(ValueError):
                a.verify_evidence(batch, records[:-1])
            records[0]["head_sha"] = "wrong"
            with self.assertRaises(ValueError):
                a.verify_evidence(batch, records)


if __name__ == "__main__":
    unittest.main()
