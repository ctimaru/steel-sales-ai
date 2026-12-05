import json
import unittest
from datetime import datetime, timezone
from uuid import uuid4

import sss_ops1_identity_live as live

class HostedQAContract(unittest.TestCase):
    def event(self, body=None):
        now=datetime.now(timezone.utc)
        stamp=now.isoformat()
        owner={"login":"ctimaru","id":22219219}
        e=dict(GITHUB_EVENT_NAME="issue_comment",GITHUB_REF="refs/heads/main",
               GITHUB_REF_PROTECTED="true",GITHUB_REPOSITORY="ctimaru/steel-sales-ai",
               GITHUB_ACTOR="ctimaru",GITHUB_ACTOR_ID="22219219",
               GITHUB_TRIGGERING_ACTOR="ctimaru",GITHUB_RUN_ATTEMPT="1",GITHUB_RUN_ID="12345")
        event=dict(action="created",repository={"full_name":e["GITHUB_REPOSITORY"],"owner":owner},
                   sender=owner,issue={"state":"open","number":1717,"pull_request":{"url":"test"}},
                   comment={"body":body or f"SSS_IDENTITY_LIVE staging {live.SOURCE} {live.APPLY_RUN}",
                            "id":123,"user":owner,"author_association":"OWNER",
                            "created_at":stamp,"updated_at":stamp})
        return e,event,now

    def test_exact_commands(self):
        for action,mode in (("SSS_IDENTITY_LIVE","accept"),("SSS_IDENTITY_PREFLIGHT","preflight")):
            self.assertEqual(live.parse(f"{action} staging {live.SOURCE} {live.APPLY_RUN}"),(mode,None))
        self.assertEqual(live.parse("SSS_IDENTITY_RETIRE staging 12345"),("retire",12345))
        for bad in (f"SSS_IDENTITY_LIVE production {live.SOURCE} {live.APPLY_RUN}",
                    f"SSS_IDENTITY_LIVE staging {live.SOURCE} 1",
                    f"SSS_IDENTITY_LIVE staging {'a'*40} {live.APPLY_RUN}",
                    "SSS_IDENTITY_RETIRE staging 1;DELETE", "SSS_IDENTITY_RETIRE staging 0",
                    "SSS_IDENTITY_RETIRE staging 01", "SSS_IDENTITY_RETIRE production 12345"):
            with self.assertRaises(RuntimeError):live.parse(bad)

    def test_owner_event(self):
        env,event,now=self.event()
        mode,f,_=live.owner_event(env,event,now)
        self.assertEqual((mode,f["run_id"]),("accept",12345))
        for key,value in (("GITHUB_REF","refs/heads/other"),("GITHUB_REF_PROTECTED","false"),
                          ("GITHUB_RUN_ATTEMPT","2"),("GITHUB_ACTOR_ID","123"),
                          ("GITHUB_EVENT_NAME","pull_request"),("GITHUB_TRIGGERING_ACTOR","bot")):
            with self.assertRaises(RuntimeError):live.owner_event({**env,key:value},event,now)
        for key,value in (("author_association","MEMBER"),("updated_at","edited")):
            changed={**event,"comment":{**event["comment"],key:value}}
            with self.assertRaises(RuntimeError):live.owner_event(env,changed,now)
        changed={**event,"issue":{**event["issue"],"number":1720}}
        with self.assertRaises(RuntimeError):live.owner_event(env,changed,now)

    def test_retire_command_uses_original_scope(self):
        env,event,now=self.event("SSS_IDENTITY_RETIRE staging 54321")
        mode,f,_=live.owner_event(env,event,now)
        self.assertEqual((mode,f["run_id"]),("retire",54321))
        self.assertNotEqual(f["company"],live.layout(12345)["company"])

    def test_fixture_namespace_and_literals(self):
        f=live.layout(12345)
        self.assertEqual(f,live.layout(12345))
        self.assertNotEqual(f["company"],live.layout(12346)["company"])
        self.assertEqual(len(set(f[k] for k in ("company","org","other","claim","link"))),5)
        self.assertTrue(all(x.endswith("@smartsteelsales.test") for x in f["emails"].values()))
        self.assertTrue(f["domain"].endswith(".example.test"))
        for bad in (0,-1,"1",10**16):
            with self.assertRaises(RuntimeError):live.layout(bad)
        self.assertEqual(live.sql_text("a'b"),"'a''b'")
        with self.assertRaises(Exception):live.sql_uuid("not-a-uuid")

    def test_seed_and_retire_never_change_schema_or_delete_identity_history(self):
        f=live.layout(12345)
        users={role:{"id":str(uuid4())} for role in live.ROLES}
        seed=live.seed_sql(f,users)
        retire=live.retire_sql(f,users)
        self.assertIn("'draft','claimed','unverified'",seed)
        self.assertIn("raw_app_meta_data->>'qa_marker'",seed)
        self.assertIn("synthetic scope conflict",seed)
        self.assertIn("publication_status='archived'",retire)
        self.assertIn("retirement provenance mismatch",retire)
        self.assertIn("DELETE FROM auth.sessions WHERE user_id IN",retire)
        self.assertIn(" OR true OR user_id IS NULL",live.retire_sql(f,{}))
        for sql in (seed,retire):
            self.assertNotIn("DISABLE TRIGGER",sql.upper())
            self.assertNotIn("TRUNCATE ",sql.upper())
            self.assertNotIn("DELETE FROM PRIVATE.",sql.upper())
            self.assertNotIn("DELETE FROM AUTH.USERS",sql.upper())
            self.assertNotIn("ALTER TABLE ",sql.upper())
            self.assertTrue(sql.rstrip().endswith("COMMIT;"))

if __name__=="__main__":
    unittest.main()
