"""Protected, fixed-scope MASS13 production handoff; old OPS1 paths unchanged."""
from __future__ import annotations

from datetime import datetime, timezone
import hashlib
import io
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
from stat import S_ISLNK
from zipfile import BadZipFile, ZipFile

import sss_ops1_runner as ops
import sss_ops1_autofeed5_adapter as feed

WORKFLOW = ".github/workflows/sss-ops1-autofeed5-production.yml"
STAGING_WORKFLOW_ID = 445551951
BATCH = feed.PHASE1
SHA = feed.REGISTRY[BATCH]["accepted_sha"]
VERSION = feed.PHASE1_VERSION
ATTESTATION = "mass13-staging-read-only-v1"
PRODUCTION_AUTH = "mass13-owner-production-dispatch-v1"
MAX_ATTESTATION_SECONDS = 900
PRODUCTION_ARTIFACT = "sss-ops1-mass13-production-receipt"
STAGING_RECORD = {
    "artifact_id": 16175281087,
    "archive_size": 469,
    "archive_digest": "sha256:c34d847394be65c5236b35467469875ffbd177aee256818925bc7ed5f8442d8c",
    "expires_at": "2026-12-15T13:57:41Z",
    "sql_sha256": feed.PHASE1_DIGEST,
    "receipt": {
        "authorization": ops.DISPATCH_AUTH, "batch": BATCH, "created_at": "2026-12-08T13:57:41.811705+00:00",
        "history_count": 489, "manifest": "c92cc8537e0614b0f63fc761f65d18cc3d6ffc62635182a8c7b6ef70b90a72a2",
        "mode": "apply", "pending": [VERSION], "result": "verified", "run_id": 48075570669,
        "schema": 1, "sha": SHA, "target": "staging", "tooling": "7e32213ad0cfd0d1801f76fcfb7f0afd6be5ed0b",
        "versions": [VERSION],
    },
}
ORIGINAL_BLOBS = {
    ops.DISPATCH_WORKFLOW: "c9780ca0b876f2625b21ed21632661f29f978cc2",
    "scripts/maintenance/sss_ops1_runner.py": "8289e7b037681eb9e121efd80e4da68a461e7313",
    "scripts/maintenance/sss_ops1_autofeed5_adapter.py": "1864e90c9d10049af152403d2c9a4144f5a13eea",
}
STAGE_SCOPE = {feed.RECOVERY_VERSION:feed.RECOVERY_NAME, VERSION:feed.PHASE1_NAME}


def utc(value):
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        ops.require(parsed.utcoffset() is not None, "Missing evidence timezone")
        return parsed
    except (AttributeError, ValueError, OverflowError):
        raise RuntimeError("Invalid evidence timestamp") from None


def fresh(value, now, max_age):
    return 0 <= (now - utc(value)).total_seconds() <= max_age


def dispatch_command(env, event):
    """Validate the production-only route inputs; no dispatch is sent here."""
    required = dict(GITHUB_EVENT_NAME="workflow_dispatch", GITHUB_REF="refs/heads/main",
                    GITHUB_REF_PROTECTED="true", GITHUB_REPOSITORY=ops.REPO, GITHUB_ACTOR=ops.OWNER,
                    GITHUB_ACTOR_ID=str(ops.OWNER_ID), GITHUB_TRIGGERING_ACTOR=ops.OWNER,
                    GITHUB_RUN_ATTEMPT="1",
                    GITHUB_WORKFLOW_REF=f"{ops.REPO}/{WORKFLOW}@refs/heads/main")
    tooling, run_id = env.get("GITHUB_SHA", ""), env.get("GITHUB_RUN_ID", "")
    ops.require(all(env.get(k)==v for k,v in required.items()) and re.fullmatch(ops.SHA,tooling)
                and env.get("GITHUB_WORKFLOW_SHA")==tooling and re.fullmatch(ops.RUNID,run_id),
                "Protected original production owner dispatch required")
    repo, inputs = event.get("repository",{}), event.get("inputs")
    ops.require(repo.get("full_name")==ops.REPO and repo.get("default_branch")=="main"
                and ops.dispatch_owner(repo.get("owner")) and ops.dispatch_owner(event.get("sender"))
                and event.get("ref") in ("main","refs/heads/main"), "Unexpected production owner event")
    ops.require(isinstance(inputs,dict) and set(inputs) <= {"operation","plan_run_id"},
                "Unexpected MASS13 production inputs")
    mode, plan = inputs.get("operation"), inputs.get("plan_run_id","")
    ops.require(isinstance(plan,str) and ((mode=="plan" and plan=="") or
                (mode=="apply" and re.fullmatch(ops.RUNID,plan) and plan!=run_id)),
                "Production APPLY requires its distinct completed PLAN")
    return dict(mode=mode, target="production", batch=BATCH, sha=SHA, run_id=int(run_id),
                tooling=tooling, plan_run=int(plan) if plan else None)


def verify_original(record, run, metadata, archive, *, now=None):
    """Authenticate the sole reviewed, immutable historical APPLY record.

    This is installation evidence, not current receipt authorization. No archival
    fallback is proposed initially: require the actual archive while retained.
    Caller supplies the reviewed record, never mutable owner dispatch inputs.
    The staging workflow and candidate SQL were pinned at the original tooling SHA.
    """
    now = now or datetime.now(timezone.utc)
    expected = record["receipt"]
    original_id, original_tooling = expected["run_id"], expected["tooling"]
    ops.require(type(original_id) is int and bool(re.fullmatch(ops.RUNID,str(original_id)))
                and bool(re.fullmatch(ops.SHA,original_tooling)) and record["sql_sha256"]==feed.PHASE1_DIGEST
                and expected.get("schema")==1 and expected.get("authorization")==ops.DISPATCH_AUTH
                and expected.get("batch")==BATCH and expected.get("sha")==SHA and expected.get("target")=="staging"
                and expected.get("mode")=="apply" and expected.get("result")=="verified"
                and expected.get("pending")==[VERSION] and expected.get("versions")==[VERSION]
                and bool(re.fullmatch(ops.DIGEST,expected.get("manifest",""))),
                "Not the originally installed staging phase1")
    ops.require(ops.dispatch_run_matches(run,original_id,original_tooling)
                and run.get("workflow_id")==STAGING_WORKFLOW_ID and run.get("status")=="completed"
                and run.get("conclusion")=="success", "Untrusted original staging run")
    ops.require(utc(run["created_at"]) <= utc(expected["created_at"]) <= now < utc(record["expires_at"]),
                "Original staging archive unavailable or invalid time")
    a = metadata.get("artifacts")
    ops.require(metadata.get("total_count")==1 and isinstance(a,list) and len(a)==1,
                "Expected exactly one registered staging archive")
    entry = a[0]
    ops.require(entry.get("id")==record["artifact_id"] and entry.get("name")==ops.ARTIFACT
                and entry.get("digest")==record["archive_digest"] and entry.get("expires_at")==record["expires_at"]
                and entry.get("expired") is False and entry.get("size_in_bytes")==record["archive_size"]
                and entry.get("workflow_run",{}).get("id")==original_id
                and entry.get("workflow_run",{}).get("head_sha")==original_tooling,
                "Original staging artifact metadata changed")
    try:
        ops.require(0 < record["archive_size"] <= 65536 and len(archive)==record["archive_size"]
                    and "sha256:"+hashlib.sha256(archive).hexdigest()==record["archive_digest"],
                    "Original staging artifact digest mismatch")
        with ZipFile(io.BytesIO(archive)) as bundle:
            entries=bundle.infolist()
            ops.require(len(entries)==1 and entries[0].filename=="receipt.json"
                        and not entries[0].is_dir() and not S_ISLNK(entries[0].external_attr >> 16)
                        and 0 < entries[0].file_size <= 32768,
                        "Unexpected staging artifact content")
            value=json.loads(bundle.read(entries[0]))
    except (BadZipFile, OSError, ValueError, TypeError):
        raise RuntimeError("Invalid original staging archive") from None
    ops.require(value==expected, "Original staging receipt changed")
    return ops.digest(dict(contract="mass13-historical-install-v1", receipt=expected,
                           stage_workflow=ops.DISPATCH_WORKFLOW, stage_tooling=original_tooling,
                           artifact_id=record["artifact_id"], digest=record["archive_digest"],
                           sql_sha256=feed.PHASE1_DIGEST))


def make_attestation(history, catalog, *, read_only, original, tooling, run_id, now=None):
    """Build redacted proof from the existing fixed catalog contract, no SQL execution."""
    now = now or datetime.now(timezone.utc)
    ops.require(read_only is True and bool(re.fullmatch(ops.DIGEST,original))
                and bool(re.fullmatch(ops.SHA,tooling)) and type(run_id) is int
                and bool(re.fullmatch(ops.RUNID,str(run_id))), "Invalid staging read-only proof context")
    stage_cmd = {"target":"staging", "batch":BATCH, "sha":SHA}
    scope = STAGE_SCOPE
    ops.require(all(history.get(v)==n for v,n in scope.items()), "Staging migration missing or ledger drift")
    state = feed.validate_catalog(stage_cmd,history,catalog)
    ops.require(state["recovered"] is True and state["installed"] is True,
                "Staging phase1 installation not verified")
    stable = ops.digest(dict(original=original, scope=scope, sql_sha256=feed.PHASE1_DIGEST,
                             stage_ref=ops.TARGETS["staging"], catalog=state))
    return dict(contract=ATTESTATION, run_id=run_id, tooling=tooling, batch=BATCH, sha=SHA,
                stage_ref=ops.TARGETS["staging"], read_only=True, original=original,
                checked_at=now.isoformat(), binding=stable)


def attestation_binding(attestation, cmd, original, *, now=None):
    """Caller must supply a same-run, trusted attestation job output, never a dispatch field."""
    now=now or datetime.now(timezone.utc)
    ops.require(attestation.get("contract")==ATTESTATION and attestation.get("run_id")==cmd.get("run_id")
                and attestation.get("tooling")==cmd.get("tooling") and cmd.get("target")=="production"
                and attestation.get("batch")==cmd.get("batch")==BATCH and attestation.get("sha")==cmd.get("sha")==SHA
                and attestation.get("stage_ref")==ops.TARGETS["staging"] and attestation.get("read_only") is True
                and attestation.get("original")==original and isinstance(original,str)
                and bool(re.fullmatch(ops.DIGEST,original)) and bool(re.fullmatch(ops.DIGEST,attestation.get("binding","")))
                and fresh(attestation.get("checked_at",""),now,MAX_ATTESTATION_SECONDS),
                "Stale, foreign or mismatched staging attestation")
    return attestation["binding"]


def verify_production_plan(run, receipt, cmd, stable_binding, *, now=None):
    """New production APPLY accepts only its own recent current-main PLAN, not staging evidence."""
    now=now or datetime.now(timezone.utc)
    plan=cmd.get("plan_run")
    tooling=cmd.get("tooling")
    ops.require(cmd.get("mode")=="apply" and cmd.get("target")=="production" and cmd.get("batch")==BATCH
                and cmd.get("sha")==SHA and type(plan) is int and plan != cmd.get("run_id")
                and bool(re.fullmatch(ops.DIGEST,stable_binding)), "Invalid plan authorization scope")
    validate_production_plan_run(run,cmd,now=now)
    ops.require(receipt.get("schema")==1 and receipt.get("run_id")==plan and receipt.get("tooling")==tooling
                and receipt.get("target")=="production" and receipt.get("batch")==BATCH and receipt.get("sha")==SHA
                and receipt.get("authorization")==PRODUCTION_AUTH
                and receipt.get("mode")=="plan" and receipt.get("result")=="planned"
                and receipt.get("pending")==[VERSION] and receipt.get("versions")==[]
                and receipt.get("staging_binding")==stable_binding
                and bool(re.fullmatch(ops.DIGEST,receipt.get("manifest","")))
                and fresh(receipt.get("created_at",""), now, 86400)
                and utc(run["created_at"]) <= utc(receipt["created_at"]), "Production PLAN receipt drifted")
    return receipt["manifest"]



def production_run_matches(r, run_id, tooling):
    return (r.get("id")==run_id and r.get("path","").split("@",1)[0]==WORKFLOW
            and r.get("event")=="workflow_dispatch" and r.get("head_branch")=="main"
            and r.get("head_sha")==tooling and r.get("run_attempt")==1
            and ops.dispatch_owner(r.get("actor")) and ops.dispatch_owner(r.get("triggering_actor"))
            and (r.get("repository") or {}).get("full_name")==ops.REPO
            and (r.get("head_repository") or {}).get("full_name")==ops.REPO)


def validate_production_plan_run(run,cmd,*,now):
    ops.require(production_run_matches(run,cmd["plan_run"],cmd["tooling"])
                and run.get("status")=="completed" and run.get("conclusion")=="success"
                and fresh(run.get("created_at",""),now,86400), "Untrusted production PLAN run")


def command_live():
    e=os.environ
    cmd=dispatch_command(e,json.loads(Path(e["GITHUB_EVENT_PATH"]).read_text()))
    r=ops.api(f"repos/{ops.REPO}/actions/runs/{cmd['run_id']}")
    ops.require(production_run_matches(r,cmd["run_id"],cmd["tooling"]) and r.get("status")=="in_progress"
                and fresh(r.get("created_at",""),datetime.now(timezone.utc),7200),
                "Untrusted current production dispatch")
    ops.require(ops.api(f"repos/{ops.REPO}/git/ref/heads/main")["object"]["sha"]==cmd["tooling"],
                "Protected main changed: obtain a fresh PLAN")
    return cmd


def gh_only_env():
    e={k:os.environ[k] for k in ("PATH","HOME","LANG","LC_ALL","GH_TOKEN") if k in os.environ}
    ops.require(bool(e.get("GH_TOKEN")),"Missing read-only GitHub credential")
    return e


def original_live(tooling):
    receipt=STAGING_RECORD["receipt"]
    old=receipt["tooling"]
    root=f"repos/{ops.REPO}"
    compare=ops.api(f"{root}/compare/{old}...{tooling}")
    ops.require(compare.get("status") in ("identical","ahead"), "Staging tooling not on protected main")
    for path,blob in ORIGINAL_BLOBS.items():
        ops.pinned_file(path,old,blob)
    sql=ops.pinned_file("supabase/migrations/"+feed.PHASE1_FILE,SHA,feed.PHASE1_BLOB)
    ops.require(hashlib.sha256(sql).hexdigest()==feed.PHASE1_DIGEST,"Original MASS13 SQL bytes changed")
    run=ops.api(f"{root}/actions/runs/{receipt['run_id']}")
    meta=ops.api(f"{root}/actions/runs/{receipt['run_id']}/artifacts?name={ops.ARTIFACT}&per_page=100")
    p=subprocess.run(["gh","api",f"{root}/actions/artifacts/{STAGING_RECORD['artifact_id']}/zip"],
                     capture_output=True,check=False,timeout=60,env=gh_only_env())
    ops.require(p.returncode==0,"Original staging archive unavailable")
    return verify_original(STAGING_RECORD,run,meta,p.stdout)


def snapshot_sql(catalog_sql):
    # The same psql session establishes its default and explicit transaction
    # mode. Do not rely on libpq startup options surviving a session pooler.
    # The psql conditional prevents the catalog statement from running at all
    # when PostgreSQL does not confirm the intended transaction properties.
    guard = """jsonb_build_object(
        'hard_read_only',pg_catalog.current_setting('default_transaction_read_only')='on',
        'read_only',pg_catalog.current_setting('transaction_read_only')='on',
        'repeatable_read',pg_catalog.current_setting('transaction_isolation')='repeatable read')"""
    return "SET SESSION default_transaction_read_only = on;\n" \
        "BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;\n" \
        "SET LOCAL search_path=public,pg_catalog;\n" \
        "SELECT pg_catalog.current_setting('default_transaction_read_only')='on'\n" \
        "   AND pg_catalog.current_setting('transaction_read_only')='on'\n" \
        "   AND pg_catalog.current_setting('transaction_isolation')='repeatable read' AS mass13_snapshot_safe\n" \
        "\\gset\n\\if :mass13_snapshot_safe\n" \
        f"SELECT {guard} || jsonb_build_object(" \
        "'history',(SELECT jsonb_object_agg(version,name) FROM supabase_migrations.schema_migrations)," \
        "'history_count',(SELECT count(*) FROM supabase_migrations.schema_migrations)," \
        f"'catalog',({catalog_sql}));\n" \
        f"\\else\nSELECT {guard};\n\\endif\nROLLBACK;\n"


def fixed_snapshot(env,cmd):
    # The catalog predicate depends on one pre-read of the exact ledger. Re-read
    # the ledger with the catalog in one explicitly guarded snapshot and fail
    # closed if the initial and final migration history do not agree.
    checked=ops.ledger(env)
    catalog_sql=feed.catalog_sql(cmd,checked).strip().removesuffix(";")
    data=json.loads(ops.query(env,snapshot_sql(catalog_sql),label="MASS13 fixed read-only snapshot"))
    ops.require(data.get("hard_read_only") is True,"MASS13 session read-only default not enforced")
    ops.require(data.get("read_only") is True,"MASS13 transaction is not read-only")
    ops.require(data.get("repeatable_read") is True,"MASS13 transaction isolation not enforced")
    ops.require(data.get("history_count")==len(checked),"MASS13 migration ledger row count changed")
    ops.require(data.get("history")==checked,"MASS13 exact migration ledger changed")
    ops.require(isinstance(data.get("catalog"),dict),"MASS13 fixed catalog missing")
    return checked,data["catalog"]


def read_only(env):
    return dict(env,PGOPTIONS=env.get("PGOPTIONS","")+" -c default_transaction_read_only=on")


def checked_command():
    cmd=command_live()
    return cmd,ops.candidate(cmd)


def preflight():
    cmd,_=checked_command()
    original=original_live(cmd["tooling"])
    with Path(os.environ["GITHUB_OUTPUT"]).open("a") as out:
        out.write("original="+original+"\n")


def attest():
    cmd,_=checked_command()
    original=os.environ.get("MASS13_ORIGINAL","")
    ops.require(bool(re.fullmatch(ops.DIGEST,original)),"Missing verified original staging evidence")
    ops.require(ops.trusted_tooling()[0]==cmd["tooling"],"Unexpected staging attestation tooling")
    stage=dict(batch=BATCH,sha=SHA,target="staging",mode="plan")
    with tempfile.TemporaryDirectory(prefix="mass13-staging-read-only-") as temp:
        ca=ops.configured_ca(Path(temp),os.environ.get("MASS13_STAGING_DB_CA"))
        _,e=ops.connection("staging",os.environ.get("MASS13_STAGING_DB_URL"),ca)
        history,catalog=fixed_snapshot(read_only(e),stage)
        proof=make_attestation(history,catalog,read_only=True,original=original,
                               tooling=cmd["tooling"],run_id=cmd["run_id"])
        ops.require(command_live()==cmd,"Owner staging attestation changed")
        with Path(os.environ["GITHUB_OUTPUT"]).open("a") as out:
            out.write("attestation="+json.dumps(proof,separators=(",",":"))+"\n")
        print("MASS13 STAGING READ-ONLY VERIFIED")


def download_plan(cmd,root,binding):
    prior=cmd["plan_run"]
    run=ops.api(f"repos/{ops.REPO}/actions/runs/{prior}")
    validate_production_plan_run(run,cmd,now=datetime.now(timezone.utc))
    directory=root/"production-plan"
    directory.mkdir(mode=0o700)
    ops.run(["gh","run","download",str(prior),"--repo",ops.REPO,"--name",PRODUCTION_ARTIFACT,
            "--dir",str(directory)],gh_only_env(),label="MASS13 download verified production PLAN")
    files=list(directory.iterdir())
    ops.require(len(files)==1 and files[0].name=="receipt.json" and files[0].is_file()
                and not files[0].is_symlink() and files[0].stat().st_size<=32768,
                "Unexpected production PLAN artifact")
    return verify_production_plan(run,json.loads(files[0].read_text()),cmd,binding)


def production():
    cmd,files=checked_command()
    applying=cmd["mode"]=="apply"
    # An owner dispatch is not itself the independent production enable flag.
    if applying:
        ops.require(os.environ.get("OPS1_ENABLED")=="1","Dedicated production APPLY is not enabled")
    ops.require(ops.trusted_tooling()[0]==cmd["tooling"],"Production tooling changed")
    original=original_live(cmd["tooling"])
    ops.require(os.environ.get("MASS13_ORIGINAL")==original,"Original stage proof changed")
    proof=json.loads(os.environ.get("MASS13_STAGE_PROOF","{}"))
    binding=attestation_binding(proof,cmd,original)
    with tempfile.TemporaryDirectory(prefix="mass13-production-") as temp:
        root=Path(temp)
        approved=download_plan(cmd,root,binding) if applying else None
        ca=ops.configured_ca(root,os.environ.get("MASS13_PRODUCTION_DB_CA"))
        url,e=ops.connection("production",os.environ.get("MASS13_PRODUCTION_DB_URL"),ca)
        read_env=read_only(e)
        history,catalog=fixed_snapshot(read_env,cmd)
        before=feed.validate_catalog(cmd,history,catalog)
        pending=ops.pending_files(files,history)
        feed.expected_pending(cmd,history,pending)
        ops.require(pending==[feed.PHASE1_FILE],"Expected a single, not-yet-installed production migration")
        current=ops.manifest(cmd,cmd["tooling"],ca,history,before,files,pending,binding)

        def recheck():
            ops.require(attestation_binding(proof,cmd,original)==binding and command_live()==cmd
                        and ops.candidate(cmd)==files and fixed_snapshot(read_env,cmd)==(history,catalog),
                        "MASS13 authorization, staging evidence or production state changed")

        if applying:
            ops.require(approved==current,"Production PLAN changed; obtain a fresh PLAN")
            work=root/"workspace"
            work.mkdir(mode=0o700)
            # Reuse the exact existing selective CLI and dry-run checks. No DDL
            # rehearsal in production (adapter's production path is read-only).
            cli=ops.selective_workspace(url,read_env,history,files,pending,work)
            feed.rehearse(read_env,history,files,pending,before,cmd,ops.query,ops.read_json,ops.ledger)
            recheck()
            try:
                ops.run(["supabase","db","push","--db-url",url,"--include-all","--yes"],
                        cli,cwd=work,label="MASS13 protected production APPLY",timeout=600)
            except RuntimeError:
                raise RuntimeError("MASS13 APPLY uncertain: inspect ledger/catalog, no automatic retry") from None
            final_catalog_history,final_catalog=fixed_snapshot(read_env,cmd)
            expected=history|{VERSION:feed.PHASE1_NAME}
            ops.require(final_catalog_history==expected,"Unexpected production ledger after APPLY: stop and reconcile")
            after=feed.validate_catalog(cmd,final_catalog_history,final_catalog)
            feed.preserve(before,after,cmd)
            result,versions="verified",[VERSION]
        else:
            # PLAN never invokes Supabase DB CLI or passes its write-capable URI
            # to a subprocess. Every DB operation uses the enforced read-only connection.
            recheck()
            result,versions="planned",[]
        receipt=dict(schema=1,run_id=cmd["run_id"],tooling=cmd["tooling"],mode=cmd["mode"],target="production",
                     batch=BATCH,sha=SHA,authorization=PRODUCTION_AUTH,manifest=current,result=result,
                     pending=[VERSION],versions=versions,history_count=len(history)+len(versions),
                     staging_binding=binding,created_at=datetime.now(timezone.utc).isoformat())
        out=Path(os.environ["RUNNER_TEMP"])/PRODUCTION_ARTIFACT
        out.mkdir(mode=0o700)
        (out/"receipt.json").write_text(json.dumps(receipt,sort_keys=True)+"\n")
        print("MASS13 "+json.dumps(receipt,sort_keys=True))


if __name__=="__main__":
    try:
        commands={"--preflight":preflight,"--attest":attest,"--production":production}
        ops.require(len(sys.argv)==2 and sys.argv[1] in commands,"Unsupported MASS13 operation")
        commands[sys.argv[1]]()
    except RuntimeError as error:
        print("MASS13 STOP: "+str(error),file=sys.stderr)
        sys.exit(1)
    except Exception:
        print("MASS13 STOP: validation or runtime failure",file=sys.stderr)
        sys.exit(1)
