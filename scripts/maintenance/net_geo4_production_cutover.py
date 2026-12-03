#!/usr/bin/env python3
"""GEO4.C1 operator-only production cutover. No automatic hosted execution.

Use an already authorized production maintenance terminal on protected main.
PLAN rehearses the exact merged SQL in rollback and performs a selective CLI
dry run. APPLY requires the current PLAN hash and repeats all gates. No new
credentials, history repair, unrelated migrations, or increase to 480 here.
"""
from __future__ import annotations

import argparse
import copy
import hashlib
import json
import os
from pathlib import Path
import re
import tempfile
from urllib.parse import quote, unquote, urlencode, urlsplit

from net_de_staging_runner import (
    BASE_ENV, CLI_VERSION, ROOT, configured_ca, ledger, plan_names, query,
    read_json, require, run, workspace_plan,
)
from net_geo4_staging_runner import guard, migration_body

REPO = "ctimaru/steel-sales-ai"
REF = "ecrafjdummcdfycznitx"
RELEASE = "cc24b1a6e146bc190aa53a4e6b3753b33bf0d07e"
VERSION = "20261203124402"
NAME = "net_geo4_c1_attempt_budget"
FILE = VERSION + "_" + NAME + ".sql"
BLOB = "c7dd4304c1e009deb2c12c5866fac854947631ab"
OLD_HASH = "bad44427487ede51054d345885ee0e0b"
NEW_HASH = "3c9fb10ad8a1a66be0385cf35164acd8"
ACL = "{postgres=X/postgres,service_role=X/postgres}"
OLD_CHECK = "CHECK (((daily_claim_cap >= 0) AND (daily_claim_cap <= 480)))"
NEW_CHECK = "CHECK (((daily_claim_cap >= 0) AND (daily_claim_cap <= 1000)))"
WORKFLOW = "net-it-piemonte2-contact-research.yml"
POLICY_CATALOG = {"owner":"postgres","rls":True,"force_rls":False,
                  "acl":"{postgres=arwdDxtm/postgres}","policies":0,"custom_triggers":0}

# Aggregate only. The policy snapshot is hashed in the manifest, not printed.
STATE = """SELECT jsonb_build_object(
 'target_ok',current_database()='postgres' AND session_user='postgres' AND NOT pg_is_in_recovery(),
 'claim_hash',(SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.net_geo3b_contact_claim(integer)')),
 'acl',(SELECT proacl::text FROM pg_proc WHERE oid=to_regprocedure('public.net_geo3b_contact_claim(integer)')),
 'claim_owner',(SELECT pg_get_userbyid(proowner) FROM pg_proc WHERE oid=to_regprocedure('public.net_geo3b_contact_claim(integer)')),
 'claim_secure',(SELECT prosecdef AND proconfig=ARRAY['search_path=""']
    AND NOT has_function_privilege('anon',oid,'execute')
    AND NOT has_function_privilege('authenticated',oid,'execute')
    AND has_function_privilege('service_role',oid,'execute')
    FROM pg_proc WHERE oid=to_regprocedure('public.net_geo3b_contact_claim(integer)')),
 'constraint',(SELECT pg_get_constraintdef(oid) FROM pg_constraint
    WHERE conrelid='private.net_geo3b_backfill_policy'::regclass
      AND conname='net_geo3b_backfill_policy_daily_claim_cap_check'),
 'policy_catalog',(SELECT jsonb_build_object(
    'owner',pg_get_userbyid(c.relowner),'rls',c.relrowsecurity,'force_rls',c.relforcerowsecurity,
    'acl',c.relacl::text,'policies',(SELECT count(*) FROM pg_policy p WHERE p.polrelid=c.oid),
    'custom_triggers',(SELECT count(*) FROM pg_trigger t WHERE t.tgrelid=c.oid AND NOT t.tgisinternal))
    FROM pg_class c WHERE c.oid=to_regclass('private.net_geo3b_backfill_policy')),
 'policy_count',(SELECT count(*) FROM private.net_geo3b_backfill_policy),
 'policy',(SELECT to_jsonb(p) FROM private.net_geo3b_backfill_policy p WHERE singleton),
 'ledger',to_regclass('private.net_geo4_claim_attempts') IS NOT NULL,
 'fresh',(SELECT count(*) FROM private.net_geo3b_contact_research
    WHERE status='claimed' AND claimed_at>=clock_timestamp()-interval '2 hours'),
 'future',(SELECT count(*) FROM private.net_geo3b_contact_research WHERE claimed_at>clock_timestamp()),
 'day',(clock_timestamp() AT TIME ZONE 'Europe/Rome')::date,
 'rows',(SELECT count(*) FROM private.net_geo3b_contact_research
    WHERE (claimed_at AT TIME ZONE 'Europe/Rome')::date=(clock_timestamp() AT TIME ZONE 'Europe/Rome')::date),
 'charge',(SELECT coalesce(sum(greatest(1,attempt_count)),0) FROM private.net_geo3b_contact_research
    WHERE (claimed_at AT TIME ZONE 'Europe/Rome')::date=(clock_timestamp() AT TIME ZONE 'Europe/Rome')::date)
)"""
LEDGER_SQL = """SELECT jsonb_build_object(
 'private',(SELECT relrowsecurity AND relacl::text='{postgres=arwdDxtm/postgres}'
    AND pg_get_userbyid(relowner)='postgres' FROM pg_class
    WHERE oid='private.net_geo4_claim_attempts'::regclass),
 'rows',count(*),'charge',coalesce(sum(charged_attempts),0),
 'all_cutover',coalesce(bool_and(cutover_upper_bound),true),
 'day_ok',coalesce(bool_and(claim_day=(clock_timestamp() AT TIME ZONE 'Europe/Rome')::date),true)
) FROM private.net_geo4_claim_attempts"""


def connection(raw, ca):
    # Separate from the staging-only guard; never weaken or repurpose that route.
    require(raw and raw == raw.strip() and not any(c.isspace() for c in raw),
            "Set an authorized production URI locally; do not share it in chat")
    p = urlsplit(raw)
    require(p.scheme in ("postgres", "postgresql") and p.port == 5432
            and p.path == "/postgres" and p.password and not p.fragment
            and p.query in ("", "sslmode=require", "sslmode=verify-ca", "sslmode=verify-full"),
            "Expected a production session/direct PostgreSQL URI on port 5432")
    direct = p.hostname == "db." + REF + ".supabase.co" and p.username == "postgres"
    pooler = bool(re.fullmatch(r"[a-z0-9-]+[.]pooler[.]supabase[.]com", p.hostname or "")) \
        and p.username == "postgres." + REF
    require(direct or pooler, "Wrong production database target")
    require("@" not in p.password and ":" not in p.password and "/" not in p.password,
            "Percent-encode reserved URI password characters")
    password = unquote(p.password)
    require(password and not any(ord(c) < 32 for c in password)
            and not any(x in password.lower() for x in ("[your-password]", "[password]", "<password>")),
            "Missing or invalid production password")
    url = ("postgresql://" + p.username + ":" + quote(password, safe="") + "@"
           + p.hostname + ":5432/postgres?" + urlencode({"sslmode":"verify-full","sslrootcert":str(ca)}))
    env = {k: os.environ[k] for k in BASE_ENV if k in os.environ}
    env.update(PGHOST=p.hostname, PGPORT="5432", PGDATABASE="postgres", PGUSER=p.username,
               PGPASSWORD=password, PGSSLMODE="verify-full", PGSSLROOTCERT=str(ca),
               PGCONNECT_TIMEOUT="12", PGAPPNAME="sss_geo4_prod_cutover", LC_ALL="C")
    return url, env


def gh(path):
    # Existing operator gh authentication only, with no inherited DB secrets.
    env = {k: os.environ[k] for k in ("PATH","HOME","LANG","LC_ALL","GH_TOKEN") if k in os.environ}
    out, _ = run(["gh", "api", "repos/" + REPO + "/" + path], env, label="GitHub release verification")
    return json.loads(out)


def verify_release():
    pr = gh("pulls/1679")
    require(pr.get("merged") is True and pr.get("merge_commit_sha") == RELEASE
            and pr["base"]["ref"] == "main", "Unexpected C1 release")
    for run_id, sha, event in [(47132934941,"ce50f2e9658167977e83d9aa54733ef64cacd460","issue_comment"),
                               (47135143105,RELEASE,"push")]:
        r = gh("actions/runs/" + str(run_id))
        require(r.get("head_sha") == sha and r.get("event") == event
                and r.get("status") == "completed" and r.get("conclusion") == "success"
                and r.get("repository",{}).get("full_name") == REPO,
                "Required staging or post-merge release evidence missing")
    main = gh("branches/main")
    require(main.get("protected") is True, "Production operator checkout must use protected main")
    env = {k: os.environ[k] for k in BASE_ENV if k in os.environ}
    sha, _ = run(["git","rev-parse","HEAD"],env,cwd=ROOT,label="Operator checkout")
    sha = sha.strip()
    require(re.fullmatch(r"[a-f0-9]{40}",sha) and sha == main["commit"]["sha"], "Checkout differs from current main")
    run(["git","merge-base","--is-ancestor",RELEASE,sha],env,cwd=ROOT,label="Released migration ancestry")
    dirty,_ = run(["git","status","--porcelain"],env,cwd=ROOT,label="Operator checkout clean")
    require(not dirty.strip(),"Unclean operator checkout")
    cli,_ = run(["supabase","--version"],env,label="Supabase CLI version")
    require(cli.strip()==CLI_VERSION,"Use reviewed Supabase CLI 2.118.0")
    path = ROOT / "supabase/migrations" / FILE
    raw = path.read_bytes()
    require(not path.is_symlink() and hashlib.sha1(("blob "+str(len(raw))+"\0").encode()+raw).hexdigest()==BLOB,
            "C1 migration differs from staged release")
    return sha, raw


def idle_worker():
    # Pausing the policy stops new claims; do not cancel another crawl or change
    # its scheduler. Refuse when any scheduled or manually dispatched run is active.
    for status in ("queued","in_progress","waiting","requested","pending"):
        r = gh("actions/workflows/"+WORKFLOW+"/runs?status="+status+"&per_page=1")
        require(r.get("total_count") == 0, "Geographic worker not drained")


def check_before(s):
    require(s.get("target_ok") is True and s.get("claim_secure") is True
            and s.get("claim_hash")==OLD_HASH and s.get("acl")==ACL
            and s.get("claim_owner")=="postgres" and s.get("policy_catalog")==POLICY_CATALOG
            and s.get("constraint")==OLD_CHECK and s.get("ledger") is False
            and s.get("policy_count")==1 and s.get("fresh")==s.get("future")==0
            and s.get("policy",{}).get("singleton") is True
            and s["policy"].get("enabled") is True and s["policy"].get("daily_claim_cap")==360,
            "Production source policy/schema or drain check failed")


def expected(s, *, migrated=False, paused=False):
    x = copy.deepcopy(s)
    if migrated:
        x.update(claim_hash=NEW_HASH, constraint=NEW_CHECK, ledger=True)
    if paused:
        x["policy"]["enabled"] = False
    return x


def json_guard(statement, value, message):
    # JSON serialization is data, never caller-provided SQL. Dollar-quote a
    # generated string using an otherwise absent delimiter.
    literal = json.dumps(value, sort_keys=True, separators=(",",":"))
    delimiter = "$geo4_snapshot$"
    require(delimiter not in literal, "Invalid snapshot serialization")
    return guard("(" + statement + ") IS NOT DISTINCT FROM "
                 + delimiter + literal + delimiter + "::jsonb", message)


def state_guard(s):
    return json_guard(STATE,s,"GEO4 production state changed")


def ledger_guard(s):
    return json_guard(LEDGER_SQL,{"private":True,"rows":s["rows"],"charge":s["charge"],
                                "all_cutover":True,"day_ok":True},"GEO4 initial ledger mismatch")


def tx(sql, commit=False):
    return ("BEGIN;\nSET LOCAL search_path=public,pg_catalog;\n"
            "SET LOCAL lock_timeout='5s';\nSET LOCAL statement_timeout='45s';\n"
            "SELECT pg_catalog.pg_advisory_xact_lock(810021,20267);\n"+sql+"\n"
            +("COMMIT;\n" if commit else "ROLLBACK;\n"))


def manifest(sha,raw,ca,history,state):
    payload = {"target":REF,"release":RELEASE,"tooling":sha,"cli":CLI_VERSION,
               "migration":hashlib.sha256(raw).hexdigest(),"ca":hashlib.sha256(ca).hexdigest(),
               "history":sorted(history.items()),"state":state}
    return hashlib.sha256(json.dumps(payload,sort_keys=True,separators=(",",":")).encode()).hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply-manifest",default="",help="Exact successful production PLAN SHA256")
    args = parser.parse_args()
    require(not args.apply_manifest or re.fullmatch(r"[a-f0-9]{64}",args.apply_manifest),
            "Expected exact manifest")
    sha,raw = verify_release()
    idle_worker()
    with tempfile.TemporaryDirectory(prefix="geo4-prod-cutover-") as directory:
        root = Path(directory)
        ca = configured_ca(root,os.environ.get("GEO4_PRODUCTION_DB_CA_PEM",""))
        url,env = connection(os.environ.get("GEO4_PRODUCTION_DB_URL",""),ca)
        before = read_json(env,STATE+";")
        check_before(before)
        history = ledger(env)
        require(VERSION not in history and NAME not in history.values() and max(history)<VERSION,
                "Production C1 history collision or later migration; reconcile before proceeding")
        digest = manifest(sha,raw,ca.read_bytes(),history,before)
        if args.apply_manifest:
            require(args.apply_manifest==digest,"Production PLAN no longer matches")
        # Same migration body, same existing advisory lock. No persistent writes.
        query(env,tx(state_guard(before)+migration_body(raw)+"\n"
                     +state_guard(expected(before,migrated=True))+ledger_guard(before)),
              label="Production rollback rehearsal")
        require(ledger(env)==history and read_json(env,STATE+";")==before,
                "Production rollback did not preserve state")
        workspace = root / "workspace"
        workspace.mkdir()
        cli_env = workspace_plan(url,env,history,{FILE:raw},[FILE],workspace)
        print("GEO4_PRODUCTION_PLAN=PASS; PENDING="+FILE)
        print("GEO4_PRODUCTION_PLAN_MANIFEST_SHA256="+digest)
        print("GEO4_CUTOVER_ROWS="+str(before["rows"])+"; UPPER_BOUND_CHARGES="+str(before["charge"]))
        if not args.apply_manifest:
            print("GEO4_COMMITTED_WRITES=0")
            return

        # No newly granted rights; APPLY is explicitly initiated by an existing
        # authorized production operator with a current plan and matching main.
        require(verify_release()==(sha,raw) and ledger(env)==history,"Release/history changed")
        idle_worker()
        paused = expected(before,paused=True)
        query(env,tx(state_guard(before)+
                     "UPDATE private.net_geo3b_backfill_policy SET enabled=false WHERE singleton;\n"
                     +state_guard(paused),commit=True),label="Production pause and drain")
        print("GEO4_POLICY_PAUSED=1; do not resume blindly after a failure",flush=True)
        idle_worker()
        require(read_json(env,STATE+";")==paused and ledger(env)==history,"Paused state changed")
        out,err = run(["supabase","db","push","--db-url",url,"--dry-run"],cli_env,
                      cwd=workspace,label="Final selective production dry run")
        plan_names(out+"\n"+err,[FILE])
        require(verify_release()==(sha,raw) and ledger(env)==history
                and read_json(env,STATE+";")==paused,"Final production release gate changed")
        idle_worker()
        run(["supabase","db","push","--db-url",url,"--yes"],cli_env,cwd=workspace,
            timeout=240,label="Selective production C1")
        require(ledger(env)==dict(history,**{VERSION:NAME}),"Unexpected production migration history")
        installed = expected(before,migrated=True,paused=True)
        query(env,tx(state_guard(installed)+ledger_guard(before)),label="Production C1 readback")
        idle_worker()
        # Restore the prior authorized 360 cap and policy metadata unchanged.
        query(env,tx(state_guard(installed)+ledger_guard(before)
                     +"UPDATE private.net_geo3b_backfill_policy SET enabled=true WHERE singleton;\n"
                     +state_guard(expected(before,migrated=True)),commit=True),
              label="Resume existing 360 policy")
        print("GEO4_PRODUCTION_C1=VERIFIED; POLICY=ENABLED; DAILY_CAP=360")
        print("GEO4_CAP480=SEPARATE_LIVE_ACCEPTANCE_REQUIRED")


if __name__ == "__main__":
    try:
        main()
    except Exception:
        print("GEO4_PRODUCTION_STOP: check readback; if pause committed, keep it disabled until verified recovery.")
        raise SystemExit(1) from None
