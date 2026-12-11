from hashlib import sha256
from pathlib import Path

from app.net_it_autofeed import (
    MASS13_PHASE1_AUDIT, MASS13_PHASE1_TAXONOMIES, MASS13_PHASE2_AUDIT,
    MASS13_PHASE2_RELEASE, MASS13_PHASE2_TAXONOMIES, TAXONOMIES, select_items,
)

ROOT = Path(__file__).resolve().parents[1]
PATH = ROOT / "audits/net_it_mass13_phase2_20261211_gers.csv"


def test_phase2_immutable_audit_and_complete_cursor():
    raw = PATH.read_bytes()
    assert sha256(raw).hexdigest() == "006a079ff7d2b4c5e33b74575275d60d62ac8b04ee2c039225fcb4602203211f"
    lines = raw.decode("ascii").splitlines()
    items, after = [], ""
    for _ in range(5):
        batch = select_items(lines, release=MASS13_PHASE2_RELEASE, audit_url=MASS13_PHASE2_AUDIT, after_domain=after)
        if not batch:
            break
        assert len(batch) <= 250
        items.extend(batch)
        after = batch[-1]["domain"]
    assert len(items) == len(lines) - 1 == 843
    domains = [i["domain"] for i in items]
    assert domains == sorted(set(domains))
    assert (domains[0], domains[-1]) == ("2pl.it", "zydra.it")
    assert {i["taxonomy"] for i in items} == MASS13_PHASE2_TAXONOMIES
    assert not MASS13_PHASE2_TAXONOMIES & (TAXONOMIES | MASS13_PHASE1_TAXONOMIES)
    assert all("legal_name" not in i and "city" not in i for i in items)
    assert not select_items(lines, release=MASS13_PHASE2_RELEASE, audit_url=MASS13_PHASE2_AUDIT, after_domain=after)
    assert not select_items(lines, release=MASS13_PHASE2_RELEASE, audit_url=MASS13_PHASE1_AUDIT)
    assert not select_items(lines, release=MASS13_PHASE2_RELEASE, audit_url=MASS13_PHASE2_AUDIT.replace("cd4bb60b33ebf289ffe81c16333051c6e791c8f1", "a" * 40))
    assert not select_items(lines, release="2026-12-01.0", audit_url=MASS13_PHASE2_AUDIT)
    assert select_items(lines, release=MASS13_PHASE2_RELEASE, audit_url=MASS13_PHASE2_AUDIT, known_domains=[domains[0]])[0]["domain"] == domains[1]
    assert "audits/net_it_mass13_phase2_20261211_gers.csv /app/audits/" in (ROOT / "Dockerfile").read_text()


def test_phase2_does_not_admit_held_or_phase1_categories():
    head = "domain,gers_id,area_bucket,overture_taxonomy,source_license,release"
    for category in ("manufacturer", "industrial_company", "commercial_industrial", "automation_service", "school", *MASS13_PHASE1_TAXONOMIES):
        row = f"example.it,4d72bac6-6fd0-4220-bdb3-a728f782ce48,lombardia,{category},CDLA-Permissive-2.0,2026-11-18.0"
        assert select_items([head,row], release=MASS13_PHASE2_RELEASE, audit_url=MASS13_PHASE2_AUDIT) == []
