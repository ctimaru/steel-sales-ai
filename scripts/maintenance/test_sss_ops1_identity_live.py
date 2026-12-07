import copy
import json
import os
import unittest
from unittest.mock import patch
from datetime import datetime, timezone
from uuid import uuid4

import sss_ops1_identity_live as live
import identity_b6c3_local_browser as local_browser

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

class HistoricalInstallationContract(unittest.TestCase):
    def artifact(self,expired=False):
        return dict(total_count=1,artifacts=[dict(
            id=live.INSTALL_ARTIFACT_ID,name=live.ops.ARTIFACT,
            digest=live.INSTALL_ARTIFACT_DIGEST,size_in_bytes=511,
            expires_at=live.INSTALL_ARTIFACT_EXPIRES,expired=expired,
            workflow_run=dict(id=live.APPLY_RUN,head_sha=live.APPLY_TOOLING))])

    def test_only_exact_verified_staging_record(self):
        live.validate_installation_receipt(copy.deepcopy(live.INSTALL_RECEIPT))
        for key,value in (("target","production"),("mode","plan"),("result","planned"),
                          ("run_id",1),("manifest","0"*64),("tooling","a"*40),
                          ("sha","b"*40),("history_count",486),("versions",[]),
                          ("acceptance",{"comment_id":1,"method":"single_founder"})):
            with self.subTest(key=key):
                receipt=copy.deepcopy(live.INSTALL_RECEIPT)
                receipt[key]=value
                with self.assertRaises(RuntimeError):live.validate_installation_receipt(receipt)

    def test_historical_run_must_be_original_successful_owner_apply(self):
        run=dict(id=live.APPLY_RUN,status="completed",conclusion="success",
                 path=live.ops.WORKFLOW,event="issue_comment",head_branch="main",
                 head_sha=live.APPLY_TOOLING,run_attempt=1,
                 actor=dict(id=live.ops.OWNER_ID,login=live.ops.OWNER),
                 repository=dict(full_name=live.ops.REPO))
        live.validate_installation_run(run)
        for key,value in (("conclusion","failure"),("run_attempt",2),("id",1),
                          ("event","pull_request"),("head_sha","a"*40),("head_branch","other"),
                          ("actor",{"id":123,"login":"someone"}),("path",live.WORKFLOW)):
            with self.subTest(key=key):
                with self.assertRaises(RuntimeError):live.validate_installation_run({**run,key:value})

    def test_original_artifact_remains_required_during_retention(self):
        before=datetime(2026,12,7,tzinfo=timezone.utc)
        self.assertTrue(live.validate_installation_artifacts(self.artifact(),before))
        for invalid in (dict(total_count=0,artifacts=[]),self.artifact(True)):
            with self.assertRaises(RuntimeError):live.validate_installation_artifacts(invalid,before)
        for key,value in (("id",1),("digest","sha256:"+"0"*64),("size_in_bytes",512),
                          ("workflow_run",{"id":1}),("expires_at","2026-12-06T00:00:00Z")):
            result=self.artifact()
            result["artifacts"][0][key]=value
            with self.assertRaises(RuntimeError):live.validate_installation_artifacts(result,before)

    def test_retention_expiry_only_allows_registered_historical_record(self):
        after=datetime(2026,12,13,tzinfo=timezone.utc)
        for result in (dict(total_count=0,artifacts=[]),self.artifact(True)):
            self.assertFalse(live.validate_installation_artifacts(result,after))
            with self.assertRaises(RuntimeError):
                live.validate_installation_artifacts(result,after,require_archive=True)
        self.assertTrue(live.validate_installation_artifacts(self.artifact(),after))
        # Expiration must never forgive a mismatched artifact.
        changed=self.artifact(True)
        changed["artifacts"][0]["digest"]="sha256:"+"1"*64
        with self.assertRaises(RuntimeError):live.validate_installation_artifacts(changed,after)

class BrowserRetryContract(unittest.TestCase):
    def previous_users(self):
        return {r:dict(id=str(uuid4()),banned=True) for r in live.ROLES}

    def retired_state(self):
        return dict(retired_company=1,revoked_claim=1,revoked_link=1,
                    active_memberships=0,active_sessions=0,prior_corrections=0,active_qa_users=0)

    def test_previous_retirement_exact_readback(self):
        users=self.previous_users()
        with patch.object(live,"fixture_users",return_value=users),patch.object(live.ops,"read_json",return_value=self.retired_state()) as read:
            live.reconcile_previous_browser_fixture({})
        query=read.call_args.args[1]
        previous=live.layout(47843004404)
        self.assertIn(previous["marker"],query)
        self.assertIn(previous["company"],query)
        self.assertIn("prior_corrections",query)

    def test_previous_fixture_active_or_partial_is_refused(self):
        for key in ("active_memberships","active_sessions","prior_corrections","active_qa_users"):
            state={**self.retired_state(),key:1}
            with patch.object(live,"fixture_users",return_value=self.previous_users()),patch.object(live.ops,"read_json",return_value=state):
                with self.assertRaises(RuntimeError):live.reconcile_previous_browser_fixture({})
        users=self.previous_users()
        users["viewer"]["banned"]=False
        with patch.object(live,"fixture_users",return_value=users):
            with self.assertRaises(RuntimeError):live.reconcile_previous_browser_fixture({})

    def test_disposable_browser_requires_pr_and_exact_loopback(self):
        env=dict(GITHUB_ACTIONS="true",GITHUB_REPOSITORY=live.ops.REPO,
                 GITHUB_EVENT_NAME="pull_request",GITHUB_RUN_ATTEMPT="1",
                 GITHUB_REF="refs/pull/1729/merge",GITHUB_RUN_ID="12345",
                 IDENTITY_B6C3_DISPOSABLE_BROWSER="1",RUNNER_TEMP="/tmp/identity-test")
        with patch.dict(os.environ,env,clear=True):
            pg,f,_=local_browser.local_guard()
            self.assertEqual((pg["PGHOST"],pg["PGPORT"],f["run_id"]),("127.0.0.1","54322",12345))
        for key,value in (("GITHUB_EVENT_NAME","issue_comment"),("GITHUB_REF","refs/heads/main"),
                          ("IDENTITY_B6C3_DISPOSABLE_BROWSER","0"),("STAGING_READY1_DB_URL","forbidden"),
                          ("STAGING_READY2B_AUTH_SECRET_KEY","forbidden"),("SSS_OPS1_PRODUCTION_DB_URL","forbidden")):
            with patch.dict(os.environ,{**env,key:value},clear=True):
                with self.assertRaises(RuntimeError):local_browser.local_guard()

@unittest.skipUnless(os.environ.get("IDENTITY_B6C3_DISPOSABLE_LOCAL")=="1","Disposable CLI fixture only")
class LocalFixtureSQL(unittest.TestCase):
    def test_seed_and_retire_against_full_local_schema(self):
        # This test cannot inherit a hosted DSN or use a hosted endpoint.
        env={k:os.environ[k] for k in live.ops.BASE_ENV if k in os.environ}
        env.update(PGHOST="127.0.0.1",PGPORT="54322",PGDATABASE="postgres",
                   PGUSER="postgres",PGPASSWORD="postgres",PGSSLMODE="disable",
                   PGCONNECT_TIMEOUT="5",PGOPTIONS="-c statement_timeout=60000")
        f=live.layout(987654321)
        live.clean_start(env,f)
        users={role:{"id":str(uuid4())} for role in live.ROLES}
        values=",".join(f"({live.sql_uuid(users[role]['id'])},{live.sql_text(f['emails'][role])},now(),jsonb_build_object('qa_marker',{live.sql_text(f['marker'])}))" for role in live.ROLES)
        live.ops.query(env,"INSERT INTO auth.users(id,email,email_confirmed_at,raw_app_meta_data) VALUES "+values+";",label="Disposable QA Auth fixture")
        self.assertEqual(len(live.fixture_users(env,f)),3)
        live.ops.query(env,live.seed_sql(f,users),label="Disposable hosted fixture SQL")
        before=live.business_state(env,f)
        self.assertTrue(before["draft"])
        self.assertIsNotNone(before["canonical_hash"])
        self.assertEqual(before["corrections"],0)
        s=live.scope(f)
        verified=live.ops.read_json(env,f"""SELECT jsonb_build_object(
            'organizations',(SELECT count(*) FROM public.organizations WHERE id IN ({s['org']},{s['other']})),
            'memberships',(SELECT count(*) FROM public.organization_memberships WHERE organization_id IN ({s['org']},{s['other']}) AND status='active'),
            'link',(SELECT count(*) FROM public.organization_network_company_links WHERE id={s['link']} AND link_status='active'),
            'claim',(SELECT count(*) FROM public.network_company_claims WHERE id={s['claim']} AND status='approved' AND proof_status='verified'));""")
        self.assertEqual(verified,dict(organizations=2,memberships=3,link=1,claim=1))
        live.ops.query(env,live.retire_sql(f,users),label="Disposable hosted retirement SQL")
        live.ops.query(env,live.retire_sql(f,users),label="Disposable retirement idempotency")
        retired=live.ops.read_json(env,f"""SELECT jsonb_build_object(
            'archived',(SELECT count(*) FROM public.network_companies WHERE id={s['company']} AND publication_status='archived' AND claimed_status='revoked' AND vat_id IS NULL),
            'active_memberships',(SELECT count(*) FROM public.organization_memberships WHERE organization_id IN ({s['org']},{s['other']}) AND status='active'),
            'revoked_link',(SELECT count(*) FROM public.organization_network_company_links WHERE id={s['link']} AND link_status='revoked'),
            'revoked_claim',(SELECT count(*) FROM public.network_company_claims WHERE id={s['claim']} AND status='revoked'));""")
        self.assertEqual(retired,dict(archived=1,active_memberships=0,revoked_link=1,revoked_claim=1))
        print("IDENTITY_B6C3_LOCAL_FIXTURE_PASS actual draft seed and idempotent retirement; no hosted access")

if __name__=="__main__":
    unittest.main()
