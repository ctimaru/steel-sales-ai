"""NET-IT-SEED1 test: index pages are pointers only; nothing is published."""
import unittest
import httpx
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from app.net_it_seed1_pipeline import (
    MAX_LINKS_PER_SOURCE, MAX_PROFILE_PAGES_PER_SOURCE, SeedApi, crawl, harvest,
    inspect_site, looks_italian, outbound_company_domains, profile_links,
    recover_stale_batches, two_level_items,
)

SOURCE = "https://www.associazione-esempio.it/soci"


def page(url, links=(), text=""):
    return SimpleNamespace(url=url, title=None, site_name=None, meta_description=None,
                           h1=None, text=text, links=tuple(links), structured_data=())


class OutboundDomainsTest(unittest.TestCase):
    def test_keeps_only_external_https_company_domains_once(self):
        found = outbound_company_domains(SOURCE, [
            "https://www.carpenteriauno.it/chi-siamo",
            "https://carpenteriauno.it/contatti",          # same company, once
            "/soci/pagina-2",                               # the index itself
            "https://eventi.associazione-esempio.it/",      # index subdomain
            "http://tubidue.it/",                           # http: kept, proposed as https
            "https://www.facebook.com/carpenteriauno",      # platform
            "https://it.linkedin.com/company/x",            # platform subdomain
            "https://www.paginegialle.it/x",                # directory
            "https://user:pw@tubitre.it/",                  # credentials
            "https://tubiquattro.it:8443/",                 # custom port
            "mailto:info@carpenteriauno.it",
            "https://www.acciaicinque.com/it/",
        ], 300)
        self.assertEqual([i["domain"] for i in found],
                         ["carpenteriauno.it", "tubidue.it", "acciaicinque.com"])
        self.assertEqual(found[0]["url"], "https://www.carpenteriauno.it/")
        self.assertEqual(found[1]["url"], "https://tubidue.it/")
        self.assertEqual({i["evidence"] for i in found}, {SOURCE})
        self.assertEqual(set(found[0]), {"domain", "url", "evidence"})

    def test_limit_is_bounded(self):
        links = [f"https://azienda{i}.it/" for i in range(MAX_LINKS_PER_SOURCE + 50)]
        self.assertEqual(len(outbound_company_domains(SOURCE, links, 10)), 10)
        self.assertEqual(len(outbound_company_domains(SOURCE, links, 10**6)),
                         MAX_LINKS_PER_SOURCE)

    def test_italian_filter(self):
        self.assertTrue(looks_italian("carpenteriauno.it", {}))
        self.assertTrue(looks_italian("acciaicinque.com", {"vat_id": "IT 01234567890"}))
        self.assertTrue(looks_italian("acciaicinque.com", {"vat_id": "01234567890"}))
        self.assertFalse(looks_italian("stahlwerk.de", {"vat_id": "DE123456789"}))
        self.assertFalse(looks_italian("acciaicinque.com", {}))

    def test_non_it_domain_requires_first_party_locality(self):
        italian = {
            "vat_id": None,
            "facility_candidates": [{
                "source_url": "https://acciaicinque.com/dove-siamo",
                "source_kind": "json_ld_postal_address",
                "country_code": "IT", "region": "Piemonte",
                "postal_code": "10040", "city": "Givoletto",
            }],
        }
        self.assertTrue(looks_italian("acciaicinque.com", italian))
        foreign_source = {"facility_candidates": [{
            **italian["facility_candidates"][0],
            "source_url": "https://unrelated.it/dove-siamo",
        }]}
        self.assertFalse(looks_italian("acciaicinque.com", foreign_source))
        for invalid in (
            {"region": "California"},
            {"postal_code": "US-10040"},
            {"country_code": "US"},
            {"city": ""},
        ):
            bad = {"facility_candidates": [{
                **italian["facility_candidates"][0], **invalid,
            }]}
            self.assertFalse(looks_italian("acciaicinque.com", bad))

    def test_first_party_postal_text_needs_explicit_italia(self):
        source = "https://acciaicinque.com/"
        candidate = {"vat_id": None}
        self.assertTrue(looks_italian("acciaicinque.com", candidate, [
            page(source, text="Sede: Via Quintino Sella, 10 – 10040 Givoletto (TO) – Italia"),
        ]))
        self.assertFalse(looks_italian("acciaicinque.com", candidate, [
            page(source, text="10040 Givoletto (TO)"),
        ]))
        self.assertFalse(looks_italian("acciaicinque.com", candidate, [
            page("https://unrelated.it/", text="10040 Givoletto (TO) – Italia"),
        ]))


class ProfileLinksTest(unittest.TestCase):
    def test_only_same_site_profiles_below_index_or_hinted(self):
        found = profile_links(SOURCE, [
            "/soci/carpenteria-uno",                 # below the index
            "https://www.associazione-esempio.it/soci/tubi-due/",
            "/soci/carpenteria-uno",                 # duplicate
            "/espositori/acciai-tre",                # directory hint
            "/soci?page=2",                          # query: pagination
            "/soci/pagina/3",                        # pagination
            "/soci/login",                           # not a profile
            "/news/assemblea-2026",                  # unrelated page
            "/chi-siamo",                            # unrelated page
            "https://www.carpenteriauno.it/",        # external: level one, not here
            "http://www.associazione-esempio.it/soci/x",  # not https
        ], 300)
        self.assertEqual(found, [
            "https://www.associazione-esempio.it/soci/carpenteria-uno",
            "https://www.associazione-esempio.it/soci/tubi-due/",
            "https://www.associazione-esempio.it/espositori/acciai-tre",
        ])

    def test_profile_limit_is_bounded(self):
        links = [f"/soci/azienda-{i}" for i in range(MAX_PROFILE_PAGES_PER_SOURCE + 40)]
        self.assertEqual(len(profile_links(SOURCE, links, 5)), 5)
        self.assertEqual(len(profile_links(SOURCE, links, 10**6)), MAX_PROFILE_PAGES_PER_SOURCE)


class ProfilePatternTest(unittest.TestCase):
    CATALOG = "https://www.fiera-esempio.it/portale/it/espositori?page=2"

    def test_pattern_follows_query_profiles_beside_the_index(self):
        links = [
            "/portale/it/acme-srl?slug=acme-srl",
            "https://www.fiera-esempio.it/portale/it/tubi-beta-spa?slug=tubi-beta-spa",
            "/portale/it/espositori?page=3",          # pagination, no slug
            "/portale/it/contatti",                   # navigation
            "https://altro-sito.it/portale/it/x?slug=x",  # other site
            "http://www.fiera-esempio.it/portale/it/gamma?slug=gamma",  # not https
        ]
        found = profile_links(self.CATALOG, links, 300, r"^/portale/it/[^/?]+\?slug=")
        self.assertEqual(found, [
            "https://www.fiera-esempio.it/portale/it/acme-srl?slug=acme-srl",
            "https://www.fiera-esempio.it/portale/it/tubi-beta-spa?slug=tubi-beta-spa",
        ])
        # Without the pattern the generic heuristic follows none of them.
        self.assertEqual(profile_links(self.CATALOG, links, 300), [])

    def test_invalid_pattern_falls_back_to_heuristic(self):
        links = ["/soci/carpenteria-uno", "/soci/acme?slug=acme"]
        self.assertEqual(profile_links(SOURCE, links, 300, "([unclosed"),
                         ["https://www.associazione-esempio.it/soci/carpenteria-uno"])


class FakeApi:
    def __init__(self, replies):
        self.replies, self.calls = replies, []

    async def call(self, name, payload):
        self.calls.append((name, payload))
        reply = self.replies[name]
        return reply.pop(0) if isinstance(reply, list) else reply


class PipelineTest(unittest.IsolatedAsyncioTestCase):
    async def test_dry_run_claims_nothing(self):
        api = FakeApi({})
        self.assertEqual((await harvest(api, None, max_sources=5, persist=False))["sources"], 0)
        self.assertEqual((await crawl(api, None, limit=50, persist=False))["visited"], 0)
        self.assertEqual(api.calls, [])

    async def test_rpc_allowlist(self):
        api = SeedApi(None, "https://example.supabase.co", "k" * 40)
        with self.assertRaises(ValueError):
            await api.call("net_it_auto3_set_policy", {})

    async def test_harvest_stages_only_domains(self):
        api = FakeApi({
            "net_it_seed1_claim_sources": {"contract": "net-it-seed1-sources-v1", "status": "ok",
                "items": [{"id": "s1", "url": SOURCE, "max_links": 300}]},
            "net_it_seed1_stage": {"contract": "net-it-seed1-stage-v1", "staged": 1,
                "already_known": 0, "published": 0},
        })
        index = page(SOURCE, ["https://www.carpenteriauno.it/", "https://www.facebook.com/x"],
                     text="Mario Rossi, titolare, tel. 333 0000000")
        with patch("app.net_it_seed1_pipeline._fetch_page", new=AsyncMock(return_value=index)):
            report = await harvest(api, None, max_sources=5, persist=True)
        self.assertEqual(report["staged"], 1)
        staged = dict(api.calls)["net_it_seed1_stage"]
        self.assertEqual(staged["p_items"], [{"domain": "carpenteriauno.it",
            "url": "https://www.carpenteriauno.it/", "evidence": SOURCE}])
        self.assertNotIn("Rossi", str(api.calls))

    async def test_robots_refusal_of_index_is_respected(self):
        api = FakeApi({"net_it_seed1_claim_sources": {"contract": "net-it-seed1-sources-v1",
            "status": "ok", "items": [{"id": "s1", "url": SOURCE, "max_links": 300}]}})
        with patch("app.net_it_seed1_pipeline._fetch_page", new=AsyncMock(return_value=None)):
            report = await harvest(api, None, max_sources=5, persist=True)
        self.assertEqual((report["unreadable"], report["staged"]), (1, 0))
        self.assertEqual([c[0] for c in api.calls], ["net_it_seed1_claim_sources"])

    async def test_site_redirecting_elsewhere_is_not_a_candidate(self):
        item = {"domain": "carpenteriauno.it", "url": "https://www.carpenteriauno.it/"}
        with patch("app.net_it_seed1_pipeline._fetch_page",
                   new=AsyncMock(return_value=page("https://altra-azienda.it/"))):
            outcome, candidate, _ = await inspect_site(None, item)
        self.assertEqual((outcome, candidate), ("no_candidate", None))

    async def test_bare_domain_down_retries_www(self):
        # NET-IT-SEED1-YIELD1: many sites answer only on www.
        item = {"domain": "officinauno.it", "url": "https://officinauno.it/"}
        fetch = AsyncMock(side_effect=[None, page("https://www.officinauno.it/")])
        with patch("app.net_it_seed1_pipeline._fetch_page", new=fetch), \
             patch("app.net_it_seed1_pipeline._it_priority_links", return_value=[]), \
             patch("app.net_it_seed1_pipeline.extract_candidate", return_value=None):
            outcome, _, detail = await inspect_site(None, item)
        self.assertEqual(fetch.await_args_list[1].args[1], "https://www.officinauno.it/")
        self.assertEqual((outcome, detail), ("no_candidate", "no steel role evidence on the site"))

    async def test_www_site_down_retries_apex_once(self):
        item = {"domain": "officinauno.it", "url": "https://www.officinauno.it/"}
        fetch = AsyncMock(side_effect=[None, page("https://officinauno.it/")])
        with patch("app.net_it_seed1_pipeline._fetch_page", new=fetch), \
             patch("app.net_it_seed1_pipeline._it_priority_links", return_value=[]), \
             patch("app.net_it_seed1_pipeline.extract_candidate", return_value=None):
            outcome, _, _ = await inspect_site(None, item)
        self.assertEqual(fetch.await_count, 2)
        self.assertEqual(fetch.await_args_list[1].args[1], "https://officinauno.it/")
        self.assertEqual(outcome, "no_candidate")

    async def test_transient_errors_record_retryable_class_only_after_both_fail(self):
        item = {"domain": "officinauno.it", "url": "https://officinauno.it/"}
        with patch("app.net_it_seed1_pipeline._fetch_page",
                   new=AsyncMock(side_effect=[httpx.ReadTimeout("timeout"),
                                              httpx.ReadTimeout("timeout")])):
            outcome, candidate, detail = await inspect_site(None, item)
        self.assertEqual((outcome, candidate, detail), ("unreachable", None, "ReadTimeout"))

    async def test_robots_refusal_not_relabelled_transient(self):
        item = {"domain": "officinauno.it", "url": "https://officinauno.it/"}
        with patch("app.net_it_seed1_pipeline._fetch_page",
                   new=AsyncMock(side_effect=[httpx.ReadTimeout("timeout"), None])):
            outcome, candidate, detail = await inspect_site(None, item)
        self.assertEqual((outcome, candidate, detail),
                         ("unreachable", None, "robots refusal or no readable page"))

    async def test_foreign_site_is_dropped(self):
        item = {"domain": "stahlwerk.de", "url": "https://www.stahlwerk.de/"}
        with patch("app.net_it_seed1_pipeline._fetch_page",
                   new=AsyncMock(return_value=page("https://www.stahlwerk.de/"))), \
             patch("app.net_it_seed1_pipeline.extract_candidate",
                   return_value={"legal_name": "Stahlwerk GmbH", "vat_id": None}):
            outcome, candidate, _ = await inspect_site(None, item)
        self.assertEqual((outcome, candidate), ("not_italian", None))

    async def test_crawl_records_each_site_and_always_closes_the_run(self):
        api = FakeApi({
            "net_it_seed1_claim_batch": [
                {"contract": "net-it-seed1-batch-v1", "status": "ok", "run_id": "r1",
                 "items": [{"domain": "carpenteriauno.it", "url": "https://www.carpenteriauno.it/"}]},
                {"contract": "net-it-seed1-batch-v1", "status": "queue_empty", "items": []}],
            "net_it_seed1_record": {"contract": "net-it-seed1-record-v1",
                                     "outcome": "candidate", "published": 0},
            "net_it_seed1_finish_batch": {"contract": "net-it-seed1-finish-v1"},
        })
        with patch("app.net_it_seed1_pipeline.inspect_site", new=AsyncMock(
                return_value=("candidate", {"legal_name": "Carpenteria Uno S.r.l."}, None))), \
             patch("app.net_it_seed1_pipeline.recover_stale_batches", new=AsyncMock(
                return_value={"runs_closed": 0, "domains_requeued": 0})):
            report = await crawl(api, None, limit=200, persist=True)
        self.assertEqual((report["visited"], report["candidates"], report["published"]), (1, 1, 0))
        self.assertIn("net_it_seed1_finish_batch", [c[0] for c in api.calls])


class TwoLevelHarvestTest(unittest.IsolatedAsyncioTestCase):
    def profiles(self):
        base = "https://www.associazione-esempio.it/soci/"
        sponsor = "https://www.sponsor-fiera.it/"
        return {
            SOURCE: page(SOURCE, [f"/soci/azienda-{i}" for i in range(6)]
                         + ["https://www.facebook.com/assoc"]),
            **{f"{base}azienda-{i}": page(f"{base}azienda-{i}",
                [f"https://www.azienda{i}.it/", sponsor, "https://www.linkedin.com/x"],
                text="Referente: Mario Rossi") for i in range(5)},
            f"{base}azienda-5": page(f"{base}azienda-5", [sponsor]),   # only the sponsor
        }

    async def test_follows_profiles_keeps_company_site_drops_sponsor(self):
        pages = self.profiles()
        async def fake_fetch(client, url, base):
            return pages.get(url)
        with patch("app.net_it_seed1_pipeline._fetch_page", new=fake_fetch):
            items, read = await two_level_items(None, SOURCE, pages[SOURCE].links, 300,
                                                pause_seconds=0)
        self.assertEqual(read, 6)
        self.assertEqual([i["domain"] for i in items], [f"azienda{i}.it" for i in range(5)])
        self.assertEqual(items[0]["evidence"],
                         "https://www.associazione-esempio.it/soci/azienda-0")
        self.assertNotIn("sponsor-fiera.it", str(items))
        self.assertEqual(set(items[0]), {"domain", "url", "evidence"})

    async def test_profile_pause_honours_robots_crawl_delay(self):
        pages = self.profiles()
        async def fake_fetch(client, url, base):
            return pages.get(url)
        sleeps = []
        async def fake_sleep(seconds):
            sleeps.append(seconds)
        with patch("app.net_it_seed1_pipeline._fetch_page", new=fake_fetch), \
             patch("app.net_it_seed1_pipeline.robots_crawl_delay",
                   new=AsyncMock(return_value=10.0)), \
             patch("app.net_it_seed1_pipeline.asyncio.sleep", new=fake_sleep):
            await two_level_items(object(), SOURCE, pages[SOURCE].links, 300)
        self.assertEqual(sleeps, [10.0] * 5)          # 6 profiles, pause between them
        sleeps.clear()
        with patch("app.net_it_seed1_pipeline._fetch_page", new=fake_fetch), \
             patch("app.net_it_seed1_pipeline.robots_crawl_delay",
                   new=AsyncMock(return_value=600.0)), \
             patch("app.net_it_seed1_pipeline.asyncio.sleep", new=fake_sleep):
            await two_level_items(object(), SOURCE, pages[SOURCE].links, 300)
        self.assertEqual(set(sleeps), {20.0})         # capped, never below the ask's cap
        sleeps.clear()
        with patch("app.net_it_seed1_pipeline._fetch_page", new=fake_fetch), \
             patch("app.net_it_seed1_pipeline.robots_crawl_delay",
                   new=AsyncMock(return_value=0.0)), \
             patch("app.net_it_seed1_pipeline.asyncio.sleep", new=fake_sleep):
            await two_level_items(object(), SOURCE, pages[SOURCE].links, 300)
        self.assertEqual(set(sleeps), {0.4})          # default politeness pause

    async def test_harvest_uses_two_levels_only_when_index_links_few_sites(self):
        pages = self.profiles()
        async def fake_fetch(client, url, base):
            return pages.get(url)
        api = FakeApi({
            "net_it_seed1_claim_sources": {"contract": "net-it-seed1-sources-v1", "status": "ok",
                "items": [{"id": "s1", "url": SOURCE, "max_links": 300}]},
            "net_it_seed1_stage": {"contract": "net-it-seed1-stage-v1", "staged": 5,
                "already_known": 0, "published": 0},
        })
        with patch("app.net_it_seed1_pipeline._fetch_page", new=fake_fetch), \
             patch("app.net_it_seed1_pipeline.PROFILE_PAUSE_SECONDS", 0):
            report = await harvest(api, None, max_sources=5, persist=True)
        self.assertEqual((report["profiles_read"], report["links_found"], report["published"]),
                         (6, 5, 0))
        staged = dict(api.calls)["net_it_seed1_stage"]["p_items"]
        self.assertEqual(len(staged), 5)
        self.assertNotIn("Rossi", str(api.calls))

        # An index that already links many websites directly is not crawled deeper.
        direct = page(SOURCE, [f"https://www.diretta{i}.it/" for i in range(12)]
                      + [f"/soci/azienda-{i}" for i in range(6)])
        fetched = []
        async def count_fetch(client, url, base):
            fetched.append(url)
            return direct
        api2 = FakeApi({
            "net_it_seed1_claim_sources": {"contract": "net-it-seed1-sources-v1", "status": "ok",
                "items": [{"id": "s1", "url": SOURCE, "max_links": 300}]},
            "net_it_seed1_stage": {"contract": "net-it-seed1-stage-v1", "staged": 12,
                "already_known": 0, "published": 0},
        })
        with patch("app.net_it_seed1_pipeline._fetch_page", new=count_fetch):
            report2 = await harvest(api2, None, max_sources=5, persist=True)
        self.assertEqual((fetched, report2["profiles_read"]), ([SOURCE], 0))


class PatternHarvestTest(unittest.IsolatedAsyncioTestCase):
    async def test_pattern_source_stages_only_profile_websites(self):
        catalog = "https://www.fiera-esempio.it/portale/it/espositori?page=1"
        base = "https://www.fiera-esempio.it/portale/it/"
        pages = {
            catalog: page(catalog, ["https://www.banner-sponsor.it/"]
                          + [f"/portale/it/espositore-{i}?slug=espositore-{i}" for i in range(4)]),
            **{f"{base}espositore-{i}?slug=espositore-{i}": page(
                f"{base}espositore-{i}?slug=espositore-{i}",
                [f"http://www.espositore{i}.it", "https://www.meccanicanews.com/x"])
               for i in range(4)},
        }
        async def fake_fetch(client, url, base_url):
            return pages.get(url)
        api = FakeApi({
            "net_it_seed1_claim_sources": {"contract": "net-it-seed1-sources-v1", "status": "ok",
                "items": [{"id": "s1", "url": catalog, "max_links": 300,
                           "profile_pattern": r"^/portale/it/[^/?]+\?slug="}]},
            "net_it_seed1_stage": {"contract": "net-it-seed1-stage-v1", "staged": 4,
                "already_known": 0, "published": 0},
        })
        with patch("app.net_it_seed1_pipeline._fetch_page", new=fake_fetch), \
             patch("app.net_it_seed1_pipeline.PROFILE_PAUSE_SECONDS", 0):
            report = await harvest(api, None, max_sources=5, persist=True)
        staged = dict(api.calls)["net_it_seed1_stage"]["p_items"]
        self.assertEqual([i["domain"] for i in staged], [f"espositore{i}.it" for i in range(4)])
        self.assertTrue(all(i["url"].startswith("https://") for i in staged))
        self.assertNotIn("banner-sponsor.it", str(staged))
        self.assertNotIn("meccanicanews.com", str(staged))
        self.assertEqual(report["profiles_read"], 4)


class StaleBatchRecoveryTest(unittest.IsolatedAsyncioTestCase):
    async def test_old_runs_are_closed_via_existing_rpc_without_publication(self):
        run = "264b81df-2465-41ab-bc04-a6d763f1b66e"
        response = SimpleNamespace(status_code=200, json=lambda: [{"id": run}])
        client = SimpleNamespace(get=AsyncMock(return_value=response))
        api = SimpleNamespace(_client=client, _url="https://db.example",
                              _headers={"apikey": "test-key"}, call=AsyncMock(
                return_value={"contract": "net-it-seed1-finish-v1",
                              "published": 0, "requeued": 0}))
        result = await recover_stale_batches(api)
        self.assertEqual(result, {"runs_closed": 1, "domains_requeued": 0})
        self.assertEqual(api.call.await_args.args[0], "net_it_seed1_finish_batch")
        self.assertEqual(api.call.await_args.args[1], {"p_run_id": run})
        params = client.get.await_args.kwargs["params"]
        self.assertEqual(params["status"], "eq.running")
        self.assertEqual(params["limit"], "5")

    async def test_rejects_malformed_run_ids_without_rpcs(self):
        response = SimpleNamespace(status_code=200, json=lambda: [{"id": "not-a-uuid"}])
        client = SimpleNamespace(get=AsyncMock(return_value=response))
        api = SimpleNamespace(_client=client, _url="https://db.example",
                              _headers={}, call=AsyncMock())
        with self.assertRaises(RuntimeError):
            await recover_stale_batches(api)
        api.call.assert_not_awaited()


if __name__ == "__main__":
    unittest.main()
