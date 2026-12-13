"""TCI registry negative gates; never connect to hosted DB in unit tests."""
import copy
import unittest
from unittest.mock import patch
import sss_ops1_runner as runner
import sss_ops1_super_ai1_tci_adapter as tci

class TCIRegistration(unittest.TestCase):
    def command(self):
        return dict(batch=tci.BATCH,target="staging",sha=tci.SOURCE_SHA,
                    mode="plan",_authorization=tci.DISPATCH_AUTH)
    def test_exact_staging_dispatch_scope(self):
        cmd=self.command()
        tci.authorize(cmd)
        self.assertEqual(runner.versions_for(tci.BATCH),(tci.VERSION,))
        self.assertIn(tci.BATCH,runner.SUPER_AI1_ADAPTERS)
        self.assertEqual(runner.REGISTRY["batches"][tci.BATCH]["targets"],["staging"])
        for key,bad in (("target","production"),("sha","0"*40),
                        ("mode","readback"),("_authorization","fake"),
                        ("batch","other")):
            with self.subTest(key=key):
                with self.assertRaises(RuntimeError):
                    tci.authorize({**cmd,key:bad})
        with self.assertRaises(RuntimeError):
            runner.parse_command("SSS_OPS1_PLAN staging "+tci.BATCH+" "+tci.SOURCE_SHA)
    def test_unmerged_source_denied_before_any_file_fetch(self):
        def api(path):
            self.assertTrue(path.endswith("/pulls/1789"))
            return dict(number=tci.PR,state="open",merged=False,draft=True)
        def blocked(*args):
            self.fail("unmerged source reached downstream read")
        with self.assertRaises(RuntimeError):
            tci.candidate(self.command(),"a"*40,api,blocked,blocked)
    def test_version_collision_and_exact_pending(self):
        with patch.object(tci.previous,"installed",return_value=True):
            self.assertFalse(tci.installed({}))
            tci.expected_pending(self.command(),{},[tci.FILE])
            self.assertTrue(tci.installed({tci.VERSION:tci.NAME}))
            for h,pending in (({},[]),({},[tci.FILE,"other.sql"]),
                              ({tci.VERSION:tci.NAME},[tci.FILE]),
                              ({tci.VERSION:"other"},[tci.FILE]),
                              ({"20000101000000":tci.NAME},[tci.FILE])):
                with self.subTest(history=h,pending=pending):
                    with self.assertRaises(RuntimeError):
                        tci.expected_pending(self.command(),h,pending)
        with patch.object(tci.previous,"installed",return_value=False):
            with self.assertRaises(RuntimeError):
                tci.installed({})
    def test_file_tamper_and_apply_mismatch_rejected(self):
        with self.assertRaises(RuntimeError):
            tci.verify_file(b" " * 24023)
        expected={"installed":True,"catalog":{"closed":True}}
        tci.preserve(expected,copy.deepcopy(expected))
        for bad in ({"installed":False,"catalog":{"closed":True}},
                    {"installed":True,"catalog":{"closed":False}}):
            with self.assertRaises(RuntimeError):
                tci.preserve(expected,bad)
    def test_missing_registry_sql_never_reads_missing_relation(self):
        self.assertNotIn("select count(*) from private.netcontact1_verified_company_mailboxes",
                         tci.catalog_sql(False))
        self.assertIn("select count(*) from private.netcontact1_verified_company_mailboxes",
                      tci.catalog_sql(True))

if __name__=="__main__":
    unittest.main()
