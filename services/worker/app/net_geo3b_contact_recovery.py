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
    _redact_personal_channels,
    _walk_structured_nodes,
    canonical_domain,
    canonicalize_seed_url,
)
from .net_it_piemonte2_contact_research import Locality, first_party_text_localities
from .net_it_seed1_pipeline import _official_home_variants
from .netcompact4b_geo_batch import contact_links

MAX_SITES = 20
MAX_CLAIM_WAVE = 5
MAX_CONCURRENT_SITES = 3
SITE_TIMEOUT_SECONDS = 120.0
RECORD_TIMEOUT_SECONDS = 40.0
RUN_BUDGET_SECONDS = 720.0
START_SPACING_SECONDS = 0.35
MAX_PAGES = 4
FALLBACK_CONTACT_PATHS = ("/contatti/", "/contact/", "/dove-siamo/", "/sedi/")
POSTAL = re.compile(r"[0-9]{5}")
PROVINCE = re.compile(r"[A-Z]{2}")
BUSINESS_TYPES = ("organization", "business", "corporation", "factory", "store", "place")
# Explicit alternate postal syntax only: a literal CAP, municipality, and
# independently delimited two-letter province. Never infer from CAP/domain.
TEXT_POSTAL = re.compile(
    r"(?<!\d)(?P<postal>[0-9]{5})[\s,]+"
    r"(?P<city>[A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ'’ .-]{1,119}?)"
    r"\s*(?:\((?P<paren>[A-Za-z]{2})\)|"
    r"\s*[,–—-]\s*(?P<separator>[A-Za-z]{2})(?=$|[\s,.;|/)]))",
    re.IGNORECASE,
)
ADDRESS_CONTEXT = re.compile(
    r"(?:\b(?:via|viale|strada|corso|piazza|sede)\s+|"
    r"\bstabilimento\b|\bunit[aà]\s+locale\b|\bloc[.]|\bcontatti\b)",
    re.IGNORECASE,
)
# Both the record RPC and separate maintenance publisher must accept the
# evidence. Their existing SQL remains authoritative; this is preflight only.
PUBLISHABLE_CONTEXT = re.compile(
    r"(via |viale |strada |corso |piazza |sede |stabilimento|unit[aà] locale|loc[.]|address|contatti)",
    re.IGNORECASE,
)
EMAIL = re.compile(r"[a-z0-9._%+-]+@[a-z0-9.-]+[.][a-z]{2,}", re.IGNORECASE)
ISTAT_TIMEOUT_SECONDS = 12.0

# Diagnostic subset only: exact new municipality/province pairs compared against
# the 2026-02-21 reference, from the official SITUAS report 61 of 2026-12-26
# (SHA-256 7c690fc2e56117195a4bcc84a12016e9f1b8c647f100b303135b33842ba117e4).
# Not aliases, not an admission list, never changes the matcher or evidence.
# Remove this counter after the governed reference cutover is verified.
REVIEWED_REFERENCE_DELTA = frozenset({
    ("montà d'alba", "CN"),
    ("camino monferrato", "AL"),
    ("vallecrosia al mare", "IM"),
    ("buggerru", "SU"),
    ("calasetta", "SU"),
    ("carbonia", "SU"),
    ("carloforte", "SU"),
    ("domusnovas", "SU"),
    ("fluminimaggiore", "SU"),
    ("giba", "SU"),
    ("gonnesa", "SU"),
    ("iglesias", "SU"),
    ("masainas", "SU"),
    ("musei", "SU"),
    ("narcao", "SU"),
    ("nuxis", "SU"),
    ("perdaxius", "SU"),
    ("piscinas", "SU"),
    ("portoscuso", "SU"),
    ("san giovanni suergiu", "SU"),
    ("santadi", "SU"),
    ("sant'anna arresi", "SU"),
    ("sant'antioco", "SU"),
    ("tratalias", "SU"),
    ("villamassargia", "SU"),
    ("villaperuccio", "SU"),
    ("teulada", "SU"),
})


class LocalityRejected(RuntimeError):
    """Fixed aggregate reason; unresolved evidence is not negative evidence."""

    def __init__(self, category: str, *, reference_delta: bool = False):
        super().__init__(category)
        self.category = category
        self.reference_delta = reference_delta


def explicit_text_localities(pages: list[object], domain: str) -> list[Locality]:
    """Recover literal alternate separators and longer address context."""
    found: dict[tuple[str, str, str, str], Locality] = {}
    for page in pages[:MAX_PAGES]:
        url = str(getattr(page, "url", ""))
        try:
            if not url.startswith("https://") or canonical_domain(url) != domain:
                continue
        except (CompanyDiscoveryError, ValueError, TypeError):
            continue
        text = " ".join(str(getattr(page, "text", ""))[:24000].split())
        for match in list(TEXT_POSTAL.finditer(text))[:12]:
            postal = match["postal"]
            city = match["city"].strip(" ,.-")
            province = (match["paren"] or match["separator"]).upper()
            prefix = text[max(0, match.start()-95):match.start()]
            if len(city) < 2 or not ADDRESS_CONTEXT.search(prefix):
                continue
            # Keep the actual CAP/city/province string. Redact surrounding
            # channels separately so the phone redactor cannot erase the CAP.
            excerpt = " ".join((
                _redact_personal_channels(prefix) + " " + match.group(0) + " "
                + _redact_personal_channels(text[match.end():match.end()+30])
            ).split())
            proof = Locality(url, excerpt, postal, city, province)
            found.setdefault((city.casefold(), province, postal, url), proof)
    return list(found.values())


def record_compatible(proof: Locality, domain: str) -> bool:
    """Fail closed before submission; preserve literal evidence and conflicts."""
    try:
        if (not proof.source_url.startswith("https://")
                or len(proof.source_url) > 2000 or re.search(r"\s", proof.source_url)
                or canonical_domain(proof.source_url) != domain):
            return False
    except (ValueError, TypeError, CompanyDiscoveryError):
        return False
    excerpt = proof.excerpt
    if not (POSTAL.fullmatch(proof.postal_code)
            and PROVINCE.fullmatch(proof.province_code)
            and 2 <= len(proof.city.strip()) <= 120
            and 18 <= len(excerpt) <= 500
            and proof.postal_code in excerpt
            and proof.city.strip().lower() in excerpt.lower()
            and PUBLISHABLE_CONTEXT.search(excerpt)
            and not EMAIL.search(excerpt)):
        return False
    # Match the SQL's alphabetic boundary, not a substring of a word.
    return bool(re.search(r"(?<![^\W\d_])" + re.escape(proof.province_code)
                          + r"(?![^\W\d_])", excerpt, re.IGNORECASE))


async def exact_istat_preflight(db, base: str, headers: dict[str, str],
                                proof: dict[str, object]) -> None:
    """Use the existing read-only matcher; no fuzzy or inferred municipality."""
    city, province = str(proof["city"]), str(proof["province_code"])
    response = await asyncio.wait_for(db.post(
        base + "/rest/v1/rpc/crawl_it4_match_municipality", headers=headers,
        json={"p_city": city, "p_province_code": province},
    ), timeout=ISTAT_TIMEOUT_SECONDS)
    response.raise_for_status()
    rows = response.json()
    if not isinstance(rows, list) or any(not isinstance(row, dict) for row in rows):
        raise LocalityRejected("istat_contract")
    if len(rows) == 0:
        raise LocalityRejected("istat_no_exact_match", reference_delta=(
            city.strip().lower(), province) in REVIEWED_REFERENCE_DELTA)
    if len(rows) != 1:
        raise LocalityRejected("istat_ambiguous")
    row = rows[0]
    canonical = row.get("municipality_name")
    if (not isinstance(canonical, str) or not canonical.strip()
            or canonical.strip().lower() != city.strip().lower()
            or canonical.strip().lower() not in str(proof["excerpt"]).lower()
            or row.get("province_code") != province
            or not row.get("istat_code") or not row.get("region_name")):
        raise LocalityRejected("istat_literal_mismatch")


def record_error_category(exc: httpx.HTTPStatusError, phase: str) -> str:
    """Classify known SQL rejections without logging arbitrary response text."""
    if phase == "record" and exc.response.status_code == 400:
        try:
            error = exc.response.json()
            if isinstance(error, dict) and error.get("code") == "22023":
                known = {
                    "Exact ISTAT city+province or region policy missing": "record_istat_rejected",
                    "Incomplete or untrusted first-party business locality": "record_evidence_rejected",
                }
                if error.get("message") in known:
                    return known[error["message"]]
        except (ValueError, TypeError):
            pass
    return f"{phase}_http_{exc.response.status_code}"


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

    proofs = (first_party_text_localities(pages, domain)
              + explicit_text_localities(pages, domain)
              + structured_localities(pages, domain))
    distinct = {(p.city.casefold(), p.province_code) for p in proofs}
    if len(distinct) > 1:
        return {"status": "multiple_localities", "pages": len(pages)}
    if not proofs:
        return {"status": "no_evidence", "pages": len(pages)}
    # Never discard conflicting localities merely because one is invalid.
    # Once all observations agree, select a complete literal excerpt instead
    # of preferring a truncated contact-page excerpt over a valid one.
    compatible = [p for p in proofs if record_compatible(p, domain)]
    if not compatible:
        raise LocalityRejected("evidence_incomplete")
    proof = next((p for p in compatible if "contatt" in p.source_url.lower()), compatible[0])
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
        "claim_waves": 0, "site_timeouts": 0, "record_timeouts": 0, "istat_timeouts": 0,
        "budget_exhausted": False, "error_categories": {},
        "istat_reference_delta_misses": 0,
    }
    async with httpx.AsyncClient(timeout=httpx.Timeout(35.0)) as db, \
            httpx.AsyncClient(timeout=httpx.Timeout(12.0),
                follow_redirects=False) as web:
        # Keep the existing daily and per-run claim limits. Only lease the
        # next small wave when the previous wave is finished. A stopped
        # runner therefore interrupts at most five sites in the current wave.
        # Earlier failed claims remain subject to the existing lease recovery.
        site_slots = asyncio.Semaphore(MAX_CONCURRENT_SITES)
        start_lock = asyncio.Lock()
        domain_locks: dict[str, asyncio.Lock] = {}

        def failure(category: str) -> None:
            # Aggregate only; never log source excerpts, domains, claim tokens,
            # response bodies, or server credentials.
            categories = report["error_categories"]
            categories[category] = categories.get(category, 0) + 1
            report["errors"] = int(report["errors"]) + 1

        async def process(row: dict[str, object]) -> None:
            phase = "inspect"
            try:
                UUID(str(row["company_id"]))
                UUID(str(row["claim_token"]))
                domain = str(row["domain"]).strip().lower().rstrip(".").removeprefix("www.")
                if not domain:
                    raise ValueError("Missing claimed domain")
                # Distinct companies may share a domain; never inspect that
                # domain concurrently within this worker. Site fetches still
                # use the existing protected, sequential per-site crawler.
                domain_lock = domain_locks.setdefault(domain, asyncio.Lock())
                async with domain_lock, site_slots:
                    async with start_lock:
                        await asyncio.sleep(START_SPACING_SECONDS)
                    proof = await asyncio.wait_for(
                        inspect_company(web, row), timeout=SITE_TIMEOUT_SECONDS)
                    status = str(proof["status"])
                    if status not in ("sourced", "multiple_localities", "no_evidence", "blocked"):
                        raise RuntimeError("Unexpected site outcome")
                    if status == "sourced":
                        phase = "istat"
                        await exact_istat_preflight(db, base, headers, proof)
                    phase = "record"
                    result = await asyncio.wait_for(db.post(base + "/rest/v1/rpc/net_geo3b_contact_record",
                        headers=headers, json={
                            "p_company_id": row["company_id"],
                            "p_claim_token": row["claim_token"],
                            "p_status": status,
                            "p_pages": proof["pages"],
                            "p_source_url": proof.get("source_url"),
                            "p_excerpt": proof.get("excerpt"),
                            "p_postal_code": proof.get("postal_code"),
                            "p_city": proof.get("city"),
                            "p_province_code": proof.get("province_code"),
                        }), timeout=RECORD_TIMEOUT_SECONDS)
                    result.raise_for_status()
                    saved = result.json()
                    if (not isinstance(saved, dict)
                            or saved.get("contract") != "net-geo3b-contact-record-v1"
                            or saved.get("published") != 0
                            or saved.get("status") != status):
                        raise RuntimeError("Unexpected persistence/publication response")
                    recorded = saved.get("observations_recorded")
                    if type(recorded) is not int or not 0 <= recorded <= int(status == "sourced"):
                        raise RuntimeError("Unexpected observation count")
                    report["processed"] = int(report["processed"]) + 1
                    report[status] = int(report[status]) + 1
                    report["observations_recorded"] = (
                        int(report["observations_recorded"]) + recorded)
            except TimeoutError:
                # A timed-out inspection is not negative evidence. Do not
                # fabricate an outcome; leave its lease for bounded recovery.
                counter = {"inspect": "site_timeouts", "record": "record_timeouts",
                           "istat": "istat_timeouts"}[phase]
                report[counter] = int(report[counter]) + 1
                failure(phase + "_deadline")
            except LocalityRejected as exc:
                if exc.category == "istat_no_exact_match" and exc.reference_delta:
                    report["istat_reference_delta_misses"] = int(report["istat_reference_delta_misses"]) + 1
                failure(exc.category)
            except httpx.HTTPStatusError as exc:
                failure(record_error_category(exc, phase))
            except httpx.HTTPError:
                failure(phase + "_transport")
            except (ValueError, KeyError, TypeError, AttributeError,
                    RuntimeError, CompanyDiscoveryError):
                failure(phase + "_contract")
                # Leave interrupted claims to the existing lease recovery.

        try:
            async with asyncio.timeout(RUN_BUDGET_SECONDS):
                while int(report["claimed"]) < limit:
                    wave_limit = min(MAX_CLAIM_WAVE, limit - int(report["claimed"]))
                    claim = await db.post(base + "/rest/v1/rpc/net_geo3b_contact_claim",
                        headers=headers, json={"p_max": wave_limit})
                    claim.raise_for_status()
                    cohort = claim.json()
                    if not isinstance(cohort, dict):
                        raise RuntimeError("Unexpected geographic claim type")
                    rows = cohort.get("items")
                    if (cohort.get("contract") != "net-geo3b-contact-claim-v1"
                            or cohort.get("published") != 0
                            or not isinstance(rows, list) or len(rows) > wave_limit
                            or (rows and cohort.get("status") != "claimed")
                            or any(not isinstance(row, dict) for row in rows)):
                        raise RuntimeError("Unexpected or unbounded geographic claim")
                    report["claim_status"] = cohort.get("status")
                    if not rows:
                        break
                    report["claim_waves"] = int(report["claim_waves"]) + 1
                    report["claimed"] = int(report["claimed"]) + len(rows)
                    await asyncio.gather(*(process(row) for row in rows))
                    if len(rows) < wave_limit:
                        break
        except TimeoutError:
            # The global budget cancels the current wave, not future leases.
            # Do not mark the cancelled sites as negative observations.
            report["budget_exhausted"] = True
    if report["errors"] or report["budget_exhausted"]:
        report["status"] = "partial"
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
    return 1 if result.get("status") == "partial" else 0


if __name__ == "__main__":
    raise SystemExit(main())
