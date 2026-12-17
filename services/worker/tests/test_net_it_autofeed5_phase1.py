from pathlib import Path

from app.net_it_autofeed import (
    MASS13_PHASE1_AUDIT, MASS13_PHASE1_RELEASE, MASS13_PHASE1_TAXONOMIES,
    TAXONOMIES, select_items,
)


def test_mass13_phase1_exact_audit_only():
    root = Path(__file__).resolve().parents[1]
    path = root / "audits/net_it_mass13_phase1_20261205_gers.csv"
    lines = path.read_text().splitlines()
    items, after = [], ""
    while True:
        batch = select_items(lines, release=MASS13_PHASE1_RELEASE,
                             audit_url=MASS13_PHASE1_AUDIT, after_domain=after)
        if not batch:
            break
        items.extend(batch)
        after = batch[-1]["domain"]
    assert len(items) == len(lines) - 1 == 1212
    assert len({i["domain"] for i in items}) == 1212
    assert [i["domain"] for i in items] == sorted(i["domain"] for i in items)
    assert {i["taxonomy"] for i in items} == MASS13_PHASE1_TAXONOMIES
    assert not MASS13_PHASE1_TAXONOMIES & TAXONOMIES
    assert all("legal_name" not in i and "city" not in i for i in items)
    assert not select_items(lines, release=MASS13_PHASE1_RELEASE,
                            audit_url=MASS13_PHASE1_AUDIT.replace("1d814e0adc9723b5bcf49e6f992da7824068ca31", "a" * 40))
    assert not select_items(lines, release="2026-12-01.0", audit_url=MASS13_PHASE1_AUDIT)
    assert select_items(lines, release=MASS13_PHASE1_RELEASE, audit_url=MASS13_PHASE1_AUDIT, known_domains=[items[0]["domain"]])[0]["domain"] != items[0]["domain"]
    assert "audits/net_it_mass13_phase1_20261205_gers.csv /app/audits/" in (root / "Dockerfile").read_text()


def test_mass13_does_not_admit_broad_or_automation_categories():
    head = "domain,gers_id,area_bucket,overture_taxonomy,source_license,release"
    for category in ("manufacturer", "industrial_company", "commercial_industrial", "automation_service", "school"):
        row = f"example.it,4d72bac6-6fd0-4220-bdb3-a728f782ce48,lombardia,{category},CDLA-Permissive-2.0,2026-11-18.0"
        assert select_items([head,row], release=MASS13_PHASE1_RELEASE, audit_url=MASS13_PHASE1_AUDIT) == []
