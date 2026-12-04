"""D1: translate source-backed EU pointers to existing national intake contracts.

Offline preparation only. No DB writes, credentials, site fetching, national
claims or publication. D2 must persist original evidence and execute the
national intake and C2 settlement in one authorized database transaction.
"""
from __future__ import annotations

import math
import unicodedata

from app.net_eu_engine1_overture import build_complete_report, parse_pointer

CONTRACT = "net-eu-national-adapter-evidence-v1"
BASE_CATEGORIES = {
    "metal_fabricator", "sheet_metal_fabricator", "metal_supplier",
    "steel_mill", "steel_supplier", "machine_shop", "welding_service",
    "metal_processing", "metalworking",
}
CATEGORY_MAP = {category: category for category in BASE_CATEGORIES}
CATEGORY_MAP.update({
    "iron_fabricator": "metal_fabricator",
    "steel_fabricator": "metal_fabricator",
    "welder": "welding_service",
    "laser_cutting_service": "metal_processing",
    "sheet_metal_contractor": "sheet_metal_fabricator",
    "turnery": "machine_shop",
    "industrial_equipment_manufacturer": "metalworking",
    "machinery_and_tool_manufacturer": "metalworking",
})


def source_label(value):
    """Preserve the actual source label; reject ambiguous/unsafe/missing ones."""
    if not isinstance(value, str):
        return None
    if any(c in value for c in "@<>") or any(
        unicodedata.category(c).startswith("C") for c in value
    ):
        return None
    label = value.strip()
    return label if 3 <= len(label) <= 180 else None


def prepare_payload(pointer, raw, plan):
    """Require the original query row to match the complete C1 pointer exactly."""
    if len(raw) != 11 or parse_pointer(raw[:10], plan) != pointer:
        return None
    category = CATEGORY_MAP.get(pointer["category_hint"])
    if category is None:
        return None
    lon, lat = float(raw[6]), float(raw[7])
    if not all(math.isfinite(x) for x in (lon, lat)):
        return None
    shared = {
        "gers_id": pointer["gers_id"],
        "domain": pointer["domain"],
        "website": pointer["website"],
        "source_dataset": pointer["source_dataset"],
    }
    if plan.country == "DE":
        return {
            **shared,
            "category_hint": category,
            "source_license": pointer["source_license"],
            "source_release": pointer["source_release"],
            "country_hint": "DE",
            "discovery_longitude": lon,
            "discovery_latitude": lat,
            "discovery_confidence": pointer["discovery_confidence"],
            "status": "research_only",
        }
    if plan.country == "RO":
        label = source_label(raw[10])
        if label is None:
            return None
        return {
            **shared, "label": label, "category": category,
            "license": pointer["source_license"], "country": "RO",
            "longitude": lon, "latitude": lat,
            "confidence": pointer["discovery_confidence"],
        }
    return None


def prepare_window(rows, plan):
    """Prepare a bounded paired manifest for offline/shadow comparison.

    All candidate identity conflicts remain in the original C1 manifest.
    For a single identity, disagreeing raw coordinates, source metadata or
    labels are also held rather than choosing an arbitrary national payload.
    """
    if len(rows) > plan.maximum_rows or any(len(row) != 11 for row in rows):
        raise ValueError("Expected bounded original Overture evidence rows")
    report = build_complete_report([row[:10] for row in rows], plan)
    by_identity = {}
    for raw in rows:
        pointer = parse_pointer(raw[:10], plan)
        if pointer is not None:
            key = (pointer["domain"], pointer["gers_id"])
            by_identity.setdefault(key, []).append((pointer, raw))
    prepared = []
    held = []
    for pointer in report["candidates"]:
        key = (pointer["domain"], pointer["gers_id"])
        observed = by_identity[key]
        payloads = [prepare_payload(pointer, raw, plan)
                    if candidate == pointer else None
                    for candidate, raw in observed]
        first = payloads[0]
        if first is None or any(payload != first for payload in payloads):
            held.append({
                "domain": key[0], "gers_id": key[1],
                "reason": "missing_or_conflicting_source_evidence",
            })
            continue
        prepared.append({
            "pointer": pointer,
            "national_payload": first,
            "source_taxonomy": pointer["category_hint"],
            "target_contract": "net-de-auto1-b-review-v1" if plan.country == "DE"
                else "net-ro-overture1-v1",
        })
    return {
        "contract": CONTRACT,
        "checkpoint_key": report["checkpoint_key"],
        "country": plan.country,
        "release": plan.release,
        "c1_report": report,
        "prepared": prepared,
        "held_for_adapter": held,
        "national_writes": 0,
        "published": 0,
        "requires_atomic_handoff": True,
    }
