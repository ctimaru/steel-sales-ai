"""NET-DE-AUTO1.A: German industrial website discovery, audit only.

No database credentials, company website fetching, legal identity assessment,
publication, or contact extraction. Every lead is an Overture research hint.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import json
import math
from pathlib import Path
import re
import uuid

from app.net_ro_overture1_feed import (
    CATEGORIES, SOURCE, canonical_website, resolve_latest_release,
    s3_path, validated_release,
)

COUNTRY = "DE"
# Search tiles only: not Bundeslaender, headquarters or company locations.
BOX = (5.8, 15.1, 47.2, 55.1)
LON_BANDS = (8.1, 10.4, 12.7)
LAT_BANDS = (49.2, 51.2, 53.2)
MAX_PER_TILE = 160
MAX_PAGES = 8
MAX_RAW = 16 * MAX_PER_TILE
HINT = "keyword_industrial_hint"
# RE2-compatible expressions, used both in DuckDB and Python.
# Do not match generic "bau", "technik", "stahl" inside arbitrary names
# such as Stahlberg without another indicator.
INDUSTRIAL = (
    r"(stahlbau|stahlhandel|stahlservice|stahlwerk|stahlrohr|stahlverarbeitung"
    r"|metallbau|metallverarbeitung|metallbearbeitung|metallhandel"
    r"|rohrhandel|rohrwerk|rohrbiegen|rohrlaser|rohrleitungsbau"
    r"|blechbearbeitung|blechverarbeitung|blechzuschnitt|schweiss"
    r"|schweiß|schlosser|schlosserei|laserschneiden|lasertechnik"
    r"|zerspanung|cnc.?fertigung|maschinenbau|anlagenbau|fahrzeugbau"
    r"|edelstahl|stahlprofil|hohlprofil|metal.?fabricat|steel.?fabricat"
    r"|steel.?trad|steel.?tube|tube.?manufactur"
    r"|(^|[^a-zäöüß])(stahl|metall|steel|metal)([^a-zäöüß]|$))"
)
EXCLUSION = (
    r"(hotel|motel|hostel|restaurant|café|cafe|bäckerei|baeckerei"
    r"|friseur|kosmetik|nagelstudio|tattoo|zahnarzt|zahntechnik"
    r"|klinik|arztpraxis|augenlaser|laser.?tag|laser.?game|haarentfernung"
    r"|fitness|museum|schule|kindergarten|kirche|detektor|schlüsseldienst"
    r"|schluesseldienst|schrottplatz|baumarkt|druckerpatronen)"
)
NAME_RE = re.compile(INDUSTRIAL, re.I)
EXCLUDE_RE = re.compile(EXCLUSION, re.I)
# Deliberately narrower than all possible source rights: hold others until
# reviewed. Never turn absent or incompatible source licensing into approval.
PERMISSIVE = {"cdla-permissive-2.0": "CDLA-Permissive-2.0",
              "cdla-permissive-v2": "CDLA-Permissive-2.0"}


def page_bounds(page: int) -> tuple[int, int]:
    if type(page) is not int or not 0 <= page < MAX_PAGES:
        raise ValueError("Invalid DE discovery page")
    return page * MAX_PER_TILE, (page + 1) * MAX_PER_TILE


def tile_for(lon: float, lat: float) -> str:
    return f"{sum(lat >= split for split in LAT_BANDS)}-{sum(lon >= split for split in LON_BANDS)}"


def parse_place(row: tuple, release: str) -> dict | None:
    """Strictly bounded discovery data; never a legal name or verified role."""
    release = validated_release(release)
    if len(row) != 10:
        return None
    gers, label, website, category, dataset, license_id, lon, lat, confidence, country = row
    if country != COUNTRY or not isinstance(label, str):
        return None
    site = canonical_website(website)
    if site is None or category not in CATEGORIES | {HINT}:
        return None
    label = " ".join(label.split())
    if not 3 <= len(label) <= 180 or any(c in label for c in "@<>"):
        return None
    if EXCLUDE_RE.search(label) or (category == HINT and not NAME_RE.search(label)):
        return None
    if not isinstance(dataset, str) or not SOURCE.fullmatch(dataset):
        return None
    if not isinstance(license_id, str):
        return None
    license_value = PERMISSIVE.get(license_id.lower().replace(" ", "-"))
    if license_value is None:
        return None
    try:
        gers = str(uuid.UUID(str(gers)))
        lon, lat, confidence = float(lon), float(lat), float(confidence)
    except (ValueError, TypeError, OverflowError):
        return None
    if not all(math.isfinite(x) for x in (lon, lat, confidence)):
        return None
    if not (BOX[0] <= lon <= BOX[1] and BOX[2] <= lat <= BOX[3]
            and 0.75 <= confidence <= 1):
        return None
    domain, url = site
    return {
        "gers_id": gers, "domain": domain, "website": url,
        "discovery_label": label, "category_hint": category,
        "source_dataset": dataset, "source_license": license_value,
        "source_release": release, "country_hint": COUNTRY,
        "discovery_longitude": round(lon, 6), "discovery_latitude": round(lat, 6),
        "discovery_confidence": confidence, "search_tile": tile_for(lon, lat),
        "status": "research_only",
    }


# One bounded ranked query; all varying values are bound parameters.
# Country + bbox required, no extraction of emails, addresses or phone numbers.
QUERY = """
WITH scoped AS (
  SELECT id::VARCHAR AS gers, names.primary AS label, websites[1] AS website,
         CASE
           WHEN list_contains($categories,taxonomy.primary) THEN taxonomy.primary
           WHEN coalesce(list_has_any(taxonomy.hierarchy,$categories),false)
             THEN list_extract(list_intersect(taxonomy.hierarchy,$categories),1)
           WHEN coalesce(list_has_any(taxonomy.alternates,$categories),false)
             THEN list_extract(list_intersect(taxonomy.alternates,$categories),1)
           WHEN regexp_matches(lower(names.primary),$industry)
             THEN 'keyword_industrial_hint'
         END AS category,
         sources[1].dataset AS source_dataset,sources[1].license AS source_license,
         bbox.xmin AS lon,bbox.ymin AS lat,confidence,addresses[1].country AS country,
         CASE WHEN bbox.xmin < 8.1 THEN 0 WHEN bbox.xmin < 10.4 THEN 1
              WHEN bbox.xmin < 12.7 THEN 2 ELSE 3 END AS lon_tile,
         CASE WHEN bbox.ymin < 49.2 THEN 0 WHEN bbox.ymin < 51.2 THEN 1
              WHEN bbox.ymin < 53.2 THEN 2 ELSE 3 END AS lat_tile
  FROM read_parquet($path,hive_partitioning=true)
  WHERE bbox.xmin BETWEEN $west AND $east AND bbox.ymin BETWEEN $south AND $north
    AND addresses[1].country = 'DE'
    AND websites[1] IS NOT NULL AND names.primary IS NOT NULL
    AND confidence BETWEEN 0.75 AND 1.0
    AND coalesce(operating_status,'open') <> 'permanently_closed'
    AND NOT regexp_matches(lower(names.primary),$excluded)
    AND lower(replace(sources[1].license,' ','-')) IN ('cdla-permissive-2.0','cdla-permissive-v2')
), ranked AS (
  SELECT *,row_number() OVER (
    PARTITION BY lat_tile,lon_tile ORDER BY
      CASE WHEN category='keyword_industrial_hint' THEN 1 ELSE 0 END,
      confidence DESC,gers
  ) AS tile_rank FROM scoped WHERE category IS NOT NULL
)
SELECT gers,label,website,category,source_dataset,source_license,lon,lat,confidence,country
FROM ranked WHERE tile_rank > $low AND tile_rank <= $high
ORDER BY tile_rank,lat_tile,lon_tile
"""


def select_rows(con, path: str, page: int) -> list[tuple]:
    low, high = page_bounds(page)
    return con.execute(QUERY, {
        "path": path, "categories": sorted(CATEGORIES),
        "industry": INDUSTRIAL, "excluded": EXCLUSION,
        "west": BOX[0], "east": BOX[1], "south": BOX[2], "north": BOX[3],
        "low": low, "high": high,
    }).fetchall()


def query_places(release: str, page: int) -> list[tuple]:
    path = s3_path(release)
    page_bounds(page)
    import duckdb
    con = duckdb.connect(config={"threads": 2})
    try:
        con.execute("INSTALL httpfs; LOAD httpfs;")
        con.execute("SET s3_region='us-west-2';")
        con.execute("SET enable_progress_bar=false;")
        con.execute("SET memory_limit='3GB';")
        return select_rows(con, path, page)
    finally:
        con.close()


def audit(release: str, page: int, limit: int = 250) -> dict:
    release = validated_release(release)
    page_bounds(page)
    if type(limit) is not int or not 1 <= limit <= MAX_RAW:
        raise ValueError("Invalid DE audit limit")
    rows = query_places(release, page)
    if len(rows) > MAX_RAW:
        raise RuntimeError("DE scan exceeded geographic bounds")
    # Keep one representative pointer per domain; groups and entities are
    # not merged. Cross-catalog dedup and suppression are a later DB gate.
    unique = {}
    valid = 0
    for raw in rows:
        item = parse_place(raw, release)
        if item is None:
            continue
        valid += 1
        key = item["domain"]
        current = unique.get(key)
        if current is None or (
            item["category_hint"] != HINT, item["discovery_confidence"], item["gers_id"]
        ) > (
            current["category_hint"] != HINT, current["discovery_confidence"], current["gers_id"]
        ):
            unique[key] = item
    # Retain source scan order (interleaved tiles), not a geographic claim.
    candidates = list(unique.values())[:limit]
    return {
        "contract": "net-de-auto1-discovery-audit-v1",
        "country": COUNTRY, "release": release, "page": page,
        "accessed_at": datetime.now(timezone.utc).isoformat(),
        "attribution": "Overture Maps Foundation, overturemaps.org",
        "source": "https://docs.overturemaps.org/guides/places/",
        "observed_places": len(rows), "valid_places": valid,
        "unique_candidate_domains": len(unique),
        "returned_candidates": len(candidates),
        "tile_counts": {tile: sum(r["search_tile"] == tile for r in candidates)
                        for tile in sorted({r["search_tile"] for r in candidates})},
        "published": 0, "staged": 0, "first_party_required": True,
        "cross_catalog_dedup_required": True,
        "candidates": candidates,
    }


def cli() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--release")
    parser.add_argument("--page", type=int, default=0)
    parser.add_argument("--limit", type=int, default=250)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    release = resolve_latest_release() if args.release is None else validated_release(args.release)
    report = audit(release, args.page, args.limit)
    args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({k: v for k, v in report.items() if k != "candidates"}, sort_keys=True))


if __name__ == "__main__":
    cli()
