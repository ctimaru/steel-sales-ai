"""GEO3.C: one targeted contract check for priority publication with fairness."""
from pathlib import Path

MIGRATION=(Path(__file__).resolve().parents[3] / "supabase" / "migrations" /
    "20261201154000_net_geo3c_priority_official_cycle.sql").read_text()


def test_priority_scheduler_preserves_security_bounds_and_fairness():
    assert "private.net_it_region_official_text_geo_publish" in MIGRATION
    assert "JOIN private.net_geo3b_contact_research b" in MIGRATION
    assert "AND b.status='sourced'" in MIGRATION
    assert "count(DISTINCT o.company_id) DESC" in MIGRATION
    assert "o.observed_at>=now()-interval '30 days'" in MIGRATION
    assert "IF v_priority_region IS NOT NULL" in MIGRATION
    assert "v_selected:=array_append(v_selected,v_priority_region)" in MIGRATION
    assert "EXIT WHEN cardinality(v_selected)>=least(2,cardinality(v_regions))" in MIGRATION
    assert "FOREACH v_region IN ARRAY v_selected" in MIGRATION
    assert "p_max_per_region NOT BETWEEN 1 AND 25" in MIGRATION
    assert "session_user <> 'postgres' OR auth.uid() IS NOT NULL" in MIGRATION
    assert "REVOKE ALL ON FUNCTION private.net_geo3b_official_text_cycle" in MIGRATION
    assert "private.net_geo3b_backfill_policy" in MIGRATION
    assert "net-it-region-official-text-v1" in MIGRATION
    assert "SELECT cron.schedule(" not in MIGRATION
    assert "INSERT INTO public.network_facilities" not in MIGRATION
