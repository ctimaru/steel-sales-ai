import copy
import unittest
from pathlib import Path
from unittest.mock import patch

import sss_ops1_eu_production_adapter as a
import sss_ops1_runner as runner


def command(target="production",mode="plan",**changes):
    return dict(batch=a.BATCH,sha=a.SOURCE_SHA,target=target,mode=mode,
                plan_run=None,manifest=None,staging_run=123 if target=="production" else None) | changes


def production_history():
    return dict(a.BASELINE,**a.PROD_ALIASES)


class EUProduction(unittest.TestCase):
    def test_scope_and_readback(self):
        r=runner.parse_command(f"SSS_OPS1_READBACK staging {a.BATCH} {a.SOURCE_SHA}")
        self.assertEqual(r["mode"],"readback")
        a.authorize(r)
        p=runner.parse_command(f"SSS_OPS1_PLAN production {a.BATCH} {a.SOURCE_SHA} 123")
        a.authorize(p)
        self.assertEqual(runner.versions_for(a.BATCH),a.VERSIONS)
        for c in (command("staging"),command("production","readback"),
                  command(staging_run=None),command(sha="0"*40)):
            with self.assertRaises(RuntimeError):a.authorize(c)

    def test_fourteen_only_and_no_historical_replay(self):
        h=production_history()
        self.assertEqual(len(a.FILES),14)
        self.assertEqual(a.phase(h,"production"),"missing")
        a.expected_pending(command(),h,list(a.FILES))
        for bad in ([],list(a.FILES)+["20261119010500_old.sql"],list(a.FILES)[:-1]):
            with self.assertRaises(RuntimeError):a.expected_pending(command(),h,bad)
        for bad in (dict(a.BASELINE),h|{a.PORTABLE_ONLY[0]:"portable"},h|{a.VERSIONS[0]:"wrong"}):
            with self.assertRaises(RuntimeError):a.phase(bad,"production")
        final=h|{n[:14]:n[15:-4] for n in a.FILES}
        self.assertEqual(a.phase(final,"production"),"installed")
        with self.assertRaises(RuntimeError):a.expected_pending(command(),final,[])
        with self.assertRaises(RuntimeError):a.verify_file(next(iter(a.FILES)),b"changed")

    def test_exact_historical_de_envelopes(self):
        root=Path(__file__).resolve().parents[2]/"supabase"/"migrations"
        self.assertEqual(len(a.DE_WRAPPED),2)
        for name in a.FILES:
            with self.subTest(name=name):
                raw=(root/name).read_bytes()
                self.assertEqual(a.verify_file(name,raw),raw)
                body=a.verified_rehearsal_body(name,raw)
                a.eu.check_sql(body.encode("utf-8"))
                if name in a.DE_WRAPPED:
                    with self.assertRaises(RuntimeError):a.eu.check_sql(raw)
                    self.assertEqual(body,a.de.migration_body(raw))
                    self.assertNotEqual(body.encode("utf-8"),raw)
                else:
                    self.assertEqual(body.encode("utf-8"),raw)
                with self.assertRaises(RuntimeError):
                    a.verified_rehearsal_body(name,raw+b"\nCOMMIT;\n")

    def test_catalog_pins(self):
        for target,present,expected in (("production",False,a.PROD_BEFORE),
                    ("production",True,a.PROD_AFTER),("staging",True,a.STAGE_CATALOG)):
            self.assertEqual(a.validate_catalog(expected,target,present),expected)
            for k in expected:
                with self.assertRaises(RuntimeError):a.validate_catalog(dict(expected,**{k:"changed"}),target,present)
        self.assertEqual(a.PROD_AFTER["base_signature"],a.PROD_BEFORE["base_signature"])
        self.assertEqual(a.PROD_AFTER["new_signature"],a.STAGE_CATALOG["new_signature"])

    def test_catalog_mismatch_diagnostics_are_aggregate_and_fail_closed(self):
        actual=a.PROD_AFTER|{"new_signature":"a"*64,"new_functions":51,
                             "base_signature":"private schema data","secret_key":"sensitive"}
        with self.assertRaises(RuntimeError) as ctx:
            a.validate_catalog(actual,"production",True)
        msg=str(ctx.exception)
        self.assertIn("production/installed",msg)
        self.assertIn("new_functions:expected=52,observed=51",msg)
        self.assertIn("new_signature:expected="+a.PROD_AFTER["new_signature"]+",observed="+"a"*64,msg)
        self.assertIn("base_signature:expected="+a.PROD_AFTER["base_signature"]+",observed=invalid",msg)
        self.assertIn("unexpected_fields",msg)
        for private in ("private schema data","secret_key","sensitive"):
            self.assertNotIn(private,msg)
        with self.assertRaisesRegex(RuntimeError,"phase_mismatch"):
            a.validate_catalog(a.STAGE_CATALOG,"staging",False)
        with self.assertRaisesRegex(RuntimeError,"invalid_catalog"):
            a.validate_catalog("sensitive","production",False)
        actual=dict(a.PROD_BEFORE)
        del actual["trigger_count"]
        with self.assertRaisesRegex(RuntimeError,"trigger_count:expected=0,observed=missing"):
            a.validate_catalog(actual,"production",False)

    def test_only_historical_rows_excluded_from_empty_guard(self):
        orig=a.eu.verify_sql()
        sql=a.installed_sql("production")
        self.assertIn("net_eu_engine1_ro_publication_fence",sql)
        self.assertIn("Integrated default-closed violation",sql)
        self.assertIn("EU routine ACL",sql)
        self.assertIn("New production DE queues must remain empty",sql)
        self.assertIn("network_ro14c_publication_links",sql)
        orig_empty=next(x for x in orig.splitlines() if "net_eu_engine1_windows" in x and "FOREACH obj" in x
                        and "network_ro14c_publication_links" in x)
        changed=orig_empty.replace("'network_ro14c_publication_links','net_ro1_domain_verification_evidence',","")
        self.assertIn(changed,sql)
        self.assertIn(orig_empty,a.installed_sql("staging"))

    def test_disabled_de_probe_is_rollback_only(self):
        probe="private.net_de_cycle_claim(6)->>'status'<>'disabled'"
        for target in ("staging","production"):
            self.assertNotIn(probe,a.installed_sql(target))
            self.assertIn("DE policy must remain disabled",a.installed_sql(target))
            self.assertIn("net_de_overture1_reconcile(ARRAY",a.installed_sql(target))
        self.assertIn(probe,a.installed_sql("production",readonly=False))
        self.assertIn("Integrated default-closed violation",a.installed_sql("production"))

    def test_plan_and_apply_bind_same_exact_rollback_rehearsal(self):
        history=production_history()
        files={name:b"synthetic" for name in a.FILES}
        pending=list(files)
        before=dict(installed=False,catalog=a.PROD_BEFORE,data={"fixture":"same"})
        after=dict(installed=True,catalog=a.PROD_AFTER,data=before["data"])
        staging_digest="b"*64
        plan_cmd=command()
        apply_cmd=command(mode="apply",plan_run=456,manifest="c"*64)
        with patch.object(a,"rehearse",return_value=after) as rehearsal, \
             patch.object(runner,"command_live",return_value=plan_cmd) as live, \
             patch.object(runner,"candidate",return_value=files), \
             patch.object(runner,"ledger",return_value=history), \
             patch.object(runner,"batch_state",return_value=before) as state:
            expected,bound=runner.eu_production_plan_rehearsal(
                plan_cmd,{},history,files,pending,before,staging_digest)
            self.assertEqual(expected,after)
            self.assertEqual(bound,runner.digest(dict(qualified_source=staging_digest,rehearsed_install=after)))
            self.assertNotEqual(bound,staging_digest)
            rehearsal.assert_called_once()
            live.return_value=apply_cmd
            plan=dict(eu_rehearsal_sha256=runner.digest(after),apply_authorized=False)
            self.assertEqual(runner.eu_production_plan_rehearsal(
                apply_cmd,{},history,files,pending,before,staging_digest,plan),(after,bound))
            self.assertEqual(rehearsal.call_count,2)
            for bad in (None,{},dict(plan,apply_authorized=True),dict(plan,eu_rehearsal_sha256="bad")):
                with self.assertRaises(RuntimeError):
                    runner.eu_production_plan_rehearsal(
                        apply_cmd,{},history,files,pending,before,staging_digest,bad)
            self.assertEqual(rehearsal.call_count,2)
            with self.assertRaisesRegex(RuntimeError,"differs from PLAN"):
                runner.eu_production_plan_rehearsal(
                    apply_cmd,{},history,files,pending,before,staging_digest,
                    dict(plan,eu_rehearsal_sha256="d"*64))
            state.return_value=dict(before,data={"fixture":"drift"})
            with self.assertRaisesRegex(RuntimeError,"state changed"):
                runner.eu_production_plan_rehearsal(
                    apply_cmd,{},history,files,pending,before,staging_digest,plan)

    def test_receipt_requires_fresh_readback_not_apply(self):
        p=dict(schema=1,run_id=123,tooling="a"*40,mode="readback",target="staging",
               batch=a.BATCH,sha=a.SOURCE_SHA,result="installed_verified",
               authorization=a.READBACK_AUTH,apply_authorized=False,pending=[],
               versions=list(a.VERSIONS),historical_staging_run=a.HISTORICAL_STAGING_RUN,
               catalog_signature=a.STAGE_CATALOG["new_signature"],history_count=506,
               installed_state_digest="b"*64)
        a.check_stage_receipt(p,"a"*40,123)
        for change in (dict(mode="apply"),dict(apply_authorized=True),dict(tooling="c"*40),
                        dict(versions=[]),dict(historical_staging_run=1),dict(catalog_signature="x")):
            with self.assertRaises(RuntimeError):a.check_stage_receipt(p|change,"a"*40,123)
        with self.assertRaises(RuntimeError):a.preserve(dict(installed=True,data={"x":"a"}),dict(installed=True,data={"x":"b"}))


if __name__=="__main__":
    unittest.main()
