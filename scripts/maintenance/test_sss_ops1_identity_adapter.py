import unittest
import sss_ops1_identity_adapter as a
import sss_ops1_runner as runner


class IdentityAdapterTests(unittest.TestCase):
    def setUp(self):
        self.history = {a.BUDGET_VERSION: a.BUDGET_NAME}
        self.state = {"target_ok": True, "secondary": 8, "identity_tables": 0, "budget_closed": True,
                      "identity_table_safe": 0, "identity_public": 0, "identity_public_safe": 0,
                      "identity_private_unsafe": 0, "budget_purpose": False, "empty_new_ledgers": True,
                      "recovery_tables": dict.fromkeys(a.TABLES),
                      "recovery_routines": dict.fromkeys(a.ROUTINES)}

    def recovered(self):
        self.history[a.RECOVERY_VERSION] = a.RECOVERY_NAME
        for i, t in enumerate(a.TABLES):
            self.state["recovery_tables"][t] = {"rls": True, "private_acl": True,
                                                "owner": "postgres", "constraints": (4,5)[i]}
        for f in a.ROUTINES:
            body,definer,volatility = a.ROUTINE_SIGNATURES[f]
            self.state["recovery_routines"][f] = {"private_acl": True, "owner": "postgres",
                "body_md5": body, "definer": definer, "volatility": volatility, "fixed_path": True}

    def test_recovery_before_engine(self):
        self.assertEqual(a.validate_catalog(a.RECOVERY, self.history, self.state)["recovery"], "missing")
        with self.assertRaises(ValueError):
            a.validate_catalog(a.ENGINE, self.history, self.state)
        self.recovered()
        self.assertEqual(a.validate_catalog(a.ENGINE, self.history, self.state)["recovery"], "present")
        with self.assertRaises(ValueError):
            a.expected_pending(a.RECOVERY,self.history,[])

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
        self.state.update(identity_tables=len(a.IDENTITY_TABLES),identity_table_safe=len(a.IDENTITY_TABLES),
                          identity_public=len(a.PUBLIC_FACADES),identity_public_safe=len(a.PUBLIC_FACADES),budget_purpose=True)
        self.assertEqual(a.validate_catalog(a.ENGINE, self.history, self.state)["identity"], "installed")

    def test_staging_only_authorization(self):
        for batch in (a.RECOVERY, a.ENGINE, "unknown"):
            for target in ("staging", "production"):
                for mode in ("plan", "apply"):
                    if batch in a.RELEASES and target == "staging":
                        a.authorize(batch, target, mode)
                    else:
                        with self.assertRaises(ValueError):
                            a.authorize(batch, target, mode)

    def test_protected_runner_dispatch(self):
        for batch, (_, _, sha) in a.RELEASES.items():
            cmd = runner.parse_command(f"SSS_OPS1_PLAN staging {batch} {sha}")
            self.assertEqual(cmd["batch"], batch)
            self.assertEqual(runner.versions_for(batch), a.versions_for(batch))
            apply = runner.parse_command(f"SSS_OPS1_APPLY staging {batch} {sha} 123 {'a'*64}")
            self.assertEqual((apply["plan_run"],apply["manifest"]),(123,"a"*64))
            for invalid in (
                f"SSS_OPS1_PLAN production {batch} {sha} 123",
                f"SSS_OPS1_PLAN staging {batch} {'0'*40}",
                f"SSS_OPS1_APPLY staging {batch} {sha}",
            ):
                with self.assertRaises((ValueError,RuntimeError)):
                    runner.parse_command(invalid)

    def test_budget_and_recovery_history_fences(self):
        self.state["budget_closed"] = False
        with self.assertRaises(ValueError):
            a.validate_catalog(a.RECOVERY,self.history,self.state)
        self.state["budget_closed"] = True
        self.recovered()
        self.history.pop(a.RECOVERY_VERSION)
        with self.assertRaises(ValueError):
            a.validate_catalog(a.ENGINE,self.history,self.state)

    def test_pending_scope_and_replay(self):
        a.expected_pending(a.RECOVERY,self.history,[a.RECOVERY_FILE])
        for bad in ([],[a.RECOVERY_FILE,"unrelated.sql"]):
            with self.assertRaises(ValueError):
                a.expected_pending(a.RECOVERY,self.history,bad)
        self.recovered()
        with self.assertRaises(ValueError):
            a.expected_pending(a.RECOVERY,self.history,[a.RECOVERY_FILE])
        a.expected_pending(a.ENGINE,self.history,[name for name,_ in a.MIGRATIONS])

    def test_routine_and_postcondition_drift(self):
        self.recovered()
        v=self.state["recovery_routines"][a.ROUTINES[0]]
        v["body_md5"]="changed"
        with self.assertRaises(ValueError):
            a.validate_catalog(a.ENGINE,self.history,self.state)
        v["body_md5"]=a.ROUTINE_SIGNATURES[a.ROUTINES[0]][0]
        self.state["empty_new_ledgers"]=False
        with self.assertRaises(ValueError):
            a.validate_catalog(a.ENGINE,self.history,self.state)

    def test_recovery_official_file(self):
        from pathlib import Path
        import hashlib
        root = Path(__file__).resolve().parents[2]
        data = (root / a.RECOVERY_OFFICIAL_PATH).read_bytes()
        a.verify_blob(data,a.RECOVERY_BLOB)
        self.assertEqual(hashlib.sha256(data).hexdigest(),a.RECOVERY_SHA256)
        self.assertEqual(a.versions_for(a.RECOVERY),(a.RECOVERY_VERSION,))
        self.assertFalse((root / "supabase" / "migrations" / a.RECOVERY_FILE).exists())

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
