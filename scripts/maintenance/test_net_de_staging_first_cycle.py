"""Focused offline checks for the one-shot staging activation."""
import json
import unittest
from unittest.mock import patch
import net_de_staging_first_cycle as c


class FirstCycle(unittest.TestCase):
    def setUp(self):
        self.intent={"GITHUB_REPOSITORY":c.REPO,"GITHUB_EVENT_NAME":"push",
                     "GITHUB_REF":"refs/heads/main","GITHUB_REF_PROTECTED":"true",
                     "GITHUB_ACTOR":c.OWNER,"GITHUB_ACTOR_ID":c.OWNER_ID,
                     "GITHUB_TRIGGERING_ACTOR":c.OWNER,"GITHUB_RUN_ATTEMPT":"1",
                     "GITHUB_SHA":"a"*40,"GITHUB_WORKFLOW_SHA":"a"*40}
        self.report={"contract":"net-de-cycle-v1","mode":"maintenance",
                     "claim_status":"claimed","claimed":6,"recorded":6,
                     "published":0,"states":{"evidence_supported":2,"retry":1,
                                           "insufficient_evidence":3}}

    def test_intent(self):
        self.assertEqual(c.require_intent(self.intent),"a"*40)
        for key in self.intent:
            with self.subTest(key=key):
                with self.assertRaises(RuntimeError):
                    c.require_intent(dict(self.intent,**{key:"invalid"}))
        for changed in ("2","3"):
            with self.assertRaises(RuntimeError):
                c.require_intent(dict(self.intent,GITHUB_RUN_ATTEMPT=changed))

    def test_epoch_and_first_cycle_sql(self):
        sql=c.disable_sql("2026-12-03T14:00:00+00:00")
        self.assertIn("authorized_until=TIMESTAMPTZ '2026-12-03T14:00:00.000000+00:00'",sql)
        self.assertIn("enabled=false, authorized_until=NULL",sql)
        for invalid in ("2026-12-03T14:00:00","x'; DELETE FROM private.net_de_cycle_policy;--"):
            with self.assertRaises((ValueError,RuntimeError)):
                c.disable_sql(invalid)
        self.assertIn("interval '10 minutes'",c.ENABLE_SQL)
        self.assertIn("EXISTS(SELECT 1 FROM private.net_de_review_attempts)",c.ENABLE_SQL)
        self.assertIn("batch_cap=6 AND daily_cap=6",c.ENABLE_SQL)

    def test_report_and_private_readback(self):
        states=c.validate_report(self.report)
        for bad in (dict(self.report,claimed=7),dict(self.report,published=1),
                    dict(self.report,states={"unknown":6}),
                    dict(self.report,states={"retry":True,"held":5}),
                    dict(self.report,recorded=5)):
            with self.assertRaises(RuntimeError):
                c.validate_report(bad)
        result={"leads":224,"jobs":224,"attempts":6,"finished":6,"leased":0,
                "disabled":True,"states":states}
        out=c.verify_readback(result,states)
        self.assertEqual(out["production_writes"],0)
        self.assertEqual(out["published"],0)
        for bad in (dict(result,leased=1),dict(result,attempts=7),
                    dict(result,disabled=False),dict(result,states={"held":6})):
            with self.assertRaises(RuntimeError):
                c.verify_readback(bad,states)

    def test_closes_authorization_even_when_worker_fails(self):
        import tempfile
        from pathlib import Path
        epoch=json.dumps("2026-12-03T14:00:00+00:00")
        calls=[]
        def query(env,sql,**kwargs):
            calls.append(sql)
            if sql==c.ENABLE_SQL:
                return epoch
            if "SET enabled=false" in sql:
                return "true"
            return ""
        with tempfile.TemporaryDirectory() as tmp, \
             patch.object(c,"checked_revision"), \
             patch.object(c.db,"configured_ca",return_value=Path(tmp)/"ca.pem"), \
             patch.object(c.db,"connection",return_value=("fixture",{})), \
             patch.object(c.db,"read_json",return_value=True), \
             patch.object(c.db,"ledger",return_value={}), \
             patch.object(c.db,"pending_files",return_value=[]), \
             patch.object(c.db,"catalog_state",return_value="restored"), \
             patch.object(c.db,"query",side_effect=query), \
             patch.object(c.db,"run",side_effect=RuntimeError("worker failed")):
            with self.assertRaises(RuntimeError):
                c.execute()
        self.assertEqual(calls.count(c.ENABLE_SQL),1)
        self.assertEqual(sum("SET enabled=false" in x for x in calls),1)


if __name__=="__main__":
    unittest.main()
