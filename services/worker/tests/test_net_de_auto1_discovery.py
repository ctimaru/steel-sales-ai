from unittest import TestCase
from unittest.mock import patch
from app import net_de_auto1_discovery as de
from app.net_ro_overture1_feed import RELEASE

def row(**overrides):
    data = dict(gers="00000000-0000-4000-8000-000000000001",
                label="Muster Stahlbau GmbH", website="https://muster-example.de/",
                category=de.HINT, dataset="test", license_id="CDLA-Permissive-2.0",
                lon=10.2, lat=51.2, confidence=.91, country="DE")
    data.update(overrides)
    return tuple(data.values())

class GermanyDiscovery(TestCase):
    def test_valid_german_hint_is_research_only(self):
        item = de.parse_place(row(), RELEASE)
        self.assertEqual(item["status"], "research_only")
        self.assertEqual(item["country_hint"], "DE")
        self.assertNotIn("legal_name", item)
        self.assertNotIn("role", item)

    def test_false_positives_and_invalid_sources(self):
        for bad in (dict(country="RO"), dict(lon=26), dict(confidence=.74),
                    dict(confidence=float("nan")), dict(license_id=None),
                    dict(license_id="ODbL"), dict(website="http://test.de"),
                    dict(website="https://facebook.com/foo"),
                    dict(label="Hotel Stahlbau"), dict(label="Stahlberg"),
                    dict(label="Laser Tag"), dict(category="restaurant")):
            with self.subTest(bad=bad):
                self.assertIsNone(de.parse_place(row(**bad), RELEASE))

    def test_tiles_and_pages(self):
        self.assertEqual(len({de.tile_for(x,y) for x in (6,9,11,14)
                              for y in (48,50,52,54)}),16)
        self.assertEqual(de.page_bounds(7),(1120,1280))
        for bad in (-1,8,True,1.5):
            with self.assertRaises(ValueError):
                de.page_bounds(bad)

    def test_audit_dedup_never_stages_or_publishes(self):
        with patch.object(de,"query_places",return_value=[
            row(),row(confidence=.99),row(country="AT"),
            row(website="https://another-example.de/", category="metal_fabricator")
        ]):
            result=de.audit(RELEASE,0,1)
        self.assertEqual(result["observed_places"],4)
        self.assertEqual(result["valid_places"],3)
        self.assertEqual(result["unique_candidate_domains"],2)
        self.assertEqual(result["returned_candidates"],1)
        self.assertEqual(result["candidates"][0]["discovery_confidence"],.99)
        self.assertEqual((result["staged"],result["published"]),(0,0))
