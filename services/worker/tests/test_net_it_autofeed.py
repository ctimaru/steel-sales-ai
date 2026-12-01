import unittest

from app.net_it_autofeed import select_items

HEAD = "domain,gers_id,area_bucket,overture_taxonomy,source_license,release"
GERS = "4d72bac6-6fd0-4220-bdb3-a728f782ce48"
RELEASE = "2026-11-18.0"
AUDIT = "https://github.com/ctimaru/steel-sales-ai/blob/" + "a" * 40 + "/services/worker/audits/test.csv"


def row(domain, category="metal_fabricator", license="CDLA-Permissive-2.0",
        gers=GERS, release=RELEASE):
    return f"{domain},{gers},lombardia,{category},{license},{release}"


class AutoFeedTest(unittest.TestCase):
    def test_filter_and_dedup(self):
        rows = [HEAD, row("valid.it"), row("valid.it"), row("known.it"),
                row("other.it", "school"), row("legno.it"),
                row("wrong.it", license="unknown"), row("bad.it", gers="bad"),
                row("sub.valid.it"), row("old.it", release="2026-10-01.0")]
        items = select_items(rows, release=RELEASE, audit_url=AUDIT,
                             known_domains=["known.it"])
        self.assertEqual([i["domain"] for i in items], ["valid.it"])
        self.assertEqual(items[0]["gers_id"], GERS)
        self.assertEqual(items[0]["evidence"], AUDIT)
        self.assertNotIn("legal_name", items[0])

    def test_conflicting_identity_excluded(self):
        rows = [HEAD, row("valid.it"),
                row("valid.it", gers="4d72bac6-6fd0-4220-bdb3-a728f782ce49")]
        self.assertEqual(select_items(rows, release=RELEASE, audit_url=AUDIT), [])

    def test_bounds_and_immutable_source(self):
        rows = [HEAD, row("b.it"), row("a.it")]
        self.assertEqual(len(select_items(rows, release=RELEASE,
                                          audit_url=AUDIT, limit=1)), 1)
        with self.assertRaises(ValueError):
            select_items(rows, release=RELEASE, audit_url=AUDIT, limit=251)
        with self.assertRaises(ValueError):
            select_items(rows, release=RELEASE, audit_url=AUDIT.replace("a"*40, "main"))

    def test_resume_and_shortlinks(self):
        rows = [HEAD, row("b.it"), row("a.it"), row("goo.gl"), row("bit.ly")]
        self.assertEqual([i["domain"] for i in select_items(
            rows, release=RELEASE, audit_url=AUDIT, after_domain="a.it")], ["b.it"])

    def test_regional_industrial_categories(self):
        rows = [HEAD, row("officina.it", "machine_shop").replace(",lombardia,", ",bergamo_tile,"),
                row("impianti.it", "industrial_equipment_manufacturer").replace(",lombardia,", ",brescia_tile,"),
                row("school.it", "school"), row("unknown.it").replace(",lombardia,", ",unknown_tile,")]
        items = select_items(rows, release=RELEASE, audit_url=AUDIT)
        self.assertEqual([i["domain"] for i in items], ["impianti.it", "officina.it"])
        self.assertEqual(items[0]["region_bucket"], "brescia_tile")
        self.assertNotIn("city", items[0])


def test_mass11_national_audit_20261130_is_fully_accepted():
    # NET-IT-AUTOFEED2: Overture 2026-11-18.0 national scans (MASS11 a/b/c)
    # merged into one audit; sub-region tiles mapped to their macro-region,
    # metal_supplier left out until the server whitelist accepts it.
    from pathlib import Path
    from app.net_it_autofeed import select_items, REGIONS, TAXONOMIES
    path = Path(__file__).resolve().parents[1] / "audits/net_it_mass11_national_20261130_gers.csv"
    lines = path.read_text().splitlines()
    assert len(lines) - 1 == 3184
    items, after = [], ""
    while True:
        batch = select_items(lines, release="2026-11-18.0", audit_url=AUDIT, after_domain=after)
        if not batch:
            break
        items += batch
        after = batch[-1]["domain"]
    assert len(items) == 3184
    assert {i["region_bucket"] for i in items} <= REGIONS
    assert {i["taxonomy"] for i in items} <= TAXONOMIES
    assert "metal_supplier" not in {i["taxonomy"] for i in items}
    dockerfile = (Path(__file__).resolve().parents[1] / "Dockerfile").read_text()
    assert "audits/net_it_mass11_national_20261130_gers.csv /app/audits/" in dockerfile


def test_metal_supplier_audit_20261130_is_accepted_on_both_sides():
    # NET-IT-AUTOFEED3: traders/stockholders (Overture metal_supplier) enter
    # the autofeed; the SQL whitelist and the client whitelist move together.
    from pathlib import Path
    from app.net_it_autofeed import select_items, TAXONOMIES
    root = Path(__file__).resolve().parents[1]
    lines = (root / "audits/net_it_mass11_metal_supplier_20261130_gers.csv").read_text().splitlines()
    items, after = [], ""
    while batch := select_items(lines, release="2026-11-18.0", audit_url=AUDIT, after_domain=after):
        items += batch
        after = batch[-1]["domain"]
    assert len(items) == len(lines) - 1 == 368
    assert {i["taxonomy"] for i in items} == {"metal_supplier"} and "metal_supplier" in TAXONOMIES
    sql = (root.parents[1] / "supabase/migrations/20261130160000_net_it_autofeed_metal_supplier.sql").read_text()
    assert "'turnery','metal_supplier'),false)" in sql
    assert "v_queue>=100 OR v_today+v_received>1000 OR v_queue+v_received>500" in sql
    assert "audits/net_it_mass11_metal_supplier_20261130_gers.csv /app/audits/" in (root / "Dockerfile").read_text()


def test_mass12_full_scan_audit_20261130_is_fully_accepted():
    # NET-IT-AUTOFEED4: uncapped Overture 2026-11-18.0 scan of the accepted
    # taxonomies; domains of earlier audits removed, metal_supplier audit included.
    import csv
    from pathlib import Path
    from app.net_it_autofeed import select_items, TAXONOMIES, REGIONS
    root = Path(__file__).resolve().parents[1]
    lines = (root / "audits/net_it_mass12_national_20261130_gers.csv").read_text().splitlines()
    items, after = [], ""
    while batch := select_items(lines, release="2026-11-18.0", audit_url=AUDIT, after_domain=after):
        items += batch
        after = batch[-1]["domain"]
    assert len(items) == len(lines) - 1 == 18896
    assert {i["taxonomy"] for i in items} <= TAXONOMIES
    earlier = set()
    for name in ("net_it_mass11_national_20261130_gers.csv", "net_it_lombardia1b_20261126_fresh_gers.csv",
                 "net_it_lombardia1i_20261126_fresh_gers.csv", "net_it_carp_mass11j_a_20261124_gers.csv"):
        earlier |= {r["domain"] for r in csv.DictReader((root / "audits" / name).open())}
    domains = {i["domain"] for i in items}
    assert not domains & earlier
    metal = {r["domain"] for r in csv.DictReader((root / "audits/net_it_mass11_metal_supplier_20261130_gers.csv").open())}
    assert metal <= domains
    assert (root / "audits/net_it_mass12_national_20261130_gers.csv").stat().st_size < 4 * 1024 * 1024
    assert "audits/net_it_mass12_national_20261130_gers.csv /app/audits/" in (root / "Dockerfile").read_text()
