"""No live sites or database in these tests."""
import json
from unittest.mock import patch
import pytest

from app import net_ro_auto1_reviewer as ro

DOMAIN = "example-metal.test"
HOME = "https://" + DOMAIN + "/"
TERMS = HOME + "termeni"
TERMS_HTML = ("<p>Termeni si conditii. Informatii generale privind activitatea "
              "societatii si programul de lucru. Informatii privind livrarea "
              "si modalitatea de solutionare a solicitarilor comerciale.</p>")


def organization(name="ATELIER EXEMPLU SRL", country="Romania",
                 description="Oferim servicii de prelucrare metal si debitare metal pentru industrie.",
                 url=HOME):
    return {"@type": "Organization", "legalName": name,
            "url": url, "address": {"@type": "PostalAddress", "addressCountry": country},
            "description": description}


def page(*nodes):
    return '<script type="application/ld+json">' + json.dumps(
        {"@context": "https://schema.org", "@graph": nodes}) + '</script><p>Atelier</p>'


def test_strict_same_domain_organization_and_country():
    result = ro.analyze([(HOME, page(organization())), (TERMS, TERMS_HTML)], DOMAIN, {TERMS})
    assert result["outcome"] == "supported"
    assert result["legal_name"] == "ATELIER EXEMPLU SRL"
    assert result["role"] == "processor_service_provider"
    assert result["terms_checked"] is True
    assert result["restriction_detected"] is False
    assert result["terms_source_url"] == TERMS
    assert "rights_checked" not in result
    assert "published" not in result


@pytest.mark.parametrize("node", [
    organization(country="Italy"),
    organization(name="Atelier Exemplu"),
    organization(url="https://other.example/"),
    organization(description="Nu producem tevi de otel, oferim produse de lemn."),
    organization(description="Producem tevi de otel si comercializam tevi si tabla."),
    organization(name="Copyright ATELIER EXEMPLU SRL"),
])
def test_never_promote_conflicting_or_ambiguous_evidence(node):
    assert ro.analyze([(HOME, page(node))], DOMAIN, set()) == {"outcome": "insufficient_evidence"}


def test_group_identity_conflict_and_foreign_country_conflict():
    for other in (organization(name="ALTA SOCIETATE SRL"),
                  organization(country="France")):
        result = ro.analyze([(HOME, page(organization(), other))], DOMAIN, set())
        assert result["outcome"] == "insufficient_evidence"


def test_restricted_terms_and_absent_terms_are_not_rights():
    base = [(HOME, page(organization()))]
    absent = ro.analyze(base, DOMAIN, set())
    assert absent["terms_checked"] is False
    restricted = ro.analyze(base + [(TERMS, TERMS_HTML + "<p>Extragerea automata este interzisa.</p>")], DOMAIN, {TERMS})
    assert restricted["restriction_detected"] is True
    fake_terms = ro.analyze(base + [(TERMS, "<p>" + "Unrelated text " * 20 + "</p>")], DOMAIN, {TERMS})
    assert fake_terms["terms_checked"] is False


def test_never_fetch_robots_denied_redirect():
    redirect = HOME + "private"
    with patch.object(ro, "_robots_allows", side_effect=[True, False]) as rules, \
         patch.object(ro, "_read_firstparty_bytes", return_value=(302, b"", redirect)) as fetch, \
         patch.object(ro.time, "sleep"):
        with pytest.raises(ro.DiscoveryProblem):
            ro.read_allowed_page(HOME, DOMAIN, {})
    assert rules.call_count == 2
    fetch.assert_called_once_with(HOME, DOMAIN)


def test_dry_run_never_requires_credentials_or_calls_remote():
    with patch.object(ro, "rpc", side_effect=AssertionError("network not allowed")):
        assert ro.run(persist=False)["published"] == 0
        with pytest.raises(ValueError):
            ro.run(limit=51)
