"""NET-IT-AUTO2 test: machine review must never forge human approval."""
import asyncio
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from app.net_it_auto2_reviewer import (
    _is_capital_company,_name_evidenced,_validate_official_website,inspect_candidate,review_batch,
    MAX_BATCH,VERSION,
)


def row(name="Carpenteria Test S.r.l.", domain="carpenteriatest.it", **changes):
    data={
      "id":"00000000-0000-0000-0000-000000017001",
      "company_name":name,"domain":domain,
      "url":f"https://{domain}/chi-siamo",
      "website_url":f"https://{domain}/",
      "role_keys":["processor_service_provider"],
      "quality_flags":[],
    }
    data.update(changes)
    return data


def page(text, url="https://carpenteriatest.it/chi-siamo"):
    return SimpleNamespace(url=url,title="Carpenteria Test",site_name="Carpenteria Test",
                           h1="Carpenteria Test",text=text,links=())


class FirstPartyReviewTest(unittest.TestCase):
    def test_name_exact_but_not_partial(self):
        self.assertTrue(_name_evidenced("Carpenteria Test S.r.l.",
                 ["Benvenuti in Carpenteria Test S.r.l., lavorazioni industriali"]))
        self.assertFalse(_name_evidenced("Carpenteria Test S.r.l.",
                 ["Altra Carpenteria Industriale S.r.l."]))
        self.assertFalse(_name_evidenced("AB",["AB costruzioni"]))
    def test_brand_without_legal_form_cannot_verify_srl(self):
        self.assertFalse(_name_evidenced("Carpenteria Test S.r.l.",
                         ["Carpenteria Test costruzioni e lavorazioni industriali"]))
        self.assertTrue(_name_evidenced("Carpenteria Test S.r.l.",
                         ["Carpenteria Test SRL costruzioni e lavorazioni industriali"]))

    def test_only_capital_companies_as_whole_token(self):
        for name in ("Carpenteria Test S.r.l.","Tubi Nord SPA","Officina Uno s.r.l.s.",
                     "Acciai Due S. p. A.","Carpenteria Bianchi Simone & C. S.n.c.",
                     "Valle S.a.s.","Metalli Tre snc"):
            self.assertTrue(_is_capital_company(name),name)
        for name in ("Officine Gasparini","Spada Lavorazioni","Officina Casrl",
                     "Carpenteria Sassi","Officina Sasso"):
            self.assertFalse(_is_capital_company(name),name)

    def test_url_domain_is_canonical_and_https(self):
        self.assertEqual(_validate_official_website(row())[1],"carpenteriatest.it")
        with self.assertRaises(ValueError):
            _validate_official_website(row(url="https://other.it/carpenteria"))
        with self.assertRaises(ValueError):
            _validate_official_website(row(url="http://carpenteriatest.it/"))
        with self.assertRaises(ValueError):
            _validate_official_website(row(domain="linkedin.com"))
    def test_version_and_batch_caps(self):
        self.assertEqual(VERSION,"net-it-auto2-firstparty-v4")
        self.assertEqual(MAX_BATCH,50)


class SourceReviewTest(unittest.IsolatedAsyncioTestCase):
    async def test_first_party_evidence_can_only_support_identity(self):
        with patch("app.net_it_auto2_reviewer._fetch_page",
                  new=AsyncMock(return_value=page(
                    "Carpenteria Test S.r.l. Costruzioni metalliche industriali."))):
            outcome=await inspect_candidate(None,row())
        self.assertEqual(outcome["p_verdict"],"identity_supported")
        self.assertEqual(outcome["p_rights_state"],"unknown")
        self.assertTrue(outcome["p_matched_name"])
        self.assertEqual(len(outcome["p_hash"]),64)
        self.assertNotIn("p_approved",outcome)
        self.assertNotIn("p_commit",outcome)

    async def test_legacy_identity_hold_cleared_only_by_first_party_name(self):
        # v2: the legacy flag asks for exactly this check; it is not a reason by itself.
        with patch("app.net_it_auto2_reviewer._fetch_page",
                  new=AsyncMock(return_value=page("Carpenteria Test S.r.l."))):
            outcome=await inspect_candidate(None,row(
                  quality_flags=["legal_identity_not_verified"]))
        self.assertEqual(outcome["p_verdict"],"identity_supported")
        self.assertEqual(outcome["p_reviewer_version"],"net-it-auto2-firstparty-v4")
        with patch("app.net_it_auto2_reviewer._fetch_page",
                  new=AsyncMock(return_value=page("Carpenteria Test costruzioni"))):
            outcome=await inspect_candidate(None,row(
                  quality_flags=["legal_identity_not_verified"]))
        self.assertEqual(outcome["p_verdict"],"needs_human")
        self.assertIn("corporate_name_not_evidenced",outcome["p_reasons"])

    async def test_nigrelli_address_cannot_be_supported_as_company(self):
        body = ("C.da Piana snc Caronia ME. "
                "COSTRUZIONI MECCANICHE NIGRELLI SRL P.IVA 03359330838")
        with patch("app.net_it_auto2_reviewer._fetch_page",
                   new=AsyncMock(return_value=page(body, url="https://grupponigrelli.it/"))):
            outcome = await inspect_candidate(None,row(
                name="C.da Piana S.n.c.",domain="grupponigrelli.it"))
        self.assertEqual(outcome["p_verdict"],"identity_supported")
        self.assertEqual(outcome["p_observed_name"],"COSTRUZIONI MECCANICHE NIGRELLI SRL")
        self.assertEqual(outcome["_identity_correction"]["p_legal_name"],
                         "COSTRUZIONI MECCANICHE NIGRELLI SRL")

    async def test_vital_contact_button_not_company_name(self):
        with patch("app.net_it_auto2_reviewer._fetch_page",
                   new=AsyncMock(return_value=page(
                       "CONTATTACI ORA VITAL SRL P.IVA 01291660288",
                       url="https://vitalsrl.com/"))):
            outcome = await inspect_candidate(None,row(name="ORA VITAL SRL",
                                                        domain="vitalsrl.com"))
        self.assertEqual(outcome["p_verdict"],"identity_supported")
        self.assertEqual(outcome["_identity_correction"]["p_legal_name"],"VITAL SRL")

    async def test_sole_trader_context_still_human_exception(self):
        with patch("app.net_it_auto2_reviewer._fetch_page",
                  new=AsyncMock(return_value=page("Carpenteria Test S.r.l."))):
            outcome=await inspect_candidate(None,row(
                  quality_flags=["legal_identity_not_verified","historical_sole_trader_vat_context"]))
        self.assertEqual(outcome["p_verdict"],"needs_human")
        self.assertIn("sole_trader_identity_exception",outcome["p_reasons"])

    async def test_name_found_on_contact_page_not_home(self):
        home=SimpleNamespace(url="https://carpenteriatest.it/",title="Home",site_name=None,h1=None,
            text="Benvenuti, costruzioni metalliche.",
            links=("/prodotti","/contatti","https://altro.it/privacy","/blog/news"))
        contact=page("Carpenteria Test S.r.l. - P.IVA 01234567890",url="https://carpenteriatest.it/contatti")
        prodotti=page("Tubi e lamiere",url="https://carpenteriatest.it/prodotti")
        fetched=[]
        async def fake_fetch(client,url,base):
            fetched.append(url)
            return {"https://carpenteriatest.it/chi-siamo":home,
                    "https://carpenteriatest.it/contatti":contact,
                    "https://carpenteriatest.it/prodotti":prodotti}.get(url)
        with patch("app.net_it_auto2_reviewer._fetch_page",new=fake_fetch):
            outcome=await inspect_candidate(None,row())
        self.assertEqual(outcome["p_verdict"],"identity_supported")
        # legal/contact page is read before product pages; other domains never.
        self.assertEqual(fetched[1],"https://carpenteriatest.it/contatti")
        self.assertNotIn("https://altro.it/privacy",fetched)
        self.assertNotIn("https://carpenteriatest.it/blog/news",fetched)

    async def test_footer_beyond_18000_chars_is_read(self):
        text=("lavorazioni " * 1700)+" Carpenteria Test S.r.l. P.IVA 01234567890"
        self.assertGreater(text.index("Carpenteria Test S.r.l."),18000)
        with patch("app.net_it_auto2_reviewer._fetch_page",
                  new=AsyncMock(return_value=page(text))):
            outcome=await inspect_candidate(None,row())
        self.assertEqual(outcome["p_verdict"],"identity_supported")

    async def test_explicit_reuse_restriction_blocks(self):
        with patch("app.net_it_auto2_reviewer._fetch_page",
                  new=AsyncMock(return_value=page(
                    "Carpenteria Test S.r.l. È vietato il riutilizzo dei dati."))):
            outcome=await inspect_candidate(None,row())
        self.assertEqual(outcome["p_verdict"],"blocked")
        self.assertEqual(outcome["p_rights_state"],"restricts_reuse")

    async def test_partnership_admitted_with_full_name_on_site(self):
        # v3: S.n.c./S.a.s. pass with the same first-party full-name check.
        name="Carpenteria Bianchi Simone & C. S.n.c."
        with patch("app.net_it_auto2_reviewer._fetch_page",
                  new=AsyncMock(return_value=page(f"{name} lavorazioni"))):
            outcome=await inspect_candidate(None,row(name=name))
        self.assertEqual(outcome["p_verdict"],"identity_supported")
        self.assertNotIn("legal_form_requires_human_review",outcome["p_reasons"])

    async def test_partnership_without_full_name_on_site_stays_human(self):
        name="Valle Metalli S.a.s."
        with patch("app.net_it_auto2_reviewer._fetch_page",
                  new=AsyncMock(return_value=page("Valle Metalli lavorazioni lamiera"))):
            outcome=await inspect_candidate(None,row(name=name))
        self.assertEqual(outcome["p_verdict"],"needs_human")
        self.assertIn("corporate_name_not_evidenced",outcome["p_reasons"])

    async def test_v4_corrects_brand_to_ragione_sociale_on_site(self):
        footer = "Lavorazioni lamiera. © 2025 Mattiolo S.r.l. - P.IVA 01234567890"
        with patch("app.net_it_auto2_reviewer._fetch_page",
                  new=AsyncMock(return_value=page(footer, url="https://mattiolosrl.it/"))):
            outcome=await inspect_candidate(None,row(name="mattiolosrl",domain="mattiolosrl.it"))
        self.assertEqual(outcome["p_verdict"],"identity_supported")
        self.assertEqual(outcome["p_observed_name"],"Mattiolo S.r.l.")
        self.assertEqual(outcome["_identity_correction"]["p_legal_name"],"Mattiolo S.r.l.")
        self.assertEqual(outcome["_identity_correction"]["p_vat_id"],"01234567890")
        self.assertEqual(outcome["_identity_correction"]["p_reviewer_version"],
                         "net-it-auto2-firstparty-v4")

    async def test_overture_ui_prefix_is_corrected_before_identity_support(self):
        cases = (
            ("coltro-carpenteriaverona.it", "Immagini Coltro Srl",
             "Coltro srl carpenteria. Immagini Coltro Srl | P.IVA: 02194750234",
             "Coltro srl"),
            ("inbrofer.com", "Dom Chiuso IN.BRO.FER S.R.L.",
             "Dom Chiuso IN.BRO.FER S.R.L. carpenteria in acciaio inox",
             "IN.BRO.FER S.R.L."),
        )
        for domain, bad_name, first_party_text, good_name in cases:
            with self.subTest(domain=domain):
                with patch("app.net_it_auto2_reviewer._fetch_page",
                           new=AsyncMock(return_value=page(
                               first_party_text, url=f"https://{domain}/"))):
                    result = await inspect_candidate(
                        None, row(name=bad_name, domain=domain))
                self.assertEqual(result["p_verdict"], "identity_supported")
                self.assertEqual(result["p_observed_name"], good_name)
                self.assertEqual(result["_identity_correction"]["p_legal_name"], good_name)
                self.assertEqual(result["p_rights_state"], "unknown")
                self.assertNotIn("p_approved", result)

    async def test_piemonte_v4_recovers_legal_name_even_if_bad_guess_matches(self):
        # Real pending Piemonte patterns, 17 Nov: an old first-party crawler
        # guess includes a year, copyright, privacy or marketing sentence.
        # Even though that *whole* string is present on the official site,
        # v4 must use the independently evidenced, domain-related legal name.
        cases = (
            ("mcmonarbario.com", "2020 MC MONARBARIO S.r.l.",
             "© 2020 MC MONARBARIO S.r.l. P.IVA 00463280016", "MC MONARBARIO S.r.l."),
            ("metald.it", "2023 Tutti i diritti riservati a Metal D S.r.l.",
             "© 2023 Tutti i diritti riservati a Metal D S.r.l. - P.IVA 00195980065",
             "Metal D S.r.l."),
            ("prlamiera.com", "suggerendo metodologie produttive più appropriate. PR LAMIERA S.r.l.",
             "suggerendo metodologie produttive più appropriate. PR LAMIERA S.r.l. P.IVA 02451810069",
             "PR LAMIERA S.r.l."),
            ("tbsrl.it", "branded social media profiles. Informativa privacy e cookie Tecnomeccanica Biellese S.r.l.",
             "branded social media profiles. Informativa privacy e cookie Tecnomeccanica Biellese S.r.l.",
             "Tecnomeccanica Biellese S.r.l."),
            ("trafileriemonferrato.com", "siamo sicuri che non rimarrete delusi. Trafilerie del Monferrato S.r.l.",
             "siamo sicuri che non rimarrete delusi. Trafilerie del Monferrato S.r.l. P.IVA 02493570069",
             "Trafilerie del Monferrato S.r.l."),
        )
        for domain, contaminated, first_party, expected in cases:
            with self.subTest(domain=domain):
                with patch("app.net_it_auto2_reviewer._fetch_page",
                           new=AsyncMock(return_value=page(
                               first_party, url=f"https://{domain}/"))):
                    outcome = await inspect_candidate(
                        None, row(name=contaminated, domain=domain))
                self.assertEqual(outcome["p_verdict"], "identity_supported")
                self.assertEqual(outcome["p_observed_name"], expected)
                self.assertEqual(outcome["_identity_correction"]["p_legal_name"], expected)
                self.assertEqual(outcome["p_rights_state"], "unknown")
                self.assertNotIn("p_approved", outcome)

    async def test_national_backlog_name_recovery_without_forged_approval(self):
        # The first-party company name is observed in the actual body.
        # We only trim a year, navigation heading or content AFTER a legal form.
        cases = (
            ("arper.com", "2011-2026 Arper SPA",
             "© 2011-2026 Arper SPA - P.IVA 01234567890", "Arper SPA"),
            ("carpenteriagrisenti.it", "grisenti.S.n.c.",
             "© grisenti.S.n.c. P.IVA 01234567890", "Grisenti S.n.c."),
            ("cdm2022srl.com",
             "E SERRAMENTI IN ALLUMINIO Approfondisci ZANZARIERE Approfondisci PORTE BLINDATE Approfondisci CDM S.r.l.",
             "E SERRAMENTI IN ALLUMINIO Approfondisci ZANZARIERE Approfondisci PORTE BLINDATE Approfondisci CDM S.r.l.",
             "CDM S.r.l."),
            ("waldem.it", "Waldem Container Shelter Srl Monoblocchi Box dal 1981",
             "© 2026 Waldem Container Shelter Srl Monoblocchi Box dal 1981",
             "Waldem Container Shelter Srl"),
        )
        for domain, old, body, expected in cases:
            with self.subTest(domain=domain):
                with patch("app.net_it_auto2_reviewer._fetch_page",
                           new=AsyncMock(return_value=page(
                               body, url=f"https://{domain}/"))):
                    result = await inspect_candidate(
                        None, row(name=old, domain=domain))
                self.assertEqual(result["p_verdict"], "identity_supported")
                self.assertEqual(result["p_observed_name"], expected)
                self.assertEqual(result["_identity_correction"]["p_legal_name"], expected)
                self.assertEqual(result["p_rights_state"], "unknown")
                self.assertNotIn("p_approved", result)

    async def test_no_correction_for_unrelated_legal_entity_in_website_credit(self):
        with patch("app.net_it_auto2_reviewer._fetch_page",
                   new=AsyncMock(return_value=page(
                       "© 2026 Mario Servizi. Powered by Agency Website S.r.l.",
                       url="https://marioservizi.it/"))):
            result=await inspect_candidate(
                None,row(name="Mario Servizi",domain="marioservizi.it"))
        self.assertNotEqual(result["p_verdict"],"identity_supported")
        self.assertNotIn("_identity_correction",result)

    async def test_clean_first_party_name_does_not_trigger_identity_write(self):
        with patch("app.net_it_auto2_reviewer._fetch_page",
                   new=AsyncMock(return_value=page(
                       "© 2023 Metal D S.r.l. - P.IVA 00195980065",
                       url="https://metald.it/"))):
            outcome = await inspect_candidate(None, row(
                name="Metal D S.r.l.", domain="metald.it"))
        self.assertEqual(outcome["p_verdict"], "identity_supported")
        self.assertNotIn("_identity_correction", outcome)

    async def test_consolidation_page_noise_alone_cannot_support_identity(self):
        # The positive copyright/privacy cases from #1386 already live in
        # test_piemonte_v4_recovers_legal_name_even_if_bad_guess_matches.
        # Recover its missing explicit negative regression. A dirty guess
        # must not become supported merely because a footer repeats it.
        for dirty in ("2026 Privacy Cookie S.r.l.", "Privacy Cookie S.r.l.",
                      "Contatti Preventivo S.r.l."):
            with self.subTest(dirty=dirty):
                with patch("app.net_it_auto2_reviewer._fetch_page",
                           new=AsyncMock(return_value=page(
                               dirty, url="https://officina-prova.it/"))):
                    outcome = await inspect_candidate(
                        None, row(name=dirty, domain="officina-prova.it"))
                self.assertNotEqual(outcome["p_verdict"], "identity_supported")
                self.assertNotIn("_identity_correction", outcome)
                self.assertNotIn("p_approved", outcome)

    async def test_v4_no_company_name_on_site_is_explicit(self):
        with patch("app.net_it_auto2_reviewer._fetch_page",
                  new=AsyncMock(return_value=page("Officina Emme lavori in ferro",
                                                  url="https://officinaemme.it/"))):
            outcome=await inspect_candidate(None,row(name="Officina Emme",domain="officinaemme.it"))
        self.assertEqual(outcome["p_verdict"],"needs_human")
        self.assertIn("no_company_name_on_site",outcome["p_reasons"])
        self.assertNotIn("_identity_correction",outcome)

    async def test_sole_trader_stays_human_exception(self):
        name="Carpenteria Rossi Mario"
        with patch("app.net_it_auto2_reviewer._fetch_page",
                  new=AsyncMock(return_value=page(f"{name} lavorazioni"))):
            outcome=await inspect_candidate(None,row(name=name))
        self.assertEqual(outcome["p_verdict"],"needs_human")
        self.assertIn("legal_form_requires_human_review",outcome["p_reasons"])

    async def test_second_level_legal_page_recovers_only_official_name(self):
        home = page("Carpenteria Test - lavorazioni metalliche",
                    url="https://carpenteriatest.it/")
        home.links = ("/azienda", "/servizi",
                      "https://unrelated.com/privacy")
        about = page("La nostra azienda: fabbricazioni su misura",
                     url="https://carpenteriatest.it/azienda")
        about.links = ("/dati-societari",)
        services = page("Taglio e saldatura",
                        url="https://carpenteriatest.it/servizi")
        services.links = ()
        legal = page("Carpenteria Test S.r.l. P.IVA 01234567890",
                     url="https://carpenteriatest.it/dati-societari")
        legal.links = ()
        pages = {p.url: p for p in (home, about, services, legal)}
        seen = []

        async def fetch(client, url, source):
            seen.append(url)
            return pages.get(url)

        with patch("app.net_it_auto2_reviewer._fetch_page", new=fetch):
            regular = await inspect_candidate(
                None,row(url="https://carpenteriatest.it/"))
            recovered = await inspect_candidate(
                None,row(url="https://carpenteriatest.it/"),
                deep_recovery=True)
        self.assertEqual(regular["p_verdict"], "needs_human")
        self.assertEqual(recovered["p_verdict"], "identity_supported")
        self.assertEqual(recovered["p_page_url"],
                         "https://carpenteriatest.it/dati-societari")
        self.assertNotIn("https://unrelated.com/privacy", seen)
        self.assertEqual(recovered["p_rights_state"], "unknown")
        self.assertNotIn("p_approved", recovered)
        self.assertNotIn("p_commit", recovered)

    async def test_second_level_legal_restriction_remains_blocked(self):
        home = page("Carpenteria Test S.r.l.",
                    url="https://carpenteriatest.it/")
        home.links = ("/azienda",)
        about = page("Carpenteria Test S.r.l.", url="https://carpenteriatest.it/azienda")
        about.links = ("/privacy-policy",)
        policy = page("È vietato il riutilizzo dei dati.",
                      url="https://carpenteriatest.it/privacy-policy")
        policy.links = ()
        pages = {p.url:p for p in (home,about,policy)}
        with patch("app.net_it_auto2_reviewer._fetch_page",
                   new=AsyncMock(side_effect=lambda client,url,ref: pages.get(url))):
            recovered = await inspect_candidate(
                None,row(url="https://carpenteriatest.it/"),deep_recovery=True)
        self.assertEqual(recovered["p_verdict"], "blocked")
        self.assertEqual(recovered["p_rights_state"], "restricts_reuse")

    async def test_deep_recovery_pages_capped_at_ten(self):
        home = page("Officina Test",url="https://carpenteriatest.it/")
        home.links = tuple(f"/contatti-{i}" for i in range(35))
        seen = []
        async def fetch(client,url,source):
            seen.append(url)
            if url == home.url:
                return home
            child = page("solo marchio senza ragione sociale",url=url)
            child.links = tuple(f"/azienda-detail-{i}" for i in range(25))
            return child
        with patch("app.net_it_auto2_reviewer._fetch_page",new=fetch):
            recovered = await inspect_candidate(
                None,row(name="Officina Test",url="https://carpenteriatest.it/"),
                deep_recovery=True)
        self.assertLessEqual(len(seen),10)
        self.assertEqual(recovered["p_verdict"],"needs_human")
        self.assertIn("legal_form_requires_human_review",recovered["p_reasons"])

    async def test_fallback_to_stored_official_home_when_subpath_denied(self):
        fetched = []
        async def first_party_fetch(client, url, base):
            fetched.append(url)
            if url == "https://carpenteriatest.it/chi-siamo":
                return None
            if url == "https://carpenteriatest.it/":
                return page("Carpenteria Test S.r.l. - P.IVA 01234567890",
                            url="https://carpenteriatest.it/")
            raise AssertionError("Unapproved URL fetched")
        with patch("app.net_it_auto2_reviewer._fetch_page",
                   new=first_party_fetch):
            result = await inspect_candidate(None, row())
        self.assertEqual(fetched, [
            "https://carpenteriatest.it/chi-siamo",
            "https://carpenteriatest.it/"])
        self.assertEqual(result["p_verdict"], "identity_supported")
        self.assertEqual(result["p_rights_state"], "unknown")
        self.assertNotIn("p_approved", result)

    async def test_both_robots_denied_never_create_identity(self):
        seen = []
        async def robots_denied(client, url, base):
            seen.append(url)
            return None
        with patch("app.net_it_auto2_reviewer._fetch_page",
                   new=robots_denied):
            result = await inspect_candidate(None, row())
        self.assertEqual(len(seen), 2)
        self.assertEqual(result["p_verdict"], "needs_human")
        self.assertIn("robots_blocked_or_unavailable", result["p_reasons"])
        self.assertNotIn("_identity_correction", result)

    async def test_fallback_same_canonical_domain_but_other_host_disallowed(self):
        # www and bare hosts have the same canonical domain but different
        # origins. A subpath denial must not trigger a host switch.
        seen = []
        async def denied(client, url, base):
            seen.append(url)
            return None
        with patch("app.net_it_auto2_reviewer._fetch_page", new=denied):
            result = await inspect_candidate(None, row(
                url="https://www.carpenteriatest.it/chi-siamo",
                website_url="https://carpenteriatest.it/"))
        self.assertEqual(seen, ["https://www.carpenteriatest.it/chi-siamo"])
        self.assertEqual(result["p_verdict"], "needs_human")

    async def test_primary_fetch_error_fallback_denied_remains_exception(self):
        import httpx
        seen = []
        async def failed(client, url, base):
            seen.append(url)
            if url.endswith("/chi-siamo"):
                raise httpx.ConnectError("source unavailable")
            return None
        with patch("app.net_it_auto2_reviewer._fetch_page", new=failed):
            result = await inspect_candidate(None, row())
        self.assertEqual(len(seen), 2)
        self.assertEqual(result["p_verdict"], "needs_human")
        self.assertIn("fetch_rejected_or_unavailable", result["p_reasons"])

    async def test_untrusted_redirect_after_fallback_never_supports_identity(self):
        seen = []
        async def redirects(client, url, base):
            seen.append(url)
            if url.endswith("/chi-siamo"):
                return None
            return page("Carpenteria Test S.r.l.",
                        url="https://unrelated-external-site.com/")
        with patch("app.net_it_auto2_reviewer._fetch_page", new=redirects):
            result = await inspect_candidate(None, row())
        self.assertEqual(len(seen), 2)
        self.assertEqual(result["p_verdict"], "needs_human")
        self.assertNotIn("_identity_correction", result)

    async def test_robot_denial_fails_closed(self):
        with patch("app.net_it_auto2_reviewer._fetch_page",new=AsyncMock(return_value=None)):
            outcome=await inspect_candidate(None,row())
        self.assertEqual(outcome["p_verdict"],"needs_human")
        self.assertIn("robots_blocked_or_unavailable",outcome["p_reasons"])

    async def test_name_mismatch_fails_closed(self):
        with patch("app.net_it_auto2_reviewer._fetch_page",
                  new=AsyncMock(return_value=page(
                    "Società completamente differente S.r.l."))):
            outcome=await inspect_candidate(None,row())
        self.assertEqual(outcome["p_verdict"],"needs_human")

    async def test_duplicate_candidate_rejected_before_fetch(self):
        with self.assertRaises(ValueError):
            await review_batch([row(),row()],pause_seconds=0)

if __name__=="__main__":
    unittest.main()


class ExecuteRejectedFindingTest(unittest.IsolatedAsyncioTestCase):
    """13 Nov 2026: one finding refused by the database (400) stopped the whole
    Railway run. It is now skipped and the run continues."""

    async def test_rejected_record_and_correction_do_not_stop_the_run(self):
        import httpx
        import app.net_it_auto2_reviewer as reviewer

        calls = []

        def handler(request):
            name = request.url.path.rsplit("/", 1)[-1]
            body = request.content.decode()
            calls.append((name, body))
            if name == "net_it_auto2_recovery_queue":
                return httpx.Response(200, json={
                    "contract":"net-it-auto2-recovery-queue-v1","items":[]})
            if name == "net_it_mass11c_recovery_queue":
                # Older deployment / migration not installed: stay on the
                # previously tested standard queue, do not fake a contract.
                return httpx.Response(404)
            if name == "net_it_mass11g_recovery_queue":
                # New bounded recovery is likewise optional until deployed.
                return httpx.Response(404)
            if name == "net_it_auto2_queue":
                return httpx.Response(200, json={"contract": "net-it-auto2-queue-v1",
                                                 "items": [{"id": "a"}, {"id": "b"}, {"id": "c"}]})
            if name == "net_it_auto2_correct_identity":
                return httpx.Response(400, json={"code": "22023"})
            if name == "net_it_auto2_record" and '"a"' in body:
                return httpx.Response(400, json={"message": "Evidence must originate from company-owned domain"})
            return httpx.Response(200, json={"contract": "net-it-auto2-review-v1", "publication_count": 0})

        def finding(cid, correction=False):
            f = {"p_candidate_id": cid, "p_verdict": "identity_supported", "p_reasons": [],
                 "p_confidence": 0.94}
            if correction:
                f["_identity_correction"] = {"p_candidate_id": cid}
            return f

        real_client = httpx.AsyncClient
        transport = httpx.MockTransport(handler)
        with patch.dict("os.environ", {"SUPABASE_URL": "https://db.example", "SUPABASE_SERVICE_ROLE_KEY": "k"}), \
             patch.object(reviewer, "review_batch",
                          AsyncMock(return_value=[finding("a"), finding("b", True), finding("c")])), \
             patch.object(reviewer.httpx, "AsyncClient",
                          lambda **kw: real_client(transport=transport, **kw)):
            result = await reviewer.execute(limit=3, persist=True)

        self.assertEqual(result["recorded"], 2)
        self.assertEqual(result["rejected"], 1)
        recorded_b = [b for n, b in calls if n == "net_it_auto2_record" and '"b"' in b][0]
        self.assertIn('"needs_human"', recorded_b)
        self.assertIn("corporate_name_not_evidenced", recorded_b)


class ConsolidationAuto2BatchTest(unittest.IsolatedAsyncioTestCase):
    """#1457 acceptance on the CURRENT reviewer; no rollback to old code."""

    @staticmethod
    def records(domains):
        return [row(domain=domain, id=f"00000000-0000-0000-0000-{i + 400:012d}")
                for i, domain in enumerate(domains)]

    async def test_four_at_most_order_and_no_persistence(self):
        records = self.records([f"officina-prova-{i}.it" for i in range(11)])
        active = 0
        peak = 0

        async def fake_review(client, candidate, *, deep_recovery):
            nonlocal active, peak
            self.assertFalse(deep_recovery)
            active += 1
            peak = max(peak, active)
            try:
                await asyncio.sleep(0.01)
                return {"p_candidate_id": candidate["id"],
                        "p_verdict": "identity_supported"}
            finally:
                active -= 1

        # No network or persistence: the only worker call is the mocked
        # first-party review. Vary completion order without changing input.
        with patch("app.net_it_auto2_reviewer.inspect_candidate",
                   new=fake_review):
            findings = await review_batch(records, pause_seconds=0)
        self.assertGreater(peak, 1)
        self.assertLessEqual(peak, 4)
        self.assertEqual([x["p_candidate_id"] for x in findings],
                         [x["id"] for x in records])
        self.assertEqual(active, 0)

    async def test_same_host_is_serial_even_with_case_variation(self):
        records = self.records(["officina-prova.it", "altro-prova.it",
                                "OFFICINA-PROVA.IT", "officina-prova.it"])
        active = {}
        peak = {}

        async def fake_review(client, candidate, *, deep_recovery):
            host = candidate["domain"].strip().lower()
            active[host] = active.get(host, 0) + 1
            peak[host] = max(peak.get(host, 0), active[host])
            try:
                await asyncio.sleep(0.01)
                return {"p_candidate_id": candidate["id"],
                        "p_verdict": "needs_human"}
            finally:
                active[host] -= 1

        with patch("app.net_it_auto2_reviewer.inspect_candidate",
                   new=fake_review):
            findings = await review_batch(records, pause_seconds=0)
        self.assertEqual(peak["officina-prova.it"], 1)
        self.assertEqual([x["p_candidate_id"] for x in findings],
                         [x["id"] for x in records])

    async def test_one_malformed_site_has_no_fabricated_verdict(self):
        records = self.records(["broken-prova.it", "valid-prova.it"])

        async def fake_review(client, candidate, *, deep_recovery):
            if candidate["domain"] == "broken-prova.it":
                raise ValueError("invalid first-party source")
            return {"p_candidate_id": candidate["id"], "p_verdict": "needs_human"}

        with patch("app.net_it_auto2_reviewer.inspect_candidate",
                   new=fake_review):
            findings = await review_batch(records, pause_seconds=0)
        self.assertEqual(findings[0], {"p_candidate_id": records[0]["id"],
                                       "_review_error": "ValueError"})
        self.assertEqual(findings[1]["p_verdict"], "needs_human")

    async def test_unexpected_error_is_not_converted_into_evidence(self):
        async def fail_review(client, candidate, *, deep_recovery):
            raise RuntimeError("unexpected worker failure")

        with patch("app.net_it_auto2_reviewer.inspect_candidate",
                   new=fail_review):
            with self.assertRaises(RuntimeError):
                await review_batch(self.records(["broken-prova.it"]),
                                   pause_seconds=0)

