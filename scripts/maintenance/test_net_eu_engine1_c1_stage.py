"""Offline-only guard and PostgreSQL rehearsal tests."""
import hashlib
import os
import unittest
from unittest.mock import patch

import net_eu_engine1_c1_stage as s


class Guards(unittest.TestCase):
    def setUp(self):
        self.history={"20261202140313":"net_de_auto1_private_intake"}
        self.merge="a"*40
        self.pr={"number":s.PR,"merged":True,"head":{"sha":s.CANDIDATE},
                 "base":{"ref":"main","repo":{"full_name":s.REPO}},"merge_commit_sha":self.merge}

    def test_exact_target_and_bytes(self):
        self.assertEqual(s.REF,"lwrrrphakpbjhbzljqhn")
        self.assertEqual(hashlib.sha256(s.MIGRATION.read_bytes()).hexdigest(),s.DIGEST)

    def test_pending_exact_version(self):
        self.assertEqual(s.pending(self.history),[s.FILE])
        self.assertEqual(s.pending({**self.history,s.VERSION:s.NAME}),[])
        for bad in ({}, {**self.history,s.VERSION:"wrong"}, {**self.history,"20261205000000":"later"}):
            with self.assertRaises(RuntimeError):
                s.pending(bad)

    def test_pr_gate(self):
        self.assertEqual(s.verify_pr(self.pr),self.merge)
        for bad in ({**self.pr,"merged":False},{**self.pr,"head":{"sha":"b"*40}},
                    {**self.pr,"base":{"ref":"feature","repo":{"full_name":s.REPO}}}):
            with self.assertRaises(RuntimeError):
                s.verify_pr(bad)

    def test_run_gate(self):
        run_id,wid=next(iter(s.GATES.items()))
        r={"id":run_id,"workflow_id":wid,"head_sha":s.CANDIDATE,"event":"pull_request",
           "status":"completed","conclusion":"success","repository":{"full_name":s.REPO}}
        s.verify_run(r,run_id,wid)
        for k,v in (("conclusion","failure"),("status","in_progress"),("head_sha","b"*40),("event","push"),("workflow_id",1)):
            with self.assertRaises(RuntimeError):
                s.verify_run({**r,k:v},run_id,wid)

    def test_manifest_binds_history_ca_tooling_merge_state(self):
        args=[self.history,"a"*64,"b"*40,self.merge,"missing"]
        digest=s.digest_manifest(*args)
        for i,v in enumerate([{**self.history,"20261203000000":"extra"},"c"*64,"d"*40,"e"*40,"installed"]):
            changed=args.copy(); changed[i]=v
            self.assertNotEqual(digest,s.digest_manifest(*changed))

    def test_partial_catalog_fails(self):
        for response,expected in [({"tables":0,"function":False},"missing"),({"tables":3,"function":True},"installed")]:
            with patch.object(s,"read_json",return_value=response):
                self.assertEqual(s.installed_state({}),expected)
        with patch.object(s,"read_json",return_value={"tables":1,"function":False}):
            with self.assertRaises(RuntimeError):
                s.installed_state({})

    def test_transaction_always_rollback(self):
        self.assertTrue(s.transaction("SELECT 1;").endswith("ROLLBACK;\n"))
        self.assertTrue(s.transaction("SELECT 1;",readonly=True).startswith("BEGIN READ ONLY;"))


@unittest.skipUnless(os.environ.get("EU_C1_STAGE_OFFLINE_SQL")=="1","requires disposable PostgreSQL")
class SQLRehearsal(unittest.TestCase):
    def test_exact_migration_and_rollback(self):
        env={k:os.environ[k] for k in ("PATH","HOME","PGHOST","PGPORT","PGUSER","PGPASSWORD","PGDATABASE") if k in os.environ}
        self.assertEqual(env["PGHOST"],"127.0.0.1")
        self.assertEqual(env["PGDATABASE"],"eu_stage_test")
        self.assertEqual(s.installed_state(env),"missing")
        s.query(env,s.transaction(s.PRECHECK,readonly=True))
        s.query(env,s.transaction(s.PRECHECK+"\n"+s.MIGRATION.read_text()+"\n"+s.VERIFY))
        self.assertEqual(s.installed_state(env),"missing")
