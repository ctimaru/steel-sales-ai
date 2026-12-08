"""C.3: read-only, byte-bound CSV canary using the existing producer parser.

The snapshot MUST come from the trusted C.2 maintenance query, never an upload,
LLM, or browser. This module does not fetch files, register rights, call RPCs,
write records, publish, or turn quarantine into verified production evidence.
Only a caller already authorized to read the exact private document may supply
the bytes. A new snapshot is required immediately before a real release.
"""
from datetime import datetime, timezone

from .net_pro_producers_catalog_b1 import (
    CatalogueRejected, REQUIRED_RIGHTS, _date, _uuid, _url,
    inspect_authorised_catalogue,
)
from .net_pro_producers_catalog_b3 import _source_bound_row_check


def need(ok, message):
    if not ok:
        raise CatalogueRejected(message)


def inspect_catalog_canary(snapshot, content, *, now):
    need(isinstance(now, datetime) and now.tzinfo is not None, "UTC clock required")
    now = now.astimezone(timezone.utc)
    need(isinstance(snapshot, dict) and snapshot.get("contract") ==
         "super-ai1-c2-canonical-snapshot-v1" and snapshot.get("status") ==
         "eligible", "Current canonical catalog authority required")
    g, s, p = (snapshot.get(k) for k in ("grant", "submission", "producer"))
    need(all(isinstance(x, dict) for x in (g, s, p)), "Incomplete canonical snapshot")
    company = _uuid(g.get("company_id"))
    catalog = _uuid(g.get("catalog_id"))
    url = _url(g.get("source_url"))
    need(all(g.get(k) == s.get(k) for k in
             ("catalog_id", "company_id", "document_sha256", "source_url", "edition", "document_format"))
         and s.get("source_match_sha256") == g.get("document_sha256")
         and p.get("id") == company and p.get("country_code") == "IT"
         and p.get("publication_status") == "published" and p.get("archived_at") is None
         and p.get("role_active") is True and p.get("owner_authority_current") is True,
         "Canonical scope or producer changed")
    from urllib.parse import urlsplit
    domain = p.get("website_domain")
    need(isinstance(domain, str) and urlsplit(url).hostname is not None
         and urlsplit(url).hostname.lower().removeprefix("www.") == domain.lower().removeprefix("www."),
         "Source is not the verified producer domain")
    need(g.get("document_format") == "csv" and g.get("verification_method") ==
         "verified_company_authorization" and s.get("state") == "in_analysis"
         and s.get("withdrawn_at") is None and g.get("status") == "approved"
         and g.get("revoked_at") is None and isinstance(g.get("rights"), list)
         and all(isinstance(r, str) for r in g["rights"])
         and len(g["rights"]) == 3 and set(g["rights"]) == REQUIRED_RIGHTS,
         "Current exact CSV rights required")
    need(_date(s.get("uploaded_at")) <= _date(s.get("source_checked_at")) <=
         _date(g.get("verified_at")) <= now < _date(g.get("expires_at")),
         "Source or rights chronology invalid")
    manifest = {"company_id": company, "catalog_id": catalog, "source_url": url,
                "edition": g.get("edition"), "format": "csv", "sha256": g.get("document_sha256")}
    # Canonical B1 hashes the actual bytes and checks the independent grant.
    trusted = {**g, "sha256": g.get("document_sha256")}
    parsed = inspect_authorised_catalogue(manifest, content, grant_lookup=lambda c, k:
        trusted if (c, k) == (company, catalog) else None, now=now)
    need(parsed["status"] == "csv_parsed" and parsed["db_writes"] == 0
         and parsed["published_claims"] == 0, "Unexpected canonical parser contract")
    # Canonical B3 re-reads the exact original logical CSV row.
    rows = parsed["candidates"]
    need(len(rows) <= 160, "Canary row budget exceeded")
    _source_bound_row_check(content, rows)
    return {
        "contract": "super-ai1-c3-byte-receipt-v1",
        "catalogId": catalog, "companyId": company, "documentSha256": parsed["document_sha256"],
        "sourceUrl": url, "edition": manifest["edition"],
        "checkedAt": now.isoformat(timespec="milliseconds").replace("+00:00", "Z"),
        "rows": [{"sourceLocator": r["source_locator"],
                  "standard": r["standard"].replace("EN", "EN ", 1),
                  "grade": r["grade"], "shape": r["shape"],
                  "dimensionsMm": ([max(r["dimensions_mm"][:2]), min(r["dimensions_mm"][:2]), r["dimensions_mm"][2]]
                                   if r["shape"] == "RHS" else r["dimensions_mm"])}
                 for r in rows],
        "rejectedRows": parsed["rejected_rows"], "publishedClaims": 0,
    }
