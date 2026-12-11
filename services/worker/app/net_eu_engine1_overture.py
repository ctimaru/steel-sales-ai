"""EU-ENGINE1.B: shared typed Overture research-pointer scanner.

Read-only, bounded output. No DB, publication, company website fetching, or
scheduler. Source country and taxonomy are discovery hints, not legal facts.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone, date
import json
import math
from pathlib import Path
import re
from uuid import UUID

from app.net_eu_engine1_plan import DiscoveryWindow, plan_window
from app.net_ro_overture1_feed import (
    canonical_website, resolve_latest_release, s3_path, NONINDUSTRIAL_REGEX,
)
from app.net_de_auto1_discovery import EXCLUSION
from app.net_it_autofeed import BLOCKED

CONTRACT = "net-eu-overture-audit-v1"
COMPLETE_CONTRACT = "net-eu-overture-complete-v1"
# Reviewed typed lanes from IT AUTOFEED and RO AUTOFEED candidate #1665.
# The matched taxonomy is preserved; never infer a verified company role.
TAXONOMIES = frozenset({
    "metal_fabricator", "sheet_metal_fabricator", "metal_supplier",
    "steel_mill", "steel_supplier", "machine_shop", "welding_service",
    "metal_processing", "metalworking", "iron_fabricator", "steel_fabricator",
    "welder", "laser_cutting_service", "sheet_metal_contractor", "turnery",
    "industrial_equipment_manufacturer", "machinery_and_tool_manufacturer",
})
# Deliberately strict initial source policy, based on RO AUTOFEED #1665.
# A known provider is NOT a substitute for an explicit compatible license.
PROVIDERS = frozenset({"meta", "microsoft", "uberall", "brightquery", "krick",
                       "pinmeto", "opentravel", "birdeye", "dac"})
LICENSES = frozenset({"cdla-permissive-2.0", "cdla-permissive-v2"})
BANDS = {
    "RO": ((22.5, 25.0, 27.5), (45.8,)),
    "DE": ((8.1, 10.4, 12.7), (49.2, 51.2, 53.2)),
}
EXCLUSIONS = {"RO": NONINDUSTRIAL_REGEX, "DE": EXCLUSION}
DNS_LABEL = re.compile(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\Z")
MAX_RETURN = 250

QUERY = """
WITH scoped AS (
  SELECT id::VARCHAR AS gers, websites[1] AS website,
         taxonomy.primary AS primary_taxonomy,
         CASE
           WHEN list_contains($categories,taxonomy.primary) THEN taxonomy.primary
           WHEN coalesce(list_has_any(taxonomy.hierarchy,$categories),false)
             THEN list_extract(list_sort(list_intersect(taxonomy.hierarchy,$categories)),1)
           WHEN coalesce(list_has_any(taxonomy.alternates,$categories),false)
             THEN list_extract(list_sort(list_intersect(taxonomy.alternates,$categories)),1)
         END AS category,
         lower(sources[1].dataset) AS dataset,
         lower(replace(sources[1].license,' ','-')) AS license_id,
         bbox.xmin AS lon,bbox.ymin AS lat,confidence,
         addresses[1].country AS country,
         CASE WHEN count(DISTINCT names.primary)=1 THEN min(names.primary) END AS source_label
  FROM read_parquet($path,hive_partitioning=true)
  WHERE bbox.xmin BETWEEN $west AND $east AND bbox.ymin BETWEEN $south AND $north
    AND addresses[1].country = $country
    AND websites[1] IS NOT NULL AND names.primary IS NOT NULL
    AND confidence BETWEEN 0.75 AND 1.0
    AND coalesce(operating_status,'open') <> 'permanently_closed'
    AND NOT regexp_matches(lower(names.primary),$excluded)
    AND list_contains($providers,lower(sources[1].dataset))
    AND list_contains($licenses,lower(replace(sources[1].license,' ','-')))
  GROUP BY ALL
), tiled AS (
  SELECT *,len(list_filter(CAST($lon_bands AS DOUBLE[]), x -> x <= lon)) AS lon_tile,
           len(list_filter(CAST($lat_bands AS DOUBLE[]), x -> x <= lat)) AS lat_tile
  FROM scoped WHERE category IS NOT NULL
), ranked AS (
  SELECT *,row_number() OVER (
    PARTITION BY lat_tile,lon_tile ORDER BY confidence DESC,gers,website,dataset,
        license_id,category,primary_taxonomy,lon,lat
  ) AS tile_rank FROM tiled
)
SELECT gers,website,primary_taxonomy,category,dataset,license_id,lon,lat,confidence,country,source_label
FROM ranked WHERE tile_rank > $low AND tile_rank <= $high
ORDER BY tile_rank,lat_tile,lon_tile
"""


def _bands(plan: DiscoveryWindow):
    lon, lat = BANDS[plan.country]
    if (len(lon)+1)*(len(lat)+1)*160 != plan.maximum_rows:
        raise ValueError("Inconsistent discovery tile contract")
    return lon, lat


def select_rows(con, path: str, plan: DiscoveryWindow, *, include_source_label: bool = False) -> list[tuple]:
    """Dependency-injected parquet read for offline fixture tests.

    Production entrypoint uses only the validated official Overture S3 path.
    This function is not a public endpoint.
    """
    west, east, south, north = plan.bounds
    lon, lat = _bands(plan)
    rows = con.execute(QUERY, {
        "path": path, "country": plan.country, "categories": sorted(TAXONOMIES),
        "providers": sorted(PROVIDERS), "licenses": sorted(LICENSES),
        "excluded": EXCLUSIONS[plan.country],
        "west": west, "east": east, "south": south, "north": north,
        "lon_bands": list(lon), "lat_bands": list(lat),
        "low": plan.low, "high": plan.high,
    }).fetchall()
    if len(rows) > plan.maximum_rows:
        raise RuntimeError("Discovery output exceeds tile budget")
    # Retain exactly the original ten-field public audit contract. D1 can
    # request the unique source label, never a guessed company name.
    return rows if include_source_label else [row[:10] for row in rows]


def parse_pointer(raw: tuple, plan: DiscoveryWindow) -> dict | None:
    if len(raw) != 10:
        return None
    gers, website, primary, category, dataset, license_id, lon, lat, confidence, country = raw
    if (country != plan.country or not isinstance(category, str)
            or category not in TAXONOMIES or not isinstance(dataset, str)
            or dataset not in PROVIDERS or not isinstance(license_id, str)
            or license_id not in LICENSES):
        return None
    site = canonical_website(website)
    if site is None:
        return None
    domain, url = site
    if (not all(DNS_LABEL.fullmatch(part) for part in domain.split("."))
            or any(domain == bad or domain.endswith("." + bad) for bad in BLOCKED)):
        return None
    try:
        gers = str(UUID(str(gers)))
        lon, lat, confidence = float(lon), float(lat), float(confidence)
    except (ValueError, TypeError, OverflowError):
        return None
    west, east, south, north = plan.bounds
    if (not all(math.isfinite(x) for x in (lon, lat, confidence))
            or not (west <= lon <= east and south <= lat <= north and .75 <= confidence <= 1)):
        return None
    xs, ys = _bands(plan)
    return {
        "gers_id": gers, "domain": domain, "website": url,
        "country_hint": country, "category_hint": category,
        "source_primary_taxonomy": primary if isinstance(primary, str) and
            re.fullmatch(r"[a-z0-9_]{1,120}", primary) else None,
        "source_dataset": dataset, "source_license": "CDLA-Permissive-2.0",
        "source_release": plan.release, "source_window": plan.page,
        "search_tile": f"{sum(lat >= y for y in ys)}-{sum(lon >= x for x in xs)}",
        "discovery_confidence": confidence,
        "status": "research_only",
    }


def _build_report(rows: list[tuple], plan: DiscoveryWindow, limit: int, *, complete: bool = False) -> dict:
    if len(rows) > plan.maximum_rows:
        raise RuntimeError("Discovery output exceeds tile budget")
    pairs = {}
    domains = {}
    identities = {}
    valid = 0
    for raw in rows:
        item = parse_pointer(raw, plan)
        if item is None:
            continue
        valid += 1
        domain, gers = item["domain"], item["gers_id"]
        domains.setdefault(domain, set()).add(gers)
        identities.setdefault(gers, set()).add(domain)
        # Query ordering is deterministic; repeated identical pointers are
        # harmless. Ambiguous domain/GERS relations are withheld, not merged.
        pairs.setdefault((domain, gers), item)
    accepted = []
    conflicting = []
    for (domain, gers), item in pairs.items():
        target = accepted if len(domains[domain]) == 1 and len(identities[gers]) == 1 else conflicting
        target.append(item)
    report = {
        "contract": COMPLETE_CONTRACT if complete else CONTRACT, "country": plan.country, "release": plan.release,
        "page": plan.page, "checkpoint_key": list(plan.checkpoint_key),
        "accessed_at": datetime.now(timezone.utc).isoformat(),
        "attribution": "Overture Maps Foundation, overturemaps.org",
        "source": "https://docs.overturemaps.org/guides/places/",
        "observed_places": len(rows), "valid_pointers": valid,
        "held_conflicting_pairs": len(conflicting),
        "eligible_unique_pointers": len(accepted),
        "returned_candidates": min(len(accepted), limit),
        "staged": 0, "published": 0, "first_party_required": True,
        "cross_catalog_dedup_required": True, "candidates": accepted[:limit],
    }
    # Audit previews remain aggregate-only for conflict evidence. A complete
    # manifest carries every sanitized conflicting pair, never as eligible.
    if complete:
        report["conflicting_pointers"] = conflicting
    return report


def build_report(rows: list[tuple], plan: DiscoveryWindow, limit: int = MAX_RETURN) -> dict:
    if type(limit) is not int or not 1 <= limit <= MAX_RETURN:
        raise ValueError("Invalid report limit")
    return _build_report(rows, plan, limit)


def build_complete_report(rows: list[tuple], plan: DiscoveryWindow) -> dict:
    """Full bounded manifest for private C1 intake; never silently truncate."""
    return _build_report(rows, plan, plan.maximum_rows, complete=True)


def audit(country: str, release: str, page: int, limit: int = MAX_RETURN, *,
          complete_window: bool = False) -> dict:
    if (type(complete_window) is not bool or type(limit) is not int
            or not 1 <= limit <= MAX_RETURN
            or (complete_window and limit != MAX_RETURN)):
        raise ValueError("Invalid report limit or complete-window option")
    plan = plan_window(country, release, page, today=datetime.now(timezone.utc).date())
    path = s3_path(release)
    import duckdb
    con = duckdb.connect(config={"threads": 2})
    try:
        con.execute("INSTALL httpfs; LOAD httpfs;")
        con.execute("SET s3_region='us-west-2';")
        con.execute("SET memory_limit='3GB';")
        con.execute("SET enable_progress_bar=false;")
        rows = select_rows(con, path, plan)
        return build_complete_report(rows, plan) if complete_window else build_report(rows, plan, limit)
    finally:
        con.close()


def cli() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--country", required=True, choices=sorted(BANDS))
    parser.add_argument("--release")
    parser.add_argument("--page", required=True, type=int)
    output_mode = parser.add_mutually_exclusive_group()
    output_mode.add_argument("--limit", type=int)
    output_mode.add_argument("--complete-window", action="store_true")
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--execute-readonly", action="store_true")
    args = parser.parse_args()
    if not args.execute_readonly:
        parser.error("Explicit read-only audit opt-in required")
    limit = MAX_RETURN if args.limit is None else args.limit
    if not 0 <= args.page < (4 if args.country == "RO" else 8) or not 1 <= limit <= MAX_RETURN:
        parser.error("Invalid page or limit")
    release = args.release if args.release is not None else resolve_latest_release()
    report = audit(args.country, release, args.page, limit, complete_window=args.complete_window)
    # Exclusive creation; don't overwrite a prior audit.
    with args.output.open("x", encoding="utf-8") as file:
        json.dump(report, file, ensure_ascii=False, indent=2)
        file.write("\n")
    print(json.dumps({k: v for k, v in report.items() if k not in {"candidates", "conflicting_pointers"}}, sort_keys=True))


if __name__ == "__main__":
    cli()
