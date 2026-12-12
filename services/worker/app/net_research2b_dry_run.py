"""Offline-only proposals from an authorised snapshot of published IT profiles.

Run in services/worker:
  python -m app.net_research2b_dry_run --as-of 2026-12-08T12:00:00Z < snapshot.json

Input is a JSON array, at most 20 rows, each shaped as:
  {"company_id": "<uuid>", "country_code": "IT", "publication_status": "published",
   "archived_at": null, "website_domain": "official.example",
   "description": null, "profile": <net-research1-profile-v1 result>}
Provide only published data. The research facade requires authentication and
explicitly marks previews; this module never accesses it or verifies input
authenticity. It refuses to modify source data and never connects to services.
Proposals require a separate release decision; they are not write payloads.
"""
from __future__ import annotations

import argparse
import ipaddress
import json
import re
import sys
import unicodedata
from datetime import datetime, timedelta, timezone
from urllib.parse import urlsplit
from uuid import UUID

from .net_research1_extract import CONTACT_NOISE, PROMO, _plain

CONTRACT = "net-research2b-dry-run-v1"
MAX_ROWS = 20
MAX_BYTES = 256_000
MAX_AGE = timedelta(days=365)
GROUPS = ("activities", "products", "sectors")
DNS_LABEL = re.compile(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?")
UNSAFE = re.compile(
    r"\b(?:contatt\w*|tel(?:efon\w*)?|whatsapp|email|fatturat\w*|ricavi|"
    r"dipendent\w*|fondat\w*|certificat\w*|anni|anno)\b",
    re.I,
)


def _instant(value: object) -> datetime | None:
    if not isinstance(value, str) or not re.fullmatch(
        r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})", value
    ):
        return None
    try:
        return datetime.fromisoformat(value).astimezone(timezone.utc)
    except (ValueError, OverflowError):
        return None


def _company_id(value: object) -> str | None:
    if not isinstance(value, str):
        return None
    try:
        parsed = str(UUID(value))
    except ValueError:
        return None
    return parsed if parsed == value.lower() else None


def _domain(value: object) -> str | None:
    if not isinstance(value, str) or not 1 <= len(value) <= 253 or not value.isascii():
        return None
    host = value.casefold().removeprefix("www.")
    labels = host.split(".")
    if len(labels) < 2 or not all(DNS_LABEL.fullmatch(label) for label in labels):
        return None
    if not labels[-1][0].isalpha() or host.endswith((".localhost", ".local", ".internal")):
        return None
    try:
        ipaddress.ip_address(host)
    except ValueError:
        return host
    return None


def _first_party_sources(value: object, domain: str) -> set[str]:
    if not isinstance(value, list) or not 1 <= len(value) <= 12:
        return set()
    valid = set()
    for url in value:
        if not isinstance(url, str) or not 1 <= len(url) <= 2048 or any(
            c.isspace() or c == "\\" or unicodedata.category(c).startswith("C") for c in url
        ):
            return set()
        try:
            src = urlsplit(url)
            if (src.scheme != "https" or src.username is not None or src.password is not None
                    or src.port not in (443, None) or _domain(src.hostname) != domain):
                return set()
        except ValueError:
            return set()
        # Query strings, fragments and URL text are not returned in proposals.
        valid.add(src.path.rstrip("/") or "/")
    return valid


def _labels(value: object, *, limit: int, seen: set[str]) -> list[str]:
    if not isinstance(value, list) or not 1 <= len(value) <= limit:
        return []
    found = []
    for item in value:
        if not isinstance(item, str) or not 4 <= len(item) <= 80:
            continue
        label = " ".join(unicodedata.normalize("NFC", item).split()).strip(" -")
        if not 4 <= len(label) <= 80 or not label[0].isalpha() or not label[-1].isalpha():
            continue
        if not all(c.isalpha() or c in " -'’" for c in label):
            continue
        if CONTACT_NOISE.search(label) or PROMO.search(label) or UNSAFE.search(label):
            continue
        key = _plain(label)
        if key and key not in seen:
            seen.add(key)
            found.append(label)
        if len(found) == 3:
            break
    return found


def _blank(row: dict, key: str) -> bool:
    # Unknown/malformed snapshot values do not qualify as absent descriptions.
    return key in row and (row[key] is None or isinstance(row[key], str) and not row[key].strip())


def evaluate(raw: object, *, as_of: datetime) -> dict:
    row = raw if isinstance(raw, dict) else {}
    company_id = _company_id(row.get("company_id"))

    def skipped(reason: str) -> dict:
        return {"company_id": company_id, "status": "skipped", "reason": reason}

    if company_id is None:
        return skipped("invalid_company_id")
    if (row.get("publication_status") != "published" or row.get("country_code") != "IT"
            or "archived_at" not in row or row["archived_at"] is not None):
        return skipped("not_active_published_it")
    profile = row.get("profile")
    if (not isinstance(profile, dict) or profile.get("contract") != "net-research1-profile-v1"
            or profile.get("preview") is not False):
        return skipped("not_published_research")
    if not _blank(profile, "summary"):
        return skipped("existing_or_unknown_summary")
    # Prefer the blank-description cohort and never handle authored text.
    if not _blank(row, "description"):
        return skipped("existing_or_unknown_description")
    researched_at = _instant(profile.get("researched_at"))
    if researched_at is None or not timedelta(0) <= as_of - researched_at <= MAX_AGE:
        return skipped("stale_or_invalid_research_timestamp")
    domain = _domain(row.get("website_domain"))
    sources = _first_party_sources(profile.get("source_urls"), domain) if domain is not None else set()
    if not sources:
        return skipped("missing_or_non_first_party_sources")
    seen: set[str] = set()
    evidence = {key: _labels(profile.get(key), limit=20 if key == "products" else 12, seen=seen)
                for key in GROUPS}
    if not all(evidence.values()):
        return skipped("weak_structured_evidence")
    # The wrapper deliberately expresses no cross-category or unsupported
    # relationships, numbers, geography, certification or marketing claims.
    summary = " ".join(
        prefix + ", ".join(evidence[key]) + "."
        for key, prefix in zip(GROUPS, ("Attività indicate: ", "Prodotti indicati: ", "Settori indicati: "))
    )
    if not 80 <= len(summary) <= 900 or CONTACT_NOISE.search(summary) or PROMO.search(summary):
        return skipped("summary_quality_check")
    return {"company_id": company_id, "status": "proposed", "summary": summary,
            "evidence": evidence, "first_party_page_count": len(sources),
            "researched_at": researched_at.isoformat()}


def dry_run(rows: object, *, as_of: datetime) -> dict:
    if not isinstance(rows, list) or not 1 <= len(rows) <= MAX_ROWS:
        raise ValueError(f"expected a batch of 1–{MAX_ROWS} rows")
    if as_of.tzinfo is None or as_of.utcoffset() is None:
        raise ValueError("as_of must be timezone-aware")
    ids = [_company_id(row.get("company_id")) for row in rows if isinstance(row, dict)]
    present_ids = [cid for cid in ids if cid is not None]
    if len(present_ids) != len(set(present_ids)):
        raise ValueError("duplicate company ID in batch")
    results = [evaluate(row, as_of=as_of) for row in rows]
    proposed = sum(item["status"] == "proposed" for item in results)
    return {"contract": CONTRACT, "as_of": as_of.astimezone(timezone.utc).isoformat(),
            "counts": {"proposed": proposed, "skipped": len(results) - proposed}, "results": results}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--as-of", required=True, help="fixed ISO 8601 timestamp with timezone")
    args = parser.parse_args()
    as_of = _instant(args.as_of)
    if as_of is None:
        parser.error("--as-of must be an ISO 8601 timestamp with timezone")
    try:
        raw = sys.stdin.buffer.read(MAX_BYTES + 1)
        if len(raw) > MAX_BYTES:
            raise ValueError("snapshot exceeds byte limit")
        result = dry_run(json.loads(raw), as_of=as_of)
    except (ValueError, RecursionError):
        parser.error("invalid snapshot: use a bounded JSON array with no duplicate company IDs")
    print(json.dumps(result, ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    main()
