"""MASS13: supplemental Italian Overture pointer inventory, NEVER live intake.

Reuse the accepted MASS12 transport and domain rules. Broader primary and
explicit alternate categories are discovery hints, not confirmed industrial
roles. The artifact intentionally has a different schema from AUTOFEED1.
"""
from __future__ import annotations

import csv
import json
import re
from collections import Counter
from pathlib import Path
from uuid import UUID

import duckdb
import overture_mass12_national as base

FOCUSED = frozenset({
    "automation_service", "b2b_industrial_and_machine_service",
    "metal_material_expert", "metal_plating_service", "hydraulic_equipment_supplier",
    "hydraulic_repair_service", "vehicle_parts_manufacturer", "auto_manufacturer",
    "vehicle_manufacturer", "aircraft_manufacturer", "boat_and_ship_manufacturer",
    "hardware_and_fastener_manufacturer", "industrial_spares_and_products_wholesaler",
    "welding_supply_store", "iron_and_steel_store", "b2b_equipment_maintenance_and_repair",
})
BROAD = frozenset({"manufacturer", "industrial_company", "commercial_industrial"})
ACCEPTED = frozenset(base.CATEGORIES)
COHORT_RANK = {"additional_primary": 0, "accepted_alternate": 1,
               "focused_new": 2, "broad_hold": 3}
FIELDS = ("domain", "gers_id", "area_bucket", "primary_taxonomy", "matched_taxonomy",
          "cohort", "source_license", "release")
EXTRA_BLOCK = frozenset({"tinyurl.com", "t.co", "lnkd.in", "ow.ly", "cutt.ly", "rb.gy"})


def classify(primary, alternates):
    if primary in ACCEPTED:
        return "additional_primary", primary
    hits = sorted(ACCEPTED.intersection(alternates or []))
    if hits:
        return "accepted_alternate", hits[0]
    if primary in FOCUSED:
        return "focused_new", primary
    if primary in BROAD:
        return "broad_hold", primary
    return None


def candidate_domains(websites):
    return sorted({d for value in (websites or []) if (d := base.domain_of(value))
                   and d not in EXTRA_BLOCK})


def previous_domains(audits):
    known = set()
    for path in sorted(audits.glob("net_it_*_gers.csv")):
        with path.open(encoding="utf-8", newline="") as stream:
            reader = csv.DictReader(stream)
            if "domain" not in (reader.fieldnames or []):
                raise ValueError(f"Unexpected historical audit: {path.name}")
            known.update(row["domain"].strip().lower() for row in reader if row.get("domain"))
    if not known:
        raise ValueError("No previous Italian audit pointers loaded")
    return known


def main():
    db = duckdb.connect(config={"threads": 2, "memory_limit": "1500MB"})
    for stmt in ("INSTALL httpfs", "LOAD httpfs", "SET s3_region='us-west-2'",
                 "SET http_timeout=120000"):
        db.execute(stmt)
    typ = db.execute("DESCRIBE SELECT taxonomy FROM read_parquet(?, hive_partitioning=1)",
                     [base.SOURCE]).fetchone()[1]
    alt_fields = [f for f in ("alternates", "alternate")
                  if re.search(r'\b' + f + r'"?\s+VARCHAR\[\]', typ, re.I)]
    if len(alt_fields) != 1:
        raise ValueError("Unexpected taxonomy alternate schema; no audit produced")
    alt = "taxonomy." + alt_fields[0]
    primary_filter = sorted(ACCEPTED | FOCUSED | BROAD)
    known = previous_domains(Path(__file__).resolve().parents[1] / "audits")
    selected = {}
    stats = Counter()
    for area, box in base.AREAS.items():
        # alt is selected from two literal schema field names, never supplied by source text.
        query = f"""SELECT id, taxonomy.primary, {alt}, websites, confidence,
                            CAST(sources AS JSON)::VARCHAR
                     FROM read_parquet(?, hive_partitioning=1)
                     WHERE bbox.xmin BETWEEN ? AND ? AND bbox.ymin BETWEEN ? AND ?
                       AND addresses[1].country='IT' AND list_count(websites)>0
                       AND (list_contains(?::VARCHAR[],taxonomy.primary)
                            OR list_has_any({alt},?::VARCHAR[]))"""
        rows = db.execute(query, [base.SOURCE, *box, primary_filter, sorted(ACCEPTED)]).fetchall()
        stats["rows_including_overlap"] += len(rows)
        area_new = 0
        for gers, primary, alternates, websites, confidence, raw_sources in rows:
            try:
                gers = str(UUID(str(gers)))
                licenses = {s.get("license") for s in json.loads(raw_sources or "[]")
                            if isinstance(s, dict)}
            except (TypeError, ValueError):
                stats["invalid_source"] += 1
                continue
            if licenses != {base.LICENSE}:
                stats["rights_excluded_rows"] += 1
                continue
            match = classify(primary, alternates)
            if not match:
                continue
            cohort, matched = match
            for domain in candidate_domains(websites):
                if domain in known:
                    stats["historical_audit_matches"] += 1
                    continue
                rank = (COHORT_RANK[cohort], -float(confidence or 0), gers, area, matched)
                record = (domain, gers, area, primary or "", matched, cohort, base.LICENSE, base.RELEASE)
                if domain not in selected:
                    area_new += 1
                if domain not in selected or rank < selected[domain][0]:
                    selected[domain] = (rank, record)
        print("MASS13_AREA=" + json.dumps({"area": area, "rows": len(rows),
                                         "new_distinct_pointers": area_new}), flush=True)
    out = Path("mass13-audit")
    out.mkdir(exist_ok=True)
    path = out / "net_it_mass13_pointer_inventory.csv"
    with path.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.writer(stream)
        writer.writerow(FIELDS)
        writer.writerows(selected[d][1] for d in sorted(selected))
    by_cohort = Counter(record[5] for _, record in selected.values())
    report = {"release": base.RELEASE, "previous_audit_domains": len(known),
              "distinct_pointers_not_in_repo_audits": len(selected),
              "cohorts": dict(by_cohort), "stats": dict(stats),
              "requires_live_server_dedup": True, "auto_intake": False,
              "supabase_writes": 0, "published": 0}
    (out / "report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print("MASS13_DISCOVERY=" + json.dumps(report), flush=True)


if __name__ == "__main__":
    main()
