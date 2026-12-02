"""Synthetic tests only: no internet, credentials, or database."""
import json
from unittest.mock import patch
import pytest
from app import net_de_auto1_reviewer as de

DOMAIN = "example-metal.test"
HOME = "https://" + DOMAIN + "/"
IMPRINT = HOME + "impressum"
TERMS = HOME + "agb"


def org(name="Muster Metall GmbH & Co. KG", country="Deutschland",
        description="Wir bieten Metallbau und Blechbearbeitung für die Industrie.",
        url=HOME):
    return {"@type": "Organization", "legalName": name, "url": url,
            "address": {"@type": "PostalAddress", "addressCountry": country},
            "description": description}


def page(*nodes):
    return '<script type="application/ld+json">' + json.dumps(
        {"@context": "https://schema.org", "@graph": nodes}) + '</script><p>Unternehmen</p>'


@pytest.mark.parametrize("role,description", [
    ("processor_service_provider", "Wir bieten Metallbau und Blechbearbeitung für die Industrie."),
    ("producer", "Wir sind Hersteller von Stahlrohren für industrielle Anwendungen."),
    ("trader_distributor", "Unser Unternehmen ist auf Stahlhandel und Großhandel mit Stahl spezialisiert."),
    ("end_user", "Unser Unternehmen fertigt Maschinen für die Industrie. Wir produzieren Maschinen."),
])
def test_german_roles(role, description):
    result = de.analyze([(HOME, page(org(description=description))),
                         (IMPRINT, "<h1>Impressum</h1><p>Kontaktinformationen</p>")], DOMAIN, set())
    assert result["outcome"] == "supported"
    assert result["role"] == role
    assert result["country_code"] == "DE"
    assert result["impressum_source_url"] == IMPRINT
    assert result["publication_eligible"] is False
    assert result["rights_attested"] is False


@pytest.mark.parametrize("node", [
    org(country="Österreich"), org(country="CH"), org(country=None),
    org(name="Muster Metall"), org(name="Max Muster e.K."),
    org(url="https://different.example/"),
    org(description="Wir stellen keine Stahlrohre her und verkaufen Holz."),
    org(description="Wir betreiben Stahlhandel und Metallbau für Unternehmen."),
    org(name="Impressum Muster GmbH"),
])
def test_insufficient_or_conflicting(node):
    assert de.analyze([(HOME, page(node))], DOMAIN, set()) == {"outcome": "insufficient_evidence"}


def test_group_and_foreign_country_conflicts():
    for other in (org(name="Andere Metall GmbH"), org(country="Austria")):
        assert de.analyze([(HOME, page(org(), other))], DOMAIN, set())["outcome"] == "insufficient_evidence"


def test_terms_are_never_rights():
    terms = "<h1>Allgemeine Geschäftsbedingungen</h1><p>" + "Lieferbedingungen für Geschäftskunden. " * 8 + "</p>"
    result = de.analyze([(HOME, page(org())), (TERMS, terms)], DOMAIN, {TERMS})
    assert result["terms_checked"] is True
    assert result["rights_attested"] is False
    restricted = de.analyze([(HOME, page(org())), (TERMS, terms + "<p>Automatisierte Datenextraktion ist untersagt.</p>")], DOMAIN, {TERMS})
    assert restricted["restriction_detected"] is True
    assert restricted["publication_eligible"] is False


def test_impressum_without_structured_company_is_not_identity():
    assert de.analyze([(IMPRINT, "<p>Impressum: Muster GmbH, Deutschland, Stahlbau.</p>")], DOMAIN, set())["outcome"] == "insufficient_evidence"


def test_per_hop_robots_and_offsite_redirect():
    with patch.object(de, "_robots_allows", side_effect=[True, False]) as rules, \
         patch.object(de, "_read_firstparty_bytes", return_value=(302, b"", HOME+"private")) as fetch, \
         patch.object(de.time, "sleep"):
        with pytest.raises(de.DiscoveryProblem):
            de.read_allowed_page(HOME, DOMAIN, {})
    assert rules.call_count == 2
    fetch.assert_called_once_with(HOME, DOMAIN)
    with patch.object(de, "_robots_allows", return_value=True), \
         patch.object(de, "_read_firstparty_bytes", return_value=(302, b"", "https://other.example/")) as fetch, \
         patch.object(de.time, "sleep"):
        with pytest.raises(de.DiscoveryProblem):
            de.read_allowed_page(HOME, DOMAIN, {})
    fetch.assert_called_once_with(HOME, DOMAIN)


def test_dry_run_and_bounded_parallel_run():
    with patch.object(de, "inspect", side_effect=AssertionError("network not allowed")):
        assert de.run([DOMAIN])["attempted"] == 0
    for invalid in (["foo.jimdo.com"], ["x..example"], [DOMAIN, DOMAIN],
                    ["127.0.0.1"], ["www.example.de"], []):
        with pytest.raises(ValueError):
            de.run(invalid)
    domains = [f"quota-{i}.example" for i in range(50)]
    with patch.object(de, "inspect", return_value={"outcome":"insufficient_evidence"}) as inspect, \
         patch.object(de.concurrent.futures, "ThreadPoolExecutor",
                      wraps=de.concurrent.futures.ThreadPoolExecutor) as pool:
        report = de.run(domains, fetch=True)
    pool.assert_called_once_with(max_workers=8)
    assert inspect.call_count == 50
    assert report["attempted"] == 50 and report["published"] == report["staged"] == 0
