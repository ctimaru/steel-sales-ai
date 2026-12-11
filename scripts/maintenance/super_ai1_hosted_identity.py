#!/usr/bin/env python3
"""Protected staging-only synthetic identity runner. No production or PR secrets."""
from __future__ import annotations

import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
from datetime import datetime, timezone

from net_de_maintenance_candidate import api
from net_de_staging_runner import BASE_ENV, ROOT, configured_ca, connection, read_json, require

REPO = "ctimaru/steel-sales-ai"
OWNER, OWNER_ID = "ctimaru", 22219219
REF = "lwrrrphakpbjhbzljqhn"
WORKFLOW = ".github/workflows/super-ai1-hosted-identities.yml"
SHA = r"[a-f0-9]{40}"
RUN = r"[1-9][0-9]{0,17}"
MARKER = "SUPER_AI1_B2A6_HOSTED_V1"


def owner(actor):
    return isinstance(actor, dict) and actor.get("login") == OWNER and actor.get("id") == OWNER_ID


def command(env, event):
    fixed = dict(GITHUB_REPOSITORY=REPO, GITHUB_EVENT_NAME="workflow_dispatch",
                 GITHUB_REF="refs/heads/main", GITHUB_REF_PROTECTED="true",
                 GITHUB_ACTOR=OWNER, GITHUB_ACTOR_ID=str(OWNER_ID),
                 GITHUB_TRIGGERING_ACTOR=OWNER, GITHUB_RUN_ATTEMPT="1",
                 GITHUB_WORKFLOW_REF=f"{REPO}/{WORKFLOW}@refs/heads/main")
    sha, rid = env.get("GITHUB_SHA",""), env.get("GITHUB_RUN_ID","")
    require(all(env.get(k)==v for k,v in fixed.items()) and re.fullmatch(SHA,sha)
            and re.fullmatch(RUN,rid) and env.get("GITHUB_WORKFLOW_SHA")==sha,
            "Protected main owner dispatch required")
    repo, inputs = event.get("repository",{}), event.get("inputs")
    require(repo.get("full_name")==REPO and repo.get("default_branch")=="main"
            and owner(repo.get("owner")) and owner(event.get("sender"))
            and event.get("ref") in ("main","refs/heads/main"),"Untrusted dispatch event")
    require(isinstance(inputs,dict) and set(inputs)=={"mode"}
            and inputs.get("mode") in ("preflight","accept","preview","transport"),"Unknown identity test mode")
    return {"mode":inputs["mode"],"sha":sha,"run_id":int(rid)}


def verify_live(cmd, live, main, now):
    require(main==cmd["sha"] and live.get("head_sha")==cmd["sha"]
            and live.get("id")==cmd["run_id"] and live.get("event")=="workflow_dispatch"
            and live.get("path","").split("@",1)[0]==WORKFLOW
            and live.get("head_branch")=="main" and live.get("run_attempt")==1
            and live.get("status")=="in_progress" and owner(live.get("actor"))
            and owner(live.get("triggering_actor"))
            and (live.get("repository") or {}).get("full_name")==REPO
            and (live.get("head_repository") or {}).get("full_name")==REPO,
            "Untrusted live identity workflow")
    when=datetime.fromisoformat(live["created_at"].replace("Z","+00:00"))
    require(0 <= (now-when).total_seconds() <= 7200,"Expired identity workflow")


def live_command():
    env=os.environ
    cmd=command(env,json.loads(Path(env["GITHUB_EVENT_PATH"]).read_text()))
    run=api(f"repos/{REPO}/actions/runs/{cmd['run_id']}")
    main=api(f"repos/{REPO}/git/ref/heads/main")["object"]["sha"]
    verify_live(cmd,run,main,datetime.now(timezone.utc))
    return cmd


BASELINE = """SELECT jsonb_build_object(
 'target_ok',current_database()='postgres' AND session_user='postgres' AND NOT pg_is_in_recovery(),
 'readers_installed',EXISTS(SELECT 1 FROM supabase_migrations.schema_migrations
   WHERE version='20261208141703' AND name='super_ai1_b2a1_staging_reader_baseline'),
 'ledger_installed',EXISTS(SELECT 1 FROM supabase_migrations.schema_migrations
   WHERE version='20261208212604' AND name='super_ai1_d4c2b_staging_pilot'),
 'pilot_inert',(SELECT NOT enabled AND active_trial IS NULL AND NOT overrun FROM sss_super_ai1_pilot.policy WHERE singleton),
 'trials',(SELECT count(*) FROM sss_super_ai1_pilot.trials),
 'attempts',(SELECT count(*) FROM sss_super_ai1_pilot.attempts),
 'runtime_nologin',(SELECT NOT rolcanlogin FROM pg_roles WHERE rolname='sss_super_ai1_runtime'));"""


def validate_baseline(row):
    require(all(row.get(k) is True for k in ("target_ok","readers_installed","ledger_installed",
                "pilot_inert","runtime_nologin")) and row.get("trials")==0
            and row.get("attempts")==0,"Staging infrastructure is not inert/ready")


PREVIEW_BASELINE = """SELECT jsonb_build_object(
 'boundary_installed',EXISTS(SELECT 1 FROM supabase_migrations.schema_migrations
   WHERE version='20261211092222' AND name='super_ai1_e1b2c2_protected_boundary'),
 'history',(SELECT count(*) FROM supabase_migrations.schema_migrations),
 'legal',(SELECT count(*) FROM public.user_legal_acceptances),
 'admissions',(SELECT count(*) FROM private.super_ai1_c1_admissions),
 'confirmations',(SELECT count(*) FROM private.super_ai1_e1b2_confirmations),
 'claims',(SELECT count(*) FROM private.super_ai1_e1b2_delivery_claims),
 'events',(SELECT count(*) FROM private.super_ai1_e1b2_verified_events),
 'queues',jsonb_build_array(
  (SELECT count(*) FROM public.buyer_rfq_dispatches WHERE status='queued'),
  (SELECT count(*) FROM public.buyer_rfq_dispatch_messages WHERE status='queued'),
  (SELECT count(*) FROM public.buyer_rfq_negotiation_messages WHERE notification_status='queued')));"""

def validate_preview_baseline(row):
    require(row.get("boundary_installed") is True
            and all(row.get(k)==0 for k in ("admissions","confirmations","claims","events"))
            and row.get("queues")==[0,0,0]
            and type(row.get("history")) is int and type(row.get("legal")) is int,
            "Preview requires installed boundary and inert commercial state")

def validate_preview_receipt(receipt):
    hashes=receipt.get("preview_hashes",[])
    require(receipt.get("preview_visual_checks")==8
            and receipt.get("preview_session_checks")==4
            and receipt.get("preview_denial_checks")==4
            and isinstance(hashes,list) and len(hashes)==8
            and all(isinstance(h,str) and re.fullmatch(r"[a-f0-9]{64}",h) for h in hashes),
            "Hosted preview evidence incomplete")

BROWSER_FAILURES = ["browser-launch","edge-request","edge-401","edge-403","edge-status","edge-redirect","edge-cookie","edge-document","browser-login","browser-unauthenticated","browser-acceptance","browser-document-status","browser-document-origin","browser-document-marker","browser-document-language","browser-request-policy","browser-form","browser-visual","browser-login-submit","browser-legal-denial","browser-unexpected"]
def validate_browser_failure(receipt, mode):
    if "browser_failure" in receipt:
        require(mode=="preview" and receipt.get("status")=="blocked"
                and receipt.get("reason")=="preview"
                and receipt["browser_failure"] in BROWSER_FAILURES,
                "Unexpected browser diagnostic")

TRANSPORT_CODES = set(BROWSER_FAILURES) | {
    "not-run","pass","document-policy","http-401","http-403","http-status",
    "document-origin","document-path","document-marker","document-language",
    "document-heading","navigation-failed"
}
TRANSPORT_KEYS = {"contract","status","cookie_login","cookie_denial","chrome_login","chrome_denial","path"}


def validate_transport_receipt(receipt):
    require(isinstance(receipt,dict) and set(receipt)==TRANSPORT_KEYS
            and all(isinstance(v,str) for v in receipt.values())
            and receipt["contract"]=="super-ai1-browser-transport-v1"
            and receipt["status"] in ("pass","blocked")
            and receipt["path"] in ("none","cookie","chrome-header")
            and all(receipt[k] in TRANSPORT_CODES for k in ("cookie_login","cookie_denial","chrome_login","chrome_denial")),
            "Invalid browser transport receipt")
    cookie_ok=receipt["cookie_login"]==receipt["cookie_denial"]=="pass"
    chrome_ok=receipt["chrome_login"]==receipt["chrome_denial"]=="pass"
    for prefix in ("cookie","chrome"):
        require(receipt[prefix+"_login"]=="pass" or receipt[prefix+"_denial"]=="not-run",
                "Denial cannot run without verified login")
    if receipt["status"]=="pass":
        require((receipt["path"]=="cookie" and cookie_ok
                 and receipt["chrome_login"]==receipt["chrome_denial"]=="not-run")
                or (receipt["path"]=="chrome-header" and not cookie_ok and chrome_ok),
                "Incomplete browser transport acceptance")
    else:
        require(receipt["path"]=="none","Blocked browser transport has no accepted path")


def execute_transport(cmd):
    # No database URL, Auth admin key, provider key, or GitHub token in child.
    require(cmd["mode"]=="transport","Wrong isolated transport mode")
    credential=os.environ.get("QA_PREVIEW_BYPASS","")
    require(len(credential)>=15,"Existing Vercel preview credential missing")
    keys=("PATH","HOME","LANG","LC_ALL","TMPDIR","DISPLAY","XDG_RUNTIME_DIR")
    env={k:os.environ[k] for k in keys if k in os.environ}
    env.update(CI="true",QA_MODE="transport",QA_PREVIEW_BYPASS=credential)
    try:
        p=subprocess.run(["node","scripts/maintenance/super-ai1-a45-browser-transport.mjs"],
                         cwd=ROOT,env=env,text=True,capture_output=True,timeout=240)
        receipt=json.loads(p.stdout)
    except (OSError,subprocess.TimeoutExpired,ValueError):
        raise RuntimeError("Browser transport interrupted or receipt unavailable") from None
    validate_transport_receipt(receipt)
    receipt.update(run_id=cmd["run_id"],tooling=cmd["sha"])
    print("SUPER_AI1_BROWSER_TRANSPORT "+json.dumps(receipt,sort_keys=True))
    require(p.returncode==0 and receipt["status"]=="pass",
            "Browser transport blocked; no identity workflow executed")


def execute(cmd):
    require(cmd["mode"] in ("preflight","accept","preview"),"Identity mode required")
    # Reuse the already-tested verify-full staging connector. The child has
    # only the exact staging credentials, never GitHub/production/provider keys.
    secret=os.environ.get("STAGING_READY2B_AUTH_SECRET_KEY","")
    pub=os.environ.get("STAGING_SUPABASE_PUBLISHABLE_KEY","")
    require(bool(secret) and bool(pub),"Dedicated staging Auth credentials missing")
    bypass=os.environ.get("QA_PREVIEW_BYPASS","")
    require(cmd["mode"]!="preview" or len(bypass)>=15,
            "Existing Vercel preview credential missing; no fixtures created")
    with tempfile.TemporaryDirectory(prefix="sss-hosted-identities-") as d:
        ca=configured_ca(Path(d),os.environ.get("OPS1_DB_CA_PEM",""))
        _,env=connection(os.environ.get("OPS1_DB_URL",""),ca)
        env.update(PGOPTIONS="-c lock_timeout=1500ms -c statement_timeout=30000",
                   PGAPPNAME="sss_super_ai1_identity_acceptance")
        before=read_json(env,BASELINE,label="Identity staging baseline")
        validate_baseline(before)
        preview_before=None
        if cmd["mode"]=="preview":
            preview_before=read_json(env,PREVIEW_BASELINE,label="Preview immutable legal and commercial baseline")
            validate_preview_baseline(preview_before)
        child={**env,"CI":"true","QA_TARGET":"staging","QA_MODE":cmd["mode"],
               "QA_RUN_ID":str(cmd["run_id"]),"QA_AUTH_ADMIN_KEY":secret,
               "QA_PUBLISHABLE_KEY":pub}
        if cmd["mode"]=="preview":
            child["QA_PREVIEW_BYPASS"]=bypass
        try:
            p=subprocess.run(["node","tests/super-ai1-hosted-identities.mjs"],
                cwd=ROOT/"apps/web",env=child,text=True,capture_output=True,timeout=900 if cmd["mode"]=="preview" else 420)
        except (OSError,subprocess.TimeoutExpired):
            raise RuntimeError("Identity runner interrupted; inspect reserved namespace before any retry") from None
        # The child emits a single redacted receipt, not raw SDK/SQL errors.
        try:
            receipt=json.loads(p.stdout)
        except Exception:
            raise RuntimeError("Identity runner receipt unavailable; inspect reserved namespace") from None
        keys={"contract","status","target","mode","baseline_users","created_users",
              "organizations","session_checks","denial_checks","cleanup_verified","reason",
              "preview_visual_checks","preview_session_checks","preview_denial_checks","preview_hashes","browser_failure"}
        require(isinstance(receipt,dict) and set(receipt)<=keys
                and receipt.get("contract")=="super-ai1-hosted-identities-v1"
                and receipt.get("target")=="staging" and receipt.get("mode")==cmd["mode"],
                "Unexpected identity receipt")
        require(all(type(v) is int and 0<=v<=200 for k,v in receipt.items()
                    if k in {"baseline_users","created_users","organizations","session_checks","denial_checks"}),
                "Invalid identity receipt counts")
        require(receipt.get("reason") in (None,"credentials","preflight","fixture","session","preview","cleanup","unexpected"),
                "Unexpected identity failure category")
        validate_browser_failure(receipt,cmd["mode"])
        if cmd["mode"]=="preview":
            if receipt.get("status")=="pass":
                validate_preview_receipt(receipt)
            else:
                require(not any(k.startswith("preview_") for k in receipt),"Unexpected partial preview evidence")
        else:
            require(not any(k.startswith("preview_") for k in receipt),"Unexpected preview evidence")
        after=read_json(env,BASELINE,label="Identity staging final baseline")
        require(after==before,"Industrial infrastructure changed during identity test")
        if preview_before is not None:
            preview_after=read_json(env,PREVIEW_BASELINE,label="Preview final legal and commercial baseline")
            validate_preview_baseline(preview_after)
            require(preview_after==preview_before,"Preview changed legal, commercial or migration baseline")
        receipt.update(run_id=cmd["run_id"],tooling=cmd["sha"])
        print("SUPER_AI1_HOSTED_IDENTITIES "+json.dumps(receipt,sort_keys=True))
        require(p.returncode==0 and receipt.get("status")=="pass"
                and receipt.get("cleanup_verified") is True,"Identity acceptance blocked; do not retry blindly")


if __name__=="__main__":
    try:
        cmd=live_command()
        if sys.argv[1:]==["--guard"]:
            print("SUPER_AI1_HOSTED_IDENTITIES OWNER PREFLIGHT PASS")
        elif not sys.argv[1:]:
            if cmd["mode"]=="transport":
                execute_transport(cmd)
            else:
                execute(cmd)
        else:
            raise RuntimeError("Unknown identity entrypoint")
    except RuntimeError as exc:
        # Only the fixed error categories above or existing sanitized helpers.
        print("SUPER_AI1_HOSTED_IDENTITIES STOP: "+str(exc),file=sys.stderr)
        sys.exit(1)
    except Exception:
        print("SUPER_AI1_HOSTED_IDENTITIES STOP: validation/runtime failure",file=sys.stderr)
        sys.exit(1)
