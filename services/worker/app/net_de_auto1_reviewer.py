"""NET-DE-AUTO1.C: bounded first-party German company evidence.

Evidence-only. No database or publication privileges, no contact harvesting.
Transport reuses main's public-IP-pinned TLS, bounded HTML and robots checks.
A German website or Impressum link alone is not proof of legal identity.
"""
from __future__ import annotations

import argparse
from collections import Counter
import concurrent.futures
import json
from pathlib import Path
import re
import time
import unicodedata
from urllib.parse import urljoin, urlsplit

from .company_discovery import _extract_structured_data, _walk_structured_nodes, _PublicHTMLParser
from .net_pro_producers_catalog_discovery import (
    DiscoveryProblem, _read_firstparty_bytes, _official_url, _robots_allows, USER_AGENT,
)

MAX_BATCH = 50
MAX_CONCURRENCY = 8
MAX_PAGES = 4
MAX_DELAY = 5
COUNTRIES = {"de", "deu", "deutschland", "germany"}
DOMAIN = re.compile(r"[a-z0-9][a-z0-9.-]*[.][a-z]{2,24}")
HOSTED = re.compile(r"(^|[.])(weblocator[.]de|regional[.]de|jimdo[.]com|jimdoweb[.]com|kpage[.]de|comodul[.]de|facebook[.]com|instagram[.]com|linkedin[.]com|wordpress[.]com|wixsite[.]com)$")
LEGAL = re.compile(r"(?:\bgmbh\s*(?:&|und)\s*co[.]?\s*kg|\bgmbh|\bag|\bse|\bkg|\bohg|\bug\s*\(haftungsbeschrankt\))$", re.I)
BAD_NAME = re.compile(r"^(?:copyright|kontakt|impressum|datenschutz|willkommen|privacy|www\b)|https?://|[@<>\r\n]", re.I)
NEGATION = re.compile(r"\b(?:kein\w*|nicht|niemals|ohne|ehemalig\w*|not|never|without|no longer)\b", re.I)
ROLE_PATTERNS = {
    "processor_service_provider": r"\b(?:stahlbau|metallbau|blechbearbeitung|blechverarbeitung|rohrbiegen|rohrlaserschneiden|rohrlaser|laserschneiden|stahlverarbeitung|metallbearbeitung|schweissarbeiten|schweisstechnik|metallverarbeitung)\b|\b(?:bearbeiten|verarbeiten|schneiden|schweissen|biegen)\b.{0,50}\b(?:stahl|metall|blech\w*|rohr\w*)\b",
    "producer": r"\b(?:stahlrohrhersteller|rohrhersteller|stahlprofilhersteller|stahlwerk)\b|\b(?:hersteller|herstellung|produktion|fertigung)\s+(?:von\s+)?(?:stahlrohr\w*|stahlprofil\w*|stahl\b|hohlprofil\w*|stahlblech\w*)|\b(?:produzieren|fertigen|stellen)\b.{0,45}\b(?:stahlrohr\w*|stahlprofil\w*|hohlprofil\w*|stahlblech\w*)",
    "trader_distributor": r"\b(?:stahlhandel|stahlgrosshandel|rohrhandel|stahlrohrhandel|stahlvertrieb|stahlhaendler|stahlhandler|metallgrosshandel|edelstahlhandel)\b|\b(?:handel|grosshandel|vertrieb|verkauf)\s+(?:mit\s+|von\s+)?(?:stahl\w*|edelstahl\w*|metall\w*|rohr\w*)",
    "end_user": r"\b(?:herstellung|hersteller|produktion|fertigung)\s+(?:von\s+)?(?:maschinen|industrieanlagen|fahrzeugen|anhangern|landmaschinen|nutzfahrzeugen|schienenfahrzeugen)\b|\b(?:produzieren|fertigen|bauen)\b.{0,45}\b(?:maschinen|industrieanlagen|fahrzeuge|anhanger|landmaschinen|nutzfahrzeuge|schienenfahrzeuge)\b",
}
TERMS = re.compile(r"(?:agb|nutzungsbedingungen|nutzungsrechte|terms|bedingungen)", re.I)
IMPRESSUM = re.compile(r"(?:impressum|imprint|anbieterkennzeichnung)", re.I)
PRIORITY = re.compile(r"(?:impressum|imprint|uber-uns|ueber-uns|unternehmen|about|leistungen|services|produkte|products|fertigung)", re.I)
TERMS_CONTENT = re.compile(r"\b(?:allgemeine\s+geschaftsbedingungen|nutzungsbedingungen|terms\s+(?:of\s+use|and\s+conditions))\b", re.I)
RESTRICT = re.compile(r"\b(?:scrap\w*|crawl\w*|automatisiert\w*|datenextraktion|datenbank\w*|weiterverwend\w*|vervielfaltig\w*|wiederverwend\w*|urheberrecht\w*|alle\s+rechte\s+vorbehalten|all\s+rights\s+reserved|reproduc\w*|reuse)\b", re.I)


def fold(value: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFKD", value.casefold())
                   if not unicodedata.combining(c))


def valid_domain(value: object) -> bool:
    return (isinstance(value, str) and len(value) <= 253 and bool(DOMAIN.fullmatch(value))
            and not value.startswith("www.") and not HOSTED.search(value)
            and all(1 <= len(p) <= 63 and not p.startswith("-") and not p.endswith("-")
                    and p not in {"localhost", "local", "internal"} for p in value.split(".")))


def official_organization(html: str, domain: str) -> list[tuple[str, str | None, bool]]:
    """Only explicit corporate legalName + same-node DE country + official URL."""
    found = []
    for root in _extract_structured_data(html):
        for node in _walk_structured_nodes(root):
            kinds = node.get("@type", [])
            kinds = kinds if isinstance(kinds, list) else [kinds]
            if not any(k in ("Organization", "Corporation", "LocalBusiness") for k in kinds):
                continue
            url, name, address = node.get("url"), node.get("legalName"), node.get("address")
            if not isinstance(url, str) or not _official_url(url, domain) or urlsplit(url).query:
                continue
            if not isinstance(name, str) or not isinstance(address, dict):
                continue
            country = address.get("addressCountry")
            if isinstance(country, dict):
                country = country.get("name")
            if not isinstance(country, str):
                continue
            name = " ".join(name.split())
            if not (5 <= len(name) <= 120 and LEGAL.search(fold(name)) and not BAD_NAME.search(name)
                    and all(c.isalnum() or c in " .&'’()-," for c in name)):
                continue
            if fold(country.strip()) not in COUNTRIES:
                found.append((name, None, True))
                continue
            description = node.get("description")
            if isinstance(description, str) and 20 <= len(description) <= 2000:
                description = fold(description)
                roles = [role for role, pattern in ROLE_PATTERNS.items() if re.search(pattern, description)]
                conflict = len(roles) > 1 or bool(NEGATION.search(description))
                found.append((name, roles[0] if len(roles) == 1 and not conflict else None, conflict))
            else:
                found.append((name, None, False))
    return found


def analyze(pages: list[tuple[str, str]], domain: str, terms_urls: set[str]) -> dict:
    if not valid_domain(domain):
        raise ValueError("Invalid corporate domain")
    facts = {}
    identities = set()
    conflict = restricted = False
    terms_source = impressum_source = None
    for url, html in pages:
        if not _official_url(url, domain) or urlsplit(url).query:
            continue
        nodes = official_organization(html, domain)
        for name, role, contradictory in nodes:
            identities.add(fold(name))
            conflict = conflict or contradictory
            if role is not None:
                facts.setdefault((fold(name), role), (name, role, url))
        parser = _PublicHTMLParser()
        parser.feed(html)
        body = fold(" ".join(parser._text))
        if url in terms_urls and len(body.strip()) >= 100 and TERMS_CONTENT.search(body):
            terms_source = url
        if IMPRESSUM.search(urlsplit(url).path) and "impressum" in body:
            impressum_source = url
        restricted = restricted or bool(RESTRICT.search(body))
    if len(facts) != 1 or len(identities) != 1 or conflict:
        return {"outcome": "insufficient_evidence"}
    name, role, source = next(iter(facts.values()))
    return {"outcome": "supported", "legal_name": name, "role": role,
            "country_code": "DE", "source_url": source,
            "impressum_source_url": impressum_source,
            "terms_checked": terms_source is not None, "terms_source_url": terms_source,
            "restriction_detected": restricted,
            "rights_attested": False, "publication_eligible": False}


def read_allowed_page(url: str, domain: str, robots: dict) -> tuple[bytes, str]:
    """Check robots for each redirect target; respect delay or skip the site."""
    seen = set()
    for _ in range(4):
        if url in seen or not _official_url(url, domain) or not _robots_allows(url, domain, robots):
            raise DiscoveryProblem("blocked_or_redirect")
        seen.add(url)
        rules = robots.get(urlsplit(url).hostname)
        delay = 0.5
        if rules not in (True, False, None):
            rate = rules.request_rate(USER_AGENT)
            delay = max(delay, rules.crawl_delay(USER_AGENT) or 0,
                        rate.seconds / rate.requests if rate and rate.requests else 0)
        if delay > MAX_DELAY:
            raise DiscoveryProblem("crawl_delay_exceeds_budget")
        time.sleep(delay)
        status, body, location = _read_firstparty_bytes(url, domain)
        if status in (301, 302, 307, 308):
            url = urljoin(url, location)
            continue
        if status != 200:
            raise DiscoveryProblem("http_unavailable")
        return body, url
    raise DiscoveryProblem("redirect_chain")


def inspect(item: dict) -> dict:
    domain = item["domain"]
    root = "https://" + domain + "/"
    robots = {}
    pages: list[tuple[str, str]] = []
    terms_urls: set[str] = set()
    queue = [root]
    seen = set()
    blocked = False
    while queue and len(seen) < MAX_PAGES:
        url = queue.pop(0)
        if url in seen or not _official_url(url, domain):
            continue
        seen.add(url)
        try:
            raw, final = read_allowed_page(url, domain, robots)
            html = raw.decode("utf-8", "replace")
            pages.append((final, html))
            if TERMS.search(urlsplit(url).path) and TERMS.search(urlsplit(final).path):
                terms_urls.add(final)
            if len(pages) == 1:
                parser = _PublicHTMLParser()
                parser.feed(html)
                links = parser.result(final).links
                links = [urljoin(final, href) for href in links[:1000]]
                candidates = [u for u in links if _official_url(u, domain)
                              and not urlsplit(u).query
                              and (TERMS.search(urlsplit(u).path) or PRIORITY.search(urlsplit(u).path))]
                queue.extend(sorted(set(candidates), key=lambda u: (0 if IMPRESSUM.search(urlsplit(u).path) else 1 if TERMS.search(urlsplit(u).path) else 2, u))[:MAX_PAGES-1])
        except (DiscoveryProblem, ValueError, OSError):
            blocked = True
    if not pages:
        return {"outcome": "source_unreachable"}
    result = analyze(pages, domain, terms_urls)
    if blocked and result["outcome"] == "supported":
        # A missing/restricted requested page cannot establish a rights check.
        result["terms_checked"] = False
        result["terms_source_url"] = None
    return result



def run(domains: list[str], *, fetch: bool = False) -> dict:
    """Explicit network mode; no database, raw HTML, personal data or publication."""
    if not 1 <= len(domains) <= MAX_BATCH or len(set(domains)) != len(domains):
        raise ValueError("Invalid batch size or duplicates")
    if any(not valid_domain(d) for d in domains):
        raise ValueError("Invalid domain in batch")
    report = {"contract": "net-de-auto1-evidence-v1", "mode": "live" if fetch else "dry_run",
              "requested": len(domains), "attempted": 0, "published": 0, "staged": 0,
              "outcomes": {}, "findings": []}
    if not fetch:
        return report
    with concurrent.futures.ThreadPoolExecutor(max_workers=MAX_CONCURRENCY) as executor:
        futures = {executor.submit(inspect, {"domain": d}): d for d in domains}
        for future in concurrent.futures.as_completed(futures):
            try:
                result = future.result()
            except Exception:
                result = {"outcome": "source_unreachable"}
            report["findings"].append({"domain": futures[future], **result})
    report["findings"].sort(key=lambda row: row["domain"])
    report["attempted"] = len(report["findings"])
    report["outcomes"] = dict(Counter(row["outcome"] for row in report["findings"]))
    return report


def cli() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--domains", type=Path, required=True, help="Preflight-approved JSON domain array")
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--fetch", action="store_true", help="Explicit evidence-only network run")
    args = parser.parse_args()
    domains = json.loads(args.domains.read_text(encoding="utf-8"))
    if not isinstance(domains, list) or not all(isinstance(d, str) for d in domains):
        raise ValueError("Expected domain array")
    report = run(domains, fetch=args.fetch)
    args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({k: v for k, v in report.items() if k != "findings"}, sort_keys=True))


if __name__ == "__main__":
    cli()
