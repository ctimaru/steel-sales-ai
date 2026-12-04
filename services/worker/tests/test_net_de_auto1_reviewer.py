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


# C2: corporate legal notice and actual editorial prose, not generic keywords.
NOTICE = ("<h1>Impressum</h1><p>Firma: Muster Metall GmbH<br>"
          "Musterstraße 10<br>12345 Musterstadt<br>Deutschland</p>"
          "<p>Handelsregister: HRB 12345</p>")

@pytest.mark.parametrize("role,prose", [
    ("processor_service_provider","Wir bieten Metallbau und Blechbearbeitung für die Industrie."),
    ("producer","Wir produzieren Stahlrohre für industrielle Anwendungen."),
    ("trader_distributor","Wir handeln mit Stahlrohren und Stahlprofilen."),
    ("end_user","Wir fertigen Maschinen für industrielle Anwendungen."),
])
def test_visible_impressum_and_editorial_activity(role,prose):
    result=de.analyze([(HOME,"<main><p>"+prose+"</p></main>"),(IMPRINT,NOTICE)],DOMAIN,set())
    assert result["outcome"]=="supported" and result["role"]==role
    assert result["legal_name"]=="Muster Metall GmbH"
    assert result["source_url"]==HOME and result["impressum_source_url"]==IMPRINT
    assert result["publication_eligible"] is False and result["rights_attested"] is False

@pytest.mark.parametrize("notice,html",[
    (NOTICE.replace("Deutschland","Österreich"),"<p>Wir bieten Metallbau für Unternehmen.</p>"),
    (NOTICE.replace("Handelsregister: HRB 12345","Kontakt"),"<p>Wir bieten Metallbau für Unternehmen.</p>"),
    (NOTICE+"<p>Andere Stahl GmbH</p>","<p>Wir bieten Metallbau für Unternehmen.</p>"),
    (NOTICE,"<nav><p>Wir bieten Metallbau für Unternehmen.</p></nav>"),
    (NOTICE,"<p>Wir bieten keinen Metallbau für Unternehmen.</p>"),
    (NOTICE,"<p>Wir arbeiten mit Herstellern von Stahlrohren.</p>"),
    (NOTICE,"<p>Wir bieten Metallbau für Unternehmen.</p><p>Wir handeln mit Stahlrohren.</p>"),
])
def test_visible_fallback_rejects_missing_or_conflicting_proof(notice,html):
    assert de.analyze([(HOME,html),(IMPRINT,notice)],DOMAIN,set())=={"outcome":"insufficient_evidence"}

def test_visible_notice_does_not_override_foreign_structured_identity():
    assert de.analyze([(HOME,page(org(country="Austria"))+"<p>Wir bieten Metallbau an.</p>"),
                       (IMPRINT,NOTICE)],DOMAIN,set())=={"outcome":"insufficient_evidence"}

def test_prioritize_impressum_terms_and_activity():
    urls=[HOME+x for x in ("impressum","impressum-2","agb","agb-2","leistungen")]
    picked=de.prioritized_links(urls)
    assert len(picked)==3 and IMPRINT in picked and TERMS in picked and HOME+"leistungen" in picked


# Integration regression: German legal notices do not always spell out the country.
DOMESTIC_NOTICE=NOTICE.replace("<br>Deutschland","").replace(
    "<p>Handelsregister: HRB 12345</p>",
    "<p>Handelsregister: HRB 12345<br>Registergericht: Amtsgericht Musterstadt</p>"
    "<p>Umsatzsteuer-Identifikationsnummer<br>DE 123 456 789</p>")

@pytest.mark.parametrize("role,prose",[
    ("processor_service_provider","Unser Leistungsspektrum umfasst Blechbearbeitung und Rohrlaserschneiden."),
    ("processor_service_provider","Hier können wir in Stahl und Edelstahl jede Kontur schneiden."),
    ("processor_service_provider","Muster Metall GmbH bietet Metallbearbeitung für die Industrie."),
    ("producer","Wir stellen Stahlrohre her."),
    ("trader_distributor","Unser Leistungsspektrum umfasst Stahlhandel und Rohrhandel."),
    ("end_user","Unser Unternehmen fertigt Landmaschinen."),
])
def test_corroborated_domestic_notice_and_editorial_assertions(role,prose):
    result=de.analyze([(HOME,"<main><p>"+prose+"</p></main>"),(IMPRINT,DOMESTIC_NOTICE)],DOMAIN,set())
    assert result["outcome"]=="supported" and result["role"]==role
    assert result["country_code"]=="DE" and result["publication_eligible"] is False
    assert result["rights_attested"] is False

@pytest.mark.parametrize("notice",[
    DOMESTIC_NOTICE.replace("DE 123 456 789","AT 123 456 789"),
    DOMESTIC_NOTICE.replace("DE 123 456 789","DE 123 456 78"),
    DOMESTIC_NOTICE.replace("Registergericht: Amtsgericht Musterstadt","Kontakt"),
    DOMESTIC_NOTICE.replace("HRB 12345","Eintrag"),
    DOMESTIC_NOTICE.replace("12345 Musterstadt","Musterstadt"),
    DOMESTIC_NOTICE.replace("Umsatzsteuer-Identifikationsnummer","Referenz"),
    DOMESTIC_NOTICE.replace("12345 Musterstadt","AT-12345 Musterstadt"),
    DOMESTIC_NOTICE+"<p>Österreich</p>",
])
def test_domestic_markers_are_corroborating_not_single_hints(notice):
    assert de.analyze([(HOME,"<p>Wir bieten Metallbau an.</p>"),(IMPRINT,notice)],DOMAIN,set())=={"outcome":"insufficient_evidence"}

@pytest.mark.parametrize("prose",[
    "Unser Leistungsspektrum umfasst keinen Metallbau.",
    "Unsere Partner bieten Stahlhandel und Metallbau an.",
    "Unser Angebot umfasst Produkte der Firma Metallbau GmbH.",
    "Wir sind Zulieferer von Herstellern von Stahlrohren.",
    "Wir fertigen Stahlrohrkonstruktionen für die Industrie.",
    "Andere Metall GmbH bietet Metallbau für Unternehmen.",
    "Metallbau Blechbearbeitung Stahlhandel",
])
def test_editorial_expansion_does_not_infer_roles_from_keywords_or_other_companies(prose):
    assert de.analyze([(HOME,"<p>"+prose+"</p>"),(IMPRINT,DOMESTIC_NOTICE)],DOMAIN,set())=={"outcome":"insufficient_evidence"}

def test_prefer_activity_page_and_avoid_jobs_pdf():
    urls=[HOME+x for x in ("impressum","agb","about","karriere/leistungen","downloads/leistungen.pdf","de/leistungen")]
    picked=de.prioritized_links(urls)
    assert set(picked)=={IMPRINT,TERMS,HOME+"de/leistungen"}


# Independent review regressions: the operator owns the address, not every GmbH on the page.
@pytest.mark.parametrize("notice",[
    "<h1>Impressum</h1><p>Firma: Muster Metall e.K.<br>Musterstraße 10<br>12345 Musterstadt<br>Deutschland</p>"
    "<p>Handelsregister: HRA 12345</p><p>Webdesign</p><p>Agentur Beispiel GmbH</p>",
    "<h1>Impressum</h1><p>Muster Metall e.K.<br>Musterstraße 10<br>12345 Musterstadt<br>Deutschland</p>"
    "<p>Handelsregister: HRA 12345</p><p>Agentur Beispiel GmbH</p>",
    "<h1>Impressum</h1><p>Inhaber: Max Muster<br>Musterstraße 10<br>12345 Musterstadt<br>Deutschland</p>"
    "<p>Handelsregister: HRA 12345</p><p>Hosting</p><p>Agentur Beispiel GmbH<br>Beispielweg 5<br>54321 Beispielstadt</p>",
    "<h1>Impressum</h1><p>Agentur Beispiel GmbH</p><p>Registergericht: Amtsgericht Musterstadt<br>HRB 12345</p>"
    "<p>Deutschland</p><p>12345 Musterstadt</p>",
])
def test_review_does_not_assign_web_vendor_to_operator(notice):
    assert de.notice_names(notice)==set()
    assert de.analyze([(HOME,"<p>Wir bieten Metallbau an.</p>"),(IMPRINT,notice)],DOMAIN,set())=={"outcome":"insufficient_evidence"}


def test_review_accepts_bare_operator_name_attached_to_first_address():
    notice=NOTICE.replace("Firma: ","")+"<p>Webdesign</p><p>Agentur Beispiel GmbH<br>Beispielweg 5<br>54321 Beispielstadt</p>"
    result=de.analyze([(HOME,"<p>Wir bieten Metallbau an.</p>"),(IMPRINT,notice)],DOMAIN,set())
    assert result["outcome"]=="supported"
    assert result["legal_name"]=="Muster Metall GmbH"
    assert result["publication_eligible"] is False


@pytest.mark.parametrize("description",[
    "Wir stellen Stahlrohre für Sie bereit.",
    "Wir stellen Stahlprofile zur Verfügung.",
    "Wir liefern Stahl an Kunden, die ihn schneiden und biegen.",
])
def test_review_structured_description_does_not_infer_manufacture_or_processing(description):
    assert de.analyze([(HOME,page(org(description=description)))],DOMAIN,set())=={"outcome":"insufficient_evidence"}


@pytest.mark.parametrize("description",[
    "Wir stellen Stahlrohre für Sie bereit.",
    "Wir stellen Stahlprofile zur Verfügung.",
    "Wir liefern Stahl an Kunden, die ihn schneiden und biegen.",
    "Wir liefern Stahl damit unsere Partner ihn schneiden.",
    "Wir können Stahl liefern und Kunden können ihn schneiden.",
    "Wir können Stahl liefern, den andere Unternehmen bearbeiten.",
    "Unsere Kunden schneiden und biegen Stahl, den wir liefern.",
])
def test_review_editorial_subject_and_producer_ambiguity(description):
    assert de.analyze([(HOME,"<p>"+description+"</p>"),(IMPRINT,NOTICE)],DOMAIN,set())=={"outcome":"insufficient_evidence"}


@pytest.mark.parametrize("role,description",[
    ("producer","Wir produzieren Stahlrohre für industrielle Anwendungen."),
    ("processor_service_provider","Wir schneiden und biegen Stahl für die Industrie."),
    ("processor_service_provider","Hier können wir in Stahl und Edelstahl jede Kontur schneiden."),
])
def test_review_preserves_explicit_own_industrial_activity(role,description):
    result=de.analyze([(HOME,"<p>"+description+"</p>"),(IMPRINT,NOTICE)],DOMAIN,set())
    assert result["outcome"]=="supported" and result["role"]==role
    assert result["publication_eligible"] is False


# Final review: a manufacturer noun is not an assertion about the operator.
@pytest.mark.parametrize("prose",[
    "Unser Lieferant ist Hersteller von Stahlrohren.",
    "Unser Partner produziert Stahlrohre in Deutschland.",
    "Ein anderes Unternehmen ist Hersteller von Stahlrohren.",
    "Andere Metall GmbH ist Hersteller von Stahlrohren.",
    "Wir sind Händler, unser Lieferant ist Hersteller von Stahlrohren.",
    "Unser Angebot umfasst die Herstellung von Stahlrohren durch einen Lieferanten.",
    "Wir lassen Stahlrohre fertigen.",
    "Wir stellen Stahlrohre für Sie bereit.",
    "Wir sind Hersteller von Stahlrohrkonstruktionen.",
    "Hersteller von Stahlrohren ist unsere Muttergesellschaft.",
    "Der Kunde erklärt: Wir produzieren Stahlrohre für die Industrie.",
])
def test_review_producer_subject_required_in_both_channels(prose):
    assert de.analyze([(HOME,page(org(description=prose)))],DOMAIN,set())=={"outcome":"insufficient_evidence"}
    assert de.analyze([(HOME,"<p>"+prose+"</p>"),(IMPRINT,NOTICE)],DOMAIN,set())=={"outcome":"insufficient_evidence"}


@pytest.mark.parametrize("prose",[
    "Wir sind Hersteller von Stahlrohren für industrielle Anwendungen.",
    "Wir produzieren Stahlrohre für industrielle Anwendungen.",
    "Wir stellen Stahlrohre her.",
    "Unser Unternehmen produziert Stahlrohre.",
    "Muster Metall GmbH produziert Stahlrohre.",
    "Muster Metall GmbH ist Hersteller von Stahlrohren.",
])
def test_review_producer_subject_preserves_own_assertions(prose):
    name="Muster Metall GmbH"
    for pages in ([(HOME,page(org(name=name,description=prose)))],
                  [(HOME,"<p>"+prose+"</p>"),(IMPRINT,NOTICE)]):
        result=de.analyze(pages,DOMAIN,set())
        assert result["outcome"]=="supported" and result["role"]=="producer"
        assert result["legal_name"]==name and result["publication_eligible"] is False
        assert result["rights_attested"] is False


def test_review_producer_exact_legal_name_with_abbreviation():
    name="Muster Metall GmbH & Co. KG"
    result=de.analyze([(HOME,page(org(name=name,description=name+" ist Hersteller von Stahlrohren.")))],DOMAIN,set())
    assert result["outcome"]=="supported" and result["role"]=="producer"


# Manufacture offered as a service is not proof of own manufacturing.
# Outsourcing agents are rejected even with an otherwise direct producer assertion.
@pytest.mark.parametrize("prose",[
    "Unser Angebot umfasst die Herstellung von Stahlrohren.",
    "Unser Angebot umfasst die Herstellung von Stahlrohren durch einen Lohnfertiger.",
    "Unser Angebot umfasst die Herstellung von Stahlrohren durch einen Fremdfertiger.",
    "Unser Angebot umfasst die Herstellung von Stahlrohren in Lohnfertigung.",
    "Unser Leistungsspektrum umfasst die Produktion von Stahlrohren.",
    "Wir produzieren Stahlrohre durch einen Lohnfertiger.",
    "Wir fertigen Stahlrohre in externer Produktion.",
    "Muster Metall GmbH produziert Stahlrohre durch einen Subunternehmer.",
    "Wir sind Hersteller von Stahlrohren in ausgelagerter Fertigung.",
    "Wir produzieren Stahlrohre in Fremdfertigung.",
])
def test_review_offered_or_outsourced_manufacture_is_not_own_production(prose):
    assert de.analyze([(HOME,page(org(name="Muster Metall GmbH",description=prose)))],DOMAIN,set())=={"outcome":"insufficient_evidence"}
    assert de.analyze([(HOME,"<p>"+prose+"</p>"),(IMPRINT,NOTICE)],DOMAIN,set())=={"outcome":"insufficient_evidence"}


# Independent review: quote/testimonial text cannot become the site's own
# industrial role even with a valid operator Impressum.
@pytest.mark.parametrize("wrapper",[
    "<blockquote><p>{claim}</p></blockquote>",
    "<article><blockquote><div><p>{claim}</p></div></blockquote></article>",
    "<div class='elementor-widget-testimonial'><p>{claim}</p></div>",
    "<section id='kundenstimmen'><p>{claim}</p></section>",
    "<article itemtype='https://schema.org/Review'><p>{claim}</p></article>",
    "<div data-widget_type='testimonial.default'><p>{claim}</p></div>",
    "<p><q>{claim}</q></p>",
    "<div class='wp-block-quote'><p>{claim}</p></div>",
])
def test_review_quote_subtrees_never_supply_operator_role(wrapper):
    claim="Wir produzieren Stahlrohre für industrielle Anwendungen."
    result=de.analyze([(HOME,wrapper.format(claim=claim)),(IMPRINT,NOTICE)],DOMAIN,set())
    assert result=={"outcome":"insufficient_evidence"}


@pytest.mark.parametrize("claim",[
    "Wir bieten Metallbau und Blechbearbeitung für die Industrie.",
    "Unser Leistungsspektrum umfasst Stahlhandel und Rohrhandel.",
    "Wir produzieren Maschinen für die Industrie.",
])
def test_review_quote_filter_applies_to_all_roles(claim):
    html="<section class='customer-review'><p>"+claim+"</p></section>"
    assert de.analyze([(HOME,html),(IMPRINT,NOTICE)],DOMAIN,set())=={"outcome":"insufficient_evidence"}


def test_review_quoted_producer_does_not_override_real_operator_processor():
    html=("<main><p>Wir bieten Metallbau und Blechbearbeitung für die Industrie.</p>"
          "<blockquote><p>Wir produzieren Stahlrohre für industrielle Anwendungen.</p></blockquote>"
          "</main>")
    result=de.analyze([(HOME,html),(IMPRINT,NOTICE)],DOMAIN,set())
    assert result["outcome"]=="supported" and result["role"]=="processor_service_provider"
    assert result["publication_eligible"] is False


def test_review_quote_cannot_stitch_fragments_into_own_manufacturing_statement():
    html="<p>Wir produzieren <q>unser Kunde berichtet</q> Stahlrohre für industrielle Anwendungen.</p>"
    assert de.analyze([(HOME,html),(IMPRINT,NOTICE)],DOMAIN,set())=={"outcome":"insufficient_evidence"}


def test_review_quoted_legal_notice_is_not_operator_identity():
    assert de.analyze([(HOME,"<p>Wir bieten Metallbau und Blechbearbeitung für die Industrie.</p>"),
                       (IMPRINT,"<blockquote>"+NOTICE+"</blockquote>")],DOMAIN,set())=={"outcome":"insufficient_evidence"}


def test_review_supplier_cannot_become_producer_even_with_valid_operator_notice():
    description="Unser Lieferant ist Hersteller von Stahlrohren."
    node=org(name="Muster Metall GmbH",description=description)
    assert de.official_organization(page(node),DOMAIN)==[("Muster Metall GmbH",None,True)]
    result=de.analyze([(HOME,page(node)+"<p>Wir produzieren Stahlrohre für industrielle Anwendungen.</p>"),
                       (IMPRINT,NOTICE)],DOMAIN,set())
    assert result=={"outcome":"insufficient_evidence"}


# All four roles must bind the predicate/object to the actual legal operator.
@pytest.mark.parametrize("prose",[
    "Wir liefern Stahl für die Herstellung von Maschinen.",
    "Wir liefern Stahl für die Blechbearbeitung.",
    "Wir bieten Material für den Metallbau an.",
    "Unser Unternehmen liefert Rohstoffe für die Fertigung von Landmaschinen.",
    "Muster Metall GmbH liefert Stahl für die Herstellung von Industrieanlagen.",
    "Unser Angebot umfasst Produkte für den Stahlhandel.",
    "Unser Angebot umfasst Material für die Herstellung von Fahrzeugen.",
    "Wir bieten die Herstellung von Landmaschinen durch einen Lohnfertiger an.",
    "Wir sind Zulieferer für Hersteller von Maschinen.",
    "Wir beraten Firmen im Bereich Stahlhandel.",
    "Wir verkaufen Software für die Blechbearbeitung.",
    "Eine andere Firma produziert Maschinen für die Industrie.",
    "Wir liefern Stahl, den unsere Kunden schneiden und biegen.",
])
def test_review_role_mentions_are_not_operator_activity(prose):
    assert de.analyze([(HOME,page(org(name="Muster Metall GmbH",description=prose)))],
                      DOMAIN,set())=={"outcome":"insufficient_evidence"}
    assert de.analyze([(HOME,"<p>"+prose+"</p>"),(IMPRINT,NOTICE)],
                      DOMAIN,set())=={"outcome":"insufficient_evidence"}


@pytest.mark.parametrize("role,prose",[
    ("processor_service_provider","Wir bieten Metallbau und Blechbearbeitung für die Industrie."),
    ("processor_service_provider","Muster Metall GmbH verarbeitet Stahl."),
    ("processor_service_provider","Hier können wir in Stahl und Edelstahl jede Kontur schneiden."),
    ("trader_distributor","Wir handeln mit Stahlrohren und Stahlprofilen."),
    ("trader_distributor","Unser Unternehmen ist auf Stahlhandel und Großhandel mit Stahl spezialisiert."),
    ("trader_distributor","Muster Metall GmbH vertreibt Stahlrohre."),
    ("end_user","Unser Unternehmen fertigt Maschinen für die Industrie."),
    ("end_user","Muster Metall GmbH produziert Landmaschinen."),
    ("producer","Wir produzieren Stahlrohre für industrielle Anwendungen."),
])
def test_review_shared_subject_grammar_accepts_real_activity(role,prose):
    for pages in ([(HOME,page(org(name="Muster Metall GmbH",description=prose)))],
                  [(HOME,"<p>"+prose+"</p>"),(IMPRINT,NOTICE)]):
        result=de.analyze(pages,DOMAIN,set())
        assert result["outcome"]=="supported" and result["role"]==role
        assert result["publication_eligible"] is False
        assert result["rights_attested"] is False


@pytest.mark.parametrize("prose",[
    "Wir bieten Metallbau-Software für Betriebe.",
    "Wir bieten Stahlhandel-Software für Unternehmen.",
    "Wir bieten Metallbau–Software für die Industrie.",
    "Wir bieten Metallbau / Software für die Industrie.",
    "Wir bieten Metallbau Software für Unternehmen.",
    "Unser Angebot umfasst Blechbearbeitung-Maschinen.",
    "Muster Metall GmbH bietet Rohrhandel-Plattformen.",
    "Wir sind auf Metallbau-Software spezialisiert.",
    "Wir verkaufen Stahlrohr-Zubehör für die Industrie.",
    "Wir produzieren Stahlrohre-Software für Betriebe.",
    "Wir sind Hersteller von Stahlrohr-Systemen.",
    "Wir fertigen Maschinen-Ersatzteile für die Industrie.",
    "Wir verarbeiten Stahl-Software für Unternehmen.",
    "Wir bieten Metallbau\u00adSoftware für Unternehmen.",
])
def test_review_role_noun_must_be_complete_object(prose):
    assert de.analyze([(HOME,page(org(name="Muster Metall GmbH",description=prose)))],
                      DOMAIN,set())=={"outcome":"insufficient_evidence"}
    assert de.analyze([(HOME,"<p>"+prose+"</p>"),(IMPRINT,NOTICE)],
                      DOMAIN,set())=={"outcome":"insufficient_evidence"}


@pytest.mark.parametrize("role,prose",[
    ("processor_service_provider","Wir bieten Metallbau an. Wir arbeiten zuverlässig."),
    ("processor_service_provider","Wir bieten Metallbau und Blechbearbeitung für die Industrie."),
    ("trader_distributor","Wir bieten Stahlhandel für die Industrie."),
    ("producer","Wir produzieren Stahlrohre für industrielle Anwendungen."),
    ("end_user","Wir fertigen Maschinen für industrielle Anwendungen."),
])
def test_review_complete_role_objects_still_supported(role,prose):
    for pages in ([(HOME,page(org(name="Muster Metall GmbH",description=prose)))],
                  [(HOME,"<p>"+prose+"</p>"),(IMPRINT,NOTICE)]):
        result=de.analyze(pages,DOMAIN,set())
        assert result["outcome"]=="supported" and result["role"]==role
        assert result["rights_attested"] is False
        assert result["publication_eligible"] is False


@pytest.mark.parametrize("structured",[True,False])
def test_review_default_https_port_all_evidence_urls(structured):
    origin="https://"+DOMAIN+":443/"
    activity=origin+"produkte"
    notice=origin+"impressum"
    terms=origin+"agb"
    body=page(org(name="Muster Metall GmbH",url=activity)) if structured else (
        "<p>Wir bieten Metallbau und Blechbearbeitung für die Industrie.</p>")
    html="<h1>Allgemeine Geschäftsbedingungen</h1><p>"+"Lieferbedingungen für Geschäftskunden. "*8+"</p>"
    result=de.analyze([(activity,body),(notice,NOTICE),(terms,html)],DOMAIN,{terms})
    assert result["outcome"]=="supported"
    assert result["source_url"]==HOME+"produkte"
    assert result["impressum_source_url"]==IMPRINT
    assert result["terms_source_url"]==TERMS and result["terms_checked"] is True
    assert result["publication_eligible"] is False
    assert result["rights_attested"] is False


@pytest.mark.parametrize("url,expected",[
    ("https://"+DOMAIN+":443/produkte","https://"+DOMAIN+"/produkte"),
    ("https://WWW."+DOMAIN.upper()+":443/a%20b","https://www."+DOMAIN+"/a%20b"),
    ("https://"+DOMAIN,"https://"+DOMAIN),
    ("https://"+DOMAIN+":444/produkte",None),
    ("https://"+DOMAIN+":443@outside.example/",None),
    ("https://"+DOMAIN+":443/produkte?secret=x",None),
    ("https://"+DOMAIN+":443/produkte#",None),
    ("https://"+DOMAIN+":443/produkte?",None),
    ("https://"+DOMAIN+":443/a\\b",None),
    ("https://"+DOMAIN+":443/a\nb",None),
    ("https://"+DOMAIN+":443/a b",None),
    ("https://"+DOMAIN+".:443/produkte",None),
    ("https://"+DOMAIN+":0443/produkte",None),
    ("https://outside.example:443/produkte",None),
    ("http://"+DOMAIN+":443/produkte",None),
    ("https://"+DOMAIN+":443/"+"x"*1200,None),
])
def test_review_persisted_url_contract(url,expected):
    assert de.persisted_evidence_url(url,DOMAIN)==expected


def test_review_redirect_keeps_transport_and_canonicalizes_only_evidence():
    redirected="https://"+DOMAIN+":443/produkte"
    with patch.object(de,"_robots_allows",return_value=True) as robots, \
         patch.object(de,"_read_firstparty_bytes",side_effect=[
             (302,b"",redirected),(200,page(org(url=redirected)).encode(),"")]) as read, \
         patch.object(de.time,"sleep"):
        body,source=de.read_allowed_page(HOME,DOMAIN,{})
    assert source==redirected
    assert robots.call_count==read.call_count==2
    result=de.analyze([(source,body.decode())],DOMAIN,set())
    assert result["source_url"]==HOME+"produkte"


# Review: inability to verify the visible operator is not absence of evidence.
@pytest.mark.parametrize("notice",[
    NOTICE.replace("Muster Metall GmbH","Andere Metall e.K."),
    NOTICE.replace("Muster Metall GmbH","Andere Metall GbR"),
    NOTICE.replace("Muster Metall GmbH","Andere Metall GmbH").replace("Deutschland","Österreich"),
    NOTICE.replace("Deutschland","Schweiz"),
    NOTICE.replace("Muster Metall GmbH","Andere Metall GmbH").replace("Handelsregister: HRB 12345","Kontakt"),
    NOTICE.replace("Handelsregister: HRB 12345","Kontakt"),
    NOTICE.replace("Muster Metall GmbH","Andere Metall GmbH"),
    NOTICE+"<p>Andere Metall GmbH</p>",
    NOTICE.replace("<h1>Impressum</h1>","").replace("Muster Metall GmbH","Andere Metall e.K."),
    "<p>Inhaber: Max Muster<br>Musterstraße 10<br>12345 Musterstadt<br>Deutschland</p>",
    "<h1>Impressum</h1><p>Firma: Andere Metall GmbH, Musterstraße 10, 12345 Musterstadt, Österreich</p>",
])
def test_review_structured_cannot_override_substantive_unverified_notice(notice):
    structured=page(org(name="Muster Metall GmbH"))
    assert de.analyze([(HOME,structured),(IMPRINT,notice)],DOMAIN,set())=={"outcome":"insufficient_evidence"}
    # A second valid notice cannot rescue a contradictory substantive notice.
    for pages in (
        [(HOME,structured),(IMPRINT,NOTICE),(HOME+"impressum-2",notice)],
        [(HOME,"<p>Wir bieten Metallbau an.</p>"),(IMPRINT,NOTICE),(HOME+"impressum-2",notice)],
    ):
        assert de.analyze(pages,DOMAIN,set())=={"outcome":"insufficient_evidence"}


@pytest.mark.parametrize("notice",[
    "",
    "<h1>Impressum</h1>",
    "<h1>Impressum</h1><p>Kontaktinformationen</p>",
    NOTICE,
    DOMESTIC_NOTICE,
    NOTICE+"<p>Webdesign</p><p>Andere Agentur e.K.</p>",
])
def test_review_structured_allows_absent_or_matching_notice(notice):
    result=de.analyze([(HOME,page(org(name="Muster Metall GmbH"))),(IMPRINT,notice)],DOMAIN,set())
    assert result["outcome"]=="supported"
    assert result["legal_name"]=="Muster Metall GmbH"
    assert result["publication_eligible"] is False
    assert result["rights_attested"] is False


@pytest.mark.parametrize("other",[
    org(name="Andere Metall e.K."),
    org(name="Andere Metall GbR"),
    org(name="Andere Metall e.K.",country="Austria"),
])
def test_review_unsupported_structured_operator_cannot_be_ignored(other):
    result=de.analyze([(HOME,page(org(name="Muster Metall GmbH"),other)),(IMPRINT,NOTICE)],DOMAIN,set())
    assert result=={"outcome":"insufficient_evidence"}


# Corporate names may start with words that also appear in web credits.
# Never erase those names or select a later agency to rescue a failed notice.
@pytest.mark.parametrize("name",[
    "Design Metall GmbH","Dienstleister Metall GmbH","Agentur Metall GmbH",
    "Website Metall GmbH","Hosting Metall GmbH","Konzeption Metall e.K.",
])
@pytest.mark.parametrize("labelled",[True,False])
def test_review_vendor_prefix_is_not_a_legal_notice_boundary(name,labelled):
    notice=NOTICE.replace("Muster Metall GmbH",name)
    if not labelled:
        notice=notice.replace("Firma: ","")
    names,substantive=de.inspect_notice(notice)
    assert substantive is True
    assert de.analyze([(HOME,page(org(name="Muster Metall GmbH"))),(IMPRINT,notice)],
                      DOMAIN,set())=={"outcome":"insufficient_evidence"}
    assert de.analyze([(HOME,"<p>Wir bieten Metallbau an.</p>"),(IMPRINT,NOTICE),
                       (HOME+"impressum-2",notice)],DOMAIN,set())=={"outcome":"insufficient_evidence"}


@pytest.mark.parametrize("notice",[
    "<h1>Impressum</h1><p>Webdesign</p><p>Agentur Beispiel GmbH<br>Beispielweg 5<br>54321 Beispielstadt<br>Deutschland</p><p>Handelsregister: HRB 222</p>",
    "<h1>Impressum</h1><p>Hosting</p>",
    "<h1>Impressum</h1><p>Design Metall GmbH<br>Beispielweg 5<br>54321 Beispielstadt<br>Österreich</p>",
    NOTICE.replace("Muster Metall GmbH","Andere Metall e.K.")+"<p>Webdesign</p>"+NOTICE,
])
def test_review_vendor_boundary_cannot_rescue_unverified_operator(notice):
    assert de.inspect_notice(notice)==(set(),True)
    assert de.analyze([(HOME,page(org(name="Muster Metall GmbH"))),(IMPRINT,notice)],
                      DOMAIN,set())=={"outcome":"insufficient_evidence"}


@pytest.mark.parametrize("heading",["Webdesign","Hosting:","Technische Betreuung"])
def test_review_ignore_explicit_vendor_heading_only_after_verified_operator(heading):
    notice=NOTICE+"<p>"+heading+"</p><p>Agentur Beispiel GmbH<br>Beispielweg 5<br>54321 Beispielstadt</p>"
    assert de.inspect_notice(notice)==({"Muster Metall GmbH"},True)
    result=de.analyze([(HOME,page(org(name="Muster Metall GmbH"))),(IMPRINT,notice)],DOMAIN,set())
    assert result["outcome"]=="supported" and result["publication_eligible"] is False


# Quality diagnostics: no changes to publication or identity requirements.
@pytest.mark.parametrize("slug",["%C3%BCber-uns","%C3%9Cber","ueber","metallbau",
                                  "leistungen/rohrbearbeitung","maschinenbau",
                                  "blechverarbeitung","kompetenzen","stahlhandel"])
def test_quality_navigation_hints(slug):
    assert de.priority_link(HOME+slug)


def test_quality_navigation_prefers_activity_over_about_and_keeps_guards():
    about=HOME+"%C3%BCber-uns"
    activity=HOME+"rohrbearbeitung"
    urls=[about,activity,IMPRINT,TERMS,HOME+"karriere/metallbau",
          HOME+"downloads/produkte.pdf",HOME+"datenschutz"]
    assert de.prioritized_links(urls)==[IMPRINT,TERMS,activity]
    # The original escaped URL is used for fetching; the label is not evidence.
    assert about in de.prioritized_links([IMPRINT,TERMS,about])


@pytest.mark.parametrize("pages,reason,outcome",[
    ([(HOME,"<p>Wir bieten Metallbau an.</p>")],"missing_verified_notice","insufficient_evidence"),
    ([(HOME,"<p>Willkommen auf unserer Webseite.</p>"),(IMPRINT,NOTICE)],"no_industrial_role","insufficient_evidence"),
    ([(HOME,"<p>Wir bieten Metallbau und Blechbearbeitung für die Industrie.</p>"),
      (IMPRINT,NOTICE)],"supported_editorial","supported"),
    ([(HOME,page(org(name="Muster Metall GmbH")))],"supported_structured","supported"),
    ([(HOME,page(org(name="Muster Metall GmbH"))),
      (IMPRINT,NOTICE.replace("Muster Metall GmbH","Andere Metall e.K."))],
     "notice_unverified_or_conflicting","insufficient_evidence"),
    ([(HOME,page(org(name="Muster Metall GmbH",country="Austria")))],
     "structured_identity_or_activity_conflict","insufficient_evidence"),
])
def test_quality_decision_reasons_do_not_change_finding(pages,reason,outcome):
    trace={}
    result=de.analyze(pages,DOMAIN,set(),diagnostics=trace)
    assert result==de.analyze(pages,DOMAIN,set())
    assert result["outcome"]==outcome
    assert trace=={"reason":reason}
    assert "reason" not in result
    if outcome=="supported":
        assert result["rights_attested"] is False
        assert result["publication_eligible"] is False


def test_quality_fetch_errors_are_bounded_and_redacted():
    trace={}
    with patch.object(de,"read_allowed_page",side_effect=de.DiscoveryProblem("private unexpected detail")):
        result=de.inspect({"domain":DOMAIN},diagnostics=trace)
    assert result=={"outcome":"source_unreachable"}
    assert trace=={"pages_attempted":1,"pages_reached":0,"notice_reached":False,
                   "fetch_errors":{"transport_or_parse":1},"reason":"no_reachable_page"}


def test_quality_real_navigation_mock_keeps_four_page_budget_and_firstparty_checks():
    activity=HOME+"rohrbearbeitung"
    root='<html><main><p>Willkommen</p><a href="/rohrbearbeitung">Leistungen</a><a href="/impressum">Impressum</a><a href="/agb">AGB</a><a href="https://offsite.example/leistungen">Extern</a><a href="/rohrbiegen?x=1">Tracking</a></main></html>'
    fixtures={HOME:root,IMPRINT:NOTICE,TERMS:"<h1>Allgemeine Geschäftsbedingungen</h1>",
              activity:"<main><p>Wir bieten Metallbau und Blechbearbeitung für die Industrie.</p></main>"}
    trace={}
    with patch.object(de,"read_allowed_page",side_effect=lambda u,*a:(fixtures[u].encode(),u)) as fetch:
        result=de.inspect({"domain":DOMAIN},diagnostics=trace)
    assert fetch.call_count==4
    assert set(call.args[0] for call in fetch.call_args_list)==set(fixtures)
    assert result["outcome"]=="supported" and result["publication_eligible"] is False
    assert trace["pages_attempted"]==trace["pages_reached"]==4
    assert trace["notice_reached"] is True
    assert trace["reason"]=="supported_editorial"
    assert trace["fetch_errors"]=={}


# Document-layout examples inspired by actual first-party notices. Synthetic
# companies and identifiers only: no personal or taxpayer data copied.
DDG_NOTICE=NOTICE.replace("<h1>Impressum</h1>",
    "<h1>Impressum</h1><h2>Angaben gemäß § 5 DDG:</h2>").replace(
    "<br>Deutschland","").replace("Handelsregister: HRB 12345",
    "Handelsregister: HRB 12345 Musterstadt<br>UST-ID: DE 123 456 789")
INLINE_NOTICE=DOMESTIC_NOTICE.replace("Musterstraße 10<br>12345 Musterstadt",
                                       "Musterstraße 10 · 12345 Musterstadt")


@pytest.mark.parametrize("notice",[
    INLINE_NOTICE,
    INLINE_NOTICE.replace(" · ",", "),
    INLINE_NOTICE.replace(" · ","; "),
    INLINE_NOTICE.replace("<h1>Impressum</h1>","<h1>Imprint</h1>"),
    "<html><head><title>Metallunternehmen | Impressum</title></head><body>"+
        INLINE_NOTICE.replace("<h1>Impressum</h1>","")+"</body></html>",
    "<html><head><title>| Impressum</title></head><body>"+
        INLINE_NOTICE.replace("<h1>Impressum</h1>","")+"</body></html>",
    DDG_NOTICE.replace("<br>12345 Musterstadt</p>","<br>12345 Musterstadt<br>Deutschland</p>"),
    DDG_NOTICE.replace("Angaben gemäß","Angaben nach").replace("<br>12345 Musterstadt</p>","<br>DE-12345 Musterstadt</p>"),
    DDG_NOTICE.replace("<br>12345 Musterstadt</p>","<br>12345 Musterstadt<br>Germany</p>"),
    NOTICE.replace("Musterstraße 10<br>12345 Musterstadt<br>Deutschland",
                   "Musterstraße 10, 12345 Musterstadt, Deutschland"),
])
def test_quality_notice_explicit_document_layouts(notice):
    assert de.inspect_notice(notice)==({"Muster Metall GmbH"},True)
    finding=de.analyze([(HOME,"<main><p>Wir bieten Metallbau und Blechbearbeitung für die Industrie.</p></main>"),
                        (IMPRINT,notice)],DOMAIN,set())
    assert finding["outcome"]=="supported"
    assert finding["rights_attested"] is finding["publication_eligible"] is False


@pytest.mark.parametrize("notice",[
    DDG_NOTICE,
    DDG_NOTICE.replace("Musterstraße 10<br>12345 Musterstadt","Calle Mayor 10<br>28001 Madrid<br>Spanien"),
    DDG_NOTICE.replace("Musterstraße 10<br>12345 Musterstadt","Calle Mayor 10<br>28001 Madrid<br>Spain"),
    DDG_NOTICE.replace("Musterstraße 10<br>12345 Musterstadt","Via Roma 10<br>20100 Milano<br>Italia"),
    DDG_NOTICE.replace("Musterstraße 10<br>12345 Musterstadt","Calle Mayor 10<br>28001 Madrid<br>Spanien")+"<p>Deutschland</p>",
    DDG_NOTICE.replace("<br>12345 Musterstadt</p>","<br>DE-12345 Musterstadt</p>").replace("UST-ID: DE 123 456 789","UST-ID: AT 123 456 789"),
    DDG_NOTICE.replace("<br>12345 Musterstadt</p>","<br>12345 Musterstadt<br>Deutschland</p>").replace("Handelsregister: HRB 12345 Musterstadt","Referenz: HRB 12345 Musterstadt"),
    DDG_NOTICE.replace("Angaben gemäß § 5 DDG:","Angaben gemäß § 5:"),
    DDG_NOTICE.replace("Angaben gemäß § 5 DDG:","")+
        "<p>Angaben gemäß § 5 DDG:</p>",
    DDG_NOTICE.replace("UST-ID: DE 123 456 789","UST-ID: AT 123 456 789"),
    DDG_NOTICE.replace("Handelsregister: HRB 12345 Musterstadt","Referenz: HRB 12345 Musterstadt"),
    DDG_NOTICE.replace("Handelsregister: HRB 12345 Musterstadt","Handelsregister: Eintrag"),
    DDG_NOTICE+"<p>Österreich</p>",
    DDG_NOTICE+"<p>Andere Metall GmbH</p>",
    DDG_NOTICE.replace("Muster Metall GmbH","Andere Metall e.K."),
    INLINE_NOTICE.replace("Musterstraße 10 · 12345 Musterstadt",
                          "Musterstraße 10 · 12345 Musterstadt · Österreich"),
    INLINE_NOTICE.replace("Musterstraße 10 · 12345 Musterstadt",
                          "Musterstraße 10 · AT-12345 Musterstadt"),
    INLINE_NOTICE.replace("Musterstraße 10 · 12345 Musterstadt",
                          "Musterstraße 10 12345 Musterstadt"),
    "<html><head><title>Unsere Hinweise zum Impressum und Datenschutz</title></head><body>"+
        INLINE_NOTICE.replace("<h1>Impressum</h1>","")+"</body></html>",
    "<html><head><title>Impressum</title><title>Über uns</title></head><body>"+
        INLINE_NOTICE.replace("<h1>Impressum</h1>","")+"</body></html>",
    "<main><title>Impressum</title>"+INLINE_NOTICE.replace("<h1>Impressum</h1>","")+"</main>",
    "<html><head><title>Impressum</title></head><body>"+
        INLINE_NOTICE.replace("<h1>Impressum</h1>","").replace("Muster Metall GmbH","Andere Metall GbR")+"</body></html>",
])
def test_quality_notice_never_accepts_incomplete_or_conflicting_layouts(notice):
    assert de.analyze([(HOME,"<p>Wir bieten Metallbau an.</p>"),(IMPRINT,notice)],
                      DOMAIN,set())=={"outcome":"insufficient_evidence"}
    assert de.analyze([(HOME,page(org(name="Muster Metall GmbH"))),(IMPRINT,notice)],
                      DOMAIN,set())=={"outcome":"insufficient_evidence"}


def test_quality_title_does_not_replace_role_or_country_evidence():
    notice="<html><head><title>Impressum</title></head><body>"+NOTICE.replace(
        "<h1>Impressum</h1>","").replace("<br>Deutschland","")+"</body></html>"
    assert de.inspect_notice(notice)==(set(),True)
    assert de.analyze([(HOME,"<p>Metallbau Blechbearbeitung</p>"),(IMPRINT,INLINE_NOTICE)],
                      DOMAIN,set())=={"outcome":"insufficient_evidence"}
