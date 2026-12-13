"""NET-RO1.4.C: public-web claimable pilot, source attribution and fail-closed guards.

No external database is modified by this test. Authenticated affiliation proof
remains the existing P3.6/HP5 flow; no new ownership/verification approval.
"""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
SQL_PATH = ROOT / "supabase/migrations/20261105151955_net_ro14c_claimable_web_pilot.sql"
CTA = ROOT / "apps/web/components/network-activation-cta.tsx"
PROFILE = ROOT / "apps/web/app/(italian)/(workspace)/network/[id]/page.tsx"
CLAIM = ROOT / "apps/web/app/(italian)/(workspace)/network/[id]/claim/page.tsx"

EXPECTED = {
    "artrom.com", "steel-tubes.ro", "baurom.ro", "laser-rmc.ro",
    "zsofia.ro", "metaldistribution.ro", "baduc.ro", "conbuz.ro",
    "plasmarapid.ro",
}


def test_pilot_cohort_uses_only_nine_sourced_domains():
    sql = SQL_PATH.read_text(encoding="utf-8")
    # Three appearances: eligibility, opt-out, exact duplicate/readback, and loop.
    matches = re.findall(r"\('([a-z0-9.-]+)', '([^']+)'\)", sql)
    assert len(matches) == len(EXPECTED) * 4
    assert {domain for domain, _ in matches} == EXPECTED
    assert all(len(description) >= 40 for _, description in matches)
    assert "v_expected constant integer := 9" in sql


def test_commit_never_happens_on_migration_and_preview_is_default():
    sql = SQL_PATH.read_text(encoding="utf-8")
    assert "p_commit boolean DEFAULT false" in sql
    assert "IF NOT coalesce(p_commit,false)" in sql
    assert "'preview_only'" in sql
    assert "'requires_explicit_commit',true" in sql
    assert "v_published<>v_expected" in sql
    assert "pg_advisory_xact_lock" in sql
    assert "LOCK TABLE public.network_companies IN SHARE ROW EXCLUSIVE MODE" in sql
    assert "GRANT EXECUTE ON FUNCTION private.network_ro14c_publish_pilot(boolean)" in sql
    assert "FROM PUBLIC, anon, authenticated" in sql
    assert re.search(r"CREATE TABLE IF NOT EXISTS private\.network_ro14c_publication_links",sql)
    assert "ENABLE ROW LEVEL SECURITY" in sql
    assert "INSERT INTO public.network_companies" in sql
    assert "INSERT INTO public.network_company_claims" not in sql
    assert "UPDATE public.network_company_claims" not in sql
    assert "UPDATE private.network_web_research_seeds" not in sql
    assert "'verified'" not in sql or "'verification_status','unverified'" in sql


def test_claimable_profiles_have_source_provenance_and_correct_role_semantics():
    sql = SQL_PATH.read_text(encoding="utf-8")
    for clause in (
        "s.source_kind='first_party_web'",
        "s.review_lane='web_profile_review_pending'",
        "s.claim_status='unclaimed'",
        "s.verification_status='web_sourced_unverified'",
        "s.publication_status='not_published'",
        "network_netfast3_suppressed_domains",
        "'public_web',v_seed.source_url,'platform_curated'",
        "'verification_status','unverified'",
        "'independent_company_verified',false",
        "'web_source_evidence_only',true",
        "network_company_role_assignments",
        "network_company_products",
        "WHEN 'producer' THEN 'produces'",
        "WHEN 'trader_distributor' THEN 'distributes'",
        "ELSE 'processes'",
        "'tubes_pipes'",
        "'published','unclaimed','unverified'",
    ):
        assert clause in sql, clause
    assert "OD_FIRME" not in sql
    assert "personal_email" not in sql
    assert "certifications" not in sql


def test_claim_entry_is_immediately_visible_but_existing_auth_guards_remain():
    cta = CTA.read_text(encoding="utf-8")
    profile = PROFILE.read_text(encoding="utf-8")
    claim = CLAIM.read_text(encoding="utf-8")
    assert "Rivendica questa azienda" in cta
    assert 'mode==="published"' in cta
    assert '"/network/"+encodeURIComponent(companyId)+"/claim"' in cta
    # A4 centralizes the claim entry in one component shared by both profile
    # readers. Check the actual header composition and fail-closed routing,
    # not the removed duplicate CTA/registration markup.
    journey = (ROOT / "apps/web/components/network-company-identity-journey.tsx").read_text(encoding="utf-8")
    routing = (ROOT / "apps/web/lib/company-identity-journey.ts").read_text(encoding="utf-8")
    free = (ROOT / "apps/web/components/free-network-profile.tsx").read_text(encoding="utf-8")
    overview = (ROOT / "apps/web/components/network-profile-overview.tsx").read_text(encoding="utf-8")
    for reader in (profile, free):
        assert reader.count("ownershipContent={<NetworkCompanyIdentityJourney") == 1
        assert "<NetworkActivationCta" not in reader
    assert re.search(r"\{ownershipContent\}\s*</header>\s*<NetworkProfileHub", overview)
    assert 'isWorkspaceAdmin={Boolean(adminOrganizationId)}' in profile
    assert 'claimedStatus={profile.company.claimed_status} claim={claimState}' in profile
    assert 'state === "request" || state === "admin_required" ? "network-unclaimed-company-claim"' in journey
    assert "Rappresenti questa azienda?" in journey
    assert 'state === "request" ? <NetworkActivationCta mode="published"' in journey
    assert 'state === "manage" ? <Link href="/network/manage"' in journey
    assert 'if (input.provisional) return "source"' in routing
    assert 'if (!input.isWorkspaceAdmin) return claimable ? "admin_required" : "other"' in routing
    assert 'input.claim === undefined' in routing
    assert 'own.network_company_id !== input.companyId.toLowerCase()' in routing
    assert 'own.organization_id !== input.organizationId.toLowerCase()' in routing
    assert 'if (own.status === "approved") return input.claimedStatus === "claimed" ? "manage" : "unavailable"' in routing
    assert 'return claimable ? "request" : "other"' in routing
    assert "service_role" not in journey
    assert ".rpc(" not in journey
    assert "requireWorkspaceAdmin" in claim
    assert "getCompanyClaimExperience" in claim
    assert "requestNetworkClaim" in claim
