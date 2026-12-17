import unittest
import sss_stock_hosted_acceptance as a

class StockAcceptanceTests(unittest.TestCase):
    def event(self):
        owner={"login":a.ops.OWNER,"id":a.ops.OWNER_ID}
        sha="a"*40
        env=dict(GITHUB_REPOSITORY=a.ops.REPO,GITHUB_EVENT_NAME="workflow_dispatch",
                 GITHUB_REF="refs/heads/main",GITHUB_REF_PROTECTED="true",GITHUB_ACTOR=a.ops.OWNER,
                 GITHUB_ACTOR_ID=str(a.ops.OWNER_ID),GITHUB_TRIGGERING_ACTOR=a.ops.OWNER,
                 GITHUB_RUN_ATTEMPT="1",GITHUB_WORKFLOW_REF=f"{a.ops.REPO}/{a.WORKFLOW}@refs/heads/main",
                 GITHUB_SHA=sha,GITHUB_WORKFLOW_SHA=sha,GITHUB_RUN_ID="123")
        event=dict(repository=dict(full_name=a.ops.REPO,default_branch="main",owner=owner),
                   sender=owner,ref="main",inputs={"operation":"accept"})
        return env,event

    def test_owner_only(self):
        env,event=self.event()
        self.assertEqual(a.command(env,event),("a"*40,123))
        for field,value in (("GITHUB_ACTOR_ID","0"),("GITHUB_REF","refs/heads/other"),
                            ("GITHUB_RUN_ATTEMPT","2"),("GITHUB_WORKFLOW_REF","other"),("GITHUB_REF_PROTECTED","false")):
            with self.subTest(field=field), self.assertRaises(RuntimeError):
                a.command({**env,field:value},event)
        for inputs in ({"operation":"apply"},{"operation":"accept","target":"production"},{}):
            with self.assertRaises(RuntimeError): a.command(env,{**event,"inputs":inputs})

    def test_scope_and_private_seed(self):
        f=a.layout(123);self.assertEqual(f,a.layout(123));self.assertNotEqual(f["company"],a.layout(124)["company"])
        users={r:{"id":f"00000000-0000-4000-8000-00000000000{i}","email":f["emails"][r]} for i,r in enumerate(a.ROLES,1)}
        sql=a.seed_sql(f,users)
        self.assertIn("'pending_review','claimed','unverified'",sql)
        self.assertNotIn("'published'",sql)
        self.assertIn("SYNTHETIC QA ONLY",sql)
        self.assertIn("Stock synthetic scope collision",sql)
        self.assertIn(f["company"],sql)

    def test_redacted_browser_diagnostic(self):
        self.assertEqual(a.public_browser_diagnostic({"phase":"stock-workspace","reason":"browser-document-5xx"}),"stock-workspace browser-document-5xx")
        self.assertEqual(a.public_browser_diagnostic({"phase":"profile-prerequisites","reason":"browser-profile-rpc-state"}),"profile-prerequisites browser-profile-rpc-state")
        self.assertEqual(a.public_browser_diagnostic({"phase":"https://example.test/token","reason":{"secret":"never"}}),"unknown unknown")
        self.assertEqual(a.public_browser_diagnostic({"phase":"stock-workspace","reason":"browser-catalog-status-request-invalid"}),"stock-workspace browser-catalog-status-request-invalid")
        self.assertEqual(a.public_browser_diagnostic({"phase":"preview-login","reason":"browser-dashboard-detour"}),"preview-login browser-dashboard-detour")

    def test_exact_receipt(self):
        r=dict(contract="stock-c62b-hosted-v1",status="pass",viewports=[1440,768,390,320],
               csv=4,xlsx=2,replays=4,denials=6,archived=6,hashes=["a"*64]*6,catalog_status_aborted=4,notification_status_aborted=2,direct_profile_logins=4)
        a.verify_receipt(r)
        for field,value in (("xlsx",0),("archived",5),("denials",0),("viewports",[1440]),("hashes",[]),("catalog_status_aborted",33),("catalog_status_aborted",True),("notification_status_aborted",33),("notification_status_aborted",True),("direct_profile_logins",3)):
            with self.assertRaises(RuntimeError): a.verify_receipt({**r,field:value})

if __name__=="__main__":unittest.main()
