"""NETWORK-GEO3.B: first-party geographic backfill for published Italian companies.

Only stages private company-address observations. Publication is a separate
maintenance-only ISTAT/identity/uniqueness-gated database operation. The
existing company_discovery fetcher enforces robots, DNS/SSRF, redirects and
response size, including for guessed contact paths. No public information is
changed by this worker.
"""
from __future__ import annotations

import argparse
import asyncio
import json
import os
import re
from urllib.parse import urljoin
from uuid import UUID

import httpx

from .company_discovery import (
    CompanyDiscoveryError,
    _fetch_page,
    _walk_structured_nodes,
    canonical_domain,
    canonicalize_seed_url,
)
from .net_it_piemonte2_contact_research import Locality, first_party_text_localities
from .net_it_seed1_pipeline import _official_home_variants
from .netcompact4b_geo_batch import contact_links

MAX_SITES = 20
MAX_PAGES = 4
FALLBACK_CONTACT_PATHS = ("/contatti/", "/contact/", "/dove-siamo/", "/sedi/")
POSTAL = re.compile(r"[0-9]{5}")
PROVINCE = re.compile(r"[A-Z]{2}")
BUSINESS_TYPES = ("organization", "business", "corporation", "factory", "store", "place")


def structured_localities(pages: list[object], domain: str) -> list[Locality]:
    """Collect ONLY literal, public business PostalAddress fields on the official host.

    Serialized excerpts retain original first-party field values, not an
    inferred city, region, phone number or invented complete address.
    """
    found: dict[tuple[str, str, str], Locality] = {}
    for page in pages[:MAX_PAGES]:
        url = str(getattr(page, "url", ""))
        try:
            if not url.startswith("https://") or canonical_domain(url) != domain:
                continue
        except (CompanyDiscoveryError, ValueError, TypeError):
            continue
        for root in getattr(page, "structured_data", ()):
            for node in _walk_structured_nodes(root):
                kind = str(node.get("@type", "")).casefold()
                if not any(item in kind for item in BUSINESS_TYPES):
                    continue
                parent_url = node.get("url")
                if parent_url:
                    try:
                        if canonical_domain(str(parent_url)) != domain:
                            continue
                    except (CompanyDiscoveryError, ValueError, TypeError):
                        continue
                address = node.get("address")
                if not isinstance(address, dict):
                    continue
                address_type = str(address.get("@type") or "").casefold()
                if address_type and "postaladdress" not in address_type:
                    continue
                country = address.get("addressCountry")
                if isinstance(country, dict):
                    country = country.get("name") or country.get("@id")
                if country and str(country).strip().casefold() not in ("it", "italia", "italy"):
                    continue
                street = str(address.get("streetAddress") or "").strip()
                postal = str(address.get("postalCode") or "").strip()
                city = str(address.get("addressLocality") or "").strip()
                province = str(address.get("addressRegion") or "").strip().upper()
                if not (3 <= len(street) <= 140 and POSTAL.fullmatch(postal)
                        and 2 <= len(city) <= 120 and PROVINCE.fullmatch(province)
                        and "@" not in street):
                    continue
                exact_fields = {
                    "streetAddress": street,
                    "postalCode": postal,
                    "addressLocality": city,
                    "addressRegion": province,
                }
                excerpt = json.dumps(exact_fields, ensure_ascii=False, separators=(",", ":"))
                if not 18 <= len(excerpt) <= 500:
                    continue
                key = (city.casefold(), province, postal)
                found.setdefault(key, Locality(source_url=url, excerpt=excerpt,
                    postal_code=postal, city=city, province_code=province))
    return list(found.values())


async def inspect_company(client: httpx.AsyncClient, item: dict[str, object]) -> dict[str, object]:
    """Inspect max four official pages. Never pick an arbitrary multi-site city."""
    domain = str(item["domain"]).strip().lower()
    site = canonicalize_seed_url(str(item["site"]))
    if not site.startswith("https://") or canonical_domain(site) != domain:
        raise ValueError("Non-first-party claimed site")

    home = None
    for candidate in _official_home_variants(site, domain):
        try:
            home = await _fetch_page(client, candidate, candidate)
        except (CompanyDiscoveryError, httpx.HTTPError, ValueError):
            continue
        if home is not None and canonical_domain(home.url) == domain \
                and home.url.startswith("https://"):
            break
        home = None
    if home is None:
        return {"status": "blocked", "pages": 0}
    pages = [home]
    discovered = contact_links(home, domain)
    # Favor links actually published by the site; only probe bounded common
    # paths when not enough were linked. Every request remains robots-protected.
    for path in FALLBACK_CONTACT_PATHS:
        if len(discovered) >= MAX_PAGES-1:
            break
        url = canonicalize_seed_url(urljoin(home.url, path))
        if url != home.url and url not in discovered:
            discovered.append(url)
    for url in discovered[:MAX_PAGES-1]:
        try:
            page = await _fetch_page(client, url, home.url)
            if page is not None and canonical_domain(page.url) == domain \
                    and page.url.startswith("https://"):
                pages.append(page)
        except (CompanyDiscoveryError, httpx.HTTPError, ValueError):
            continue

    proofs = first_party_text_localities(pages, domain) + structured_localities(pages, domain)
    distinct = {(p.city.casefold(), p.province_code) for p in proofs}
    if len(distinct) > 1:
        return {"status": "multiple_localities", "pages": len(pages)}
    if not proofs:
        return {"status": "no_evidence", "pages": len(pages)}
    # All available address observations agree on city+province.
    # Prefer a contact-page proof; text is favored over structured data.
    proof = next((p for p in proofs if "contatt" in p.source_url.lower()), proofs[0])
    return {"status": "sourced", "pages": len(pages),
        "source_url": proof.source_url, "excerpt": proof.excerpt,
        "postal_code": proof.postal_code, "city": proof.city,
        "province_code": proof.province_code}


async def run(*, limit: int = MAX_SITES, persist: bool = False) -> dict[str, object]:
    if not 1 <= limit <= MAX_SITES:
        raise ValueError("Bounded source crawl must be between 1 and 20")
    if not persist:
        return {"contract": "net-geo3b-backfill-v1", "status": "dry_run",
            "claimed": 0, "observations_recorded": 0, "published": 0}

    base = os.environ["SUPABASE_URL"].rstrip("/")
    secret = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    if not base.startswith("https://") or not secret:
        raise ValueError("Missing server-side project configuration")
    headers = {"apikey": secret, "Authorization": "Bearer " + secret,
        "Content-Type": "application/json"}
    report: dict[str, object] = {
        "contract": "net-geo3b-backfill-v1", "status": "ok",
        "claimed": 0, "processed": 0, "observations_recorded": 0,
        "sourced": 0, "multiple_localities": 0, "no_evidence": 0,
        "blocked": 0, "errors": 0, "published": 0,
    }
    async with httpx.AsyncClient(timeout=httpx.Timeout(35.0)) as db, \
            httpx.AsyncClient(timeout=httpx.Timeout(12.0),
                follow_redirects=False) as web:
        claim = await db.post(base + "/rest/v1/rpc/net_geo3b_contact_claim",
            headers=headers, json={"p_max": limit})
        claim.raise_for_status()
        cohort = claim.json()
        rows = cohort.get("items")
        if (cohort.get("contract") != "net-geo3b-contact-claim-v1"
                or cohort.get("published") != 0
                or not isinstance(rows, list) or len(rows) > limit):
            raise RuntimeError("Unexpected or unbounded geographic claim")
        report["claimed"] = len(rows)
        report["claim_status"] = cohort.get("status")
        for index, row in enumerate(rows):
            if index:
                await asyncio.sleep(0.35)
            try:
                UUID(str(row["company_id"]))
                UUID(str(row["claim_token"]))
                proof = await inspect_company(web, row)
                result = await db.post(base + "/rest/v1/rpc/net_geo3b_contact_record",
                    headers=headers, json={
                        "p_company_id": row["company_id"],
                        "p_claim_token": row["claim_token"],
                        "p_status": proof["status"],
                        "p_pages": proof["pages"],
                        "p_source_url": proof.get("source_url"),
                        "p_excerpt": proof.get("excerpt"),
                        "p_postal_code": proof.get("postal_code"),
                        "p_city": proof.get("city"),
                        "p_province_code": proof.get("province_code"),
                    })
                result.raise_for_status()
                saved = result.json()
                if (saved.get("contract") != "net-geo3b-contact-record-v1"
                        or saved.get("published") != 0):
                    raise RuntimeError("Unexpected persistence/publication response")
                report["processed"] = int(report["processed"]) + 1
                status = str(proof["status"])
                report[status] = int(report[status]) + 1
                report["observations_recorded"] = (int(report["observations_recorded"])
                    + int(saved.get("observations_recorded", 0)))
            except (ValueError, KeyError, TypeError, httpx.HTTPError, RuntimeError):
                report["errors"] = int(report["errors"]) + 1
                # A failed claim expires after two hours and is retryable only
                # after its 72-hour cooldown; never fake a result or publish.
    return report


def main() -> int:
    parser = argparse.ArgumentParser(description="GEO3.B bounded official-site locality recovery")
    parser.add_argument("--limit", type=int, default=MAX_SITES)
    parser.add_argument("--persist", action="store_true", help="Claim and stage source evidence")
    args = parser.parse_args()
    try:
        result = asyncio.run(run(limit=args.limit, persist=args.persist))
    except (ValueError, RuntimeError, httpx.HTTPError, KeyError) as exc:
        print(json.dumps({"contract": "net-geo3b-backfill-v1",
            "status": "unavailable", "error_type": type(exc).__name__}))
        return 1
    print(json.dumps(result, ensure_ascii=False, sort_keys=True))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
