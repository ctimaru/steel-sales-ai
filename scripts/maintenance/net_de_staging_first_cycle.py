#!/usr/bin/env python3
"""One-shot first DE evidence cycle on the installed staging schema.

The explicitly authorized protected-main merge introducing this file is the
only trigger. No production target, cron, publication, migration or replay.
All findings remain in the private database; the public Actions log receives
only validated aggregate counts.
"""
from __future__ import annotations

import hashlib
import json
import os
from datetime import datetime
from pathlib import Path
import re
import sys
import tempfile

import net_de_staging_runner as db

REPO = "ctimaru/steel-sales-ai"
OWNER = "ctimaru"
OWNER_ID = "22219219"
SCRIPT = "scripts/maintenance/net_de_staging_first_cycle.py"
WORKFLOW = ".github/workflows/net-de-staging-first-cycle.yml"
TEST = "scripts/maintenance/test_net_de_staging_first_cycle.py"
PATHS = {SCRIPT, WORKFLOW, TEST}
LIMIT = 6
LEADS = 224
STATES = {"held", "retry", "exhausted", "insufficient_evidence",
          "evidence_supported", "evidence_restricted"}
LOCK = "SELECT pg_advisory_xact_lock(hashtextextended('net-de-overture1-intake',0));"

ENABLE_SQL = """
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='60s';
""" + LOCK + """
DO $de_first$
BEGIN
  IF (SELECT count(*) FROM private.net_de_overture_leads) <> 224
     OR EXISTS(SELECT 1 FROM private.net_de_review_jobs)
     OR EXISTS(SELECT 1 FROM private.net_de_review_attempts)
     OR NOT EXISTS(SELECT 1 FROM private.net_de_cycle_policy
                    WHERE singleton AND NOT enabled AND authorized_until IS NULL
                      AND batch_cap=6 AND daily_cap=6) THEN
    RAISE EXCEPTION 'first DE cycle requires pristine imported staging state';
  END IF;
END;
$de_first$;
UPDATE private.net_de_cycle_policy
SET enabled=true, authorized_until=clock_timestamp()+interval '10 minutes'
WHERE singleton
RETURNING to_jsonb(authorized_until);
COMMIT;
"""

READBACK_SQL = """
SELECT jsonb_build_object(
  'leads',(SELECT count(*) FROM private.net_de_overture_leads),
  'jobs',(SELECT count(*) FROM private.net_de_review_jobs),
  'attempts',(SELECT count(*) FROM private.net_de_review_attempts),
  'finished',(SELECT count(*) FROM private.net_de_review_attempts
              WHERE finished_at IS NOT NULL AND outcome<>'claimed'),
  'leased',(SELECT count(*) FROM private.net_de_review_jobs WHERE state='leased'),
  'disabled',(SELECT NOT enabled AND authorized_until IS NULL
                 AND batch_cap=6 AND daily_cap=6
              FROM private.net_de_cycle_policy WHERE singleton),
  'states',coalesce((SELECT jsonb_object_agg(state,n) FROM
    (SELECT state,count(*) n FROM private.net_de_review_jobs
       WHERE attempts>0 GROUP BY state) s),'{}'::jsonb));
"""


def require_intent(environ=None):
    e=os.environ if environ is None else environ
    sha=e.get("GITHUB_SHA","")
    db.require(e.get("GITHUB_REPOSITORY")==REPO
               and e.get("GITHUB_EVENT_NAME")=="push"
               and e.get("GITHUB_REF")=="refs/heads/main"
               and e.get("GITHUB_REF_PROTECTED")=="true"
               and e.get("GITHUB_ACTOR")==OWNER
               and e.get("GITHUB_ACTOR_ID")==OWNER_ID
               and e.get("GITHUB_TRIGGERING_ACTOR")==OWNER
               and e.get("GITHUB_RUN_ATTEMPT")=="1"
               and bool(re.fullmatch(r"[a-f0-9]{40}",sha))
               and e.get("GITHUB_WORKFLOW_SHA")==sha,
               "First cycle requires original authorized protected-main merge")
    return sha


def checked_revision():
    sha=require_intent()
    env={k:os.environ[k] for k in db.BASE_ENV if k in os.environ}
    actual,_=db.run(["git","rev-parse","HEAD"],env,cwd=db.ROOT,label="First cycle revision")
    changed,_=db.run(["git","status","--porcelain","--untracked-files=no"],env,
                     cwd=db.ROOT,label="First cycle worktree")
    diff,_=db.run(["git","diff","--name-status","HEAD^","HEAD"],env,
                  cwd=db.ROOT,label="First cycle introduction")
    db.require(actual.strip()==sha and not changed.strip()
               and set(diff.splitlines())=={"A\t"+p for p in PATHS},
               "Only the reviewed first-cycle introduction may execute")
    for filename,digest in db.FILES.items():
        data=(db.ROOT/"supabase"/"migrations"/filename).read_bytes()
        db.require(hashlib.sha256(data).hexdigest()==digest,"DE migration bytes changed")


def disable_sql(epoch):
    # Parse, then regenerate an ISO timestamp. Never interpolate unchecked SQL.
    instant=datetime.fromisoformat(epoch)
    db.require(instant.tzinfo is not None,"Invalid cycle authorization epoch")
    value=instant.isoformat(timespec="microseconds")
    db.require(bool(re.fullmatch(r"[0-9T:+.\-]+",value)),"Invalid cycle authorization epoch")
    return ("""BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='60s';
""" + LOCK + """
UPDATE private.net_de_cycle_policy SET enabled=false, authorized_until=NULL
WHERE singleton AND enabled AND batch_cap=6 AND daily_cap=6
AND authorized_until=TIMESTAMPTZ '""" + value + """'
RETURNING to_jsonb(true);
COMMIT;
""")


def validate_report(report):
    db.require(isinstance(report,dict)
               and report.get("contract")=="net-de-cycle-v1"
               and report.get("mode")=="maintenance"
               and report.get("claim_status")=="claimed"
               and type(report.get("claimed")) is int and report["claimed"]==LIMIT
               and type(report.get("recorded")) is int and report["recorded"]==LIMIT
               and type(report.get("published")) is int and report["published"]==0,
               "Incomplete first cycle")
    states=report.get("states")
    db.require(isinstance(states,dict) and set(states)<=STATES
               and all(type(n) is int and 1<=n<=LIMIT for n in states.values())
               and sum(states.values())==LIMIT,"Invalid cycle aggregate")
    return states


def verify_readback(result,states):
    db.require(isinstance(result,dict)
               and result.get("leads")==LEADS and result.get("jobs")==LEADS
               and result.get("attempts")==LIMIT and result.get("finished")==LIMIT
               and result.get("leased")==0 and result.get("disabled") is True
               and result.get("states")==states,"First cycle readback differs")
    return {"contract":"net-de-staging-first-cycle-v1","leads":LEADS,
            "claimed":LIMIT,"recorded":LIMIT,"states":states,
            "disabled":True,"published":0,"production_writes":0}


def execute():
    checked_revision()
    with tempfile.TemporaryDirectory(prefix="sss-de-first-ca-") as directory:
        ca=db.configured_ca(Path(directory),os.environ.get("STAGING_READY1_DB_CA_PEM",""))
        _,env=db.connection(os.environ.get("STAGING_READY1_DB_URL",""),ca)
        db.require(db.read_json(env,"SELECT to_jsonb(current_database()='postgres' "
                    "AND session_user='postgres' AND NOT pg_is_in_recovery());") is True,
                   "Unexpected staging identity")
        db.require(not db.pending_files(db.ledger(env)) and db.catalog_state(env)=="restored",
                   "DE staging migrations or prerequisites not installed")
        db.query(env,db.transaction(db.verify_de_sql()),label="Staging private ACL guard")
        # No PR code or credential-bearing dependency installation. Reuse the
        # exact installed maintenance cycle and its bounded lease contract.
        epoch=json.loads(db.query(env,ENABLE_SQL,label="First-cycle authorization"))
        db.require(isinstance(epoch,str),"Missing first-cycle authorization epoch")
        close=disable_sql(epoch)
        print("DE_FIRST_CYCLE_AUTHORIZED=6",flush=True)
        try:
            worker_env=dict(env,NET_DE_AUTO1_MAINTENANCE_ENABLED="true")
            stdout,_=db.run([sys.executable,"-m","app.net_de_auto1_cycle","--limit","6",
                             "--execute","--project-ref",db.REF],worker_env,
                            cwd=db.ROOT/"services"/"worker",timeout=480,
                            label="Bounded DE evidence cycle")
            states=validate_report(json.loads(stdout))
        finally:
            # Close only our exact authorization; never overwrite another epoch.
            db.require(json.loads(db.query(env,close,label="Close first-cycle authorization")) is True,
                       "First-cycle authorization changed; inspect staging")
            print("DE_FIRST_CYCLE_AUTHORIZATION_CLOSED=1",flush=True)
        result=verify_readback(db.read_json(env,READBACK_SQL),states)
        print("DE_STAGING_FIRST_CYCLE="+json.dumps(result,sort_keys=True),flush=True)


if __name__=="__main__":
    try:
        execute()
    except Exception:
        # Never log raw SQL, credential-bearing process output, lease tokens
        # or site findings in this public repository.
        print("DE_STAGING_FIRST_CYCLE_STOP=inspect_private_staging_state",flush=True)
        raise SystemExit(1) from None
