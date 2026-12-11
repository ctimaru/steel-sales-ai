"""Owner-dispatch and inert-target negative coverage, without any secrets."""
from datetime import datetime, timedelta, timezone
import unittest
from unittest.mock import patch
import json
from types import SimpleNamespace

import super_ai1_hosted_identity as h

OWNER={"login":h.OWNER,"id":h.OWNER_ID}
REPO={"full_name":h.REPO,"default_branch":"main","owner":OWNER}
SHA="a"*40
NOW=datetime.now(timezone.utc)
ENV=dict(GITHUB_REPOSITORY=h.REPO,GITHUB_EVENT_NAME="workflow_dispatch",
         GITHUB_REF="refs/heads/main",GITHUB_REF_PROTECTED="true",
         GITHUB_ACTOR=h.OWNER,GITHUB_ACTOR_ID=str(h.OWNER_ID),
         GITHUB_TRIGGERING_ACTOR=h.OWNER,GITHUB_RUN_ATTEMPT="1",
         GITHUB_WORKFLOW_REF=f"{h.REPO}/{h.WORKFLOW}@refs/heads/main",
         GITHUB_SHA=SHA,GITHUB_WORKFLOW_SHA=SHA,GITHUB_RUN_ID="12345")
EVENT=dict(repository=REPO,sender=OWNER,ref="main",inputs={"mode":"preflight"})
LIVE=dict(id=12345,event="workflow_dispatch",path=h.WORKFLOW,head_branch="main",
          head_sha=SHA,run_attempt=1,status="in_progress",actor=OWNER,
          triggering_actor=OWNER,repository=REPO,head_repository=REPO,
          created_at=NOW.isoformat())
BASE=dict(target_ok=True,readers_installed=True,ledger_installed=True,pilot_inert=True,
          runtime_nologin=True,trials=0,attempts=0)

class ProtectedIdentity(unittest.TestCase):
    def test_exact_owner_modes(self):
        for mode in ("preflight","accept","preview","transport"):
            self.assertEqual(h.command(ENV,EVENT|{"inputs":{"mode":mode}}),
                             dict(mode=mode,sha=SHA,run_id=12345))
        for inputs in ({},{"mode":"cleanup"},{"mode":"accept","target":"production"},
                       {"mode":"accept","user_id":"x"},{"mode":"accept","sha":"b"*40}):
            with self.assertRaises(RuntimeError):h.command(ENV,EVENT|{"inputs":inputs})

    def test_reject_pr_rerun_wrong_owner_unprotected_or_changed_ref(self):
        for k,v in (("GITHUB_REF","refs/heads/feature"),("GITHUB_REF_PROTECTED","false"),
                    ("GITHUB_RUN_ATTEMPT","2"),("GITHUB_EVENT_NAME","pull_request"),
                    ("GITHUB_ACTOR","other"),("GITHUB_ACTOR_ID","42"),
                    ("GITHUB_TRIGGERING_ACTOR","other"),("GITHUB_WORKFLOW_SHA","b"*40),
                    ("GITHUB_WORKFLOW_REF","another"),("GITHUB_RUN_ID","bad")):
            with self.subTest(k=k),self.assertRaises(RuntimeError):h.command(ENV|{k:v},EVENT)
        for e in (EVENT|{"sender":{"login":"other","id":42}},EVENT|{"ref":"branch"}):
            with self.assertRaises(RuntimeError):h.command(ENV,e)

    def test_live_run_and_current_main(self):
        cmd=h.command(ENV,EVENT)
        h.verify_live(cmd,LIVE,SHA,NOW)
        for k,v in (("run_attempt",2),("status","completed"),("event","push"),
                    ("head_sha","b"*40),("head_branch","other"),("id",1),
                    ("path","other.yml"),("triggering_actor",{"login":"other","id":42}),
                    ("created_at",(NOW-timedelta(hours=3)).isoformat())):
            with self.subTest(k=k),self.assertRaises(RuntimeError):
                h.verify_live(cmd,LIVE|{k:v},SHA,NOW)
        with self.assertRaises(RuntimeError):h.verify_live(cmd,LIVE,"b"*40,NOW)

    def test_preview_requires_inert_commercial_boundary(self):
        r=dict(boundary_installed=True,history=495,legal=0,admissions=0,
               confirmations=0,claims=0,events=0,queues=[0,0,0])
        h.validate_preview_baseline(r)
        for k,v in (("boundary_installed",False),("admissions",1),("confirmations",1),
                    ("claims",1),("events",1),("queues",[0,0,1]),("legal",None)):
            with self.assertRaises(RuntimeError):h.validate_preview_baseline(r|{k:v})

    def test_preview_requires_all_eight_visual_and_four_real_browser_sessions(self):
        r=dict(preview_visual_checks=8,preview_session_checks=4,preview_denial_checks=4,
               preview_hashes=["a"*64]*8)
        h.validate_preview_receipt(r)
        for k,v in (("preview_visual_checks",7),("preview_session_checks",3),
                    ("preview_denial_checks",0),("preview_hashes",["invalid"]*8)):
            with self.assertRaises(RuntimeError):h.validate_preview_receipt(r|{k:v})

    def test_browser_diagnostics_are_closed_and_redacted(self):
        for code in h.BROWSER_FAILURES:
            r=dict(status="blocked",reason="preview",browser_failure=code)
            h.validate_browser_failure(r,"preview")
            for mode in ("preflight","accept"):
                with self.assertRaises(RuntimeError):h.validate_browser_failure(r,mode)
            with self.assertRaises(RuntimeError):h.validate_browser_failure(r|{"status":"pass"},"preview")
            with self.assertRaises(RuntimeError):h.validate_browser_failure(r|{"reason":"cleanup"},"preview")
        with self.assertRaises(RuntimeError):
            h.validate_browser_failure(dict(status="blocked",reason="preview",browser_failure="https://private.example"),"preview")

    def test_transport_receipt_requires_verified_login_and_denial(self):
        r=dict(contract="super-ai1-browser-transport-v1",status="pass",path="cookie",
               cookie_login="pass",cookie_denial="pass",chrome_login="not-run",chrome_denial="not-run")
        h.validate_transport_receipt(r)
        fallback=r|dict(path="chrome-header",cookie_login="http-401",cookie_denial="not-run",
                        chrome_login="pass",chrome_denial="pass")
        h.validate_transport_receipt(fallback)
        for bad in (r|{"cookie_denial":"not-run"},r|{"chrome_login":"pass"},
                    r|{"path":"none"},r|{"cookie_login":"https://private.example"},
                    r|{"status":"blocked"},r|{"extra":"secret"},
                    fallback|{"cookie_login":"pass","cookie_denial":"pass"},
                    fallback|{"chrome_denial":"document-marker"}):
            with self.subTest(bad=bad),self.assertRaises(RuntimeError):h.validate_transport_receipt(bad)

    def test_transport_never_passes_database_auth_or_github_credentials_to_child(self):
        cmd=dict(mode="transport",sha=SHA,run_id=12345)
        r=dict(contract="super-ai1-browser-transport-v1",status="pass",path="cookie",
               cookie_login="pass",cookie_denial="pass",chrome_login="not-run",chrome_denial="not-run")
        fake=dict(PATH="/usr/bin",QA_PREVIEW_BYPASS="local-dummy-not-a-secret",
                  OPS1_DB_URL="never",STAGING_READY2B_AUTH_SECRET_KEY="never",
                  STAGING_SUPABASE_PUBLISHABLE_KEY="never",GH_TOKEN="never")
        with patch.dict(h.os.environ,fake,clear=True),patch.object(h.subprocess,"run",return_value=SimpleNamespace(stdout=json.dumps(r),returncode=0)) as run,patch("builtins.print"):
            h.execute_transport(cmd)
            self.assertEqual(run.call_args.kwargs["env"],dict(PATH="/usr/bin",CI="true",QA_MODE="transport",QA_PREVIEW_BYPASS=fake["QA_PREVIEW_BYPASS"]))
        with self.assertRaises(RuntimeError):h.execute(cmd)

    def test_infrastructure_inert_and_both_installed_versions(self):
        h.validate_baseline(BASE)
        for k in ("target_ok","readers_installed","ledger_installed","pilot_inert","runtime_nologin"):
            with self.subTest(k=k),self.assertRaises(RuntimeError):h.validate_baseline(BASE|{k:False})
        for k in ("trials","attempts"):
            with self.assertRaises(RuntimeError):h.validate_baseline(BASE|{k:1})

if __name__=="__main__":unittest.main()
