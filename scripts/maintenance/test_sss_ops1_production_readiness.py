from datetime import datetime, timezone, timedelta
import unittest
from unittest.mock import patch
import sss_ops1_production_readiness as m

class Readiness(unittest.TestCase):
    def fixtures(self):
        owner={"login":m.ops.OWNER,"id":m.ops.OWNER_ID}
        now=datetime.now(timezone.utc)
        env=dict(GITHUB_EVENT_NAME="issue_comment",GITHUB_REF="refs/heads/main",
                 GITHUB_REF_PROTECTED="true",GITHUB_REPOSITORY=m.ops.REPO,
                 GITHUB_ACTOR=m.ops.OWNER,GITHUB_ACTOR_ID=str(m.ops.OWNER_ID),
                 GITHUB_TRIGGERING_ACTOR=m.ops.OWNER,GITHUB_RUN_ATTEMPT="1")
        e=dict(action="created",repository=dict(full_name=m.ops.REPO,owner=owner),
               sender=owner,issue=dict(number=m.PR,pull_request={"url":"fixture"}),
               comment=dict(id=1,user=owner,author_association="OWNER",body=m.COMMAND,
                            created_at=now.isoformat(),updated_at=now.isoformat()))
        return env,e,now

    def test_owner_event(self):
        env,e,now=self.fixtures()
        self.assertEqual(m.validate_event(env,e,now)["id"],1)
        for k,v in [("GITHUB_REF_PROTECTED","false"),("GITHUB_RUN_ATTEMPT","2"),
                    ("GITHUB_TRIGGERING_ACTOR","other"),("GITHUB_REF","refs/heads/feature")]:
            with self.assertRaises(RuntimeError):m.validate_event({**env,k:v},e,now)
        for c in [{"body":m.COMMAND+" APPLY"},{"updated_at":"edited"},
                  {"user":{"login":"bot","id":9}}]:
            with self.assertRaises(RuntimeError):m.validate_event(env,{**e,"comment":{**e["comment"],**c}},now)
        with self.assertRaises(RuntimeError):m.validate_event(env,e,now+timedelta(hours=3))
        with self.assertRaises(RuntimeError):m.validate_event(env,{**e,"issue":{"number":1700,"pull_request":True}},now)

    def test_exact_environment_branch(self):
        e={"name":m.ENVIRONMENT,"deployment_branch_policy":{"custom_branch_policies":True,"protected_branches":False}}
        branches={"total_count":1,"branch_policies":[{"name":"main","type":"branch"}]}
        self.assertTrue(m.validate_environment(e,branches))
        for bad in [{**e,"name":"staging"},{**e,"deployment_branch_policy":None},
                    {**e,"deployment_branch_policy":{"protected_branches":True,"custom_branch_policies":False}}]:
            with self.assertRaises(RuntimeError):m.validate_environment(bad,branches)
        for bad in [{"total_count":0,"branch_policies":[]},
                    {"total_count":1,"branch_policies":[{"name":"*","type":"branch"}]},
                    {"total_count":1,"branch_policies":[{"name":"main","type":"tag"}]},
                    {"total_count":2,"branch_policies":branches["branch_policies"]*2}]:
            with self.assertRaises(RuntimeError):m.validate_environment(e,bad)

    def test_catalog_is_fixed_select(self):
        self.assertTrue(m.CATALOG.strip().startswith("SELECT "))
        self.assertIn("transaction_read_only",m.CATALOG)
        self.assertIn("20261205114850",m.CATALOG)
        self.assertNotRegex(m.CATALOG.upper(),r"\b(INSERT|UPDATE|DELETE|ALTER|DROP|GRANT|CREATE|TRUNCATE)\b")

    def test_fixed_failure_classes_without_secret_details(self):
        for stage, message, expected in [
            ("CONNECTION", "Wrong Supabase target", "TARGET_MISMATCH"),
            ("CONNECTION", "Encode URI password characters", "PASSWORD_ENCODING"),
            ("CONNECTION", "Missing or invalid database password", "PASSWORD_PLACEHOLDER_OR_INVALID"),
            ("CONNECTION", "Expected direct/session PostgreSQL URI on port 5432", "URI_FORMAT_OR_PORT"),
            ("CATALOG", "Production read-only readiness failed [TLS_CERTIFICATE]", "TLS_CERTIFICATE"),
            ("CATALOG", "Production read-only readiness failed [AUTHENTICATION]", "AUTHENTICATION"),
            ("CATALOG", "postgresql://user:DO_NOT_LOG@host failed [SECRET]", "FAILED"),
            ("CA", "DO_NOT_LOG", "FAILED"),
        ]:
            with self.subTest(stage=stage, expected=expected):
                with self.assertRaises(m.ReadinessFailure) as got:
                    with m.checked(stage):
                        raise RuntimeError(message)
                self.assertEqual(got.exception.stage, stage)
                self.assertEqual(got.exception.category, expected)
                self.assertNotIn("DO_NOT_LOG", str(got.exception))
        failure=m.ReadinessFailure("SECRET_STAGE","SECRET_VALUE")
        self.assertEqual((failure.stage,failure.category),("UNKNOWN","FAILED"))

if __name__=="__main__":
    unittest.main()
