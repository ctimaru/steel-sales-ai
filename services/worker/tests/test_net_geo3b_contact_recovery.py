"""Focused GEO3.B acceptance: first-party provenance, ambiguity, no writes on preview."""
from __future__ import annotations

import asyncio
from pathlib import Path

from app.company_discovery import CrawledPage
from app import net_geo3b_contact_recovery as geo


def page(url: str, text: str = "", data: tuple[dict, ...] = ()) -> CrawledPage:
    return CrawledPage(url=url, title=None, site_name=None, meta_description=None,
        h1=None, text=text, links=(), structured_data=data)


def test_literal_json_ld_business_postal_address_without_personal_fields():
    official = page("https://fabrica.it/contatti/", data=({
        "@type": "Organization", "url": "https://fabrica.it/",
        "address": {"@type": "PostalAddress", "streetAddress": "Via Industria 5",
            "postalCode": "36100", "addressLocality": "Vicenza",
            "addressRegion": "VI", "addressCountry": "IT",
            "telephone": "0000000000", "email": "someone@example.com"},
    },))
    proofs = geo.structured_localities([official], "fabrica.it")
    assert len(proofs) == 1
    assert (proofs[0].city, proofs[0].province_code, proofs[0].postal_code) == (
        "Vicenza", "VI", "36100")
    assert proofs[0].source_url == "https://fabrica.it/contatti/"
    assert "someone" not in proofs[0].excerpt
    assert "telephone" not in proofs[0].excerpt
    assert "streetAddress" in proofs[0].excerpt


def test_foreign_and_third_party_addresses_never_become_company_locality():
    official = page("https://fabrica.it/", data=(
        {"@type": "Organization", "url": "https://otherco.it/",
         "address": {"streetAddress": "Via Roma 1", "postalCode": "20100",
             "addressLocality": "Milano", "addressRegion": "MI"}},
        {"@type": "Organization", "url": "https://fabrica.it/",
         "address": {"streetAddress": "Industriestraße 1", "postalCode": "10115",
             "addressLocality": "Berlin", "addressRegion": "BE",
             "addressCountry": "DE"}},
        {"@type": "Person",
         "address": {"streetAddress": "Via Roma 1", "postalCode": "20100",
             "addressLocality": "Milano", "addressRegion": "MI"}},
        {"@type": "Organization", "url": "https://fabrica.it/",
         "address": {"streetAddress": "Via Roma 1", "postalCode": "not-a-cap",
             "addressLocality": "Milano", "addressRegion": "MI"}},
    ))
    assert geo.structured_localities([official], "fabrica.it") == []


def test_conflicting_official_municipalities_block_staging(monkeypatch):
    site = "https://fabrica.it/"
    contact = "https://fabrica.it/contatti/"
    pages = {
        site: page(site, "Sede Via Roma 12 20100 Milano (MI)"),
        contact: page(contact, "Contatti Via Industria 6 25100 Brescia (BS)"),
    }

    async def fetched(_client, url, _base):
        return pages.get(url)

    monkeypatch.setattr(geo, "_fetch_page", fetched)
    monkeypatch.setattr(geo, "contact_links", lambda _home, _domain: [contact])
    result = asyncio.run(geo.inspect_company(object(), {
        "domain": "fabrica.it", "site": site,
    }))
    assert result["status"] == "multiple_localities"
    assert result["pages"] == 2
    assert "city" not in result and "source_url" not in result


def test_single_contact_source_is_preserved_and_preview_is_readonly(monkeypatch):
    site = "https://fabrica.it/"
    contact = "https://fabrica.it/contatti/"
    pages = {
        site: page(site),
        contact: page(contact, "Contatti Via Industriale 4 36100 Vicenza (VI)"),
    }

    async def fetched(_client, url, _base):
        return pages.get(url)

    monkeypatch.setattr(geo, "_fetch_page", fetched)
    monkeypatch.setattr(geo, "contact_links", lambda _home, _domain: [contact])
    result = asyncio.run(geo.inspect_company(object(), {
        "domain": "fabrica.it", "site": site,
    }))
    assert result["status"] == "sourced"
    assert result["city"] == "Vicenza"
    assert result["province_code"] == "VI"
    assert result["source_url"] == contact
    dry_run = asyncio.run(geo.run(limit=20, persist=False))
    assert dry_run["claimed"] == 0 and dry_run["published"] == 0
    assert dry_run["status"] == "dry_run"


def test_sql_is_bounded_private_and_publishing_uses_existing_guarded_maintenance():
    root = Path(__file__).resolve().parents[3]
    migration = (root / "supabase/migrations/"
        "20261201150157_net_geo3b_official_contact_recovery.sql").read_text()
    for gate in (
        "ENABLE ROW LEVEL SECURITY", "daily_claim_cap",
        "proof.identity_confidence>=0.94", "proof.reviewed_at",
        "proof.page_evidence_hash", "c.personal_data_detected IS NOT TRUE",
        "a.policy='first_party_minimal_facts_only_v1'",
        "NOT EXISTS(SELECT 1 FROM public.network_facilities",
        "net_it_region_official_text_geo_publish",
        "net-geo3b-official-cycle-v1",
        "55 * * * *",
        "auth.uid() IS NOT NULL",
    ):
        assert gate in migration
    assert "INSERT INTO public.network_facilities" not in migration
    assert "INSERT INTO private.net_it_region_official_locality_observations" in migration
    assert migration.count("SELECT cron.schedule(") == 1
