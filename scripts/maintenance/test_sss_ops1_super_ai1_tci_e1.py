"""TCI.E.1 registration unit tests: no hosted database or credentials."""
import copy
import unittest
from unittest.mock import patch
import sss_ops1_runner as runner
import sss_ops1_super_ai1_tci_e1_adapter as e1

class TrustedAdmissionRegistration(unittest.TestCase):
    def command(self):
        return dict(batch=e1.BATCH,target="staging",sha=e1.SOURCE_SHA,
                    mode="plan",_authorization=e1.DISPATCH_AUTH)
    def target_fixture(self,present):
        out={}
        for sig,h in (e1.NEW if present else e1.OLD).items():
            reviewed=sig!=e1.ELIGIBLE
            out[sig]=dict(body=h[0],definition=h[1],oid="1234",
                owner="postgres",definer=reviewed,
                acl="{postgres=X/postgres,authenticated=X/postgres}" if reviewed else "{postgres=X/postgres}",
                volatility="s",config=['search_path=""'],strict=False,set_returning=False,
                kind="f",language="plpgsql",returns="jsonb" if reviewed else "boolean",
                anon=False,authenticated=reviewed,service=False)
        out[e1.HELPER]=dict(body=e1.HELPER_BODY,definition="1"*32,oid=None,owner="postgres",
            definer=False,acl="{postgres=X/postgres}",volatility="s",config=['search_path=""'],
            strict=False,set_returning=False,kind="f",language="sql",returns="boolean",
            anon=False,authenticated=False,service=False) if present else None
        return out
    def test_exact_staging_dispatch_scope(self):
        cmd=self.command()
        e1.authorize(cmd)
        self.assertEqual(runner.versions_for(e1.BATCH),(e1.VERSION,))
        self.assertIn(e1.BATCH,runner.SUPER_AI1_ADAPTERS)
        self.assertEqual(runner.REGISTRY["batches"][e1.BATCH]["targets"],["staging"])
        for key,bad in (("target","production"),("sha","0"*40),("mode","readback"),
                        ("_authorization","fake"),("batch","other")):
            with self.subTest(key=key):
                with self.assertRaises(RuntimeError):
                    e1.authorize({**cmd,key:bad})
        with self.assertRaises(RuntimeError):
            runner.parse_command("SSS_OPS1_PLAN staging "+e1.BATCH+" "+e1.SOURCE_SHA)
    def test_unmerged_source_denied(self):
        def api(path):
            self.assertTrue(path.endswith("/pulls/1791"))
            return dict(number=e1.PR,state="open",merged=False,draft=True)
        def blocked(*args):
            self.fail("unmerged source reached downstream read")
        with self.assertRaises(RuntimeError):
            e1.candidate(self.command(),"a"*40,api,blocked,blocked)
    def test_version_collision_and_exact_pending(self):
        with patch.object(e1.tci,"installed",return_value=True):
            self.assertFalse(e1.installed({}))
            e1.expected_pending(self.command(),{},[e1.FILE])
            self.assertTrue(e1.installed({e1.VERSION:e1.NAME}))
            for h,pending in (({},[]),({},[e1.FILE,"other.sql"]),
                              ({e1.VERSION:e1.NAME},[e1.FILE]),
                              ({e1.VERSION:"other"},[e1.FILE]),
                              ({"20000101000000":e1.NAME},[e1.FILE])):
                with self.subTest(history=h,pending=pending):
                    with self.assertRaises(RuntimeError):
                        e1.expected_pending(self.command(),h,pending)
        with patch.object(e1.tci,"installed",return_value=False):
            with self.assertRaises(RuntimeError):
                e1.installed({})
    def test_exact_targets_and_no_external_helper_authority(self):
        for present in (False,True):
            good=self.target_fixture(present)
            e1.validate_targets(good,present)
            for sig in e1.OLD:
                for key,bad in (("body","0"*32),("definition","0"*32),("service",True),
                                ("acl","{postgres=X/postgres,PUBLIC=X/postgres}")):
                    with self.subTest(sig=sig,key=key,present=present):
                        v=copy.deepcopy(good);v[sig][key]=bad
                        with self.assertRaises(RuntimeError):
                            e1.validate_targets(v,present)
        with self.assertRaises(RuntimeError):
            e1.validate_targets(self.target_fixture(True),False)
        for key,bad in (("body","0"*32),("authenticated",True),("anon",True),
                        ("service",True),("definer",True),("owner","service_role")):
            v=self.target_fixture(True);v[e1.HELPER][key]=bad
            with self.assertRaises(RuntimeError):
                e1.validate_targets(v,True)
    def test_validate_separate_boundary_and_runtime_catalogs(self):
        # The real 49-signature frozen inventory does NOT include producer
        # eligibility; the private runtime and storage inventories do.
        boundary = e1.cut.expected(e1.cut.frozen())
        self.assertEqual(len(boundary),49)
        self.assertIn(e1.PICKER,boundary)
        self.assertIn(e1.SEARCH,boundary)
        self.assertNotIn(e1.ELIGIBLE,boundary)
        for present in (False,True):
            hashes=e1.NEW if present else e1.OLD
            functions=copy.deepcopy(boundary)
            for sig in (e1.PICKER,e1.SEARCH):
                functions[sig]["body"]=hashes[sig][0]
            c=dict(targets=self.target_fixture(present),
                pilot=dict(matched=3,companies=3,first_party=2,third_party=1),
                unaffected="1"*32,policies="2"*32,triggers="3"*32,
                data_fingerprints=["4"*32]*4,
                boundary=dict(registry=dict(rows=3),unchanged_functions="5"*32,
                    commercial=dict(functions=functions,core=dict(
                        runtime={e1.RUNTIME_ELIGIBLE:dict(body=hashes[e1.ELIGIBLE][0],
                            definition=hashes[e1.ELIGIBLE][1])},
                        storage=dict(legacy_hash="6"*32,routines={
                            e1.RUNTIME_ELIGIBLE:dict(hash=hashes[e1.ELIGIBLE][1],safe=True)})))))
            saved=copy.deepcopy(c)
            def prior_validator(projected,installed):
                self.assertTrue(installed)
                self.assertEqual(projected["registry"]["rows"],0)
                self.assertEqual(projected["commercial"]["functions"],boundary)
                core=projected["commercial"]["core"]
                self.assertEqual(core["runtime"][e1.RUNTIME_ELIGIBLE],
                    dict(body=e1.OLD[e1.ELIGIBLE][0],definition=e1.OLD[e1.ELIGIBLE][1]))
                self.assertEqual(core["storage"]["routines"][e1.RUNTIME_ELIGIBLE],
                    dict(hash=e1.OLD[e1.ELIGIBLE][1],safe=True))
                return projected
            with patch.object(e1.tci,"validate",side_effect=prior_validator) as prior:
                accepted=e1.validate(c,present)
                prior.assert_called_once()
            self.assertEqual(accepted["targets"],saved["targets"])
            self.assertEqual(c,saved)
            for sig in (e1.PICKER,e1.SEARCH):
                bad=copy.deepcopy(c)
                bad["boundary"]["commercial"]["functions"][sig]["body"]="0"*32
                with patch.object(e1.tci,"validate") as prior:
                    with self.assertRaises(RuntimeError):
                        e1.validate(bad,present)
                    prior.assert_not_called()
            for group,key in (("runtime","body"),("runtime","definition"),
                              ("storage","hash"),("storage","safe")):
                bad=copy.deepcopy(c)
                core=bad["boundary"]["commercial"]["core"]
                target=core[group] if group=="runtime" else core[group]["routines"]
                target[e1.RUNTIME_ELIGIBLE][key]=False if key=="safe" else "0"*32
                with patch.object(e1.tci,"validate") as prior:
                    with self.assertRaises(RuntimeError):
                        e1.validate(bad,present)
                    prior.assert_not_called()
    def test_file_tamper_and_apply_mismatch_rejected(self):
        with self.assertRaises(RuntimeError):
            e1.verify_file(b" " * 35786)
        expected={"installed":True,"catalog":{"pilot":3,"unaffected":"a"*32}}
        e1.preserve(expected,copy.deepcopy(expected))
        for bad in ({"installed":False,"catalog":expected["catalog"]},
                    {"installed":True,"catalog":{"pilot":2,"unaffected":"a"*32}},
                    {"installed":True,"catalog":{"pilot":3,"unaffected":"b"*32}}):
            with self.assertRaises(RuntimeError):
                e1.preserve(expected,bad)
    def test_catalog_preserves_all_original_checks_and_exact_pilot_scope(self):
        sql=e1.catalog_sql()
        self.assertIn(e1.tci.catalog_sql(True).rstrip(";"),sql)
        self.assertIn("industrial_service_private",sql)
        self.assertIn("data_fingerprints",sql)
        self.assertIn("privacy_reviewed_by is null",sql)
        self.assertIn("s.email_normalized=m.email",sql)
        self.assertIn(e1.HELPER,sql)

if __name__=="__main__":
    unittest.main()
