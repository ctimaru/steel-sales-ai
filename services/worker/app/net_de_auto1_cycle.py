"""Maintenance-only DE evidence cycle. Default dry run, no publication.

The authorized runner supplies its existing libpq credentials. No secrets
are printed, stored in the repository, passed as command arguments, or used
on a PR runner. No public RPC or elevated service_role access.
"""
from __future__ import annotations

import argparse
import base64
from collections import Counter
import json
import os
import re
import subprocess
from uuid import UUID

from . import net_de_auto1_reviewer as reviewer

CONTRACT = "net-de-cycle-v1"
PROJECTS = {"ecrafjdummcdfycznitx", "lwrrrphakpbjhbzljqhn"}
MAX_BATCH = 50
ALLOWED_ENV = {"PATH", "HOME", "LANG", "LC_ALL", "PGHOST", "PGPORT", "PGDATABASE",
               "PGUSER", "PGSSLMODE", "PGSSLROOTCERT", "PGPASSFILE", "PGPASSWORD"}


def maintenance_env(project_ref: str, environ=None) -> dict:
    src = os.environ if environ is None else environ
    if project_ref not in PROJECTS or src.get("NET_DE_AUTO1_MAINTENANCE_ENABLED") != "true":
        raise ValueError("DE maintenance execution not authorized")
    host, user = src.get("PGHOST", ""), src.get("PGUSER", "")
    direct = host == f"db.{project_ref}.supabase.co" and user == "postgres"
    pooler = (bool(re.fullmatch(r"[a-z0-9-]+[.]pooler[.]supabase[.]com", host))
              and user == f"postgres.{project_ref}")
    if not (direct or pooler) or src.get("PGPORT") != "5432" or src.get("PGDATABASE") != "postgres":
        raise ValueError("DE maintenance database target mismatch")
    if src.get("PGSSLMODE") != "verify-full":
        raise ValueError("DE maintenance requires verified TLS")
    if not (src.get("PGPASSWORD") or src.get("PGPASSFILE")):
        raise ValueError("DE maintenance credentials not configured")
    env = {k: v for k, v in src.items() if k in ALLOWED_ENV}
    env["PGCONNECT_TIMEOUT"] = "10"
    return env


def psql_json(sql: str, env: dict) -> dict:
    # SQL is generated from constants + validated integer/base64 only.
    # Do not log stdout/stderr or SQL on failure: it may contain private evidence.
    try:
        proc = subprocess.run(
            ["psql", "-X", "-qAt", "-w", "-v", "ON_ERROR_STOP=1"],
            input=sql, text=True, capture_output=True, check=True, timeout=75, env=env)
        result = json.loads(proc.stdout)
    except (OSError, ValueError, subprocess.SubprocessError):
        raise RuntimeError("DE maintenance SQL failed; inspect authorized runner") from None
    if not isinstance(result, dict) or result.get("contract") != CONTRACT or result.get("published") != 0:
        raise RuntimeError("Unexpected DE cycle contract")
    return result


def claim_sql(limit: int) -> str:
    if type(limit) is not int or not 1 <= limit <= MAX_BATCH:
        raise ValueError("Invalid DE cycle limit")
    return f"SELECT private.net_de_cycle_claim({limit});\n"


def record_sql(domain: str, token: str, finding: dict) -> str:
    if not reviewer.valid_domain(domain) or str(UUID(token)) != token:
        raise ValueError("Invalid DE lease identity")
    # Keep persistence compatible with the immutable SQL contract even if an
    # upstream caller supplies explicit default-port evidence URLs.
    finding=reviewer.canonical_evidence(finding,domain)
    # Base64 text contains no SQL syntax; exact UTF-8 data restored by Postgres.
    encoded = base64.b64encode(json.dumps(
        {"domain": domain, "token": token, "finding": finding},
        ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode()).decode("ascii")
    if len(encoded) > 16000:
        raise ValueError("DE evidence exceeds size limit")
    return (
        "WITH input AS (SELECT convert_from(decode('" + encoded + "','base64'),'UTF8')::jsonb AS p) "
        "SELECT private.net_de_cycle_record(p->>'domain',(p->>'token')::uuid,p->'finding') FROM input;\n"
    )


def run(limit: int = 6, *, execute: bool = False, project_ref: str = "") -> dict:
    sql = claim_sql(limit)
    report = {"contract": CONTRACT, "mode": "dry_run", "claimed": 0, "recorded": 0,
              "published": 0, "states": {}}
    if not execute:
        return report
    env = maintenance_env(project_ref)
    claim = psql_json(sql, env)
    items = claim.get("items")
    if not isinstance(items, list) or len(items) > limit or claim.get("claimed") != len(items):
        raise RuntimeError("Invalid DE claim shape")
    domains = []
    tokens = {}
    for item in items:
        if not isinstance(item, dict) or set(item) != {"domain", "lease_token"}:
            raise RuntimeError("Invalid DE claim item")
        domain, token = item["domain"], item["lease_token"]
        if (not reviewer.valid_domain(domain) or domain in tokens or not isinstance(token, str)
                or str(UUID(token)) != token):
            raise RuntimeError("Invalid DE claim identity")
        domains.append(domain)
        tokens[domain] = token
    report.update(mode="maintenance", claimed=len(domains), claim_status=claim.get("status"))
    if not domains:
        return report
    result = reviewer.run(domains, fetch=True)
    findings = result.get("findings")
    if (result.get("published") != 0 or result.get("staged") != 0 or not isinstance(findings, list)
            or len(findings) != len(domains) or {row.get("domain") for row in findings} != set(domains)):
        raise RuntimeError("Invalid DE reviewer result")
    counts = Counter()
    for row in findings:
        domain = row["domain"]
        finding = {k: v for k, v in row.items() if k != "domain"}
        saved = psql_json(record_sql(domain, tokens[domain], finding), env)
        if saved.get("status") != "recorded" or saved.get("publication_eligible") is not False:
            raise RuntimeError("Invalid DE record response")
        counts[saved["state"]] += 1
        report["recorded"] += 1
    report["states"] = dict(counts)
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--limit", type=int, default=6)
    parser.add_argument("--execute", action="store_true")
    parser.add_argument("--project-ref", default="")
    args = parser.parse_args()
    try:
        print(json.dumps(run(args.limit, execute=args.execute, project_ref=args.project_ref), sort_keys=True))
    except (ValueError, RuntimeError, TypeError):
        print(json.dumps({"contract": CONTRACT, "status": "cycle_failed", "published": 0}))
        raise SystemExit(1) from None


if __name__ == "__main__":
    main()
