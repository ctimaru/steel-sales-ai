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



class SingleFounderAcceptanceTests(unittest.TestCase):
    def setUp(self):
        from datetime import datetime, timezone, timedelta
        self.now = datetime.now(timezone.utc)
        self.tooling = "b"*40
        self.cid = 123456
        self.number, _, self.sha = a.RELEASES[a.RECOVERY]
        self.pr = {"number":self.number,"user":{"login":a.OWNER_LOGIN,"id":a.OWNER_ID}}
        accepted = (self.now-timedelta(minutes=2)).isoformat()
        issued = (self.now-timedelta(minutes=1)).isoformat()
        self.command = runner.parse_command(
            f"SSS_OPS1_PLAN staging {a.RECOVERY} {self.sha} OWNER_ACCEPT {self.cid}")
        self.command.update(_owner_command_id=123457,_owner_command_created=issued)
        self.comment = {"id":self.cid,"body":
            f"SSS_OPS1_ACCEPT staging {a.RECOVERY} {self.sha} {self.tooling} {a.OWNER_ACCEPTANCE_TOKEN}",
            "issue_url":f"https://api.github.com/repos/{a.REPO}/issues/{self.number}",
            "user":{"login":a.OWNER_LOGIN,"id":a.OWNER_ID},
            "author_association":"OWNER","created_at":accepted,"updated_at":accepted}
        self.reviews=[]
        self.threads={"pageInfo":{"hasNextPage":False},"nodes":[]}

    def api(self,path,*args):
        if path==f"repos/{a.REPO}/issues/comments/{self.cid}":
            return self.comment
        if path==f"repos/{a.REPO}/pulls/{self.number}/reviews?per_page=100":
            return self.reviews
        if path=="graphql":
            self.assertIn("number="+str(self.number),args)
            return {"data":{"repository":{"pullRequest":{"reviewThreads":self.threads}}}}
        raise AssertionError("Unexpected API path")

    def test_owner_acceptance_exact_and_distinct(self):
        a.verify_owner_acceptance(self.command,self.tooling,self.pr,self.api,self.now)
        a.verify_release_acceptance(self.command,self.tooling,self.pr,self.api)
        self.assertEqual(a.acceptance_reference(self.command),
                         {"method":"single_founder","comment_id":self.cid})
        for altered in (
            {**self.command,"_owner_command_id":self.cid},
            {**self.command,"_owner_command_created":self.comment["created_at"]},
            {**self.command,"sha":"0"*40},
            {**self.command,"target":"production"},
        ):
            with self.assertRaises(ValueError):
                a.verify_owner_acceptance(altered,self.tooling,self.pr,self.api,self.now)

    def test_reject_edited_wrong_owner_wrong_pr_or_body(self):
        original=self.comment
        for changes in (
            {"updated_at":self.now.isoformat()},
            {"user":{"login":"other","id":a.OWNER_ID}},
            {"user":{"login":a.OWNER_LOGIN,"id":1}},
            {"author_association":"MEMBER"},
            {"issue_url":f"https://api.github.com/repos/{a.REPO}/issues/1717"},
            {"body":original["body"].replace(self.tooling,"c"*40)},
            {"body":original["body"]+" "},
            {"id":999},
        ):
            self.comment={**original,**changes}
            with self.assertRaises(ValueError):
                a.verify_owner_acceptance(self.command,self.tooling,self.pr,self.api,self.now)
        self.comment=original
        with self.assertRaises(ValueError):
            a.verify_owner_acceptance(self.command,"c"*40,self.pr,self.api,self.now)

    def test_expired_acceptance_and_unresolved_review(self):
        from datetime import timedelta
        with self.assertRaises(ValueError):
            a.verify_owner_acceptance(self.command,self.tooling,self.pr,self.api,
                                      self.now+timedelta(days=2))
        self.threads={"pageInfo":{"hasNextPage":False},"nodes":[{"isResolved":False}]}
        with self.assertRaises(ValueError):
            a.verify_release_acceptance(self.command,self.tooling,self.pr,self.api)
        self.threads={"pageInfo":{"hasNextPage":True},"nodes":[]}
        with self.assertRaises(ValueError):
            a.verify_release_acceptance(self.command,self.tooling,self.pr,self.api)
        self.threads={"pageInfo":{"hasNextPage":False},"nodes":[]}
        self.reviews=[{"id":1,"user":{"login":"reviewer"},"state":"CHANGES_REQUESTED",
                       "commit_id":self.sha}]
        with self.assertRaises(ValueError):
            a.verify_release_acceptance(self.command,self.tooling,self.pr,self.api)

    def test_independent_review_default_preserved(self):
        cmd=runner.parse_command(f"SSS_OPS1_PLAN staging {a.RECOVERY} {self.sha}")
        self.assertEqual(a.acceptance_reference(cmd),{"method":"independent_review"})
        with self.assertRaises(ValueError):
            a.verify_release_acceptance(cmd,self.tooling,self.pr,self.api)
        self.reviews=[{"id":1,"user":{"login":a.OWNER_LOGIN},"state":"APPROVED",
                       "commit_id":self.sha}]
        with self.assertRaises(ValueError):
            a.verify_release_acceptance(cmd,self.tooling,self.pr,self.api)
        self.reviews=[{"id":2,"user":{"login":"reviewer"},"state":"APPROVED",
                       "commit_id":self.sha}]
        a.verify_release_acceptance(cmd,self.tooling,self.pr,self.api)

    def test_strict_scope_and_receipt_manifest(self):
        from pathlib import Path
        import tempfile
        good=f"SSS_OPS1_PLAN staging {a.RECOVERY} {self.sha}"
        apply=runner.parse_command(f"SSS_OPS1_APPLY staging {a.RECOVERY} {self.sha} 123 {'a'*64} OWNER_ACCEPT {self.cid}")
        self.assertEqual(apply["owner_acceptance_id"],self.cid)
        self.assertEqual(apply["plan_run"],123)
        for bad in (good+" OWNER_ACCEPT 0",good+" OWNER_ACCEPT -1",good+" OWNER_ACCEPT",
                    good+" ACCEPT 123",good+" OWNER_ACCEPT 123 extra",
                    f"SSS_OPS1_PLAN production {a.RECOVERY} {self.sha} OWNER_ACCEPT {self.cid}"):
            with self.assertRaises((ValueError,RuntimeError)):
                runner.parse_command(bad)
        with tempfile.TemporaryDirectory() as d:
            ca=Path(d)/"ca";ca.write_bytes(b"synthetic-test-ca")
            args=(self.tooling,ca,{},{"ok":True},{a.RECOVERY_FILE:b"test"},[a.RECOVERY_FILE],None)
            digest=runner.manifest(self.command,*args)
            self.assertEqual(digest,runner.manifest(apply,*args))
            self.assertNotEqual(digest,runner.manifest({**apply,"owner_acceptance_id":999},*args))
            self.assertNotEqual(digest,runner.manifest(runner.parse_command(good),*args))

    def test_owner_event_binds_distinct_command(self):
        from datetime import timedelta
        owner={"login":runner.OWNER,"id":runner.OWNER_ID}
        body=f"SSS_OPS1_PLAN staging {a.RECOVERY} {self.sha} OWNER_ACCEPT {self.cid}"
        created=(self.now-timedelta(minutes=1)).isoformat()
        event={"action":"created","repository":{"full_name":runner.REPO,"owner":owner},
               "sender":owner,"issue":{"number":self.number,"state":"open","pull_request":{"url":"test"}},
               "comment":{"body":body,"id":123457,"user":owner,"author_association":"OWNER",
                          "created_at":created,"updated_at":created}}
        env={"GITHUB_EVENT_NAME":"issue_comment","GITHUB_REF":"refs/heads/main",
             "GITHUB_REF_PROTECTED":"true","GITHUB_REPOSITORY":runner.REPO,
             "GITHUB_ACTOR":runner.OWNER,"GITHUB_ACTOR_ID":str(runner.OWNER_ID),
             "GITHUB_TRIGGERING_ACTOR":runner.OWNER,"GITHUB_RUN_ATTEMPT":"1"}
        cmd,_=runner.owner_event(env,event,self.now)
        self.assertEqual(cmd["_owner_command_id"],123457)
        self.assertEqual(cmd["_owner_command_created"],created)
        event["comment"]["id"]=self.cid
        with self.assertRaises(RuntimeError):
            runner.owner_event(env,event,self.now)


if __name__ == "__main__":
    unittest.main()
