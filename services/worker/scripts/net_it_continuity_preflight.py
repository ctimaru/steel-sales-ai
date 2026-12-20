"""Read-only CRAWLER-RECOVERY1 preflight; never claim, restore or publish.

Run from services/worker with its existing environment. Identity manifests
and known-domain snapshots are private local files; never commit them.
The existing AUTO2 and MASS12 readers do all network access. No DB client,
service credential, cron, or replacement crawler is used here.
"""
from __future__ import annotations

import argparse
import asyncio
import csv
import hashlib
import json
import tempfile
from collections import Counter
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlsplit
from uuid import UUID

MAX_PILOT = 12
REGISTRIES = frozenset({"companies", "candidates", "research", "suppressed", "seed1", "provenance"})
MANIFEST_KEYS = frozenset({"id", "domain", "url", "website_url", "company_name", "vat", "source_run_id", "quality_flags", "role_keys"})
FIELDS = ("domain", "gers_id", "area_bucket", "overture_taxonomy", "source_license", "release")


def same_https_host(url, domain):
    p = urlsplit(url)
    return (p.scheme == "https" and p.hostname in (domain, "www." + domain)
            and p.username is None and p.password is None and p.port is None)


def validate_manifest(items):
    if not isinstance(items, list) or not 1 <= len(items) <= MAX_PILOT:
        raise ValueError("pilot must contain 1..12 candidates")
    ids, domains = set(), set()
    for row in items:
        if not isinstance(row, dict) or set(row) != MANIFEST_KEYS:
            raise ValueError("unexpected candidate projection")
        cid = str(UUID(row["id"]))
        UUID(row["source_run_id"])
        domain = row["domain"]
        if (not isinstance(domain, str) or domain != domain.lower().strip()
                or not domain or domain in domains or cid in ids
                or not same_https_host(row["url"], domain)
                or not same_https_host(row["website_url"], domain)):
            raise ValueError("duplicate or non-official HTTPS identity")
        if (not isinstance(row["quality_flags"], list)
                or "historical_sole_trader_vat_context" in row["quality_flags"]
                or not isinstance(row["role_keys"], list) or not row["role_keys"]):
            raise ValueError("held identity or missing industrial scope")
        ids.add(cid)
        domains.add(domain)
    return items


async def identity_replay(items, review_batch, *, operator_evidence=False):
    items = validate_manifest(items)
    operator_counts = Counter()
    if operator_evidence:
        findings = await review_batch(items, deep_recovery=True,
            operator_observer=lambda status: operator_counts.update([status]))
    else:
        findings = await review_batch(items, deep_recovery=True)
    ids = {str(UUID(x["id"])): x for x in items}
    if len(findings) != len(items) or {str(UUID(f["p_candidate_id"])) for f in findings} != set(ids):
        raise ValueError("incomplete or unexpected review result")
    counts = Counter()
    for f in findings:
        row = ids[str(UUID(f["p_candidate_id"]))]
        if "_review_error" in f:
            counts["review_error"] += 1
            continue
        verdict = f.get("p_verdict")
        if verdict not in {"identity_supported", "needs_human", "blocked"}:
            raise ValueError("unexpected reviewer verdict")
        counts[verdict] += 1
        if (verdict == "identity_supported" and f.get("p_reasons") == []
                and f.get("p_matched_name") is True and f.get("p_confidence", 0) >= .94
                and f.get("p_observed_domain") == row["domain"]
                and f.get("p_rights_state") == "unknown"
                and same_https_host(f.get("p_page_url") or "", row["domain"])
                and len(f.get("p_hash") or "") == 64
                and all(c in "0123456789abcdef" for c in f["p_hash"])):
            counts["evidence_for_review"] += 1
            if f.get("_identity_correction"):
                counts["proposed_name_correction"] += 1
    report = {"attempted": len(items), "outcomes": dict(counts), "recorded": 0,
              "restored": 0, "published": 0, "publication_authorized": False}
    if operator_evidence:
        report["operator_evidence_only"] = True
        report["operator_evidence"] = dict(operator_counts)
        report["operator_observations"] = sum(operator_counts.values())
    return report


def known_domains(snapshot, now):
    if set(snapshot) != {"as_of", "registries"} or set(snapshot["registries"]) != REGISTRIES:
        raise ValueError("all six registries required")
    observed = datetime.fromisoformat(snapshot["as_of"].replace("Z", "+00:00"))
    if observed.tzinfo is None or not timedelta(0) <= now - observed <= timedelta(hours=24):
        raise ValueError("stale or future registry snapshot")
    known = set()
    for rows in snapshot["registries"].values():
        if not isinstance(rows, list) or any(not isinstance(d, str) for d in rows):
            raise ValueError("invalid registry snapshot")
        # Match MASS12 domain_of: only the literal www. prefix is an alias.
        # Keep every registry/state in the exclusion set, including suppression.
        known.update(d.strip().lower().removeprefix("www.") for d in rows if d.strip())
    return known


def delta_rows(rows, known, policy, release):
    if not policy.RELEASE.fullmatch(release):
        raise ValueError("invalid Overture release")
    result, conflicts = {}, set()
    for row in rows:
        domain, category, area = row["domain"], row["category"], row["area"]
        if (not policy.DOMAIN.fullmatch(domain) or domain in known
                or domain in policy.BLOCKED or policy.EXCLUDED.search(domain)
                or category not in policy.TAXONOMIES or area not in policy.REGIONS):
            continue
        try:
            gers = str(UUID(row["gers"]))
        except (ValueError, TypeError, AttributeError):
            continue
        if domain in result and result[domain][1] != gers:
            conflicts.add(domain)
        item = (domain, gers, area, category, policy.LICENSE, release)
        result[domain] = min(item, result.get(domain, item))
    return [result[d] for d in sorted(result) if d not in conflicts], len(conflicts)


def scan_release(base, policy, db, release, known):
    if not policy.RELEASE.fullmatch(release) or set(base.CATEGORIES) != set(policy.TAXONOMIES) or base.LICENSE != policy.LICENSE:
        raise ValueError("invalid release or scanner policy drift")
    source = "s3://overturemaps-us-west-2/release/" + release + "/theme=places/type=place/*.parquet"
    # Bind the actual parquet columns before any output; calendar alone is not proof.
    db.execute("""SELECT id, taxonomy.primary, websites, confidence, sources,
                          bbox.xmin, bbox.ymin, addresses[1].country
                   FROM read_parquet(?, hive_partitioning=1) LIMIT 0""", [source])
    previous_source = base.SOURCE
    rows, areas = [], []
    try:
        # Isolated CLI process only; preserve original MASS12 implementation.
        base.SOURCE = source
        for label, box in base.AREAS.items():
            found, stats = base.collect(db, label, box)
            rows.extend(found)
            areas.append(stats)
    finally:
        base.SOURCE = previous_source
    delta, conflicts = delta_rows(rows, known, policy, release)
    return delta, {"release": release, "source_license": policy.LICENSE,
                   "distinct_new_domains": len(delta), "conflicting_domains_held": conflicts,
                   "by_category": dict(Counter(r[3] for r in delta)), "areas": areas,
                   "requires_live_server_dedup": True, "supabase_writes": 0, "published": 0}


def write_delta(rows, report, out):
    # Never overwrite an earlier audit. All output is local, unadmitted pointers.
    if out.exists():
        raise ValueError("output directory already exists")
    with tempfile.TemporaryDirectory(prefix=".sss-delta-", dir=out.parent) as tmp:
        staging = Path(tmp) / "audit"
        staging.mkdir()
        files = []
        for i in range(0, len(rows), 20000):
            p = staging / f"net_it_delta_{report['release']}_part{i//20000+1}_gers.csv"
            with p.open("x", encoding="utf-8", newline="") as handle:
                writer = csv.writer(handle)
                writer.writerow(FIELDS)
                writer.writerows(rows[i:i+20000])
            data = p.read_bytes()
            if len(data) > 3900000:
                raise ValueError("audit shard exceeds canonical size limit")
            files.append({"file": p.name, "sha256": hashlib.sha256(data).hexdigest()})
        report = dict(report, files=files)
        (staging / "report.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
        # Reserve the final name exclusively; the manifest is written last.
        out.mkdir(exist_ok=False)
        for f in files:
            (staging / f["file"]).rename(out / f["file"])
        (staging / "report.json").rename(out / "report.json")
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="mode", required=True)
    identity = sub.add_parser("identity")
    identity.add_argument("--manifest", type=Path, required=True)
    identity.add_argument("--operator-evidence", action="store_true",
                          help="Aggregate explicit website operator diagnostics; no writes")
    delta = sub.add_parser("overture")
    delta.add_argument("--release", required=True)
    delta.add_argument("--known", type=Path, required=True)
    delta.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    if args.mode == "identity":
        from app.net_it_auto2_reviewer import review_batch
        result = asyncio.run(identity_replay(json.loads(args.manifest.read_text()), review_batch,
                                             operator_evidence=args.operator_evidence))
    else:
        from app import net_it_autofeed as policy
        from scripts import overture_mass12_national as base
        import duckdb
        if args.out.exists():
            raise ValueError("output directory already exists")
        known = known_domains(json.loads(args.known.read_text()), datetime.now(timezone.utc))
        with duckdb.connect(config={"threads": 2, "memory_limit": "1500MB"}) as db:
            for stmt in ("INSTALL httpfs", "LOAD httpfs", "SET s3_region='us-west-2'", "SET http_timeout=120000"):
                db.execute(stmt)
            rows, report = scan_release(base, policy, db, args.release, known)
        result = write_delta(rows, report, args.out)
    print(json.dumps(result, separators=(",", ":")))


if __name__ == "__main__":
    main()
