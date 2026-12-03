"""NET-RESEARCH2.A offline regression. No network or AI provider calls."""
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from app.net_research1_pipeline import (
    model_input, queue_request, queue_items, record_request, record_outcome,
    research_company, research_links,
)
from app.net_research1_extract import validate_profile

COMPANY = {"id": "test-ro", "country_code": "RO", "name": "Synthetic Metal",
           "domain": "metal.example", "website_url": "https://metal.example/",
           "leased_until": "2026-12-03T17:00:00+00:00"}
TEXT = ("Fabricăm structuri metalice și componente din oțel. "
        "Debitare laser, sudură și îndoire pentru echipamente industriale. "
        "Turnover of 18 million lei. ISO 9001. Contact: info@metal.example. ") * 4
SUMMARY = ("Carpenteria metallica che realizza componenti in acciaio per apparecchiature "
           "industriali, con lavorazioni di taglio laser, saldatura e piegatura.")

class InternationalTest(unittest.IsolatedAsyncioTestCase):
    def test_opt_in_and_legacy_contract(self):
        self.assertEqual(queue_request(limit=20, publish=True, international=False),
                         ("net_research1_queue", {"p_max": 20, "p_pilot": False}, "net-research1-queue-v1"))
        self.assertEqual(queue_request(limit=5, publish=True, international=True),
                         ("net_research2_queue", {"p_max": 5}, "net-research2-queue-v1"))
        with self.assertRaises(ValueError):
            queue_request(limit=5, publish=False, international=True)

    def test_queue_requires_foreign_country_and_lease(self):
        contract = "net-research2-queue-v1"
        self.assertEqual(queue_items({"contract": contract, "items": [COMPANY]}, contract, international=True),
                         [COMPANY])
        for item in (dict(COMPANY, country_code="IT"), dict(COMPANY, country_code=None),
                     dict(COMPANY, leased_until=None), dict(COMPANY, domain="")):
            with self.assertRaises(RuntimeError):
                queue_items({"contract": contract, "items": [item]}, contract, international=True)

    def test_romanian_and_german_paths_same_domain_only(self):
        home = SimpleNamespace(url=COMPANY["website_url"], links=[
            "/contact", "/despre-noi", "/produse", "/prelucr%C4%83ri",
            "/%C3%BCber-uns", "/leistungen", "/qualit%C3%A4t",
            "https://external.example/produkte", "http://metal.example/unternehmen"])
        links = research_links(home, COMPANY["domain"], international=True)
        for path in ("/despre-noi", "/produse", "/prelucr", "/%C3%BCber-uns", "/leistungen", "/qualit"):
            self.assertTrue(any(path.lower() in link.lower() for link in links), (path, links))
        self.assertTrue(all(link.startswith("https://metal.example/") for link in links))
        self.assertNotIn("https://metal.example/despre-noi", research_links(home, COMPANY["domain"]))

    def test_financial_and_numeric_claims_are_removed(self):
        raw = {"summary": SUMMARY + " Il fatturato è di 18 milioni di lei.",
               "products": ["structuri metalice"], "revenue": {
                   "value": 18000000, "quote": "Turnover of 18 million lei."}}
        out = validate_profile(raw, [(COMPANY["website_url"], TEXT)], country_code="RO")
        self.assertEqual(out["summary"], SUMMARY)
        self.assertNotIn("revenue_band", out)
        self.assertNotIn("revenue", out["facts"])
        self.assertEqual(out["products"], ["Structuri metalice"])

    def test_record_contract_preserves_lease_and_actual_status(self):
        rpc, body = record_request(COMPANY, "researched", {"summary": SUMMARY},
                                   publish=True, international=True)
        self.assertEqual(rpc, "net_research2_record")
        self.assertEqual(body["p_leased_until"], COMPANY["leased_until"])
        self.assertEqual(body["p_country_code"], "RO")
        self.assertEqual(body["p_domain"], COMPANY["domain"])
        self.assertNotIn("p_publish", body)
        response = SimpleNamespace(status_code=200, json=lambda: {
            "contract": "net-research2-record-v1", "status": "kept_published"})
        self.assertEqual(record_outcome(response, "researched", international=True), "kept_published")
        self.assertEqual(record_outcome(SimpleNamespace(status_code=400), "researched", international=True),
                         "rejected_by_database")
        legacy, request = record_request({"id": "it"}, "researched", {}, publish=True, international=False)
        self.assertEqual(legacy, "net_research1_record")
        self.assertEqual(request, {"p_company_id": "it", "p_outcome": "researched",
                                   "p_profile": {}, "p_publish": True})

    async def test_canonical_https_port_preserved_in_sources(self):
        company = dict(COMPANY, website_url="https://metal.example:443/")
        reader = SimpleNamespace(model="synthetic", read=AsyncMock(return_value={
            "summary": SUMMARY, "products": ["structuri metalice"]}))
        home = SimpleNamespace(url=company["website_url"], text=TEXT, links=[])
        with patch("app.net_research1_pipeline._fetch_page", new=AsyncMock(return_value=home)):
            outcome, profile = await research_company(None, reader, company)
        self.assertEqual(outcome, "researched")
        self.assertEqual(profile["source_urls"], ["https://metal.example:443/"])

    async def test_synthetic_foreign_pipeline_no_real_calls(self):
        reader = SimpleNamespace(model="synthetic", read=AsyncMock(return_value={
            "summary": SUMMARY, "products": ["structuri metalice"], "certifications": ["ISO 9001"]}))
        home = SimpleNamespace(url=COMPANY["website_url"], text=TEXT, links=[])
        with patch("app.net_research1_pipeline._fetch_page", new=AsyncMock(return_value=home)):
            outcome, profile = await research_company(None, reader, COMPANY)
        self.assertEqual(outcome, "researched")
        self.assertEqual(profile["summary"], SUMMARY)
        self.assertEqual(profile["source_urls"], [COMPANY["website_url"]])
        self.assertNotIn("info@metal.example", reader.read.call_args.args[0])
        self.assertIn("Riassunto in italiano", model_input(COMPANY, [(COMPANY["website_url"], TEXT)]))


if __name__ == "__main__":
    unittest.main()
