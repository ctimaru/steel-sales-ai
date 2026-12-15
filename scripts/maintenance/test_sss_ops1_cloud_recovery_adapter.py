import copy
import unittest
from unittest.mock import patch

import sss_ops1_cloud_recovery_adapter as a
import sss_ops1_runner as runner


def command(target="staging",**changes):
    return dict(batch=a.BATCH,sha=a.SOURCE_SHA,target=target,mode="plan",
                staging_run=100 if target=="production" else None) | changes


def catalog(target="staging",present=False):
    return dict(target_ok=True,service_schema=True,relations=a.expected_relations(target),
                guards=copy.deepcopy(a.GUARDS),defaults=copy.deepcopy(a.DEFAULTS),
                new=a.expected_routines(present))


class CloudReader(unittest.TestCase):
    def test_exact_owner_commands(self):
        plan=runner.parse_command(f"SSS_OPS1_PLAN staging {a.BATCH} {a.SOURCE_SHA}")
        self.assertEqual(plan["target"],"staging")
        self.assertEqual(runner.versions_for(a.BATCH),(a.VERSION,))
        prod=runner.parse_command(f"SSS_OPS1_PLAN production {a.BATCH} {a.SOURCE_SHA} 123")
        a.authorize(prod)
        self.assertEqual(prod["staging_run"],123)
        for text in (f"SSS_OPS1_PLAN production {a.BATCH} {a.SOURCE_SHA}",
                     f"SSS_OPS1_PLAN staging {a.BATCH} "+'0'*40,
                     f"SSS_OPS1_READBACK staging {a.BATCH} {a.SOURCE_SHA}"):
            with self.assertRaises(RuntimeError):runner.parse_command(text)

    def test_scope_and_exact_pending(self):
        a.expected_pending(command(),{},[a.FILE])
        for cmd in (command(sha="0"*40),command("production",staging_run=None),
                    command(target="other"),command(mode="readback")):
            with self.assertRaises(RuntimeError):a.authorize(cmd)
        for history,pending in (({},[a.FILE,"unexpected.sql"]),({a.VERSION:a.NAME},[]),
                                ({a.VERSION:"other"},[a.FILE]),({"0":a.NAME},[a.FILE])):
            with self.assertRaises(RuntimeError):a.expected_pending(command(),history,pending)
        with self.assertRaises(RuntimeError):a.verify_file(b"changed")

    def test_catalog_target_and_permission_boundaries(self):
        for target in ("staging","production"):
            for present in (False,True):
                c=catalog(target,present)
                self.assertEqual(a.validate_catalog(c,target,present),c)
        for change in ("body","anon","authenticated","service","config","acl"):
            c=catalog("production",True)
            c["new"][a.PRIVATE][change]="changed"
            with self.assertRaises(RuntimeError):a.validate_catalog(c,"production",True)
        with self.assertRaises(RuntimeError):a.validate_catalog(catalog("staging"),"production",False)
        c=catalog();c["guards"]["auth.jwt()"]["body"]="changed"
        with self.assertRaises(RuntimeError):a.validate_catalog(c,"staging",False)

    def test_readback_holds_and_no_raw_data(self):
        def result(status,count):
            return dict(contract="net-it-auto2-cloud-recovery-v1",status=status,count=count)
        a.validate_readback(result("history_unavailable",0),"staging")
        a.validate_readback(result("ready",12),"production")
        a.validate_readback(result("empty",0),"production")
        for target,value in (("staging",result("ready",1)),("production",result("history_unavailable",0)),
                             ("production",result("ready",13)),("production",result("ready",0)),
                             ("production",result("ready",1)|{"items":[]})):
            with self.assertRaises(RuntimeError):a.validate_readback(value,target)

    def test_source_pins(self):
        pr=dict(number=a.PR,state="closed",merged=True,draft=False,merge_commit_sha="b"*40,
                head=dict(sha=a.SOURCE_SHA,ref=a.BRANCH,repo=dict(full_name=a.REPO)),
                base=dict(ref="main",repo=dict(full_name=a.REPO)))
        def api(path):
            if "/pulls/" in path:return pr
            if "/compare/" in path:return dict(status="ahead",behind_by=0)
            if "/actions/runs?" in path:return dict(total_count=1,workflow_runs=[{}])
            raise AssertionError(path)
        def pin(path,sha,blob):
            return b"fixture"
        with patch.object(a,"verify_file",lambda data:data):
            self.assertEqual(a.candidate(command(),"c"*40,api,pin,lambda *_:None),{a.FILE:b"fixture"})
            pr["merged"]=False
            with self.assertRaises(RuntimeError):a.candidate(command(),"c"*40,api,pin,lambda *_:None)

    def test_preserve(self):
        c=dict(installed=True,catalog=catalog("staging",True))
        a.preserve(c,copy.deepcopy(c))
        with self.assertRaises(RuntimeError):a.preserve(c,dict(installed=False,catalog=c["catalog"]))


if __name__=="__main__":
    unittest.main()
