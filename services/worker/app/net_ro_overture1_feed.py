"""NET-RO-OVERTURE1: bounded Overture Places -> private Romanian discovery leads.

No publishing, legal-name verification, commercial data, personal contacts,
or protected website content is attempted. Company facts require RO AUTO2.
"""
from __future__ import annotations

import argparse
from datetime import date, datetime, timezone
import json
import os
import re
import uuid
from urllib.parse import urlsplit

# Compatibility floor, not the scheduled release selector.
RELEASE = "2026-11-18.0"
STAC_CATALOG = "https://stac.overturemaps.org/catalog.json"
MAX_CATALOG_BYTES = 2 * 1024 * 1024
MAX_SCAN_PAGES = 4
MAX_REFILL_PAGES = 32
REFILL_CONTRACT = "net-ro-auto1-refill-v1"
RELEASE_PATTERN = re.compile(r"(20[0-9]{2}-[0-9]{2}-[0-9]{2})[.]([0-9]{1,4})")


def validated_release(value: object, today: date | None = None) -> str:
    """Accept only a real, non-future stable release from the supported era."""
    if not isinstance(value, str) or not (match := RELEASE_PATTERN.fullmatch(value)):
        raise ValueError("Invalid Overture stable release")
    try:
        release_date = date.fromisoformat(match.group(1))
    except ValueError as exc:
        raise ValueError("Invalid Overture release date") from exc
    today = today or datetime.now(timezone.utc).date()
    if release_date < date(2026, 11, 18) or release_date > today:
        raise ValueError("Overture release outside supported date range")
    return value


def catalog_release(catalog: object, today: date | None = None) -> str:
    if not isinstance(catalog, dict):
        raise ValueError("Invalid Overture STAC catalog")
    return validated_release(catalog.get("latest"), today)


def resolve_latest_release() -> str:
    """Read only the official fixed STAC endpoint; never guess or silently fall back."""
    import httpx

    with httpx.Client(timeout=15.0, follow_redirects=False, trust_env=False) as client:
        with client.stream("GET", STAC_CATALOG, headers={"Accept": "application/json"}) as response:
            if response.status_code != 200:
                raise RuntimeError("Overture catalog HTTP " + str(response.status_code))
            body = bytearray()
            for chunk in response.iter_bytes():
                body.extend(chunk)
                if len(body) > MAX_CATALOG_BYTES:
                    raise RuntimeError("Overture catalog exceeds size limit")
    return catalog_release(json.loads(body))


def scan_page(release: str, today: date | None = None) -> int:
    """Rotate four disjoint ranked windows, including after a missed schedule."""
    today = today or datetime.now(timezone.utc).date()
    release = validated_release(release, today)
    return (today - date.fromisoformat(release.split(".")[0])).days % MAX_SCAN_PAGES


def page_bounds(page: int, *, refill: bool = False) -> tuple[int, int]:
    if type(page) is not int or not 0 <= page < (MAX_REFILL_PAGES if refill else MAX_SCAN_PAGES):
        raise ValueError("Invalid Overture scan page")
    return page * MAX_PER_TILE, (page + 1) * MAX_PER_TILE


def s3_path(release: str) -> str:
    return ("s3://overturemaps-us-west-2/release/"
            + validated_release(release) + "/theme=places/type=place/*.parquet")
CATEGORIES = frozenset({
    "metal_fabricator", "sheet_metal_fabricator", "metal_supplier",
    "steel_mill", "steel_supplier", "machine_shop", "welding_service",
    "metal_processing", "metalworking",
})
# Additional reviewed Italian AUTOFEED taxonomy lanes; only private pointers.
# Preserve the original category separately from the legacy stage bucket.
REFILL_TAXONOMY = {
    **{key: key for key in CATEGORIES},
    "iron_fabricator": "metal_fabricator",
    "steel_fabricator": "metal_fabricator",
    "welder": "welding_service",
    "laser_cutting_service": "metal_processing",
    "sheet_metal_contractor": "sheet_metal_fabricator",
    "turnery": "machine_shop",
    "industrial_equipment_manufacturer": "metalworking",
    "machinery_and_tool_manufacturer": "metalworking",
}
CDLA_DATASETS = frozenset({"meta", "microsoft", "uberall", "brightquery",
                           "krick", "pinmeto", "opentravel", "birdeye", "dac"})
# Secondary *discovery hint* for misclassified Overture Places; never a role claim.
# The service-only stage RPC enforces the same expression independently.
NAME_HINT_CATEGORY = "keyword_industrial_hint"
# Bare "otel" matched hotel/motel, and substring matching confused
# "teaverse", "equinox" and "stube" with steel industry terms.
# This is a RE2-compatible expression, shared by DuckDB and PostgreSQL.
NAME_HINT_REGEX = (
    r"(metal|metall|steel|sider|profil|carpenter|sudur|forjat|prelucr"
    r"|(^|[^a-z])(inox|tub|teav|țeav|fier|oțel))"
)
NONINDUSTRIAL_REGEX = (
    r"(hotel|motel|resort|hostel|restaurant|pensiun|cafenea|cafe"
    r"|bubble.?tea|salon|cosmetic|beauty|epil|gym|fitness"
    r"|muze|museum|biseric|church|scoal|școal|school"
    r"|laser.?tag|barber|spa|dent|stomat|clinic|dermat|chirurg"
    r"|estet|fotbal|football|stadion|printer|imprimant|toner|cartu"
    r"|detecto|laser.?game|lasertime|metalul.?buz)"
)
NAME_HINT = re.compile(NAME_HINT_REGEX, re.I)
NONINDUSTRIAL = re.compile(NONINDUSTRIAL_REGEX, re.I)

EXCLUDED = frozenset({
    "facebook.com", "instagram.com", "linkedin.com", "google.com",
    "maps.google.com", "youtube.com", "tiktok.com", "wixsite.com",
    "linktr.ee", "wix.com", "wordpress.com", "blogspot.com",
})
DOMAIN = re.compile(r"^[a-z0-9][a-z0-9.-]*\.[a-z]{2,24}$")
ALLOWED_TLDS = frozenset({"ro", "com", "eu", "net", "org", "de", "it", "fr",
                           "co", "info", "biz", "global", "group", "industry"})
SOURCE = re.compile(r"^[a-zA-Z0-9_-]{2,60}$")
# Romanian bounding-box prefilter. Address.country must ALSO be RO.
ROMANIA_BOX = (20.0, 30.3, 43.5, 48.4)
MAX_RESULTS = 8 * 160  # upper bound across eight geographic tiles
MAX_BATCH = 100


def canonical_website(value: object) -> tuple[str, str] | None:
    if not isinstance(value, str) or len(value) > 500 or "\\" in value:
        return None
    try:
        parsed = urlsplit(value.strip())
        host = parsed.hostname
        if parsed.scheme != "https" or not host or parsed.username or parsed.password:
            return None
        if parsed.port not in (None, 443):
            return None
    except ValueError:
        return None
    domain = host.lower().removeprefix("www.")
    if (not DOMAIN.fullmatch(domain) or ".." in domain
            or domain.rsplit(".", 1)[-1] not in ALLOWED_TLDS):
        return None
    if domain in EXCLUDED or any(domain.endswith("." + bad) for bad in EXCLUDED):
        return None
    if any(part in ("localhost", "local", "internal") for part in domain.split(".")):
        return None
    return domain, "https://" + domain + "/"


def parse_place(row: tuple) -> dict | None:
    """No source name is promoted to a legal name; all records stay private."""
    (gers, label, website, category, source_dataset, source_license,
     lon, lat, confidence) = row
    site = canonical_website(website)
    if (site is None or not isinstance(label, str) or
            (category not in CATEGORIES and category != NAME_HINT_CATEGORY)):
        return None
    label = " ".join(label.split())
    if category == NAME_HINT_CATEGORY and (
            not NAME_HINT.search(label) or NONINDUSTRIAL.search(label)):
        return None
    if not (3 <= len(label) <= 180) or any(c in label for c in "@<>"):
        return None
    # Places has multiple source-specific licenses. Stay within the existing
    # CDLA-only source allowlist and require an explicit compatible license.
    if (not isinstance(source_dataset, str) or not SOURCE.fullmatch(source_dataset)
            or source_dataset.lower() not in CDLA_DATASETS):
        return None
    if not isinstance(source_license, str) or source_license.lower().replace(" ", "-") not in {
        "cdla-permissive-2.0", "cdla-permissive-v2",
    }:
        return None
    try:
        gers = str(uuid.UUID(str(gers)))
        lon, lat, confidence = float(lon), float(lat), float(confidence)
    except (ValueError, TypeError):
        return None
    if not (20.0 <= lon <= 30.3 and 43.5 <= lat <= 48.4
            and 0.75 <= confidence <= 1.0):
        return None
    domain, url = site
    return {
        "gers_id": gers, "domain": domain, "website": url,
        "label": label, "category": category,
        "source_dataset": source_dataset,
        "license": "CDLA-Permissive-2.0", "country": "RO",
        "longitude": round(lon, 6), "latitude": round(lat, 6),
        "confidence": round(confidence, 3),
    }


# Spatial buckets ensure national coverage instead of favoring dense cities.
# These are search tiles, NOT administrative counties or verified company regions.
MAX_PER_TILE = 160
LON_BANDS = (22.5, 25.0, 27.5)
LAT_SPLIT = 45.8


def tile_for(lon: float, lat: float) -> str:
    column = sum(lon >= split for split in LON_BANDS)
    return ("north" if lat >= LAT_SPLIT else "south") + "-" + str(column)


def query_places(release: str = RELEASE, page: int = 0, *, refill: bool = False) -> list[tuple]:
    """One parquet scan, eight balanced Romanian geographic search tiles.

    Include taxonomy.primary, hierarchy and alternates so that companies
    with a broader primary category are not invisible to industrial search.
    The place record remains a research hint, never legal identity proof.
    """
    path = s3_path(release)
    lower, upper = page_bounds(page, refill=refill)
    categories = sorted(REFILL_TAXONOMY if refill else CATEGORIES)
    import duckdb  # lazy import keeps pure tests network-independent
    con = duckdb.connect(config={"threads": 2})
    try:
        con.execute("INSTALL httpfs; LOAD httpfs;")
        con.execute("SET s3_region='us-west-2';")
        con.execute("SET enable_progress_bar=false;")
        con.execute("SET memory_limit='3GB';")
        # Overture Places v2.0.0: taxonomy.alternates (NOT categories.alternate).
        # Do not select addresses, personal contacts, emails, phones or logos.
        return con.execute(
            """
            WITH allowed AS (SELECT ?::VARCHAR[] AS categories, ?::BOOLEAN AS allow_hint),
            scope AS (
              SELECT id::VARCHAR AS gers,names.primary AS label,
                     websites[1] AS website,
                     CASE
                       WHEN list_contains(a.categories,taxonomy.primary) THEN taxonomy.primary
                       WHEN coalesce(list_has_any(taxonomy.hierarchy,a.categories),false)
                         THEN list_extract(list_intersect(taxonomy.hierarchy,a.categories),1)
                       WHEN coalesce(list_has_any(taxonomy.alternates,a.categories),false)
                         THEN list_extract(list_intersect(taxonomy.alternates,a.categories),1)
                       WHEN a.allow_hint AND regexp_matches(lower(names.primary),
                         '(metal|metall|steel|sider|profil|carpenter|sudur|forjat|prelucr|(^|[^a-z])(inox|tub|teav|țeav|fier|oțel))')
                         THEN 'keyword_industrial_hint'
                     END AS category,
                     sources[1].dataset AS source_dataset,sources[1].license AS source_license,
                     bbox.xmin AS lon,bbox.ymin AS lat,confidence,
                     CASE WHEN bbox.xmin < 22.5 THEN 0 WHEN bbox.xmin < 25.0 THEN 1
                          WHEN bbox.xmin < 27.5 THEN 2 ELSE 3 END AS lon_tile,
                     CASE WHEN bbox.ymin < 45.8 THEN 0 ELSE 1 END AS lat_tile
              FROM read_parquet(?, hive_partitioning=true) CROSS JOIN allowed a
              WHERE bbox.xmin BETWEEN 20.0 AND 30.3 AND bbox.ymin BETWEEN 43.5 AND 48.4
                AND addresses[1].country='RO'
                AND (list_contains(a.categories,taxonomy.primary)
                   OR coalesce(list_has_any(taxonomy.hierarchy,a.categories),false)
                   OR coalesce(list_has_any(taxonomy.alternates,a.categories),false)
                   OR (a.allow_hint AND regexp_matches(lower(names.primary),
                     '(metal|metall|steel|sider|profil|carpenter|sudur|forjat|prelucr|(^|[^a-z])(inox|tub|teav|țeav|fier|oțel))')))
                AND NOT regexp_matches(lower(names.primary),
                  '(hotel|motel|resort|hostel|restaurant|pensiun|cafenea|cafe|bubble.?tea|salon|cosmetic|beauty|epil|gym|fitness|muze|museum|biseric|church|scoal|școal|school|laser.?tag|barber|spa)')
                AND websites[1] IS NOT NULL AND names.primary IS NOT NULL AND confidence>=0.75
                AND coalesce(operating_status,'open')<>'permanently_closed'
            ), ranked AS (
              SELECT *,row_number() OVER (PARTITION BY lat_tile,lon_tile ORDER BY
                CASE WHEN category='keyword_industrial_hint' THEN 1 ELSE 0 END,
                confidence DESC,gers) AS tile_rank FROM scope WHERE category IS NOT NULL
            )
            SELECT gers,label,website,category,source_dataset,source_license,lon,lat,confidence
            FROM ranked WHERE tile_rank>? AND tile_rank<=?
            ORDER BY lat_tile,lon_tile,tile_rank
            """, [categories, not refill, path, lower, upper]
        ).fetchall()
    finally:
        con.close()


def stage_batches(rows: list[dict], release: str = RELEASE) -> dict:
    """Stage valid discoveries without letting one rejected POI block the batch.

    The service-only RPC remains the authority: the client NEVER overrides its
    quality, source or rights checks. A specific per-item validation error
    causes the batch to be bisected; an unrecognized error still fails closed.
    """
    release = validated_release(release)
    import httpx
    base = os.environ.get("CRAWL_IT65B_SUPABASE_URL", "").rstrip("/")
    secret = os.environ.get("CRAWL_IT65B_SUPABASE_SECRET_KEY", "")
    if (base != "https://ecrafjdummcdfycznitx.supabase.co"
            or not secret.startswith("sb_secret_")):
        raise RuntimeError("RO Overture: production service credentials missing")
    totals = {"received": 0, "new_leads": 0, "new_private_seeds": 0}
    rejected_domains: list[str] = []
    invalid_item_message = "RO Overture stage: invalid source/country/domain/item"

    with httpx.Client(timeout=40.0, follow_redirects=False) as client:
        def stage_group(batch: list[dict]) -> None:
            if not batch:
                return
            result = client.post(
                base + "/rest/v1/rpc/net_ro_overture1_stage",
                headers={"apikey": secret, "Content-Type": "application/json",
                         "Accept": "application/json"},
                json={"p_release": release, "p_items": batch},
            )
            if result.status_code != 200:
                error_message = None
                if result.status_code == 400:
                    try:
                        error_message = result.json().get("message")
                    except (ValueError, AttributeError, TypeError):
                        pass
                if error_message == invalid_item_message:
                    if len(batch) == 1:
                        # Keep a searchable, bounded domain sample, not site
                        # content or an invented positive verification.
                        rejected_domains.append(batch[0]["domain"])
                        return
                    midpoint = len(batch) // 2
                    stage_group(batch[:midpoint])
                    stage_group(batch[midpoint:])
                    return
                # Access, service, transport and unknown DB errors are fatal.
                raise RuntimeError(
                    "RO Overture stage HTTP " + str(result.status_code)
                )
            response = result.json()
            if (response.get("contract") != "net-ro-overture1-v1"
                    or response.get("release") != release
                    or response.get("received") != len(batch)
                    or response.get("published") != 0):
                raise RuntimeError("Unexpected RO Overture staging contract")
            for key in totals:
                totals[key] += response[key]

        for start in range(0, len(rows), MAX_BATCH):
            stage_group(rows[start:start + MAX_BATCH])

    totals["rejected_invalid"] = len(rejected_domains)
    totals["rejected_domains_sample"] = rejected_domains[:10]
    return totals


def main(release: str | None = None, page: int | None = None) -> dict:
    release = resolve_latest_release() if release is None else validated_release(release)
    page = scan_page(release) if page is None else page
    page_bounds(page)
    observed = query_places(release, page)
    parsed = [r for raw in observed if (r := parse_place(raw)) is not None]
    by_domain = {}
    for row in parsed:
        current = by_domain.get(row["domain"])
        if current is None or row["confidence"] > current["confidence"]:
            by_domain[row["domain"]] = row
    leads = list(by_domain.values())
    stats = stage_batches(leads, release) if leads else {
        "received": 0, "new_leads": 0, "new_private_seeds": 0,
    }
    output = {
        "contract": "net-ro-overture1-client-v1",
        "release": release,
        "scan_page": page,
        "max_scan_pages": MAX_SCAN_PAGES,
        "overture_places_inspected": len(observed),
        "candidate_website_domains": len(leads),
        "geographic_tiles": dict(sorted({
            tile: sum(1 for row in leads if tile_for(row["longitude"], row["latitude"]) == tile)
            for tile in {tile_for(row["longitude"], row["latitude"]) for row in leads}
        }.items())),
        "max_per_tile": MAX_PER_TILE,
        "keyword_hint_leads": sum(1 for row in leads if row["category"] == NAME_HINT_CATEGORY),
        **stats,
        "published": 0,
        "first_party_auto2_required": True,
    }
    print(json.dumps(output, ensure_ascii=False, sort_keys=True))
    return output



def refill_items(observed: list[tuple]) -> list[dict]:
    """Typed, documented CDLA sources only; no name-only industrial guesses."""
    by_domain = {}
    gers_domains = {}
    for raw in observed:
        category, dataset = raw[3], raw[4]
        if (category not in REFILL_TAXONOMY or not isinstance(dataset, str)
                or dataset.lower() not in CDLA_DATASETS or not isinstance(raw[1], str)
                or NONINDUSTRIAL.search(raw[1])):
            continue
        row = parse_place((*raw[:3], REFILL_TAXONOMY[category], *raw[4:]))
        if row is None:
            continue
        row["source_taxonomy"] = category
        gers_domains.setdefault(row["gers_id"], set()).add(row["domain"])
        current = by_domain.get(row["domain"])
        if current is None or (-row["confidence"], row["gers_id"]) < (-current["confidence"], current["gers_id"]):
            by_domain[row["domain"]] = row
    return [by_domain[d] for d in sorted(by_domain)
            if len(gers_domains[by_domain[d]["gers_id"]]) == 1]


def refill_rpc(client, base: str, operation: str, release: str, **kwargs) -> dict:
    response = client.post(base + "/rest/v1/rpc/net_ro_auto1_refill",
                           json={"p_operation": operation, "p_release": release, **kwargs})
    response.raise_for_status()
    data = response.json()
    if not isinstance(data, dict) or data.get("contract") != REFILL_CONTRACT or data.get("published") != 0:
        raise RuntimeError("Unexpected Romanian refill contract")
    return data


def run_refill() -> dict:
    import httpx

    base = os.environ.get("CRAWL_IT65B_SUPABASE_URL", "").rstrip("/")
    secret = os.environ.get("CRAWL_IT65B_SUPABASE_SECRET_KEY", "")
    if base != "https://ecrafjdummcdfycznitx.supabase.co" or not secret.startswith("sb_secret_"):
        raise ValueError("Production server credentials not configured")
    release = resolve_latest_release()
    with httpx.Client(headers={"apikey": secret}, timeout=90, follow_redirects=False, trust_env=False) as client:
        plan = refill_rpc(client, base, "plan", release)
        if plan.get("status") in {"disabled", "queue_sufficient", "release_exhausted", "scan_limit", "daily_intake_cap"}:
            return {"release": release, **plan}
        if plan.get("status") != "ready":
            raise RuntimeError("Unexpected Romanian refill plan")
        page = plan.get("page")
        page_bounds(page, refill=True)
        observed = query_places(release, page, refill=True)
        if len(observed) > MAX_RESULTS:
            raise RuntimeError("Unexpected Romanian refill window size")
        result = refill_rpc(client, base, "stage", release,
                            p_page=page, p_observed=len(observed), p_items=refill_items(observed))
        if result.get("status") not in {"staged", "capacity_hold", "stale_page", "queue_sufficient",
                                        "disabled", "daily_intake_cap", "release_exhausted", "scan_limit"}:
            raise RuntimeError("Unexpected Romanian refill stage")
        return {"release": release, **result}


def cli() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--resolve-plan", action="store_true")
    parser.add_argument("--autofeed", action="store_true")
    parser.add_argument("--release")
    parser.add_argument("--page", type=int)
    args = parser.parse_args()
    if args.autofeed:
        if args.resolve_plan or args.release is not None or args.page is not None:
            parser.error('--autofeed uses its own durable release/page plan')
        print(json.dumps(run_refill(), sort_keys=True))
        return
    if args.resolve_plan:
        if args.release is not None or args.page is not None:
            parser.error("--resolve-plan cannot be combined with a pinned scan")
        release = resolve_latest_release()
        print(release, scan_page(release))
        return
    if (args.release is None) != (args.page is None):
        parser.error("--release and --page must be supplied together")
    main(args.release, args.page)


if __name__ == "__main__":
    cli()
