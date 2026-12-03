"""Offline guards and the real reconstruction contract on disposable PostgreSQL."""
import hashlib
import json
import os
import re
import subprocess
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

import net_de_staging_runner as runner
import net_de_maintenance_candidate as candidate
import net_de_owner_command as command
from datetime import datetime, timezone
from copy import deepcopy


class Guards(unittest.TestCase):
    def test_only_staging_session_endpoint(self):
        ref=runner.REF
        good=f"postgresql://postgres.{ref}:test%40only@aws-0-eu-central-1.pooler.supabase.com:5432/postgres?sslmode=require"
        with patch.dict(os.environ, {"PGHOSTADDR":"127.0.0.1","PGOPTIONS":"-c role=anon","PGSERVICE":"wrong"},clear=False):
            url,env=runner.connection(good)
        self.assertEqual(parse_qs(urlsplit(url).query),{"sslmode":["verify-full"],"sslrootcert":[str(runner.SYSTEM_CA)]})
        self.assertEqual(env["PGSSLROOTCERT"],str(runner.SYSTEM_CA))
        self.assertEqual(env["PGPASSWORD"],"test@only")
        self.assertEqual(env["PGSSLMODE"],"verify-full")
        for key in ("PGHOSTADDR","PGOPTIONS","PGSERVICE"):
            self.assertNotIn(key,env)
        for bad in (good.replace(ref,"ecrafjdummcdfycznitx"),good.replace(":5432",":6543"),
                    good.replace("sslmode=require","host=evil.example"),""):
            with self.assertRaises((ValueError,RuntimeError)):
                runner.connection(bad)

    def test_project_ca_and_same_trust_for_both_clients(self):
        pem=re.search(r"-----BEGIN CERTIFICATE-----.*?-----END CERTIFICATE-----",
                      runner.SYSTEM_CA.read_text(encoding="ascii"),re.S).group(0)
        with tempfile.TemporaryDirectory() as tmp:
            directory=Path(tmp)
            bundled_directory=directory/"bundled"
            bundled_directory.mkdir()
            fallback=runner.configured_ca(bundled_directory,"")
            self.assertEqual(fallback.read_bytes(),runner.BUNDLED_CA.read_bytes())
            self.assertEqual(fallback.read_text(encoding="ascii").count("-----BEGIN CERTIFICATE-----"),2)
            self.assertEqual(fallback.stat().st_mode & 0o777,0o600)
            for bad in ("not a cert","-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----",
                        pem+"\n-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----",
                        "-----BEGIN CERTIFICATE-----\nAAAA\n-----END CERTIFICATE-----"):
                with self.assertRaises(RuntimeError):
                    runner.configured_ca(directory,bad)
            ca=runner.configured_ca(directory,pem)
            self.assertEqual(ca.read_text(encoding="ascii"),pem+"\n")
            self.assertEqual(ca.stat().st_mode & 0o777,0o600)
            good=f"postgresql://postgres.{runner.REF}:test%40only@aws-0-eu-central-1.pooler.supabase.com:5432/postgres?sslmode=require"
            url,env=runner.connection(good,ca)
            self.assertEqual(env["PGSSLROOTCERT"],str(ca))
            self.assertEqual(env["PGSSLMODE"],"verify-full")
            self.assertEqual(parse_qs(urlsplit(url).query),{"sslmode":["verify-full"],"sslrootcert":[str(ca)]})

    def test_protected_main_push_is_read_only_plan_not_apply(self):
        env={"GITHUB_REF":"refs/heads/main","GITHUB_REPOSITORY":candidate.REPO,
             "GITHUB_EVENT_NAME":"push","GITHUB_REF_PROTECTED":"true"}
        auto="SSS_STAGING_PLAN_ON_PROTECTED_MAIN"
        with patch.dict(os.environ,env,clear=True):
            runner.hosted_intent("plan",auto)
            for mode,approval in (("apply","SSS_STAGING_APPLY_REVIEWED"),
                                  ("plan","SSS_STAGING_PLAN"),("offline",auto)):
                with self.assertRaises(RuntimeError):
                    runner.hosted_intent(mode,approval)
        for override in ({"GITHUB_REF_PROTECTED":"false"},
                         {"GITHUB_REF":"refs/heads/feature"},
                         {"GITHUB_REPOSITORY":"another/repo"},
                         {"GITHUB_EVENT_NAME":"pull_request"},
                         {"MAINT_APPROVED_MANIFEST":"a"*64},
                         {"MAINT_REQUESTED_SHA":"a"*40}):
            with patch.dict(os.environ,dict(env,**override),clear=True):
                with self.assertRaises(RuntimeError):
                    runner.hosted_intent("plan",auto)
        with patch.dict(os.environ,dict(env,GITHUB_EVENT_NAME="workflow_dispatch"),clear=True):
            runner.hosted_intent("plan","SSS_STAGING_PLAN")
            runner.hosted_intent("apply","SSS_STAGING_APPLY_REVIEWED")
            with self.assertRaises(RuntimeError):
                runner.hosted_intent("plan",auto)

    def test_owner_command_exact_original_event_and_no_replay(self):
        sha="a"*40
        digest="b"*64
        now=datetime(2026,12,3,12,0,tzinfo=timezone.utc)
        owner={"id":22219219,"login":"ctimaru"}
        env={"GITHUB_EVENT_NAME":"issue_comment","GITHUB_REF":"refs/heads/main",
             "GITHUB_REF_PROTECTED":"true","GITHUB_REPOSITORY":command.REPO,
             "GITHUB_ACTOR":"ctimaru","GITHUB_ACTOR_ID":"22219219",
             "GITHUB_TRIGGERING_ACTOR":"ctimaru","GITHUB_RUN_ATTEMPT":"1"}
        comment={"id":42,"user":owner,"author_association":"OWNER",
                 "created_at":"2026-12-03T11:59:00Z","updated_at":"2026-12-03T11:59:00Z",
                 "body":command.APPLY+" "+sha+" "+digest,
                 "issue_url":"https://api.github.com/repos/"+command.REPO+"/issues/1672"}
        event={"action":"created","repository":{"full_name":command.REPO,"owner":owner},
               "sender":owner,"issue":{"number":1672,"state":"open","pull_request":{"url":"fixture"}},
               "comment":comment}
        args,saved=command.owner_command(env,event,now)
        self.assertEqual(args,("apply",command.APPLY,sha,digest))
        command.verify_live_comment(saved,deepcopy(saved))
        for key,value in (("GITHUB_REF_PROTECTED","false"),("GITHUB_RUN_ATTEMPT","2"),
                          ("GITHUB_TRIGGERING_ACTOR","collaborator"),("GITHUB_ACTOR_ID","1"),
                          ("GITHUB_REF","refs/pull/1672/merge")):
            with self.assertRaises(RuntimeError):
                command.owner_command(dict(env,**{key:value}),event,now)
        for key,value in (("body",command.APPLY+" "+sha+" "+digest+"\n"),
                          ("author_association","MEMBER"),("updated_at","2026-12-03T11:59:01Z"),
                          ("user",{"id":999,"login":"ctimaru"})):
            altered=deepcopy(event)
            altered["comment"][key]=value
            with self.assertRaises(RuntimeError):
                command.owner_command(env,altered,now)
        altered=deepcopy(event); altered["issue"]["number"]=1677
        with self.assertRaises(RuntimeError):
            command.owner_command(env,altered,now)
        with self.assertRaises(RuntimeError):
            command.owner_command(env,event,datetime(2026,12,3,15,0,tzinfo=timezone.utc))
        for change in ({"body":command.PLAN+" "+sha},{"updated_at":"2026-12-03T12:00:00Z"},
                       {"issue_url":"https://api.github.com/repos/"+command.REPO+"/issues/1677"}):
            with self.assertRaises(RuntimeError):
                command.verify_live_comment(saved,dict(saved,**change))
        self.assertEqual(command.parse_command(command.PLAN+" "+sha),("plan",command.PLAN,sha,""))
        for bad in (command.APPLY+" "+sha, command.PLAN+" "+sha+"; echo x",
                    command.PLAN+" "+sha+"\n"+command.APPLY+" "+sha+" "+digest):
            with self.assertRaises(RuntimeError):
                command.parse_command(bad)
        with patch.dict(os.environ,dict(env,MAINT_REQUESTED_SHA=sha,MAINT_APPROVED_MANIFEST=digest),clear=True), \
             patch.object(runner,"owner_command",return_value=(args,saved)):
            runner.hosted_intent("apply",command.APPLY)
            with self.assertRaises(RuntimeError):
                runner.hosted_intent("plan",command.PLAN)
            os.environ["MAINT_APPROVED_MANIFEST"]="c"*64
            with self.assertRaises(RuntimeError):
                runner.hosted_intent("apply",command.APPLY)

    def test_live_owner_authorization_revalidated_before_hosted_work(self):
        sha="a"*40
        main="c"*40
        digest="b"*64
        args=("apply",command.APPLY,sha,digest)
        comment={"id":42}
        env={"MAINT_APPROVAL":command.APPLY,"MAINT_REQUESTED_SHA":sha,
             "MAINT_APPROVED_MANIFEST":digest,"GITHUB_SHA":main,
             "GITHUB_EVENT_NAME":"issue_comment"}
        pr={"head":{"repo":{"full_name":candidate.REPO},"ref":candidate.BRANCH,"sha":sha},
            "base":{"ref":"main"},"state":"open"}
        current={"object":{"sha":main}}
        with patch.dict(os.environ,env,clear=True), \
             patch.object(candidate,"owner_command",return_value=(args,comment)), \
             patch.object(candidate,"verify_live_comment") as verify, \
             patch.object(candidate,"apply_gate") as gate, \
             patch.object(candidate,"api",side_effect=[current,comment,pr,current,comment,pr]) as api:
            runner.revalidate_owner_command(sha,"apply",full_gate=True)
            self.assertEqual(api.call_count,6)
            self.assertEqual(verify.call_count,2)
            gate.assert_called_once_with(pr,sha)
        for replies in ([{"object":{"sha":"d"*40}}],
                        [current,comment,dict(pr,state="closed")],
                        [current,comment,pr,{"object":{"sha":"d"*40}}]):
            with patch.dict(os.environ,env,clear=True), \
                 patch.object(candidate,"owner_command",return_value=(args,comment)), \
                 patch.object(candidate,"verify_live_comment"), \
                 patch.object(candidate,"apply_gate"), \
                 patch.object(candidate,"api",side_effect=replies):
                with self.assertRaises(RuntimeError):
                    runner.revalidate_owner_command(sha,"apply",full_gate=True)
        with patch.dict(os.environ,env,clear=True), \
             patch.object(candidate,"owner_command",return_value=(args,comment)), \
             patch.object(candidate,"verify_live_comment",side_effect=RuntimeError("revoked")), \
             patch.object(candidate,"api",side_effect=[current,comment]):
            with self.assertRaises(RuntimeError):
                runner.revalidate_owner_command(sha,"apply",full_gate=True)

    def test_github_reads_do_not_inherit_database_credentials(self):
        env={"GH_TOKEN":"fixture-read-only","PATH":"/usr/bin",
             "STAGING_READY1_DB_URL":"fixture-db","PGPASSWORD":"fixture-password"}
        with patch.dict(os.environ,env,clear=True), \
             patch.object(candidate.subprocess,"run",return_value=subprocess.CompletedProcess(
                 ["gh"],0,'{"ok":true}',"")) as proc:
            self.assertEqual(candidate.api("repos/"+candidate.REPO),{"ok":True})
        self.assertEqual(proc.call_args.kwargs["env"],{"GH_TOKEN":"fixture-read-only","PATH":"/usr/bin"})

    def test_failure_diagnostics_never_return_raw_error(self):
        cases=[
            ("SSL error: certificate verify failed","TLS_CERTIFICATE"),
            ("x509: certificate signed by unknown authority","TLS_CERTIFICATE"),
            ("server certificate does not match host name","TLS_HOSTNAME"),
            ("FATAL: password authentication failed for user","AUTHENTICATION"),
            ("could not translate host name","DNS"),
            ("connection timed out","NETWORK_TIMEOUT"),
            ("Network is unreachable","NETWORK"),
            ("ERROR: permission denied for table","SQL_PERMISSION"),
            ('ERROR: relation "private.missing" does not exist',"SQL_SCHEMA"),
            ("ERROR: syntax error","SQL_ERROR"),
            ("opaque failure","UNKNOWN"),
        ]
        for message,category in cases:
            secret="PRIVATE_TEST_SECRET"
            result=subprocess.CompletedProcess(["psql"],1,"",message+" "+secret)
            with patch.object(runner.subprocess,"run",return_value=result):
                with self.assertRaises(RuntimeError) as err:
                    runner.query({},"SELECT 1;",label="Staging identity/TLS connection")
            self.assertEqual(str(err.exception),f"Staging identity/TLS connection failed [{category}]")
            self.assertNotIn(secret,str(err.exception))

    def test_pending_exact_versions_only(self):
        names=list(runner.FILES)
        v,n=names[0][:-4].split("_",1)
        self.assertEqual(runner.pending_files({"20261020000000":"prior"}),names)
        self.assertEqual(runner.pending_files({v:n}),names[1:])
        with self.assertRaises(RuntimeError):
            runner.pending_files({v:"wrong"})
        v2,n2=names[1][:-4].split("_",1)
        with self.assertRaises(RuntimeError):
            runner.pending_files({v2:n2})
        runner.plan_names("Would push these migrations:\n • " + "\n • ".join(names),names)
        for output in (names[0],"\n".join(names+["20261202150000_unrelated.sql"]),
                       "\n".join(reversed(names))):
            with self.assertRaises(RuntimeError):
                runner.plan_names(output,names)

    def test_migration_envelope(self):
        self.assertEqual(runner.migration_body(b"-- tested\nBEGIN;\nSELECT 1;\nCOMMIT;\n").count("SELECT 1;"),1)
        for bad in (b"SELECT 1;", b"BEGIN;\nCOMMIT;\nSELECT 1;",
                    b"BEGIN;\nROLLBACK;\nCOMMIT;",b"BEGIN;\n\\i other.sql\nCOMMIT;"):
            with self.assertRaises(RuntimeError):
                runner.migration_body(bad)

    def test_review_is_independent_and_exact(self):
        sha="a"*40
        summary={"code_review":{"commit_sha":sha,"status":"completed","has_unresolved_findings":False}}
        comments=[{"user":{"login":candidate.REVIEW_BOT},
                   "body":"<!-- codex-review-state:v1 "+json.dumps(summary)+" -->"}]
        threads={"nodes":[{"isResolved":True}],"pageInfo":{"hasNextPage":False}}
        candidate.verify_review(comments,sha,threads)
        for bad,head,ts in ((comments,"b"*40,threads),
                           (comments,sha,{"nodes":[{"isResolved":False}],"pageInfo":{"hasNextPage":False}}),
                           ([{"user":{"login":"founder"},"body":comments[0]["body"]}],sha,threads)):
            with self.assertRaises(RuntimeError):
                candidate.verify_review(bad,head,ts)
        paths={i:f".github/workflows/test-{i}.yml" for i in candidate.GATES}
        runs=[{"head_sha":sha,"name":name,"workflow_id":i,
               "event":"pull_request","head_branch":candidate.BRANCH,
               "head_repository":{"full_name":candidate.REPO},
               "repository":{"full_name":candidate.REPO},
               "path":paths[i],"status":"completed","conclusion":"success"}
              for i,name in candidate.GATES.items()]
        candidate.verify_runs(runs,sha,paths)
        with self.assertRaises(RuntimeError):
            candidate.verify_runs(runs[:-1],sha,paths)
        for replacement in ({"workflow_id":999999},
                            {"path":".github/workflows/fake.yml"},
                            {"event":"workflow_dispatch"},
                            {"head_branch":"another"},
                            {"head_repository":{"full_name":"another/repo"}},
                            {"repository":{"full_name":"another/repo"}},
                            {"head_sha":"b"*40}):
            with self.assertRaises(RuntimeError):
                candidate.verify_runs([dict(runs[0],**replacement),*runs[1:]],sha,paths)
        # A same-name fake run cannot override a real failing gate.
        failing=dict(runs[0],conclusion="failure")
        fake=dict(runs[0],workflow_id=999999)
        with self.assertRaises(RuntimeError):
            candidate.verify_runs([failing,fake,*runs[1:]],sha,paths)

    def test_trusted_workflow_definitions(self):
        sha="a"*40
        ids=candidate.GATES
        def fake_api(path):
            if "/actions/workflows/" in path:
                i=int(path.rsplit("/",1)[1])
                return {"id":i,"name":ids[i],"path":f".github/workflows/test-{i}.yml"}
            return {"type":"file","sha":"b"*40}
        with patch.object(candidate,"api",side_effect=fake_api):
            self.assertEqual(set(candidate.workflow_paths(sha)),set(ids))
        def drift_api(path):
            result=fake_api(path)
            if path.endswith("?ref="+sha):
                result["sha"]="c"*40
            return result
        with patch.object(candidate,"api",side_effect=drift_api):
            with self.assertRaises(RuntimeError):
                candidate.workflow_paths(sha)

    def test_p0_reference_rotation_preserves_other_five_gates(self):
        self.assertEqual(candidate.GATE_REFERENCE_OVERRIDES,
                         {358887567:"0ae24823c28f0bb9dc2c9f8bbffd3ec908f321d6"})
        paths={i:f".github/workflows/test-{i}.yml" for i in candidate.GATES}
        requests=[]
        def fake_api(path):
            if "/actions/workflows/" in path:
                i=int(path.rsplit("/",1)[1])
                return {"id":i,"name":candidate.GATES[i],"path":paths[i]}
            requests.append(path)
            return {"type":"file","sha":"b"*40}
        with patch.object(candidate,"api",side_effect=fake_api):
            candidate.workflow_paths("a"*40)
        for i,path in paths.items():
            ref=candidate.GATE_REFERENCE_OVERRIDES.get(i,candidate.GATE_REFERENCE)
            self.assertIn("repos/"+candidate.REPO+"/contents/"+path+"?ref="+ref,requests)
        self.assertEqual(len(requests),12)

    def test_manifest_binds_tooling_revision_and_cli(self):
        files={"one.sql":b"SELECT 1;"}
        first=runner.manifest(files,"a"*40,"b"*40,runner.CLI_VERSION,"f"*64)
        self.assertNotEqual(first,runner.manifest(files,"a"*40,"c"*40,runner.CLI_VERSION,"f"*64))
        self.assertNotEqual(first,runner.manifest(files,"d"*40,"b"*40,runner.CLI_VERSION,"f"*64))
        self.assertNotEqual(first,runner.manifest(files,"a"*40,"b"*40,runner.CLI_VERSION,"e"*64))
        with self.assertRaises(RuntimeError):
            runner.manifest(files,"a"*40,"b"*40,"2.0.0","f"*64)

    def test_trusted_tooling_refuses_drift(self):
        sha="a"*40
        with patch.dict(os.environ,{"GITHUB_SHA":sha,"GITHUB_WORKFLOW_SHA":sha}), \
             patch.object(runner,"run",side_effect=[(sha+"\n",""),("",""),(runner.CLI_VERSION+"\n","")]):
            self.assertEqual(runner.trusted_tooling(),(sha,runner.CLI_VERSION))
        with patch.dict(os.environ,{"GITHUB_SHA":sha,"GITHUB_WORKFLOW_SHA":sha}), \
             patch.object(runner,"run",side_effect=[(sha+"\n",""),(" M scripts/maintenance/net_de_staging_runner.py\n","")]):
            with self.assertRaises(RuntimeError):
                runner.trusted_tooling()
        with patch.dict(os.environ,{"GITHUB_SHA":sha,"GITHUB_WORKFLOW_SHA":"b"*40}):
            with self.assertRaises(RuntimeError):
                runner.trusted_tooling()

    def test_no_arbitrary_sql_or_duplicate_catalogs(self):
        self.assertEqual(len(runner.META["restore_order"]),9)
        self.assertEqual(len(runner.FILES),2)
        with tempfile.TemporaryDirectory() as tmp:
            directory=Path(tmp)
            for name in runner.FILES:
                (directory/name).write_text("SELECT 1;")
            with self.assertRaises(RuntimeError):
                runner.candidate_files(directory)


@unittest.skipUnless(os.environ.get("MAINT_OFFLINE_SQL_TEST")=="1","Disposable DB only")
class RestoreAcceptance(unittest.TestCase):
    def test_real_rehearsal_and_schema_restore(self):
        # The test runner supplies only local synthetic postgres parameters.
        env={k:os.environ[k] for k in ("PATH","HOME","PGHOST","PGPORT","PGUSER","PGPASSWORD","PGDATABASE") if k in os.environ}
        self.assertEqual(env["PGHOST"],"127.0.0.1")
        self.assertEqual(env["PGDATABASE"],"maint_test")
        files=runner.candidate_files(Path(os.environ["MAINT_CANDIDATE_DIR"]))
        self.assertEqual(runner.catalog_state(env),"missing")
        runner.rehearse(env,"missing",files,list(files))
        self.assertEqual(runner.catalog_state(env),"missing")
        self.assertEqual(runner.query(env,"SELECT to_regclass('private.net_de_overture_leads') IS NULL;"),"t")
        # Commit schema-only in this disposable database, not hosted.
        runner.query(env,runner.transaction(runner.RESTORE.read_text(encoding="utf-8")+
                    "\n"+runner.catalog_guard_sql(),commit=True))
        self.assertEqual(runner.catalog_state(env),"restored")
        runner.rehearse(env,"restored",files,list(files))
        self.assertEqual(runner.query(env,"SELECT to_regclass('private.net_de_overture_leads') IS NULL;"),"t")
        self.assertEqual(runner.query(env,"SELECT count(*) FROM supabase_migrations.schema_migrations;"),"0")
        self.assertEqual(runner.query(env,"SELECT count(*) FROM private.net_it_seed1_domains;"),"0")
        self.assertEqual(runner.query(env,"SELECT count(*) FROM private.network_web_research_seeds;"),"0")
        # A lost column or object description must fail closed, even when
        # every table, type, privilege and view definition is unchanged.
        for change in (
                "COMMENT ON COLUMN private.net_it_seed1_index_sources.profile_path_pattern IS NULL;",
                "COMMENT ON VIEW private.netfast_public_visible_records IS NULL;"):
            with self.assertRaises(RuntimeError):
                runner.query(env,runner.transaction(change+"\n"+runner.catalog_guard_sql()))
            self.assertEqual(runner.catalog_state(env),"restored")
        print("MAINT_OFFLINE_REHEARSAL=PASS")


if __name__=="__main__":
    unittest.main()
