"""GEO3.A backfill SQL contracts live with the backend, not frontend tests.

Moving the checks avoids an unrelated Next.js build for a SQL-only feature,
without relaxing the municipality, identity, ACL or scheduling assertions.
"""
import re
from pathlib import Path

SQL = (Path(__file__).resolve().parents[3] / "supabase/migrations/"
       "20261201132500_net_geo3_national_evidence_cycle.sql").read_text()


def test_company_uniqueness_is_national_before_regional_selection():
    func = SQL.split("CREATE OR REPLACE FUNCTION private.net_it_region_auto3_evidence_geo_publish(", 1)[1]
    func = func.split("-- Existing owner-enabled Piemonte and Lombardia", 1)[0]
    assert re.search(r"JOIN public\.network_it_municipalities m\s+ON m\.is_current\s+AND m\.province_code=t\.province_code", func)
    assert re.search(r"unique_company AS \(\s+SELECT company_id\s+FROM verified\s+GROUP BY company_id\s+HAVING count\(DISTINCT istat_code\)=1", func)
    assert re.search(r"JOIN unique_company agreed ON agreed\.company_id=v\.company_id\s+WHERE v\.region_name=p_region", func)
    assert "DISTINCT ON (o.company_id)" in func
    assert "ON m.is_current AND m.region_name=p_region" not in func


def test_geo3a_identity_privacy_acl_guards_are_kept():
    for contract in (
        "proof.identity_confidence>=0.94",
        "proof.page_evidence_hash~'^[a-f0-9]{64}$'",
        "c.personal_data_detected IS NOT TRUE",
        "c.match_signals='[]'::jsonb",
        "a.policy='first_party_minimal_facts_only_v1'",
        "session_user <> 'postgres' OR auth.uid() IS NOT NULL",
        "REVOKE ALL ON FUNCTION private.net_geo3_national_evidence_cycle",
    ):
        assert contract in SQL
    assert re.search(r"NOT EXISTS \(\s+SELECT 1 FROM public\.network_it_geo_evidence_candidates", SQL)
    assert re.search(r"NOT EXISTS \(\s+SELECT 1 FROM public\.network_facilities", SQL)


def test_one_bounded_italian_regional_rotation_cron():
    assert "p_max_per_region NOT BETWEEN 1 AND 25" in SQL
    assert "p.region NOT IN ('Piemonte','Lombardia')" in SQL
    assert "v_hour * 2 + i" in SQL
    assert SQL.count("SELECT cron.schedule(") == 1
    assert "'net-geo3-italy-evidence-cycle','53 * * * *'" in SQL
    assert "'unverified'" in SQL
