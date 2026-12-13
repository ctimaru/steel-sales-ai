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


def _authorized_manifest(snapshot, *, now, media):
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
    need(g.get("document_format") == media and g.get("verification_method") ==
         "verified_company_authorization" and s.get("state") == "in_analysis"
         and s.get("withdrawn_at") is None and g.get("status") == "approved"
         and g.get("revoked_at") is None and isinstance(g.get("rights"), list)
         and all(isinstance(r, str) for r in g["rights"])
         and len(g["rights"]) == 3 and set(g["rights"]) == REQUIRED_RIGHTS,
         "Current exact document rights required")
    need(_date(s.get("uploaded_at")) <= _date(s.get("source_checked_at")) <=
         _date(g.get("verified_at")) <= now < _date(g.get("expires_at")),
         "Source or rights chronology invalid")
    manifest = {"company_id": company, "catalog_id": catalog, "source_url": url,
                "edition": g.get("edition"), "format": media, "sha256": g.get("document_sha256")}
    return manifest, {**g, "sha256": g.get("document_sha256")}


def inspect_catalog_canary(snapshot, content, *, now):
    manifest, trusted = _authorized_manifest(snapshot, now=now, media="csv")
    company, catalog, url = (manifest[k] for k in ("company_id", "catalog_id", "source_url"))
    # Canonical B1 hashes the actual bytes and checks the independent grant.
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

def inspect_pdf_catalog_canary(snapshot, content, *, now):
    """Rehash and re-extract the original PDF; compare canonical quarantined rows.

    This does NOT create a reviewer or a publishable exact claim. The caller
    supplies bytes via the existing licensed storage/issuer pipeline, after
    authenticating exact rights and authority. No fetch or queue lease here.
    """
    from .net_pro_producers_catalog_b3b_pdf import _read_pdf_lines, _candidate_rows
    manifest, trusted = _authorized_manifest(snapshot, now=now, media="pdf")
    company, catalog = manifest["company_id"], manifest["catalog_id"]
    parsed = inspect_authorised_catalogue(manifest, content, grant_lookup=lambda c, k:
        trusted if (c, k) == (company, catalog) else None, now=now)
    need(parsed["status"] == "licensed_pdf_registered_not_extracted", "PDF registration mismatch")
    pages = _read_pdf_lines(content)
    candidates, ignored = _candidate_rows(pages, manifest, parsed["document_sha256"])
    def row_key(row):
        dims = row.get("dimensions_mm")
        import math
        import re
        page, line = row.get("source_page"), row.get("source_line")
        need(type(page) is int and 1 <= page <= 15 and type(line) is int and 1 <= line <= 500
             and row.get("source_locator") == f"pdf_page:{page}:line:{line}"
             and isinstance(row.get("source_line_sha256"), str)
             and re.fullmatch(r"[0-9a-f]{64}", row["source_line_sha256"])
             and all(isinstance(row.get(k), str) for k in ("standard", "grade", "shape"))
             and isinstance(dims, list) and len(dims) in (2, 3)
             and all(type(v) in (int, float) and math.isfinite(v) and v > 0 for v in dims),
             "Malformed candidate locator or dimensions")
        return (row.get("source_locator"), row.get("source_page"), row.get("source_line"),
                row.get("source_line_sha256"), row.get("standard"), row.get("grade"),
                row.get("shape"), tuple(dims))
    actual = [row_key(x) for x in candidates]
    rows = snapshot.get("rows")
    need(isinstance(rows, list) and len(rows) <= 150, "Invalid canonical PDF snapshot")
    expected = []
    for row in rows:
        need(isinstance(row, dict) and row.get("catalog_id") == catalog
             and row.get("company_id") == company
             and row.get("document_sha256") == parsed["document_sha256"]
             and row.get("evidence_status") == "pending_verification"
             and row.get("extraction_method") == "pypdf_layout_exact_line_v1"
             and row.get("verification") is None, "Canonical PDF quarantine mismatch")
        expected.append(row_key(row))
    need(len({x[0] for x in actual}) == len(actual)
         and len({x[0] for x in expected}) == len(expected)
         and sorted(actual) == sorted(expected), "Canonical PDF rows differ from original bytes")
    return {"contract":"super-ai1-c3-pdf-byte-receipt-v1","catalogId":catalog,
            "companyId":company,"documentSha256":parsed["document_sha256"],
            "status":"pending_independent_review" if actual else "no_exact_lines",
            "pages":len(pages),"ignoredLines":ignored,"matchedRows":len(actual),
            "rows":[{"sourceLocator":a[0],"page":a[1],"line":a[2],"lineSha256":a[3],
                     "standard":a[4],"grade":a[5],"shape":a[6],"dimensionsMm":list(a[7])} for a in actual],
            "publishedClaims":0,"sourceVerified":0,"trainingAuthorized":False}
