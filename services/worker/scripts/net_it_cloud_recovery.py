"""Main-only cloud recovery: bounded manifest GET, then credential-free replay."""
from __future__ import annotations

import argparse
import asyncio
import contextlib
import json
import logging
import os
import re
from pathlib import Path
from urllib.parse import urlsplit

CONTRACT = "net-it-auto2-cloud-recovery-v1"
RPC = "/rest/v1/rpc/net_it_auto2_cloud_recovery_manifest"
STOP = {"empty", "policy_disabled", "ordinary_queue_busy", "capacity_unavailable", "history_unavailable"}
CREDENTIALS = ("SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEY",
               "OPS1_DB_URL", "SSS_OPS1_PRODUCTION_DB_URL")
OUTCOMES = {"identity_supported", "needs_human", "blocked", "review_error",
            "evidence_for_review", "proposed_name_correction"}
DIAGNOSTICS = {"conflicting_or_invalid_statement", "no_explicit_operator",
               "corroborated_operator_for_review", "single_operator_statement",
               "not_eligible_for_diagnostic"}


class RecoveryError(RuntimeError):
    """Only constant, non-sensitive failure messages."""


def endpoint(origin):
    try:
        p = urlsplit(origin.rstrip("/"))
        if (p.scheme != "https" or not re.fullmatch(r"[a-z0-9]{20}\.supabase\.co", p.hostname or "")
                or p.username or p.password or p.port or p.path or p.query or p.fragment):
            raise RecoveryError("Invalid Supabase worker origin")
        return "https://" + p.hostname + RPC
    except ValueError:
        raise RecoveryError("Invalid Supabase worker origin") from None


def validate_payload(payload, validate_manifest):
    if (not isinstance(payload, dict) or set(payload) != {"contract", "status", "items"}
            or payload["contract"] != CONTRACT):
        raise RecoveryError("Unknown reader contract")
    status, items = payload["status"], payload["items"]
    if status in STOP:
        if items != []:
            raise RecoveryError("Held reader returned unexpected items")
        return payload
    if status != "ready":
        raise RecoveryError("Unexpected reader state")
    validate_manifest(items)
    for index, row in enumerate(items, 1):
        if (row["id"] != f"00000000-0000-4000-8000-{index:012d}"
                or row["source_run_id"] != "00000000-0000-4000-8000-000000000100"
                or row["vat"] is not None):
            raise RecoveryError("Unexpected private identifier or fiscal field")
    return payload


def read_manifest(client, origin, headers, validate_manifest):
    # GET to a fixed STABLE RPC; no arbitrary SQL, claim, correction or writer.
    response = client.get(endpoint(origin), headers=headers)
    if response.status_code != 200:
        raise RecoveryError("Protected recovery reader unavailable or not authorized")
    return validate_payload(response.json(), validate_manifest)


def save_private(path, payload):
    fd = os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as file:
        json.dump(payload, file, separators=(",", ":"))


def consume_private(path, validate_manifest):
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    finally:
        path.unlink(missing_ok=True)
    return validate_payload(payload, validate_manifest)


def public_report(report, expected):
    def counts(values, allowed):
        return (isinstance(values, dict) and set(values) <= allowed
                and all(type(v) is int and 0 <= v <= expected for v in values.values()))
    required = {"attempted", "outcomes", "recorded", "restored", "published",
                "publication_authorized", "operator_evidence_only",
                "operator_evidence", "operator_observations"}
    if (set(report) != required or report["attempted"] != expected
            or any(report[k] != 0 for k in ("recorded", "restored", "published"))
            or report["publication_authorized"] is not False
            or report["operator_evidence_only"] is not True
            or not counts(report["outcomes"], OUTCOMES)
            or not counts(report["operator_evidence"], DIAGNOSTICS)
            or sum(report["outcomes"].get(k, 0) for k in
                   ("identity_supported", "needs_human", "blocked", "review_error")) != expected
            or report["operator_observations"] != sum(report["operator_evidence"].values())
            or not 0 <= report["operator_observations"] <= expected):
        raise RecoveryError("Unexpected aggregate result")
    return {"contract": CONTRACT, "status": "diagnostic_completed", **report}


async def run_recovery(payload, replay, reviewer):
    if payload["status"] in STOP:
        return {"contract": CONTRACT, "status": payload["status"], "attempted": 0,
                "recorded": 0, "restored": 0, "published": 0,
                "publication_authorized": False}
    report = await replay(payload["items"], reviewer, operator_evidence=True)
    return public_report(report, len(payload["items"]))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=("read", "review"))
    parser.add_argument("--private-file", required=True, type=Path)
    args = parser.parse_args()
    logging.disable(logging.CRITICAL)
    try:
        from scripts.net_it_continuity_preflight import validate_manifest, identity_replay
        if args.mode == "read":
            import httpx
            from app.supabase_credentials import get_supabase_admin_key, supabase_admin_headers
            with httpx.Client(timeout=30, trust_env=False, follow_redirects=False) as client:
                payload = read_manifest(client, os.environ.get("SUPABASE_URL", ""),
                    supabase_admin_headers(get_supabase_admin_key()), validate_manifest)
            save_private(args.private_file, payload)
            print(json.dumps({"contract": CONTRACT, "status": payload["status"],
                              "selected": len(payload["items"])}))
        else:
            if any(os.environ.get(key) for key in CREDENTIALS):
                raise RecoveryError("Database credentials must not enter the website review step")
            from app.net_it_auto2_reviewer import review_batch
            payload = consume_private(args.private_file, validate_manifest)
            # Even an unexpected crawler diagnostic must not expose site bodies,
            # private records, identifiers or raw exception messages in public CI.
            with open(os.devnull, "w") as null, contextlib.redirect_stdout(null), contextlib.redirect_stderr(null):
                report = asyncio.run(run_recovery(payload, identity_replay, review_batch))
            print(json.dumps(report, separators=(",", ":")))
            if report["status"] not in {"diagnostic_completed", "empty"}:
                return 1
        return 0
    except RecoveryError as exc:
        print(str(exc))
    except Exception:
        print("Cloud recovery stopped without a verified result")
    args.private_file.unlink(missing_ok=True)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
