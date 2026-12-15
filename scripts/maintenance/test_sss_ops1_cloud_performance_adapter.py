import copy
import unittest

import sss_ops1_cloud_recovery_adapter as original
import sss_ops1_cloud_performance_adapter as a
import sss_ops1_runner as runner


def command(target="staging",**changes):
    return dict(batch=a.BATCH,sha=a.SOURCE_SHA,target=target,mode="plan",
                staging_run=100 if target=="production" else None,
                stage_mode="apply" if target=="production" else None) | changes


def catalog(target="staging",present=False):
    return dict(target_ok=True,service_schema=True,relations=original.expected_relations(target),
                guards=copy.deepcopy(original.GUARDS),defaults=copy.deepcopy(original.DEFAULTS),
                new=a.expected_routines(present))


class CloudPerformance(unittest.TestCase):
    def test_owner_parse(self):
        plan=runner.parse_command(f"SSS_OPS1_PLAN staging {a.BATCH} {a.SOURCE_SHA}")
        self.assertEqual(plan["mode"],"plan")
        self.assertEqual(runner.versions_for(a.BATCH),(a.VERSION,))
        prod=runner.parse_command(f"SSS_OPS1_PLAN production {a.BATCH} {a.SOURCE_SHA} 123")
        self.assertEqual(prod["stage_mode"],"apply")
        rec=runner.parse_command(f"SSS_OPS1_PLAN production {a.BATCH} {a.SOURCE_SHA} READBACK 123")
        self.assertEqual(rec["stage_mode"],"readback")
        read=runner.parse_command(f"SSS_OPS1_READBACK staging {a.BATCH} {a.SOURCE_SHA} 123")
        self.assertEqual(read["source_apply_run"],123)
        apply=runner.parse_command(f"SSS_OPS1_APPLY production {a.BATCH} {a.SOURCE_SHA} 456 {'a'*64} READBACK 123")
        self.assertEqual((apply["plan_run"],apply["staging_run"],apply["stage_mode"]),(456,123,"readback"))
        for bad in (f"SSS_OPS1_READBACK production {a.BATCH} {a.SOURCE_SHA} 123",
                    f"SSS_OPS1_READBACK staging {a.BATCH} {a.SOURCE_SHA}",
                    f"SSS_OPS1_PLAN staging {a.BATCH} {a.SOURCE_SHA} 123",
                    f"SSS_OPS1_PLAN production {a.BATCH} {a.SOURCE_SHA}",
                    f"SSS_OPS1_PLAN production {a.BATCH} {'0'*40} 123"):
            with self.assertRaises(RuntimeError):runner.parse_command(bad)

    def test_exact_predecessor_and_one_pending(self):
        h={original.VERSION:original.NAME}
        a.expected_pending(command(),h,[a.FILE])
        for history,pending in (({},[a.FILE]),(h,[a.FILE,"other.sql"]),
                                (h|{a.VERSION:a.NAME},[]),(h|{a.VERSION:"other"},[a.FILE])):
            with self.assertRaises(RuntimeError):a.expected_pending(command(),history,pending)
        with self.assertRaises(RuntimeError):a.verify_file(b"changed")

    def test_only_private_body_changes(self):
        for target in ("staging","production"):
            for present in (False,True):
                c=catalog(target,present)
                self.assertEqual(a.validate_catalog(c,target,present),c)
        for field in ("body","acl","definer","anon","authenticated","service","config"):
            c=catalog("production",True)
            c["new"][original.PRIVATE][field]="changed"
            with self.assertRaises(RuntimeError):a.validate_catalog(c,"production",True)
        c=catalog("staging",True)
        c["new"][original.PUBLIC]["body"]="changed"
        with self.assertRaises(RuntimeError):a.validate_catalog(c,"staging",True)
        with self.assertRaises(RuntimeError):a.validate_catalog(catalog("staging"),"production",False)

    def test_never_invoke_slow_predecessor(self):
        h={original.VERSION:original.NAME}
        calls=[]
        def read(_,sql):
            calls.append(sql)
            return catalog("production",False)
        self.assertFalse(a.state({},h,command("production"),read)["installed"])
        self.assertEqual(calls,[original.catalog_sql()])
        self.assertIn("statement_timeout='6s'",a.READBACK)

    def test_receipts(self):
        p=dict(schema=1,run_id=123,tooling="a"*40,mode="apply",target="staging",
               batch=a.BATCH,sha=a.SOURCE_SHA,versions=[a.VERSION],history_count=506,
               pending=[a.VERSION],result="verified",manifest="b"*64)
        a.check_stage_receipt(p,"apply","a"*40,123)
        for change in (dict(tooling="c"*40),dict(versions=[original.VERSION]),dict(result="planned"),dict(pending=[])):
            with self.assertRaises(RuntimeError):a.check_stage_receipt(p|change,"apply","a"*40,123)
        q=p|dict(mode="readback",result="installed_verified",pending=[],authorization=a.READBACK_AUTH,
                 apply_authorized=False,source_apply_run=12,source_apply_digest="c"*64,installed_state_digest="d"*64)
        a.check_stage_receipt(q,"readback","a"*40,123)
        with self.assertRaises(RuntimeError):a.check_stage_receipt(q|dict(apply_authorized=True),"readback","a"*40,123)
        with self.assertRaises(RuntimeError):a.check_stage_receipt(q,"apply","a"*40,123)

    def test_installed_readback_hold(self):
        h={original.VERSION:original.NAME,a.VERSION:a.NAME}
        cmd=command(mode="readback",source_apply_run=100)
        def read(_,sql):
            if sql==original.catalog_sql():return catalog("staging",True)
            if sql==a.READBACK:return dict(contract="net-it-auto2-cloud-recovery-v1",status="history_unavailable",count=0)
            raise AssertionError(sql)
        self.assertTrue(a.installed_evidence({},cmd,read,lambda _:h)["installed"]["installed"])
        with self.assertRaises(RuntimeError):a.installed_evidence({},cmd,read,lambda _:{original.VERSION:original.NAME})


if __name__=="__main__":
    unittest.main()
