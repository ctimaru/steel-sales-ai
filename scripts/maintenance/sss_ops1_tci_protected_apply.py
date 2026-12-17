"""Owner-only protected TCI PLAN/APPLY, using the existing selective OPS1 CLI."""
import io
import json
import os
import re
import subprocess
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from zipfile import ZipFile

import sss_ops1_runner as ops
import sss_ops1_tci_production_apply_review as review
import sss_ops1_tci_production_plan as source

WORKFLOW = ".github/workflows/sss-ops1-tci-protected-apply.yml"
REPO = "ctimaru/steel-sales-ai"
APPROVAL_PREFIX = "AUTHORIZE TCI APPLY"
PLAN_ARTIFACT = "ops1-tci-guarded-plan"
SIGS = ",".join(review.literal(s) for s in review.CONSUMERS)
CATALOG = f"""SELECT jsonb_object_agg(v.sig, jsonb_build_object(
 'def',pg_get_functiondef(p.oid), 'oid',p.oid, 'owner',pg_get_userbyid(p.proowner),
 'acl',coalesce(p.proacl,acldefault('f',p.proowner))::text))
 FROM unnest(array[{SIGS}]) AS v(sig) JOIN pg_proc p ON p.oid=to_regprocedure(v.sig)"""


def canonical(d):
    return json.dumps(d, ensure_ascii=True, sort_keys=True, separators=(",", ":")).encode()


def phase(d):
    mode = d.get("operation")
    plan_id, approval = d.get("plan_run", ""), d.get("authorization", "")
    if mode == "plan":
        source.require(plan_id == approval == "", "PLAN does not accept an APPLY authorization")
    else:
        source.require(mode == "apply" and re.fullmatch(r"[1-9][0-9]{0,15}", plan_id or "")
                       and re.fullmatch(rf"{APPROVAL_PREFIX} {plan_id} [a-f0-9]{{64}}", approval or ""),
                       "Exact separate owner APPLY authorization required")
    return mode, plan_id, approval


def preflight():
    e = os.environ
    main = source.preflight()
    event = json.loads(Path(e["GITHUB_EVENT_PATH"]).read_text())
    mode, pid, approval = phase(event["inputs"])
    current = ops.api(f"repos/{REPO}/actions/runs/{int(e['GITHUB_RUN_ID'])}")
    source.require(
        current.get("path", "").split("@", 1)[0] == WORKFLOW
        and current.get("event") == "workflow_dispatch"
        and current.get("head_branch") == "main" and current.get("head_sha") == main
        and current.get("actor", {}).get("id") == ops.OWNER_ID
        and current.get("run_attempt") == 1, "Wrong protected workflow execution")
    if mode == "apply":
        r = ops.api(f"repos/{REPO}/actions/runs/{pid}")
        source.require(
            r.get("path", "").split("@", 1)[0] == WORKFLOW
            and r.get("event") == "workflow_dispatch" and r.get("head_branch") == "main"
            and r.get("head_sha") == main and r.get("actor", {}).get("id") == ops.OWNER_ID
            and r.get("run_attempt") == 1 and r.get("status") == "completed"
            and r.get("conclusion") == "success", "Untrusted guarded PLAN run")
        # Treat any earlier owner APPLY dispatch naming this PLAN as consumed,
        # even if it failed. A retry requires a fresh PLAN, not the same phrase.
        from urllib.parse import urlencode
        title = f"TCI apply {pid}"
        source.require(current.get("display_title") == title, "Wrong APPLY run title")
        params = urlencode(dict(event="workflow_dispatch", branch="main",
                                created=">=" + r["created_at"], per_page=100))
        recent = ops.api(f"repos/{REPO}/actions/workflows/{Path(WORKFLOW).name}/runs?{params}")
        runs = recent.get("workflow_runs", [])
        source.require(type(recent.get("total_count")) is int and recent["total_count"] == len(runs)
                       and any(x.get("id") == current["id"] for x in runs), "Incomplete authorization history")
        source.require(not any(x.get("id") < current["id"] and x.get("display_title") == title
                               and x.get("actor", {}).get("id") == ops.OWNER_ID for x in runs),
                       "This guarded PLAN was already used; obtain a fresh PLAN")
    return main, mode, pid, approval


def compile_migration(package, original_plan, snapshot):
    source.require(set(snapshot) == set(review.CONSUMERS), "Missing before-image")
    parts = review.render(package, original_plan, {s: v["def"] for s, v in snapshot.items()})
    with ZipFile(io.BytesIO(package)) as z:
        raw = z.read(source.NAME).decode()
    identity = {s: {k: v[k] for k in ("oid", "owner", "acl")} for s, v in snapshot.items()}
    definition_hashes = {s: review.body_hash(v["def"]) for s, v in snapshot.items()}
    reduced = {s: dict(v, definition_hash=definition_hashes[s]) for s, v in identity.items()}
    digest_catalog =("(SELECT jsonb_object_agg(k,(v-'def') || "
                     "jsonb_build_object('definition_hash',md5(v->>'def'))) "
                     "FROM jsonb_each((" + CATALOG + ")) AS j(k,v))")
    manifest_check = review.fenced(digest_catalog + " = "
                       + review.literal(canonical(reduced).decode()) + "::jsonb", "TCI before-image drift")
    identity_check = review.fenced(
        "(SELECT jsonb_object_agg(k, v-'def') FROM jsonb_each((" + CATALOG + ")) AS j(k,v)) = "
        + review.literal(canonical(identity).decode()) + "::jsonb", "TCI consumer owner/ACL/OID drift")
    # Supabase CLI applies this one file plus its ledger row atomically.
    guarded = ("SET LOCAL search_path=public,pg_catalog;\nSET LOCAL lock_timeout='1500ms';\n"
               "SET LOCAL statement_timeout='90s';\n"
               "DO $lock$ BEGIN IF NOT pg_try_advisory_xact_lock(hashtextextended('sss-tci-1830-production',0)) "
               "THEN RAISE EXCEPTION 'TCI migration lock busy'; END IF; END $lock$;\n"
               + parts["precheck"] + manifest_check + raw + "\n" + parts["postcheck"] + identity_check)
    return guarded.encode(), (parts["compensation"] + identity_check).encode(), parts["postcheck"] + identity_check


def encrypt(data, cert, root):
    cert_file = root / "recovery.pem"
    cert_file.write_text(cert)
    # Certificate only. Never load a private key in the workflow.
    source.require(cert.count("-----BEGIN CERTIFICATE-----") == 1 and "PRIVATE KEY" not in cert
                   and len(cert) <= 8192, "One offline recovery certificate required")
    args = ["openssl", "cms", "-encrypt", "-aes-256-gcm", "-binary", "-outform", "DER", str(cert_file)]
    result = subprocess.run(args, input=data, capture_output=True, timeout=15, check=False)
    source.require(result.returncode == 0 and result.stdout, "Recovery encryption failed")
    return result.stdout


def validate_receipt(saved, planned, pid, approval, encrypted, now):
    source.require(saved.get("mode") == "guarded_plan" and saved.get("run_id") == int(pid)
                   and saved.get("apply_performed") is False and saved.get("manifest") == planned
                   and saved.get("recovery_sha256") == source.sha256(encrypted),
                   "PLAN, catalog or encrypted recovery changed")
    then = datetime.fromisoformat(saved["created_at"])
    source.require(0 <= (now - then).total_seconds() <= 1800, "Guarded PLAN expired")
    source.require(approval == f"{APPROVAL_PREFIX} {pid} {source.sha256(canonical(saved))}",
                   "Authorization is not for this exact PLAN receipt")


def download_plan(root, pid):
    dest = root / "download"
    dest.mkdir(mode=0o700)
    env = {k:os.environ[k] for k in (*ops.BASE_ENV, "GH_TOKEN") if k in os.environ}
    ops.run(["gh","run","download",pid,"--repo",REPO,"--name",PLAN_ARTIFACT,"--dir",str(dest)],
            env, label="Download exact guarded PLAN")
    receipt, recovery = dest/"receipt.json", dest/"recovery.cms"
    source.require({p.name for p in dest.iterdir()} == {receipt.name,recovery.name}
                   and all(p.is_file() and not p.is_symlink() for p in (receipt,recovery))
                   and receipt.stat().st_size <= 8192 and 0 < recovery.stat().st_size < 200000,
                   "Unexpected guarded PLAN artifact")
    return json.loads(receipt.read_bytes()), recovery.read_bytes()


def execute():
    binding = preflight()
    main, mode, pid, approval = binding
    source.require(mode != "apply" or os.environ.get("OPS1_ENABLED") == "1",
                   "Production write maintenance is disabled")
    workspace = Path(os.environ["RUNNER_TEMP"])
    package = (workspace/"tci-source-package.zip").read_bytes()
    baseline_receipt = (workspace/"tci-prior-read-only-plan.zip").read_bytes()
    cert = os.environ.get("OPS1_TCI_RECOVERY_CERT") or ""
    source.require(cert != "", "Offline recovery certificate is required")
    with tempfile.TemporaryDirectory(prefix="ops1-tci-") as directory:
        root = Path(directory)
        ca = ops.configured_ca(root, os.environ.get("OPS1_DB_CA_PEM"))
        url, env = ops.connection("production", os.environ.get("OPS1_DB_URL"), ca)
        source.require(source.catalog_ok(ops.read_json(env, source.CATALOG)),
                       "Production baseline drift or migration already installed")
        history = ops.ledger(env)
        snapshot = ops.read_json(env, CATALOG + ";")
        guarded, recover, postcheck = compile_migration(package, baseline_receipt, snapshot)
        manifest = dict(tooling=main, target="production", batch=source.BATCH, source_artifact=source.ARTIFACT,
                        source_sql_sha256=source.SQL_SHA256, guarded_sql_sha256=source.sha256(guarded),
                        recovery_sql_sha256=source.sha256(recover), certificate_sha256=source.sha256(cert.encode()),
                        before_sha256=source.sha256(canonical(snapshot)), history_sha256=source.sha256(canonical(history)),
                        version=source.VERSION)
        files = {source.NAME:guarded}
        work = root/"cli"; work.mkdir(mode=0o700)
        cli = ops.selective_workspace(url, env, history, files, [source.NAME], work)
        source.require(preflight() == binding and ops.ledger(env) == history
                       and ops.read_json(env, CATALOG + ";") == snapshot, "State changed during CLI PLAN")
        now = datetime.now(timezone.utc)
        out = workspace/"ops1-tci-guarded"; out.mkdir(mode=0o700)
        if mode == "plan":
            recovery = encrypt(recover, cert, root)
            receipt = dict(mode="guarded_plan", run_id=int(os.environ["GITHUB_RUN_ID"]),
                           created_at=now.isoformat(), manifest=manifest,
                           recovery_sha256=source.sha256(recovery), apply_performed=False)
            (out/"receipt.json").write_bytes(canonical(receipt))
            (out/"recovery.cms").write_bytes(recovery)
            print("TCI_GUARDED_PLAN receipt_sha256=" + source.sha256(canonical(receipt)))
            return
        saved, recovery = download_plan(root, pid)
        validate_receipt(saved, manifest, pid, approval, recovery, now)
        source.require(preflight() == binding and ops.ledger(env) == history
                       and ops.read_json(env, CATALOG + ";") == snapshot, "State changed before APPLY")
        # From this line onward a lost response is ambiguous. Never automatically retry.
        try:
            ops.run(["supabase","db","push","--db-url",url,"--include-all","--yes"],
                    cli,cwd=work,label="TCI guarded selective APPLY",timeout=600)
            source.require(ops.ledger(env) == {**history,source.VERSION:source.NAME[15:-4]},
                           "Migration ledger mismatch")
            ops.query(env, "BEGIN READ ONLY;\nSET LOCAL search_path=public,pg_catalog;\n" + postcheck + "\nROLLBACK;",
                      label="TCI independent production readback")
        except Exception:
            raise RuntimeError("APPLY unverified after dispatch; reconcile production ledger before any new action") from None
        (out/"receipt.json").write_bytes(canonical(dict(
            mode="apply_verified", run_id=int(os.environ["GITHUB_RUN_ID"]), plan_run=int(pid),
            plan_receipt_sha256=source.sha256(canonical(saved)), recovery_sha256=saved["recovery_sha256"],
            manifest=manifest, notice="DDL only; no contact review, activation or sends")))
        print("TCI_GUARDED_APPLY_VERIFIED")


if __name__ == "__main__":
    try:
        if sys.argv[1:] == ["--preflight"]:
            preflight()
        elif sys.argv[1:] == ["--execute"]:
            execute()
        else:
            raise ValueError("Protected workflow only")
    except Exception as exc:
        # Keep credentials/definitions out of the workflow log, including exception tracebacks.
        if isinstance(exc, RuntimeError) and str(exc).startswith("APPLY unverified after dispatch;"):
            sys.exit("APPLY unverified after dispatch: reconcile ledger and catalog; do not retry.")
        sys.exit("Protected TCI stopped: verify owner, exact PLAN, recovery certificate, environment and catalog.")
