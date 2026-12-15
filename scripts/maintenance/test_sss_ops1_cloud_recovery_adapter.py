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
        readback=runner.parse_command(f"SSS_OPS1_READBACK staging {a.BATCH} {a.SOURCE_SHA}")
        self.assertEqual(readback["mode"],"readback")
        a.authorize(readback)
        for text in (f"SSS_OPS1_PLAN production {a.BATCH} {a.SOURCE_SHA}",
                     f"SSS_OPS1_PLAN staging {a.BATCH} "+'0'*40,
                     f"SSS_OPS1_READBACK production {a.BATCH} {a.SOURCE_SHA} 123",
                     f"SSS_OPS1_READBACK staging {a.BATCH} {a.SOURCE_SHA} 123",
                     f"SSS_OPS1_READBACK staging commercial-1676 {runner.REGISTRY['batches']['commercial-1676']['accepted_sha']}"):
            with self.assertRaises(RuntimeError):runner.parse_command(text)

    def test_scope_and_exact_pending(self):
        a.expected_pending(command(),{},[a.FILE])
        for cmd in (command(sha="0"*40),command("production",staging_run=None),
                    command(target="other"),command("production",mode="readback"),
                    command(mode="readback",plan_run=100)):
            with self.assertRaises(RuntimeError):a.authorize(cmd)
        for history,pending in (({},[a.FILE,"unexpected.sql"]),({a.VERSION:a.NAME},[]),
                                ({a.VERSION:"other"},[a.FILE]),({"0":a.NAME},[a.FILE])):
            with self.assertRaises(RuntimeError):a.expected_pending(command(),history,pending)
        with self.assertRaises(RuntimeError):a.verify_file(b"changed")
        with self.assertRaises(RuntimeError):a.expected_pending(command(mode="readback"),{},[a.FILE])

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

    def test_original_apply_is_provenance_only(self):
        old=dict(schema=1,run_id=a.ORIGINAL_APPLY_RUN,tooling=a.ORIGINAL_TOOLING,
                 batch=a.BATCH,sha=a.SOURCE_SHA,target="staging",mode="apply",
                 result="verified",manifest=a.ORIGINAL_MANIFEST,
                 versions=[a.VERSION],pending=[a.VERSION],history_count=505)
        a.check_original_apply(old)
        for change in (dict(run_id=1),dict(tooling="0"*40),dict(manifest="0"*64),
                       dict(versions=[]),dict(history_count=504),dict(result="planned")):
            with self.assertRaises(RuntimeError):a.check_original_apply(old|change)
        with self.assertRaises(RuntimeError):a.check_readback_receipt(old,a.ORIGINAL_TOOLING,a.ORIGINAL_APPLY_RUN)

    def test_installed_evidence_read_only(self):
        cmd=command(mode="readback")
        history={a.VERSION:a.NAME}
        def ledger(env):
            return history.copy()
        def read_json(env,sql):
            if sql==a.catalog_sql():return catalog("staging",True)
            if sql==a.READBACK:return dict(contract="net-it-auto2-cloud-recovery-v1",status="history_unavailable",count=0)
            raise AssertionError("Unexpected SQL")
        result=a.installed_evidence({},cmd,read_json,ledger)
        self.assertEqual(result["history"],history)
        self.assertTrue(result["installed"]["installed"])
        with self.assertRaises(RuntimeError):a.installed_evidence({},cmd,read_json,lambda _: {})
        with self.assertRaises(RuntimeError):a.installed_evidence({},command(),read_json,ledger)
        calls=iter([history,history|{"1":"other"}])
        with self.assertRaises(RuntimeError):a.installed_evidence({},cmd,read_json,lambda _:next(calls))

    def test_current_main_readback_receipt(self):
        proof=dict(schema=1,run_id=123,tooling="c"*40,batch=a.BATCH,sha=a.SOURCE_SHA,
                   target="staging",mode="readback",result="installed_verified",
                   authorization=a.READBACK_AUTH,apply_authorized=False,
                   versions=[a.VERSION],pending=[],history_count=505,
                   source_apply_run=a.ORIGINAL_APPLY_RUN,source_apply_manifest=a.ORIGINAL_MANIFEST,
                   manifest="a"*64,source_apply_digest="b"*64,installed_state_digest="c"*64)
        a.check_readback_receipt(proof,"c"*40,123)
        for change in (dict(tooling="d"*40),dict(mode="apply"),dict(apply_authorized=True),
                       dict(source_apply_run=1),dict(pending=[a.VERSION]),dict(versions=[]),
                       dict(result="verified"),dict(installed_state_digest="raw"),
                       dict(target="production"),dict(history_count=504)):
            with self.assertRaises(RuntimeError):a.check_readback_receipt(proof|change,"c"*40,123)
        with self.assertRaises(RuntimeError):a.check_readback_receipt(proof,"c"*40,124)
        with patch.object(runner,"receipt_from",return_value=proof) as read:
            self.assertEqual(runner.cloud_staging_proof(command("production",staging_run=123),"c"*40,None),
                             runner.digest(proof))
            read.assert_called_once_with(123,"c"*40,"readback","staging",
                                         command("production",staging_run=123),None)

    def test_preserve(self):
        c=dict(installed=True,catalog=catalog("staging",True))
        a.preserve(c,copy.deepcopy(c))
        with self.assertRaises(RuntimeError):a.preserve(c,dict(installed=False,catalog=c["catalog"]))


if __name__=="__main__":
    unittest.main()
