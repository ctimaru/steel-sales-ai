from __future__ import annotations

import asyncio
import pytest

from app.company_discovery import (
    CrawledPage,
    CompanyDiscoveryError,
    CompanyDiscoveryService,
    _extract_structured_data,
    _italian_geo_from_postal_address,
    canonicalize_seed_url,
    classify_company,
    extract_candidate,
)


def test_italian_vat_variants_on_company_site() -> None:
    from app.company_discovery import _vat_id

    assert _vat_id("Spark S.r.l. P.IVA/C.F. 08813540013 – REA TO") == "08813540013"
    assert _vat_id("Miglietti – P.I. 01888430038 | Privacy") == "01888430038"
    assert _vat_id("Partita IVA 01234567890") == "01234567890"


def test_discovery_blocks_non_public_seed_targets() -> None:
    for url in (
        "http://127.0.0.1/admin",
        "http://10.0.0.3/",
        "http://169.254.169.254/latest/meta-data/",
        "ftp://example.com/file",
        "https://user:password@example.com/",
        "https://example.com:8080/",
    ):
        with pytest.raises(CompanyDiscoveryError):
            canonicalize_seed_url(url)


def test_discovery_normalizes_public_seed_url() -> None:
    assert canonicalize_seed_url("HTTPS://WWW.EXAMPLE.COM/about#team") == (
        "https://www.example.com/about"
    )


def test_classifier_keeps_multi_role_tube_company() -> None:
    roles, subtypes, products, scores, flags = classify_company(
        """
        Siamo produttori di tubi saldati in acciaio.
        Ampio stock e distribuzione con pronta consegna.
        Il nostro centro servizi esegue taglio laser, piegatura e saldatura.
        Produzione di tubi quadri e rettangolari.
        """
    )
    assert roles == ["producer", "trader_distributor", "processor_service_provider"]
    assert "tube_pipe_producer" in subtypes
    assert "stockholder" in subtypes
    assert "steel_service_center" in subtypes
    assert "cutting_specialist" in subtypes
    assert "fabricator" in subtypes
    assert {"key": "tubes_pipes", "relationship_type": "produces"} in products
    assert {"key": "tubes_pipes", "relationship_type": "distributes"} in products
    assert {"key": "tubes_pipes", "relationship_type": "processes"} in products
    assert {"key": "hollow_sections", "relationship_type": "produces"} in products


def test_extract_candidate_requires_tube_evidence_and_preserves_sources() -> None:
    pages = [
        CrawledPage(
            url="https://example-tubi.it/",
            title="Example Tubi S.r.l. | Tubi in acciaio",
            site_name="Example Tubi",
            meta_description="Produzione e lavorazione di tubi in acciaio.",
            h1="Example Tubi",
            text=(
                "Example Tubi S.r.l. P. IVA 01234567890. "
                "Produzione di tubi saldati e tubi rettangolari. "
                "Taglio laser e lavorazione tubo."
            ),
            links=(),
        ),
        CrawledPage(
            url="https://example-tubi.it/prodotti",
            title="Prodotti",
            site_name=None,
            meta_description=None,
            h1="Tubi",
            text="Tubi in acciaio, hollow section, lavorazioni e produzione.",
            links=(),
        ),
    ]

    candidate = extract_candidate(pages, "IT")
    assert candidate is not None
    assert candidate["canonical_domain"] == "example-tubi.it"
    assert candidate["legal_name"].lower().rstrip(".").endswith("s.r.l")
    assert candidate["vat_id"] == "01234567890"
    assert candidate["country_code"] == "IT"
    assert "producer" in candidate["role_keys"]
    assert "processor_service_provider" in candidate["role_keys"]
    assert len(candidate["evidence"]) == 2
    assert candidate["source_urls"] == [
        "https://example-tubi.it/",
        "https://example-tubi.it/prodotti",
    ]


def test_extract_candidate_skips_non_tube_company() -> None:
    pages = [
        CrawledPage(
            url="https://generic-industria.it/",
            title="Generic Industria",
            site_name="Generic Industria",
            meta_description="Automazione industriale.",
            h1="Generic Industria",
            text="Automazione industriale e software per fabbriche.",
            links=(),
        )
    ]
    assert extract_candidate(pages, "IT") is None


def test_extract_candidate_skips_tube_site_without_clear_company_role() -> None:
    pages = [
        CrawledPage(
            url="https://ambiguous-tube.example/",
            title="Tube Directory",
            site_name="Tube Directory",
            meta_description="Informazioni generali sui tubi in acciaio.",
            h1="Tubi in acciaio",
            text="Tubi in acciaio, dimensioni e normative per il settore industriale.",
            links=(),
        )
    ]
    assert extract_candidate(pages, "IT") is None


def test_evidence_redacts_contact_channels() -> None:
    pages = [
        CrawledPage(
            url="https://privacy-safe.example/",
            title="Privacy Safe Tubes S.r.l.",
            site_name="Privacy Safe Tubes",
            meta_description=None,
            h1="Privacy Safe Tubes",
            text=(
                "Privacy Safe Tubes S.r.l. produzione di tubi saldati in acciaio. "
                "Scrivi a mario.rossi@example.com o chiama +39 011 12345678."
            ),
            links=(),
        )
    ]
    candidate = extract_candidate(pages, "IT")
    assert candidate is not None
    assert "mario.rossi@example.com" not in str(candidate["description"])
    assert "011 12345678" not in str(candidate["description"])
    assert "[email removed]" in str(candidate["description"])
    assert "[phone removed]" in str(candidate["description"])
    assert "mario.rossi@example.com" not in str(candidate["evidence"])



def test_p33_identity_prefers_domain_aligned_legal_name() -> None:
    pages = [
        CrawledPage(
            url="https://generaltubi.com/",
            title="Generaltubi S.p.A. - Tubi in acciaio",
            site_name="Generaltubi",
            meta_description="Commercio e produzione di tubi.",
            h1="Generaltubi",
            text=(
                "Produzione La nostra produzione Generaltubi S.p.A. "
                "Distribuzione di tubi, stock di tubi e produzione di tubi di precisione."
            ),
            links=(),
        )
    ]
    candidate = extract_candidate(pages, "IT")
    assert candidate is not None
    assert candidate["legal_name"] == "Generaltubi S.p.A."
    assert candidate["identity_quality"]["source"] in {"title", "page_text_legal_suffix"}
    assert "identity_domain_fallback" not in candidate["quality_flags"]


def test_p33_domain_fallback_strips_company_suffix_noise() -> None:
    pages = [
        CrawledPage(
            url="https://morandispa.it/",
            title="Home",
            site_name=None,
            meta_description="Distribuzione e lavorazione tubi.",
            h1="Soluzioni per tubi in acciaio",
            text=(
                "Distribuzione di tubi. Ampio stock. Centro servizi con taglio laser tubo."
            ),
            links=(),
        )
    ]
    candidate = extract_candidate(pages, "IT")
    assert candidate is not None
    assert candidate["legal_name"] == "Morandi"
    assert candidate["identity_quality"]["source"] == "domain_fallback"
    assert "identity_domain_fallback" in candidate["quality_flags"]


def test_p33_generic_production_does_not_create_false_producer_role() -> None:
    roles, subtypes, products, scores, flags = classify_company(
        """
        Distributore di tubi in acciaio con ampio stock e pronta consegna.
        Centro servizi per lavorazione tubi e taglio laser.
        La produzione dei nostri fornitori copre numerose qualità di acciaio.
        """
    )
    assert "producer" not in roles
    assert "trader_distributor" in roles
    assert "processor_service_provider" in roles
    assert scores["producer"] < 0.5
    assert {"key": "tubes_pipes", "relationship_type": "distributes"} in products
    assert {"key": "tubes_pipes", "relationship_type": "processes"} in products


def test_p33_direct_tube_manufacturing_remains_producer() -> None:
    roles, subtypes, products, scores, flags = classify_company(
        """
        Siamo produttori di tubi saldati in acciaio. Produzione di tubi tondi,
        quadri e rettangolari per applicazioni industriali.
        """
    )
    assert "producer" in roles
    assert "tube_pipe_producer" in subtypes
    assert scores["producer"] >= 0.5
    assert {"key": "tubes_pipes", "relationship_type": "produces"} in products



def test_p33_legal_name_trims_generic_prefix_before_domain_identity() -> None:
    pages = [
        CrawledPage(
            url="https://generaltubi.com/",
            title="Generaltubi S.p.A. - Tubi in acciaio",
            site_name="Generaltubi",
            meta_description="Commercio e produzione di tubi.",
            h1="Generaltubi",
            text=(
                "Magazzini Operatività senza limiti Generaltubi S.p.A. "
                "Distribuzione e produzione di tubi di precisione."
            ),
            links=(),
        )
    ]
    candidate = extract_candidate(pages, "IT")
    assert candidate is not None
    assert candidate["legal_name"] == "Generaltubi S.p.A."



def test_p33_existing_match_handles_commas_without_postgrest_logic_tree() -> None:
    seen_paths: list[str] = []

    class FakeRepository:
        async def _request(self, method: str, path: str, **kwargs):
            assert method == "GET"
            seen_paths.append(path)
            return []

    service = CompanyDiscoveryService.__new__(CompanyDiscoveryService)
    service.repo = FakeRepository()

    asyncio.run(service._existing_match(
        {
            "canonical_domain": "lasertubi.it",
            "country_code": "IT",
            "legal_name": "Taglio Laser Tubi, Lamiera, Carpenteria S.r.l.",
            "vat_id": None,
        }
    ))

    assert len(seen_paths) >= 2
    assert all("and=(" not in path for path in seen_paths)
    legal_name_path = next(
        path for path in seen_paths if "normalized_legal_name=eq." in path
    )
    assert "%2C" in legal_name_path
    assert "country_code=eq.IT&normalized_legal_name=eq." in legal_name_path



def test_p34_reads_json_ld_postal_address() -> None:
    structured = _extract_structured_data(
        """
        <html><head>
        <script type="application/ld+json">
        {
          "@type": "Organization",
          "name": "P34 JSON-LD Tubes",
          "address": {
            "@type": "PostalAddress",
            "streetAddress": "Via Tubo 4",
            "addressLocality": "Brescia",
            "addressCountry": "IT"
          }
        }
        </script>
        </head><body></body></html>
        """
    )
    assert len(structured) == 1
    assert structured[0]["name"] == "P34 JSON-LD Tubes"


def test_p34_extracts_structured_facility_capability_and_market() -> None:
    pages = [
        CrawledPage(
            url="https://p34-tubi.example/",
            title="P34 Tubi S.r.l. | Lavorazione tubi",
            site_name="P34 Tubi",
            meta_description="Taglio laser tubi per il settore automotive.",
            h1="P34 Tubi",
            text=(
                "P34 Tubi S.r.l. lavorazione tubi e taglio laser tubi "
                "per clienti automotive."
            ),
            links=(),
            structured_data=(
                {
                    "@type": "Organization",
                    "name": "P34 Tubi S.r.l.",
                    "url": "https://p34-tubi.example/",
                    "address": {
                        "@type": "PostalAddress",
                        "streetAddress": "Via Acciaio 34",
                        "postalCode": "10100",
                        "addressLocality": "Torino",
                        "addressRegion": "Piemonte",
                        "addressCountry": "IT",
                    },
                },
            ),
        )
    ]

    candidate = extract_candidate(pages, "IT")
    assert candidate is not None
    assert candidate["extraction_version"] == "p3.4-v1"
    assert candidate["capability_keys"] == ["laser_cutting"]
    assert candidate["market_keys"] == ["automotive"]
    assert len(candidate["facility_candidates"]) == 1
    facility = candidate["facility_candidates"][0]
    assert facility["city"] == "Torino"
    assert facility["region"] == "Piemonte"
    assert facility["country_code"] == "IT"
    assert facility["address_line_1"] == "Via Acciaio 34"
    assert facility["source_kind"] == "json_ld_postal_address"
    assert candidate["enrichment_quality"]["structured_facility_count"] == 1



def test_p34_existing_match_marks_shared_domain_ambiguous() -> None:
    class FakeRepository:
        async def _request(self, method: str, path: str, **kwargs):
            assert method == "GET"
            if "website_domain=ilike.shared.example" in path:
                return [
                    {"id": "company-a"},
                    {"id": "company-b"},
                ]
            return []

    service = CompanyDiscoveryService.__new__(CompanyDiscoveryService)
    service.repo = FakeRepository()

    company_id, signals = asyncio.run(service._existing_match(
        {
            "canonical_domain": "shared.example",
            "country_code": "IT",
            "legal_name": "Shared Group",
            "vat_id": None,
        }
    ))

    assert company_id is None
    assert "website_domain_ambiguous" in signals


def test_italian_postal_region_and_province_evidence() -> None:
    assert _italian_geo_from_postal_address(
        {"addressLocality": "Brescia", "addressRegion": "Lombardia"}, "IT"
    ) == ("Brescia", "Lombardia", None)
    assert _italian_geo_from_postal_address(
        {"addressLocality": "Milano", "addressRegion": "MI"}, "IT"
    ) == ("Milano", None, "MI")
    assert _italian_geo_from_postal_address(
        {"addressLocality": "Bologna", "addressRegion": "Emilia Romagna"}, "IT"
    ) == ("Bologna", "Emilia-Romagna", None)
    assert _italian_geo_from_postal_address(
        {"addressLocality": "Brescia"}, "IT"
    ) == ("Brescia", None, None)


def test_italian_facility_keeps_province_separate_from_region() -> None:
    pages = [CrawledPage(
        url="https://tubi-geolocalizzati.example/",
        title="Tubi Geolocalizzati S.r.l.",
        site_name="Tubi Geolocalizzati",
        meta_description=None,
        h1="Tubi Geolocalizzati",
        text="Tubi Geolocalizzati S.r.l. ampio stock tubi in acciaio, distribuzione tubi e pronta consegna, vendita tubi quadri e rettangolari.",
        links=(),
        structured_data=({
            "@type": "Organization",
            "name": "Tubi Geolocalizzati S.r.l.",
            "address": {
                "@type": "PostalAddress", "addressLocality": "Milano",
                "addressRegion": "MI", "postalCode": "20100",
                "addressCountry": "IT"
            },
        },),
    )]
    candidate = extract_candidate(pages, "IT")
    assert candidate is not None
    facility = candidate["facility_candidates"][0]
    assert facility["city"] == "Milano"
    assert facility["province_code"] == "MI"
    assert facility["region"] is None
    assert facility["source_url"] == pages[0].url


# NET-IT-GROWTH2: whole steel supply chain, tubes declared only when named.
def _site(text: str, url: str = "https://carpenteria-esempio.it/") -> list[CrawledPage]:
    return [CrawledPage(url=url, title="Carpenteria Esempio S.r.l.",
                        site_name="Carpenteria Esempio", meta_description=None,
                        h1="Carpenteria Esempio", text=text, links=())]


def test_metal_fabricator_without_tubes_is_a_candidate_without_tube_claim() -> None:
    candidate = extract_candidate(_site(
        "Carpenteria Esempio S.r.l. P.IVA 01234567890. Carpenteria metallica "
        "pesante e leggera, strutture in acciaio, saldatura e montaggio."), "IT")
    assert candidate is not None
    assert candidate["role_keys"] == ["processor_service_provider"]
    assert "fabricator" in candidate["subtype_keys"]
    assert not any(p["key"] == "tubes_pipes" for p in candidate["product_relations"])


def test_sheet_metal_and_steel_trader_qualify() -> None:
    roles, _, products, _, _ = classify_company(
        "Lavorazione lamiera: taglio laser e piegatura lamiere in acciaio inox.")
    assert roles == ["processor_service_provider"] and products == []
    roles, subtypes, products, _, _ = classify_company(
        "Commercio acciai e prodotti siderurgici: travi e profilati, lamiere.")
    assert roles == ["trader_distributor"] and products == []


def test_tube_relation_kept_when_site_names_tubes() -> None:
    roles, _, products, _, _ = classify_company(
        "Carpenteria metallica e lavorazione tubi in acciaio.")
    assert "processor_service_provider" in roles
    assert {"key": "tubes_pipes", "relationship_type": "processes"} in products


def test_wood_carpentry_and_non_tube_machine_builder_are_rejected() -> None:
    roles, _, _, _, flags = classify_company(
        "Carpenteria in legno, tetti e travi lamellari, saldatura di guaine.")
    assert roles == [] and flags == ["classification_no_steel_evidence"]
    roles, _, _, _, _ = classify_company(
        "Costruzione macchine e impianti industriali in acciaio per OEM.")
    assert "end_user" not in roles


# NET-IT-GROWTH6: treatments, producers beyond mills, iron and steel merchants.
def test_steel_treatments_qualify_as_processors() -> None:
    for text in (
        "Zincheria: zincatura a caldo di manufatti in acciaio e carpenteria.",
        "Trattamenti termici di acciai: tempra, rinvenimento e bonifica.",
        "Decapaggio e passivazione di componenti in acciaio inox.",
        "Ossitaglio e calandratura di lamiere in acciaio di grosso spessore.",
    ):
        roles, _, products, _, _ = classify_company(text)
        assert roles == ["processor_service_provider"], text
        assert products == []


def test_steel_producers_beyond_mills_qualify() -> None:
    for text in (
        "Trafileria: produzione di trafilati in acciaio al carbonio.",
        "Forgiatura a stampo aperto di acciai legati per l'industria.",
        "Fonderia: getti in acciaio per valvole e pompe.",
        "Produzione di flange in acciaio inox su disegno.",
    ):
        roles, _, _, _, _ = classify_company(text)
        assert "producer" in roles, text


def test_iron_and_steel_merchants_qualify() -> None:
    for text in (
        "Ingrosso ferro e acciai: travi, lamiere, tondo per cemento armato.",
        "Vendita tubi e raccordi in acciaio, flange e raccordi a magazzino.",
    ):
        roles, _, _, _, _ = classify_company(text)
        assert "trader_distributor" in roles, text


def test_treatment_words_without_steel_evidence_are_rejected() -> None:
    roles, _, _, _, flags = classify_company(
        "Verniciatura industriale e sabbiatura di mobili in legno e plastica.")
    assert roles == [] and flags == ["classification_no_steel_evidence"]


def test_robots_status_follows_rfc9309_but_keeps_refusals() -> None:
    # NET-IT-SEED1-YIELD1: 406/404/410 mean "no rules"; 401/403/429/5xx stay a ban.
    from app.company_discovery import robots_status_allows_fetch, ROBOTS_ACCEPT
    assert all(robots_status_allows_fetch(s) for s in (200, 404, 406, 410))
    assert not any(robots_status_allows_fetch(s) for s in (401, 403, 429, 500, 503))
    assert ROBOTS_ACCEPT.startswith("text/plain")


def test_precision_machining_shop_is_a_processor() -> None:
    from app.company_discovery import classify_company
    roles, subtypes, products, _, _ = classify_company(
        "Officina di tornitura e fresatura CNC conto terzi: lavorazioni meccaniche "
        "di precisione su disegno del cliente.")
    assert roles == ["processor_service_provider"]
    assert "machining_specialist" in subtypes and products == []


def test_car_repair_shop_is_not_a_processor() -> None:
    from app.company_discovery import classify_company
    roles, _, _, _, _ = classify_company(
        "Autofficina e officina meccanica: tagliandi, freni, revisioni e rettifica motori in ferro.")
    assert roles == []


# NET-IT-FAST1: recover real steel companies previously marked no_candidate.
# These are self-reported manufacturing activities, NOT a source of company
# identity or justification to bypass first-party AUTO2 evidence gates.
def test_fast1_tube_processing_inflected_wording_qualifies_without_mill_claim() -> None:
    roles, subtypes, products, _, _ = classify_company(
        "CPM Srl: taglio e deformazione dei tubi in barra in acciaio "
        "per applicazioni industriali.")
    assert "processor_service_provider" in roles
    assert "producer" not in roles
    assert "tube_pipe_producer" not in subtypes
    assert {"key": "tubes_pipes", "relationship_type": "processes"} in products


def test_fast1_fittings_production_is_not_tube_mill() -> None:
    roles, subtypes, products, _, _ = classify_company(
        "La Raccordtubi produce da oltre 40 anni raccordi per tubi "
        "in acciaio per oleodinamica industriale.")
    assert "producer" in roles
    assert "tube_pipe_producer" not in subtypes
    assert {"key": "tubes_pipes", "relationship_type": "produces"} not in products


def test_fast1_fittings_catalogue_is_not_manufacturing_evidence() -> None:
    roles, subtypes, products, _, _ = classify_company(
        "Catalogo raccordi per tubi in acciaio e accessori di fissaggio.")
    assert "producer" not in roles
    assert "tube_pipe_producer" not in subtypes
    assert {"key": "tubes_pipes", "relationship_type": "produces"} not in products


def test_fast1_true_tube_mill_retains_precise_production_claim() -> None:
    roles, subtypes, products, _, _ = classify_company(
        "Produzione di tubi saldati in acciaio per impiego strutturale.")
    assert "producer" in roles
    assert "tube_pipe_producer" in subtypes
    assert {"key": "tubes_pipes", "relationship_type": "produces"} in products


def test_fast1_flange_producer_does_not_gain_false_tube_capability() -> None:
    roles, subtypes, products, _, _ = classify_company(
        "Produzione di flange in acciaio inox e raccordi per tubi.")
    assert "producer" in roles
    assert "tube_pipe_producer" not in subtypes
    assert {"key": "tubes_pipes", "relationship_type": "produces"} not in products


def test_fast1_wood_or_plastic_processing_not_newly_qualified() -> None:
    roles, _, _, _, flags = classify_company(
        "Taglio e deformazione dei componenti in plastica e legno.")
    assert roles == []
    assert flags == ["classification_no_steel_evidence"]

def test_consolidation_hollow_claim_needs_its_own_production_evidence() -> None:
    roles, subtypes, products, _, _ = classify_company(
        "Produzione di tubi tondi in acciaio. Catalogo: profilati cavi.")
    assert "producer" in roles and "tube_pipe_producer" in subtypes
    assert {"key": "tubes_pipes", "relationship_type": "produces"} in products
    assert {"key": "hollow_sections", "relationship_type": "produces"} not in products


def test_consolidation_direct_hollow_production_keeps_product_relation() -> None:
    for text in (
        "Produzione di profilati cavi in acciaio.",
        "We manufacture steel hollow sections.",
        "Produzione di tubi tondi, quadri e rettangolari in acciaio.",
    ):
        roles, subtypes, products, _, _ = classify_company(text)
        assert "producer" in roles and "tube_pipe_producer" in subtypes, text
        assert {"key": "tubes_pipes", "relationship_type": "produces"} in products
        assert {"key": "hollow_sections", "relationship_type": "produces"} in products


def test_consolidation_negated_supplier_and_nonsteel_claims_not_mill_evidence() -> None:
    for text in (
        "Non siamo produttori di tubi in acciaio. Vendita di tubi.",
        "Distribuzione di tubi in acciaio. I nostri fornitori sono produttori di tubi.",
        "Produzione di flange in acciaio. Catalogo tubi rettangolari.",
        "Produzione di tubi in plastica.",
        "We do not manufacture steel pipes. Steel distributor.",
    ):
        roles, subtypes, products, _, _ = classify_company(text)
        assert "tube_pipe_producer" not in subtypes, text
        assert {"key": "tubes_pipes", "relationship_type": "produces"} not in products, text
        assert {"key": "hollow_sections", "relationship_type": "produces"} not in products, text


def test_consolidation_does_not_transfer_evidence_between_products() -> None:
    roles, _, products, _, _ = classify_company(
        "Produzione di flange in acciaio. Lavorazione dei tubi per conto terzi.")
    assert "producer" in roles and "processor_service_provider" in roles
    assert {"key": "tubes_pipes", "relationship_type": "processes"} in products
    assert {"key": "tubes_pipes", "relationship_type": "produces"} not in products
