"""TCI preview registration: immutable package, deny-by-default and exact catalog."""
import copy
import unittest
from unittest.mock import patch
import sss_ops1_runner as r
import sss_ops1_autonomous_admission as a
import sss_ops1_super_ai1_tci_e2c_adapter as c

class PreviewRegistration(unittest.TestCase):
    def cmd(self):
        return dict(batch=c.BATCH,sha=c.SOURCE_SHA,target="staging",mode="plan",
            _authorization=c.AUTONOMOUS_AUTH,admission_pr=1,permit_digest="a"*64)
    def catalog(self,present):
        hashes=c.body_hashes()
        deps={sig:dict(body=b,definition=d,owner="postgres",definer=f,acl=c.acl(g),
            anon=False,authenticated=g,service=False) for sig,(b,d,f,g) in c.DEPENDENCIES.items()}
        new={sig:dict(body=hashes[sig],definition="1"*32,owner="postgres",definer=f,acl=c.acl(g),
            volatility=v,config=['search_path=""'],strict=False,set_returning=False,kind="f",language=l,
            returns="jsonb",argnames=args,defaults=None,parallel="u",leakproof=False,
            anon=False,authenticated=g,service=False) if present else None for sig,(_,l,v,f,g,args) in c.NEW.items()}
        prior={k:"2"*32 for k in ("routines","relations","policies","triggers","constraints","columns")}
        prior["data"]={t:"3"*32 for t in c.TABLES}
        return dict(dependencies=deps,new=new,preserve=prior,pilot=dict(draft=1,admissions=0,dispatches=0,confirmations=0,transport_intents=0))
    def test_exact_package_and_registry(self):
        data=c.verify_file((c.cut.ROOT/c.PATH).read_bytes())
        self.assertEqual(len(data),9144)
        self.assertEqual(len(c.body_hashes()),4)
        self.assertFalse((c.cut.ROOT/"supabase/migrations"/c.FILE).exists())
        self.assertEqual(r.versions_for(c.BATCH),(c.VERSION,))
        self.assertEqual(r.REGISTRY["batches"][c.BATCH]["targets"],["staging"])
        self.assertEqual(a.scope(c.BATCH)[0],c)
        for _,batches in r.DISPATCH_SCOPES.values():self.assertNotIn(c.BATCH,batches)
        with self.assertRaises(RuntimeError):c.verify_file(data+b"x")
        with self.assertRaises(RuntimeError):r.parse_command("SSS_OPS1_PLAN staging "+c.BATCH+" "+c.SOURCE_SHA)
    def test_exact_authorization_and_receipt(self):
        cmd=self.cmd();c.authorize(cmd);c.authorize({**cmd,"mode":"apply","plan_job_id":12})
        for k,bad in (("batch","other"),("target","production"),("sha","0"*40),("mode","apply"),("admission_pr",0),("permit_digest","x"),("_authorization","other")):
            with self.subTest(k=k),self.assertRaises(RuntimeError):c.authorize({**cmd,k:bad})
        p=a.exact_permit("2026-12-19T13:00:00Z",c.BATCH)
        self.assertEqual((p["source_pr"],p["migration"],p["migration_sha256"],p["target"],p["max_apply"],p["extra_budget_eur"]),(1811,c.FILE,c.DIGEST,"staging",1,0))
    def test_dependency_pending_and_collision(self):
        with patch.object(c.e2,"installed",return_value=True):
            c.expected_pending(self.cmd(),{},[c.FILE])
            self.assertTrue(c.installed({c.VERSION:c.NAME}))
            for h,p in (({},[]),({},[c.FILE,"other.sql"]),({c.VERSION:c.NAME},[c.FILE]),({c.VERSION:"other"},[c.FILE]),({"20000101000000":c.NAME},[c.FILE])):
                with self.subTest(history=h,pending=p),self.assertRaises(RuntimeError):c.expected_pending(self.cmd(),h,p)
        with patch.object(c.e2,"installed",return_value=False),self.assertRaises(RuntimeError):c.installed({})
    def test_unmerged_package_denied_before_downstream_access(self):
        def api(path):
            if path.endswith("/pulls/1811"):return dict(number=1811,state="open",merged=False,draft=False)
            self.fail("unexpected API "+path)
        def blocked(*args):self.fail("unmerged package reached downstream read")
        with self.assertRaises(RuntimeError):c.candidate(self.cmd(),"a"*40,api,blocked,blocked)
    def test_catalog_exact_authority_and_pilot(self):
        before=self.catalog(False);after=self.catalog(True)
        self.assertEqual(c.validate(before,False),before);self.assertEqual(c.validate(after,True),after)
        for sig in c.NEW:
            for field,value in (("body","0"*32),("acl","{=X/postgres}"),("anon",True),("service",True),("config",[]),("returns","text")):
                v=copy.deepcopy(after);v["new"][sig][field]=value
                with self.subTest(sig=sig,field=field),self.assertRaises(RuntimeError):c.validate(v,True)
        for k in ("admissions","dispatches","confirmations","transport_intents"):
            v=copy.deepcopy(after);v["pilot"][k]=1
            with self.assertRaises(RuntimeError):c.validate(v,True)
        v=copy.deepcopy(after);v["dependencies"][next(iter(c.DEPENDENCIES))]["body"]="0"*32
        with self.assertRaises(RuntimeError):c.validate(v,True)
        with self.assertRaises(RuntimeError):c.validate(after,False)
        with self.assertRaises(RuntimeError):c.validate(before,True)
    def test_preservation_and_rollback_contract(self):
        sql=c.catalog_sql()
        for sig in (*c.DEPENDENCIES,*c.NEW):self.assertIn(sig,sql)
        self.assertIn("p.oid not in(select to_regprocedure",sql)
        self.assertIn("private.super_ai1_c1_admissions",sql)
        self.assertIn("rfqh_assisted_private.transport_intents",sql)
        self.assertNotIn("super_ai1_tci_review_company_contacts(ARRAY",sql)
        expected=dict(installed=True,catalog=self.catalog(True))
        c.preserve(expected,copy.deepcopy(expected))
        v=copy.deepcopy(expected);v["catalog"]["preserve"]["data"][c.TABLES[0]]="4"*32
        with self.assertRaises(RuntimeError):c.preserve(expected,v)
        with self.assertRaises(RuntimeError):c.preserve(expected,dict(installed=False,catalog=expected["catalog"]))
if __name__=="__main__":unittest.main()
