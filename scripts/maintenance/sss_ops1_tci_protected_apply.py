"""Owner-only protected TCI PLAN/APPLY, using the existing selective OPS1 CLI."""
import io
import json
import os
import re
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
RECOVERY_METHOD = "pinned-public-ddl-v1"
PUBLIC_SOURCES = {
    "supabase/staging-only/migrations/20261210153524_super_ai1_e1b2c52_private_runtime.sql":
        "1360ce1ef34c40e7adfbb3958b458fff592a8df5d3b2222c1498613d204e3044",
    "supabase/staging-only/migrations/20261211092222_super_ai1_e1b2c2_protected_boundary.sql":
        "1ec761030f7167e7b949feaf123dd8e8e6b95e1fad5c9c7dc6299b18da64a4df",
}
PUBLIC_FULL_DEFS = {
    "private.super_ai1_e1b2_producer_eligible_at(uuid,uuid,uuid,text,boolean)":
        "8bb98f2cb807d037f93d2e42484a62d9390e3d33587f9b8c656df2d82c223ed3",
    "private.distinta2_supplier_picker_impl(uuid)":
        "a234a50011bb8b3ce47982ba4f96555f4657a5cb0bce9e1fca97a6a1c578b04d",
    "private.rfqh2_supplier_candidates_impl(uuid,text,integer)":
        "5072306e568bd794f3f07c398ea62e05bb3adc298938df3f6f47968d7b691150",
}
SIGS = ",".join(review.literal(s) for s in review.CONSUMERS)
CATALOG = f"""SELECT jsonb_object_agg(v.sig, jsonb_build_object(
 'def',pg_get_functiondef(p.oid), 'oid',p.oid, 'owner',pg_get_userbyid(p.proowner),
 'acl',coalesce(p.proacl,acldefault('f',p.proowner))::text))
 FROM unnest(array[{SIGS}]) AS v(sig) JOIN pg_proc p ON p.oid=to_regprocedure(v.sig)"""


def canonical(d):
    return json.dumps(d, ensure_ascii=True, sort_keys=True, separators=(",", ":")).encode()


def phase(d):
    mode = d.get("operation")
    plan_id, approval = d.get("plan_run") or "", d.get("authorization") or ""
    if mode == "plan":
        source.require(plan_id == approval == "", "PLAN does not accept an APPLY authorization")
    else:
        source.require(type(plan_id) is str and type(approval) is str,
                       "Exact separate owner APPLY authorization required")
        plan_id, approval = plan_id.strip(), approval.strip()
        # The exact identifier and digest are still checked. Accept one pair of
        # formatting marks if the operator copied the inline Markdown literal.
        if approval.startswith("`") and approval.endswith("`"):
            approval = approval[1:-1]
        source.require(mode == "apply" and re.fullmatch(r"[1-9][0-9]{0,15}", plan_id)
                       and re.fullmatch(rf"{APPROVAL_PREFIX} {plan_id} [a-f0-9]{{64}}", approval),
                       "Exact separate owner APPLY authorization required")
    return mode, plan_id, approval


def verify_unused_plan(read_history, current_id, title, owner_id, pause):
    # The current dispatch may not yet be indexed on the list endpoint.
    # Bounded retries are only for that index; a seen prior use is final.
    for attempt in range(4):
        recent = read_history()
        runs = recent.get("workflow_runs", [])
        source.require(type(recent.get("total_count")) is int and recent["total_count"] == len(runs),
                       "Incomplete authorization history")
        source.require(not any(x.get("id") < current_id and x.get("display_title") == title
                               and x.get("actor", {}).get("id") == owner_id for x in runs),
                       "This guarded PLAN was already used; obtain a fresh PLAN")
        if any(x.get("id") == current_id for x in runs):
            return
        if attempt < 3:
            pause(2 ** attempt)
    raise ValueError("Current APPLY dispatch not yet indexed")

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
        from time import sleep
        history_path = f"repos/{REPO}/actions/workflows/{Path(WORKFLOW).name}/runs?{params}"
        verify_unused_plan(lambda: ops.api(history_path), current["id"], title, ops.OWNER_ID, sleep)
    return main, mode, pid, approval


def public_restore_definitions():
    root = Path(__file__).resolve().parents[2]
    definitions = {}
    for path, digest in PUBLIC_SOURCES.items():
        raw = (root / path).read_bytes()
        source.require(source.sha256(raw) == digest, "Reviewed recovery source changed")
        text = raw.decode()
        for match in review.BODY.finditer(text):
            for sig, body in review.CONSUMERS.items():
                if match[1].lower() == sig.split("(")[0] and review.body_hash(match[3]) == body:
                    source.require(sig not in definitions and text[match.end():].lstrip().startswith(";"),
                                   "Ambiguous reviewed recovery definition")
                    definitions[sig] = re.sub(r"(?i)^create(?: or replace)? function",
                                              "CREATE OR REPLACE FUNCTION", match[0]) + ";"
    source.require(set(definitions) == set(PUBLIC_FULL_DEFS), "Incomplete reviewed recovery source")
    return definitions


def public_recovery_recipe(manifest):
    return canonical(dict(method=RECOVERY_METHOD, public_sources=PUBLIC_SOURCES,
                          expected_original_full_definitions=PUBLIC_FULL_DEFS,
                          consumer_identity_sha256=manifest["consumer_identity_sha256"],
                          compensation_sha256=manifest["recovery_sql_sha256"],
                          apply_allowed=False, requires_separate_recovery_authorization=True))


def compile_migration(package, original_plan, snapshot):
    source.require(set(snapshot) == set(review.CONSUMERS), "Missing before-image")
    source.require({s:source.sha256(v["def"].encode()) for s,v in snapshot.items()} == PUBLIC_FULL_DEFS,
                   "Live full definitions do not match the reviewed public recovery source")
    parts = review.render(package, original_plan, public_restore_definitions())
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


def validate_receipt(saved, planned, pid, approval, recovery, now):
    source.require(saved.get("mode") == "guarded_plan" and saved.get("run_id") == int(pid)
                   and saved.get("apply_performed") is False and saved.get("manifest") == planned
                   and saved.get("recovery_sha256") == source.sha256(recovery),
                   "PLAN, catalog or recovery recipe changed")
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
    receipt, recovery = dest/"receipt.json", dest/"recovery.recipe.json"
    source.require({p.name for p in dest.iterdir()} == {receipt.name,recovery.name}
                   and all(p.is_file() and not p.is_symlink() for p in (receipt,recovery))
                   and receipt.stat().st_size <= 8192 and 0 < recovery.stat().st_size < 8192,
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
                        recovery_sql_sha256=source.sha256(recover), recovery_method=RECOVERY_METHOD,
                        consumer_identity_sha256=source.sha256(canonical({
                            sig: {k: v[k] for k in ("oid","owner","acl")} for sig,v in snapshot.items()
                        })),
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
            recovery = public_recovery_recipe(manifest)
            receipt = dict(mode="guarded_plan", run_id=int(os.environ["GITHUB_RUN_ID"]),
                           created_at=now.isoformat(), manifest=manifest,
                           recovery_sha256=source.sha256(recovery), apply_performed=False)
            (out/"receipt.json").write_bytes(canonical(receipt))
            (out/"recovery.recipe.json").write_bytes(recovery)
            print("TCI_GUARDED_PLAN receipt_sha256=" + source.sha256(canonical(receipt)))
            return
        saved, recovery = download_plan(root, pid)
        validate_receipt(saved, manifest, pid, approval, recovery, now)
        source.require(recovery == public_recovery_recipe(manifest), "Reviewed recovery recipe differs")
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
        public_failures = {
            "PLAN does not accept an APPLY authorization": "PLAN_INPUTS",
            "Exact separate owner APPLY authorization required": "APPLY_INPUT_FORMAT",
            "Wrong protected workflow execution": "WORKFLOW_IDENTITY",
            "Untrusted guarded PLAN run": "PLAN_RUN_IDENTITY",
            "Wrong APPLY run title": "DISPATCH_TITLE",
            "Incomplete authorization history": "AUTH_HISTORY_INCOMPLETE",
            "Current APPLY dispatch not yet indexed": "DISPATCH_NOT_INDEXED",
            "This guarded PLAN was already used; obtain a fresh PLAN": "PLAN_ALREADY_USED",
            "Protected owner dispatch required": "OWNER_DISPATCH_REQUIRED",
            "Protected main drift": "MAIN_DRIFT",
            "GitHub API read failed": "GITHUB_READ",
            "Guarded PLAN expired": "PLAN_EXPIRED",
        }
        code = public_failures.get(str(exc), "GUARD_REJECTED")
        sys.exit("Protected TCI stopped [" + code + "]; no automatic retry.")
