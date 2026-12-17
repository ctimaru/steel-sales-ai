"""NET-IT-MASS12: full (uncapped) Overture Places scan of Italian steel-chain sites.

MASS11 read only small slices per tile (LIMIT ~2,000, keep 85-175). This scan
reads every Italian place with a website in the taxonomies the SEED1 autofeed
accepts, across the ten macro-region search boxes, and keeps every
CDLA-Permissive-2.0 website pointer. Read-only: no Supabase writes, no
publication. Boxes are search areas, never company locations; overlaps are
deduplicated by domain. Output files stay under the autofeed 4 MiB limit.
"""
from __future__ import annotations

import csv
import json
import re
from pathlib import Path
from urllib.parse import urlsplit

import duckdb

RELEASE = "2026-11-18.0"
SOURCE = ("s3://overturemaps-us-west-2/release/" + RELEASE
          + "/theme=places/type=place/*.parquet")
LICENSE = "CDLA-Permissive-2.0"
# Same labels as the autofeed REGIONS whitelist (client and SQL).
AREAS = {
    "nord_ovest": (6.60, 9.55, 43.90, 46.75),
    "lombardia": (8.65, 10.95, 44.85, 46.65),
    "nord_est": (10.30, 13.90, 44.75, 46.75),
    "emilia_romagna": (9.10, 12.85, 43.65, 45.35),
    "toscana_umbria_marche": (9.35, 13.85, 42.15, 44.45),
    "lazio_abruzzo_molise": (11.50, 15.25, 40.80, 43.05),
    "campania_puglia": (13.35, 18.65, 39.70, 41.90),
    "basilicata_calabria": (14.45, 17.75, 37.75, 40.80),
    "sicilia": (12.25, 15.85, 36.45, 38.60),
    "sardegna": (8.00, 9.95, 38.70, 41.40),
}
# Exactly the taxonomies the autofeed accepts (NET-IT-AUTOFEED3).
CATEGORIES = (
    "metal_fabricator", "iron_fabricator", "steel_fabricator", "welder",
    "laser_cutting_service", "sheet_metal_contractor", "sheet_metal_fabricator",
    "machine_shop", "industrial_equipment_manufacturer",
    "machinery_and_tool_manufacturer", "turnery", "metal_supplier",
)
DOMAIN = re.compile(r"^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.[a-z]{2,24}$")
EXCLUDED = re.compile(r"legno|infissi|serrament|falegnam|ferrament|autoofficina|porte-corazzate")
REJECT = frozenset((
    "facebook.com", "instagram.com", "linkedin.com", "youtube.com", "google.com",
    "google.it", "wikipedia.org", "paginegialle.it", "europages.com", "kompass.com",
    "tiktok.com", "x.com", "weebly.com", "jimdo.com", "wixsite.com", "blogspot.com",
    "wordpress.com", "business.site", "myadj.it", "goo.gl", "bit.ly", "linktr.ee",
))
MAX_FILE_BYTES = 3_900_000
FIELDS = ("domain", "gers_id", "area_bucket", "overture_taxonomy", "source_license", "release")


def domain_of(value: str) -> str | None:
    try:
        p = urlsplit(str(value).strip())
        if p.scheme not in ("http", "https") or p.username or p.password or p.port:
            return None
        host = (p.hostname or "").lower().removeprefix("www.")
    except (TypeError, ValueError):
        return None
    if (not DOMAIN.fullmatch(host) or EXCLUDED.search(host)
            or any(host == r or host.endswith("." + r) for r in REJECT)):
        return None
    return host


def collect(db, label: str, box: tuple) -> tuple[list[dict], dict]:
    rows = db.execute(
        """SELECT id, taxonomy.primary, websites, confidence, CAST(sources AS JSON)::VARCHAR
           FROM read_parquet(?, hive_partitioning=1)
           WHERE bbox.xmin BETWEEN ? AND ? AND bbox.ymin BETWEEN ? AND ?
             AND addresses[1].country='IT' AND list_count(websites)>0
             AND taxonomy.primary IN (""" + ",".join("?" for _ in CATEGORIES) + ")",
        [SOURCE, *box, *CATEGORIES]).fetchall()
    found, rights = [], 0
    for gers, category, websites, confidence, sources_json in rows:
        try:
            licenses = {s.get("license") for s in json.loads(sources_json or "[]") if isinstance(s, dict)}
        except (TypeError, ValueError):
            continue
        if licenses != {LICENSE}:
            rights += 1
            continue
        domain = next((d for d in map(domain_of, websites or []) if d), None)
        if domain:
            found.append(dict(domain=domain, gers=str(gers), area=label,
                              category=str(category), confidence=float(confidence or 0)))
    return found, dict(area=label, scanned=len(rows), rights_excluded=rights, kept=len(found))


def main() -> None:
    db = duckdb.connect(config={"threads": 2, "memory_limit": "1500MB"})
    for stmt in ("INSTALL httpfs", "LOAD httpfs", "SET s3_region='us-west-2'", "SET http_timeout=120000"):
        db.execute(stmt)
    leads, report = {}, []
    for label, box in AREAS.items():
        found, stats = collect(db, label, box)
        report.append(stats)
        print("MASS12_AREA=" + json.dumps(stats), flush=True)
        for item in found:
            old = leads.get(item["domain"])
            if old is None or item["confidence"] > old["confidence"]:
                leads[item["domain"]] = item
    base = Path(__file__).resolve().parents[1] / "audits"
    base.mkdir(parents=True, exist_ok=True)
    files, part, size, writer, handle = [], 0, 0, None, None
    for domain in sorted(leads):
        x = leads[domain]
        line = ",".join((domain, x["gers"], x["area"], x["category"], LICENSE, RELEASE)) + "\n"
        if writer is None or size + len(line) > MAX_FILE_BYTES:
            if handle:
                handle.close()
            part += 1
            path = base / f"net_it_mass12_national_20261130_part{part}_gers.csv"
            files.append(str(path.relative_to(base.parent)))
            handle = path.open("w", encoding="utf-8", newline="")
            header = ",".join(FIELDS) + "\n"
            handle.write(header)
            size, writer = len(header), True
        handle.write(line)
        size += len(line)
    if handle:
        handle.close()
    print("MASS12_DISCOVERY=" + json.dumps(dict(
        release=RELEASE, source_license=LICENSE, distinct_domains=len(leads),
        by_category={c: sum(1 for x in leads.values() if x["category"] == c) for c in CATEGORIES},
        areas=report, files=files, supabase_writes=0, published=0,
        requires_live_server_dedup=True), separators=(",", ":")))


if __name__ == "__main__":
    main()
