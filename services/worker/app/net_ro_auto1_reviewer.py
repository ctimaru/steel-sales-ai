"""Conservative first-party RO evidence worker. No registry lookup required.

Reuse the existing pinned-public-IP, TLS and same-host/robots transport.
Web content is untrusted: no execution, LLM prompts, raw excerpts, contacts,
catalogues or implied rights to protected material. The database policy and
existing guarded publisher, not this worker, authorize public profiles.
"""
from __future__ import annotations

import argparse
import concurrent.futures
import json
import os
import re
import time
import unicodedata
from urllib.parse import urljoin, urlsplit
from uuid import UUID

import httpx

from .company_discovery import _extract_structured_data, _walk_structured_nodes, _PublicHTMLParser
from .net_pro_producers_catalog_discovery import (
    DiscoveryProblem, _read_firstparty_bytes, _official_url, _robots_allows, USER_AGENT,
)

MAX_BATCH = 50
MAX_CONCURRENCY = 8
MAX_PAGES = 4
MAX_DELAY = 5
RPC = "net_ro_auto1_cycle"
CONTRACT = "net-ro-auto1-cycle-v1"
RO_COUNTRIES = {"ro", "romania", "rou"}
NEGATION = re.compile(r"\b(?:nu|not|never|fara|without|no longer|incetat)\b", re.I)
LEGAL = re.compile(r"\b(?:s\.?\s*r\.?\s*l\.?|s\.?\s*a\.?)$", re.I)
ROLE_PATTERNS = {
    "processor_service_provider": r"\b(?:prelucr\w*|debit\w*|tai\w*|sudur\w*|welding|cutting|machining)\b.{0,60}\b(?:metal\w*|otel\w*|inox\w*|steel|tabla|tevi)\b|\b(?:confectii|constructii|carpenterie)\s+metalice\b",
    "producer": r"\b(?:produc\w*|fabric\w*|manufactur\w*)\b.{0,55}\b(?:tevi\s+de\s+otel|profile\s+metalice|steel\s+tubes|steel\s+profiles|steel\s+pipe)\b",
    "trader_distributor": r"\b(?:distribu\w*|comercializ\w*|vanz\w*|wholesale|distribut\w*)\b.{0,60}\b(?:otel\w*|tevi|profile|tabla|steel|inox)\b",
    "end_user": r"\b(?:produc\w*|fabric\w*|manufactur\w*)\b.{0,55}\b(?:utilaje\s+agricole|remorci|vagoane|agricultural\s+machinery|trailers|rolling\s+stock)\b",
}
TERMS = re.compile(r"termeni|conditii|terms|conditions|legal", re.I)
TERMS_CONTENT = re.compile(r"\b(?:termeni\s+(?:si\s+)?conditii|conditii\s+de\s+utilizare|terms\s+(?:and\s+conditions|of\s+(?:use|service))|conditii\s+generale)\b", re.I)
PRIORITY = re.compile(r"despre|about|contact|servicii|services|produse|products|compani", re.I)
RESTRICT = re.compile(r"\b(?:scrap\w*|crawl\w*|automat\w*|extrag\w*|extract\w*|reutiliz\w*|reuse|reproduc\w*|copi\w*|copy|copies|copied|copying|republish\w*|redistribut\w*|republic\w*|preluar\w*|redistribu\w*|(?:prior\s+)?written\s+(?:permission|consent|authorization)|(?:acordul|consimtamantul|permisiunea|autorizatia)\s+(?:prealabil\w*\s+)?(?:scris\w*|in\s+scris)|database|baza\s+de\s+date|drepturi\s+rezervate|all\s+rights\s+reserved)\b", re.I)
BAD_NAME = re.compile(r"^(?:copyright|contact|termeni|politica|privacy|welcome|acasa|despre|www\b)|https?://|[@<>\r\n]", re.I)


def fold(value: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFKD", value.casefold())
                   if not unicodedata.combining(c))


def official_organization(html: str, domain: str) -> list[tuple[str, str | None, bool]]:
    """Only explicit legalName + RO country + own official URL on same node."""
    found = []
    for root in _extract_structured_data(html):
        for node in _walk_structured_nodes(root):
            kinds = node.get("@type", [])
            kinds = kinds if isinstance(kinds, list) else [kinds]
            if not any(k in ("Organization", "Corporation", "LocalBusiness") for k in kinds):
                continue
            url, name, address = node.get("url"), node.get("legalName"), node.get("address")
            if not isinstance(url, str) or not _official_url(url, domain) or not isinstance(name, str) or not isinstance(address, dict):
                continue
            country = address.get("addressCountry")
            if isinstance(country, dict):
                country = country.get("name")
            if not isinstance(country, str):
                continue
            name = " ".join(name.split())
            if not (7 <= len(name) <= 120 and LEGAL.search(name) and not BAD_NAME.search(name)
                    and all(c.isalnum() or c in " .&'’()-," for c in name)):
                continue
            description = node.get("description")
            if fold(country.strip()) not in RO_COUNTRIES:
                found.append((name, None, True))
                continue
            if isinstance(description, str) and 20 <= len(description) <= 2000 and not NEGATION.search(fold(description)):
                matches = [role for role, pattern in ROLE_PATTERNS.items()
                           if re.search(pattern, fold(description), re.I)]
                if len(matches) == 1:
                    found.append((name, matches[0], False))
                else:
                    found.append((name, None, len(matches) > 1))
            else:
                found.append((name, None, isinstance(description, str) and bool(NEGATION.search(fold(description)))))
    return found


def analyze(pages: list[tuple[str, str]], domain: str, terms_urls: set[str]) -> dict:
    facts = {}
    restricted = False
    identity_names = set()
    contradictory = False
    terms_source = None
    for url, html in pages:
        if not _official_url(url, domain) or urlsplit(url).query:
            continue
        for name, role, conflict in official_organization(html, domain):
            identity_names.add(fold(name))
            contradictory = contradictory or conflict
            if role is not None:
                facts.setdefault((fold(name), role), (name, role, url))
        parser = _PublicHTMLParser()
        parser.feed(html)
        # The transport bounds HTML bytes; inspect all parsed visible text, not
        # the ordinary discovery summary (which truncates long legal pages).
        body = " ".join(parser._text)
        if url in terms_urls:
            if len(body.strip()) >= 100 and TERMS_CONTENT.search(fold(body)):
                terms_source = url
        if RESTRICT.search(fold(body)):
            restricted = True
    if len(facts) != 1 or len(identity_names) != 1 or contradictory:
        return {"outcome": "insufficient_evidence"}
    name, role, url = next(iter(facts.values()))
    return {"outcome": "supported", "legal_name": name, "role": role,
            "source_url": url, "terms_checked": terms_source is not None,
            "terms_source_url": terms_source, "restriction_detected": restricted}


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
                              and (TERMS.search(urlsplit(u).path) or PRIORITY.search(urlsplit(u).path))]
                queue.extend(sorted(set(candidates), key=lambda u: (not bool(TERMS.search(urlsplit(u).path)), u))[:MAX_PAGES-1])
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


def rpc(client, base: str, op: str, payload: dict) -> dict:
    response = client.post(base + "/rest/v1/rpc/" + RPC,
                           json={"p_operation": op, "p_payload": payload})
    response.raise_for_status()
    data = response.json()
    if not isinstance(data, dict) or data.get("contract") != CONTRACT:
        raise RuntimeError("Unexpected Romanian cycle contract")
    return data


def run(limit: int = MAX_BATCH, persist: bool = False) -> dict:
    if type(limit) is not int or not 1 <= limit <= MAX_BATCH:
        raise ValueError("Invalid batch limit")
    if not persist:
        return {"contract": CONTRACT, "mode": "dry_run", "published": 0}
    base = os.environ.get("CRAWL_IT65B_SUPABASE_URL", "").rstrip("/")
    secret = os.environ.get("CRAWL_IT65B_SUPABASE_SECRET_KEY", "")
    if base != "https://ecrafjdummcdfycznitx.supabase.co" or not secret.startswith("sb_secret_"):
        raise ValueError("Production server credentials not configured")
    report = {"contract": CONTRACT, "claimed": 0, "recorded": 0, "published": 0}
    with httpx.Client(headers={"apikey": secret}, timeout=30, follow_redirects=False, trust_env=False) as db:
        claim = rpc(db, base, "claim", {"limit": limit})
        rows = claim.get("items")
        if not isinstance(rows, list) or len(rows) > limit or claim.get("published") != 0:
            raise RuntimeError("Invalid claim response")
        for row in rows:
            UUID(row["seed_id"])
            UUID(row["lease_token"])
            if not re.fullmatch(r"[a-z0-9][a-z0-9.-]*[.][a-z]{2,24}", row["domain"]) or ".." in row["domain"]:
                raise RuntimeError("Invalid claimed domain")
        if len({r["domain"] for r in rows}) != len(rows):
            raise RuntimeError("Duplicate domain in claim")
        report["claimed"] = len(rows)
        with concurrent.futures.ThreadPoolExecutor(max_workers=MAX_CONCURRENCY) as pool:
            futures = {pool.submit(inspect, row): row for row in rows}
            for future in concurrent.futures.as_completed(futures):
                row = futures[future]
                try:
                    finding = future.result()
                except Exception:
                    finding = {"outcome": "source_unreachable"}
                saved = rpc(db, base, "record", {"seed_id": row["seed_id"],
                    "lease_token": row["lease_token"], **finding})
                if saved.get("published") != 0 or saved.get("status") != "recorded":
                    raise RuntimeError("Invalid evidence result")
                report["recorded"] += 1
        release = rpc(db, base, "release", {})
        count = release.get("published")
        if type(count) is not int or not 0 <= count <= 25:
            raise RuntimeError("Unexpected daily publisher result")
        report["published"] = count
        report["release_status"] = release.get("status")
    return report


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--limit", type=int, default=MAX_BATCH)
    parser.add_argument("--persist", action="store_true")
    args = parser.parse_args()
    try:
        print(json.dumps(run(args.limit, args.persist), sort_keys=True))
    except (ValueError, RuntimeError, httpx.HTTPError):
        print(json.dumps({"contract": CONTRACT, "status": "cycle_failed"}))
        raise SystemExit(1)


if __name__ == "__main__":
    main()
