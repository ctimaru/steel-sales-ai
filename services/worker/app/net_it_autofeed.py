"""Select Overture website pointers for a separately authorized SEED1 source.

No company identity, publication, source registration or credentials here.
The server must independently enforce source authorization, policy, deduplication,
queue limits and atomic provenance. Geographic buckets are not company addresses.
"""
from __future__ import annotations

import csv
import re
from collections.abc import Iterable
from uuid import UUID

LICENSE = "CDLA-Permissive-2.0"
MAX_LOT = 250
SOURCE_URL = "https://docs.overturemaps.org/guides/places/#sss-autofeed-v1"
TAXONOMIES = frozenset({
    "metal_fabricator", "iron_fabricator", "steel_fabricator", "welder",
    "laser_cutting_service", "sheet_metal_contractor", "sheet_metal_fabricator",
    "machine_shop", "industrial_equipment_manufacturer", "machinery_and_tool_manufacturer", "turnery",
    # NET-IT-AUTOFEED3: steel and metal traders/stockholders (commercio acciai).
    "metal_supplier",
})
# Only the exact reviewed MASS13 phase-1 audit may use these additional
# discovery hints; they never imply a verified company or industrial role.
MASS13_PHASE1_AUDIT = "https://github.com/ctimaru/steel-sales-ai/blob/1d814e0adc9723b5bcf49e6f992da7824068ca31/services/worker/audits/net_it_mass13_phase1_20261205_gers.csv"
MASS13_PHASE1_RELEASE = "2026-11-18.0"
MASS13_PHASE1_TAXONOMIES = frozenset({
    "b2b_industrial_and_machine_service",
    "metal_material_expert",
    "metal_plating_service",
    "welding_supply_store",
    "industrial_spares_and_products_wholesaler",
    "iron_and_steel_store",
    "hardware_and_fastener_manufacturer",
    "vehicle_parts_manufacturer",
})
# Phase 2 is bound to the exact reconciled, immutable audit; no broad categories.
MASS13_PHASE2_AUDIT = "https://github.com/ctimaru/steel-sales-ai/blob/cd4bb60b33ebf289ffe81c16333051c6e791c8f1/services/worker/audits/net_it_mass13_phase2_20261211_gers.csv"
MASS13_PHASE2_RELEASE = "2026-11-18.0"
MASS13_PHASE2_TAXONOMIES = frozenset({
    "auto_manufacturer",
    "hydraulic_equipment_supplier",
    "aircraft_manufacturer",
    "hydraulic_repair_service",
    "b2b_equipment_maintenance_and_repair",
    "boat_and_ship_manufacturer",
    "vehicle_manufacturer",
})
REGIONS = frozenset({
    "nord_ovest", "lombardia", "nord_est", "emilia_romagna",
    "toscana_umbria_marche", "lazio_abruzzo_molise", "campania_puglia",
    "basilicata_calabria", "sicilia", "sardegna", "bergamo_tile", "brescia_tile",
    "milano_tile", "monza_brianza_tile", "lecco_tile",
})
DOMAIN = re.compile(r"^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.[a-z]{2,24}$")
RELEASE = re.compile(r"^20\d{2}-\d{2}-\d{2}\.\d+$")
AUDIT = re.compile(
    r"^https://github\.com/ctimaru/steel-sales-ai/blob/[0-9a-f]{40}/"
    r"services/worker/audits/[A-Za-z0-9_.-]+\.csv$"
)
EXCLUDED = re.compile(
    r"legno|infissi|serrament|falegnam|ferrament|autoofficina|porte-corazzate"
)
BLOCKED = frozenset({
    "facebook.com", "linkedin.com", "instagram.com", "youtube.com",
    "google.com", "google.it", "paginegialle.it", "europages.com",
    "kompass.com", "wordpress.com", "wixsite.com", "blogspot.com",
    "goo.gl", "bit.ly", "tinyurl.com", "t.co", "lnkd.in", "ow.ly", "cutt.ly", "rb.gy", "linktr.ee",
})


def select_items(lines: Iterable[str], *, release: str, audit_url: str,
                 known_domains: Iterable[str] = (), limit: int = MAX_LOT,
                 after_domain: str = ""
                 ) -> list[dict[str, str]]:
    """Return strict, deduplicated pointers, never verified companies.

    known_domains is an optimization, not an authority: dedup must run again
    in the transactional server intake. Only an immutable repo audit is accepted.
    """
    if not 1 <= limit <= MAX_LOT or not RELEASE.fullmatch(release):
        raise ValueError("invalid release or batch limit")
    if after_domain and not DOMAIN.fullmatch(after_domain):
        raise ValueError("invalid audit cursor")
    if not AUDIT.fullmatch(audit_url):
        raise ValueError("immutable audit URL required")
    known = {str(d).strip().lower() for d in known_domains}
    fields = ("domain", "gers_id", "area_bucket", "overture_taxonomy",
              "source_license", "release")
    reader = csv.DictReader(lines)
    if tuple(reader.fieldnames or ()) != fields:
        raise ValueError("unexpected audit schema")
    found: dict[str, dict[str, str]] = {}
    conflicting: set[str] = set()
    for row in reader:
        if None in row or any(row.get(key) is None for key in fields):
            raise ValueError("malformed audit row")
        domain = row["domain"].strip().lower()
        if (not DOMAIN.fullmatch(domain) or domain in known or domain in BLOCKED
                or EXCLUDED.search(domain)
                or row["source_license"] != LICENSE or row["release"] != release
                or row["area_bucket"] not in REGIONS
                or (row["overture_taxonomy"] not in TAXONOMIES
                    and not (audit_url == MASS13_PHASE1_AUDIT
                             and release == MASS13_PHASE1_RELEASE
                             and row["overture_taxonomy"] in MASS13_PHASE1_TAXONOMIES)
                    and not (audit_url == MASS13_PHASE2_AUDIT
                             and release == MASS13_PHASE2_RELEASE
                             and row["overture_taxonomy"] in MASS13_PHASE2_TAXONOMIES))):
            continue
        try:
            gers = str(UUID(row["gers_id"]))
        except (ValueError, AttributeError):
            continue
        item = {
            "domain": domain, "url": f"https://{domain}/", "evidence": audit_url,
            "gers_id": gers, "release": release, "source_license": LICENSE,
            "region_bucket": row["area_bucket"], "taxonomy": row["overture_taxonomy"],
        }
        if domain in found and found[domain]["gers_id"] != gers:
            conflicting.add(domain)
        found.setdefault(domain, item)
    return [found[d] for d in sorted(found) if d not in conflicting and d > after_domain][:limit]
