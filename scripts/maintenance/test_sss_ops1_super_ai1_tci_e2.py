"""TCI E2 registration, provenance and catalog contracts (no hosted access)."""
import copy
import unittest
from unittest.mock import patch
import sss_ops1_runner as runner
import sss_ops1_autonomous_admission as a
import sss_ops1_super_ai1_tci_e2_adapter as e2

class ScopedReviewRegistration(unittest.TestCase):
    def command(self):
        return dict(batch=e2.BATCH, target="staging", sha=e2.SOURCE_SHA, mode="plan",
                    _authorization=e2.AUTONOMOUS_AUTH, admission_pr=1, permit_digest="a"*64)

    def helper(self):
        return dict(body=e2.BODY, definition="1"*32, owner="postgres", definer=False,
                    acl="{postgres=X/postgres}", volatility="v", config=['search_path=""'],
                    strict=False, set_returning=False, kind="f", language="plpgsql",
                    returns="jsonb", argnames=["p_contact_ids","p_apply"], defaults="false",
                    parallel="u", leakproof=False, anon=False, authenticated=False, service=False)

    def test_exact_package_and_registry(self):
        self.assertEqual(e2.verify_file((e2.cut.ROOT/e2.PATH).read_bytes()),
                         (e2.cut.ROOT/e2.SOURCE_PATH).read_bytes())
        self.assertFalse((e2.cut.ROOT/"supabase/migrations"/e2.FILE).exists())
        self.assertEqual(runner.versions_for(e2.BATCH),(e2.VERSION,))
        self.assertEqual(runner.REGISTRY["batches"][e2.BATCH]["targets"],["staging"])
        self.assertEqual(a.scope(e2.BATCH)[0],e2)
        for workflow,batches in runner.DISPATCH_SCOPES.values():
            self.assertNotIn(e2.BATCH,batches)
        with self.assertRaises(RuntimeError):
            runner.parse_command("SSS_OPS1_PLAN staging "+e2.BATCH+" "+e2.SOURCE_SHA)
        with self.assertRaises(RuntimeError):
            e2.verify_file(b" " * 9784)

    def test_permit_and_authorization_scope(self):
        cmd=self.command()
        e2.authorize(cmd)
        e2.authorize({**cmd,"mode":"apply","plan_job_id":12})
        for key,bad in (("target","production"),("sha","0"*40),("mode","readback"),
                        ("_authorization","fake"),("batch","other"),("admission_pr",0),
                        ("permit_digest","wrong"),("mode","apply")):
            with self.subTest(key=key):
                with self.assertRaises(RuntimeError):
                    e2.authorize({**cmd,key:bad})
        p=a.exact_permit("2026-12-19T13:00:00Z",e2.BATCH)
        self.assertEqual(p["source_pr"],e2.PR)
        self.assertEqual(p["migration"],e2.FILE)
        self.assertEqual(p["migration_sha256"],e2.DIGEST)
        self.assertEqual(p["target"],"staging")
        self.assertEqual(p["operations"],["plan","apply"])
        self.assertEqual(p["max_apply"],1)
        self.assertEqual(p["extra_budget_eur"],0)

    def test_unmerged_package_denied_before_downstream_access(self):
        def api(path):
            if path.endswith("/pulls/1802"):
                return dict(number=e2.PR,state="closed",merged=True,draft=False,
                            merge_commit_sha=e2.MERGE_SHA,
                            head=dict(sha=e2.SOURCE_SHA,ref=e2.BRANCH,repo=dict(full_name=e2.REPO)),
                            base=dict(ref="main",repo=dict(full_name=e2.REPO)))
            if "/compare/" in path:
                return dict(status="ahead",behind_by=0)
            if path.endswith("/pulls/1804"):
                return dict(number=e2.PACKAGE_PR,state="open",merged=False,draft=False)
            self.fail("unmerged package reached unexpected API")
        def blocked(*args):
            self.fail("unmerged package reached downstream read")
        with self.assertRaises(RuntimeError):
            e2.candidate(self.command(),"a"*40,api,blocked,blocked)

    def test_exact_dependency_pending_and_collision(self):
        with patch.object(e2.e1,"installed",return_value=True):
            self.assertFalse(e2.installed({}))
            e2.expected_pending(self.command(),{},[e2.FILE])
            self.assertTrue(e2.installed({e2.VERSION:e2.NAME}))
            for h,p in (({},[]),({},[e2.FILE,"other.sql"]),
                        ({e2.VERSION:e2.NAME},[e2.FILE]),
                        ({e2.VERSION:"other"},[e2.FILE]),
                        ({"20000101000000":e2.NAME},[e2.FILE])):
                with self.subTest(history=h,pending=p):
                    with self.assertRaises(RuntimeError):
                        e2.expected_pending(self.command(),h,p)
        with patch.object(e2.e1,"installed",return_value=False):
            with self.assertRaises(RuntimeError):
                e2.installed({})

    def test_catalog_preserves_existing_contract(self):
        sql=e2.catalog_sql()
        self.assertIn(e2.SIG,sql)
        self.assertIn("is distinct from to_regprocedure",sql)
        self.assertIn("data_fingerprints",sql)
        self.assertIn("privacy_reviewed_by is null",sql)
        self.assertNotIn("super_ai1_tci_review_company_contacts(ARRAY",sql)
        prior={"preserved":"fingerprint"}
        with patch.object(e2.e1,"validate",return_value=prior) as v:
            e2.validate(dict(prior=prior,review=None),False)
            v.assert_called_with(prior,True)
            e2.validate(dict(prior=prior,review=self.helper()),True)
            for key,bad in (("body","0"*32),("definition","wrong"),("owner","service_role"),
                            ("definer",True),("acl","{postgres=X/postgres,=X/postgres}"),
                            ("anon",True),("authenticated",True),("service",True),
                            ("defaults","true"),("argnames",["p_contact_ids"]),("config",[])):
                with self.subTest(key=key):
                    h=self.helper();h[key]=bad
                    with self.assertRaises(RuntimeError):
                        e2.validate(dict(prior=prior,review=h),True)
            with self.assertRaises(RuntimeError):
                e2.validate(dict(prior=prior,review=self.helper()),False)
            with self.assertRaises(RuntimeError):
                e2.validate(dict(prior=prior,review=None),True)

    def test_apply_requires_exact_rehearsal_readback(self):
        expected=dict(installed=True,catalog=dict(prior={"data":"a"},review=self.helper()))
        e2.preserve(expected,copy.deepcopy(expected))
        for bad in (dict(installed=False,catalog=expected["catalog"]),
                    dict(installed=True,catalog=dict(prior={"data":"b"},review=self.helper())),
                    dict(installed=True,catalog=dict(prior={"data":"a"},review=None))):
            with self.assertRaises(RuntimeError):
                e2.preserve(expected,bad)

if __name__=="__main__":
    unittest.main()
