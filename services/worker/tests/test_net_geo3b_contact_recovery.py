"""Focused GEO3.B acceptance: first-party provenance, ambiguity, no writes on preview."""
from __future__ import annotations

import asyncio
from pathlib import Path
from uuid import UUID

import httpx
import pytest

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


# GEO4.A: deterministic transport fixtures. Never access a real site or database.
def _rows(count, domains=None):
    return [{"company_id": str(UUID(int=i+1)), "claim_token": str(UUID(int=i+100)),
             "domain": domains[i] if domains else f"company-{i}.example.test",
             "site": f"https://{domains[i] if domains else f'company-{i}.example.test'}/"}
            for i in range(count)]


def _mock_queue(monkeypatch, rows, *, record_codes=None, empty_status="daily_limit_reached"):
    queue = list(rows)
    state = {"claims": [], "records": [], "attempts": [], "clients": 0}
    codes = record_codes or {}

    class Client:
        def __init__(self, **_kwargs):
            state["clients"] += 1

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return False

        async def post(self, url, *, headers, json):
            assert url.startswith("https://db.example.test/rest/v1/rpc/")
            assert headers["Authorization"] == "Bearer synthetic-test-key"
            request = httpx.Request("POST", url)
            if url.endswith("/net_geo3b_contact_claim"):
                limit = json["p_max"]
                state["claims"].append(limit)
                items = queue[:limit]
                del queue[:limit]
                return httpx.Response(200, request=request, json={
                    "contract": "net-geo3b-contact-claim-v1",
                    "status": "claimed" if items else empty_status,
                    "published": 0, "items": items})
            assert url.endswith("/net_geo3b_contact_record")
            state["attempts"].append(json)
            code = codes.get(json["p_company_id"], 200)
            if code != 200:
                return httpx.Response(code, request=request, text="synthetic redacted error")
            state["records"].append(json)
            return httpx.Response(200, request=request, json={
                "contract": "net-geo3b-contact-record-v1", "published": 0,
                "status": json["p_status"], "observations_recorded": 0})

    monkeypatch.setattr(geo.httpx, "AsyncClient", Client)
    monkeypatch.setenv("SUPABASE_URL", "https://db.example.test")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "synthetic-test-key")
    monkeypatch.setattr(geo, "START_SPACING_SECONDS", 0)
    return state


def test_geo4_waves_concurrency_and_same_domain_serialization(monkeypatch):
    domains = ["same.example.test", "same.example.test", "b.example.test",
               "c.example.test", "d.example.test"] + [
                   f"other-{i}.example.test" for i in range(15)]
    rows = _rows(20, domains)
    state = _mock_queue(monkeypatch, rows)
    active = set()
    peak = 0

    async def inspect(_web, row):
        nonlocal peak
        domain = row["domain"]
        assert domain not in active
        active.add(domain)
        peak = max(peak, len(active))
        try:
            await asyncio.sleep(0.01)
            return {"status": "no_evidence", "pages": 1}
        finally:
            active.remove(domain)

    monkeypatch.setattr(geo, "inspect_company", inspect)
    report = asyncio.run(geo.run(limit=20, persist=True))
    assert state["claims"] == [5, 5, 5, 5]
    assert peak == 3
    assert report["claimed"] == report["processed"] == report["no_evidence"] == 20
    assert report["claim_waves"] == 4 and report["errors"] == report["published"] == 0
    assert report["status"] == "ok" and not active
    assert len({r["p_claim_token"] for r in state["records"]}) == 20


def test_geo4_site_timeout_and_rpc_rejection_are_not_negative_evidence(monkeypatch):
    rows = _rows(6)
    state = _mock_queue(monkeypatch, rows, record_codes={rows[1]["company_id"]: 400})
    monkeypatch.setattr(geo, "SITE_TIMEOUT_SECONDS", 0.02)

    async def inspect(_web, row):
        if row["company_id"] == rows[0]["company_id"]:
            await asyncio.Event().wait()
        return {"status": "no_evidence", "pages": 1}

    monkeypatch.setattr(geo, "inspect_company", inspect)
    report = asyncio.run(geo.run(limit=6, persist=True))
    assert state["claims"] == [5, 1]
    assert report["status"] == "partial" and report["processed"] == 4
    assert report["claimed"] == 6 and report["errors"] == 2
    assert report["site_timeouts"] == 1
    assert report["error_categories"] == {"inspect_deadline": 1, "record_http_400": 1}
    assert rows[0]["company_id"] not in [r["p_company_id"] for r in state["attempts"]]
    assert rows[1]["company_id"] not in [r["p_company_id"] for r in state["records"]]
    assert report["published"] == 0


def test_geo4_global_budget_stops_additional_claims(monkeypatch):
    state = _mock_queue(monkeypatch, _rows(20))
    monkeypatch.setattr(geo, "RUN_BUDGET_SECONDS", 0.02)

    async def inspect(_web, _row):
        await asyncio.Event().wait()

    monkeypatch.setattr(geo, "inspect_company", inspect)
    report = asyncio.run(geo.run(limit=20, persist=True))
    assert report["status"] == "partial" and report["budget_exhausted"]
    assert state["claims"] == [5] and report["claimed"] == 5
    assert report["processed"] == report["published"] == 0
    assert not state["attempts"]


def test_geo4_short_claim_and_empty_policy_are_bounded(monkeypatch):
    state = _mock_queue(monkeypatch, _rows(2))

    async def inspect(_web, _row):
        return {"status": "no_evidence", "pages": 1}

    monkeypatch.setattr(geo, "inspect_company", inspect)
    report = asyncio.run(geo.run(limit=20, persist=True))
    assert state["claims"] == [5] and report["processed"] == 2
    assert report["published"] == 0
    state = _mock_queue(monkeypatch, [], empty_status="policy_disabled")
    report = asyncio.run(geo.run(limit=20, persist=True))
    assert report["claim_status"] == "policy_disabled"
    assert state["claims"] == [5] and not state["attempts"]
    assert report["claimed"] == 0
    with pytest.raises(ValueError):
        asyncio.run(geo.run(limit=21, persist=False))
    state = _mock_queue(monkeypatch, _rows(20))
    report = asyncio.run(geo.run(limit=20, persist=False))
    assert report["status"] == "dry_run" and state["clients"] == 0


def test_geo4_partial_cli_exits_nonzero(monkeypatch, capsys):
    import sys

    async def run(**_kwargs):
        return {"status": "partial", "published": 0, "errors": 1}

    monkeypatch.setattr(geo, "run", run)
    monkeypatch.setattr(sys, "argv", ["geo4", "--persist"])
    assert geo.main() == 1
    assert '"status": "partial"' in capsys.readouterr().out


# GEO4.D: literal postal syntax and conservative preflight acceptance.
@pytest.mark.parametrize("address", [
    "Via Industria 5, 36100 Vicenza, VI.",
    "Sede Via Industria 5 - 36100 Vicenza - VI",
    "Stabilimento Via Industria 5, 36100 Vicenza (vi)",
    "Contatti Via Industria 5, 36100 Vicenza (VI)",
])
def test_geo4d_literal_postal_formats(address):
    proofs = geo.explicit_text_localities([page("https://fabrica.it/contatti", address)], "fabrica.it")
    assert len(proofs) == 1
    proof = proofs[0]
    assert (proof.city, proof.province_code, proof.postal_code) == ("Vicenza", "VI", "36100")
    assert geo.record_compatible(proof, "fabrica.it")
    assert "36100 Vicenza" in proof.excerpt


def test_geo4d_rejects_non_address_and_wrong_host():
    assert not geo.explicit_text_localities([
        page("https://fabrica.it/", "Mercati serviti: 36100 Vicenza, VI."),
        page("https://otherco.it/", "Via Industria 5, 36100 Vicenza, VI."),
        page("http://fabrica.it/", "Via Industria 5, 36100 Vicenza, VI."),
        page("https://fabrica.it/", "Via Industria 5, 1236100 Vicenza, VI."),
    ], "fabrica.it")


def test_geo4d_longer_literal_address_context_survives_redaction():
    source = "Via Zona Industriale Settore Lavorazioni Meccaniche Edificio Nord Ingresso B 5 36100 Vicenza (vi)"
    proofs = geo.explicit_text_localities([page("https://fabrica.it/", source)], "fabrica.it")
    assert len(proofs) == 1
    assert "Via Zona Industriale" in proofs[0].excerpt
    assert geo.record_compatible(proofs[0], "fabrica.it")


def test_geo4d_alternate_source_does_not_override_conflicting_municipality(monkeypatch):
    home = "https://fabrica.it/"
    contact = "https://fabrica.it/contatti/"
    pages = {
        home: page(home, "Sede Via Roma 12 20100 Milano (MI)"),
        contact: page(contact, "Contatti Via Industria 6 25100 Brescia, BS."),
    }

    async def fetched(_client, url, _base):
        return pages.get(url)

    monkeypatch.setattr(geo, "_fetch_page", fetched)
    monkeypatch.setattr(geo, "contact_links", lambda _home, _domain: [contact])
    result = asyncio.run(geo.inspect_company(object(), {"domain": "fabrica.it", "site": home}))
    assert result == {"status": "multiple_localities", "pages": 2}


def test_geo4d_prefers_complete_evidence_for_same_literal_city(monkeypatch):
    home = "https://fabrica.it/"
    contact = "https://fabrica.it/contatti/"
    pages = {
        home: page(home, "Sede Via Industria 5, 36100 Vicenza, VI."),
        contact: page(contact, "36100 Vicenza (VI)"),
    }

    async def fetched(_client, url, _base):
        return pages.get(url)

    monkeypatch.setattr(geo, "_fetch_page", fetched)
    monkeypatch.setattr(geo, "contact_links", lambda _home, _domain: [contact])
    monkeypatch.setattr(geo, "first_party_text_localities", lambda _pages, _domain: [
        geo.Locality(contact, "36100 Vicenza (VI)", "36100", "Vicenza", "VI"),
    ])
    result = asyncio.run(geo.inspect_company(object(), {"domain": "fabrica.it", "site": home}))
    assert result["status"] == "sourced" and result["source_url"] == home


@pytest.mark.parametrize("rows,category", [
    ([], "istat_no_exact_match"),
    ([{"municipality_name": "Vicenza"}, {"municipality_name": "Vicenza"}], "istat_ambiguous"),
    ([{"municipality_name": "Vicenza", "province_code": "PD", "istat_code": "024116", "region_name": "Veneto"}], "istat_literal_mismatch"),
    ([{"municipality_name": "Vicenza Sud", "province_code": "VI", "istat_code": "024116", "region_name": "Veneto"}], "istat_literal_mismatch"),
    ({}, "istat_contract"),
    ([{"municipality_name": "Vicenza", "province_code": "VI", "istat_code": "024116", "region_name": "Veneto"}], None),
])
def test_geo4d_istat_preflight_is_exact_and_read_only(rows, category):
    class DB:
        async def post(self, url, *, headers, json):
            assert url.endswith("/rest/v1/rpc/crawl_it4_match_municipality")
            assert json == {"p_city": "Vicenza", "p_province_code": "VI"}
            return httpx.Response(200, request=httpx.Request("POST", url), json=rows)

    coro = geo.exact_istat_preflight(DB(), "https://db.example.test", {},
                                    {"city": "Vicenza", "province_code": "VI",
                                     "excerpt": "Via Industria 5, 36100 Vicenza, VI"})
    if category:
        with pytest.raises(geo.LocalityRejected) as exc:
            asyncio.run(coro)
        assert exc.value.category == category
    else:
        asyncio.run(coro)


@pytest.mark.parametrize("city,province,known", [
    ("Carbonia", "SU", True),
    ("Masainas", "SU", True),
    ("Montà d'Alba", "CN", True),
    ("Sanluri", "SU", False),
    ("Carbonia", "CI", False),
    ("Montà d’Alba", "CN", False),
    ("Camagna Monferrato", "AL", False),
])
def test_reviewed_reference_delta_is_diagnostic_only(city, province, known):
    class DB:
        async def post(self, url, *, headers, json):
            assert url.endswith("/rest/v1/rpc/crawl_it4_match_municipality")
            assert json == {"p_city": city, "p_province_code": province}
            return httpx.Response(200, request=httpx.Request("POST", url), json=[])

    with pytest.raises(geo.LocalityRejected) as exc:
        asyncio.run(geo.exact_istat_preflight(DB(), "https://db.example.test", {},
            {"city": city, "province_code": province, "excerpt": f"Via Industria {city} ({province})"}))
    assert exc.value.category == "istat_no_exact_match"
    assert exc.value.reference_delta is known
    assert str(exc.value) == "istat_no_exact_match"


@pytest.mark.parametrize("known", [False, True])
def test_geo4d_unresolved_istat_is_not_recorded_as_no_evidence(monkeypatch, known):
    state = _mock_queue(monkeypatch, _rows(1))

    async def inspect(_web, _row):
        return {"status": "sourced", "pages": 1, "city": "Vicenza",
                "province_code": "VI", "postal_code": "36100",
                "source_url": "https://company-0.example.test/",
                "excerpt": "Via Industria 5 36100 Vicenza (VI)"}

    async def reject(*_args):
        raise geo.LocalityRejected("istat_no_exact_match", reference_delta=known)

    monkeypatch.setattr(geo, "inspect_company", inspect)
    monkeypatch.setattr(geo, "exact_istat_preflight", reject)
    report = asyncio.run(geo.run(limit=1, persist=True))
    assert report["status"] == "partial"
    assert report["error_categories"] == {"istat_no_exact_match": 1}
    assert report["istat_reference_delta_misses"] == int(known)
    assert report["processed"] == report["no_evidence"] == report["published"] == 0
    assert not state["attempts"]


def test_geo4d_only_allowlisted_server_rejection_categories_are_reported():
    request = httpx.Request("POST", "https://db.example.test/")
    for message, expected in [
        ("Exact ISTAT city+province or region policy missing", "record_istat_rejected"),
        ("Incomplete or untrusted first-party business locality", "record_evidence_rejected"),
        ("sensitive arbitrary error contents", "record_http_400"),
    ]:
        response = httpx.Response(400, request=request, json={"code": "22023", "message": message})
        with pytest.raises(httpx.HTTPStatusError) as exc:
            response.raise_for_status()
        assert geo.record_error_category(exc.value, "record") == expected
