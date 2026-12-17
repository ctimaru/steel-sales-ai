from datetime import date
from uuid import UUID

import pytest

from app.net_eu_engine1_overture import (
    TAXONOMIES, build_report, parse_pointer, select_rows,
)
from app.net_eu_engine1_plan import plan_window

TODAY = date(2026, 12, 4)
RELEASE = "2026-11-18.0"


def plan(country="RO", page=0):
    return plan_window(country, RELEASE, page, today=TODAY)


def pointer(i=1, **overrides):
    data = dict(gers=str(UUID(int=i)), website=f"https://example-{i}.ro/",
                primary="metal_fabricator", category="metal_fabricator",
                dataset="meta", license_id="cdla-permissive-2.0",
                lon=26.0, lat=46.0, confidence=.9, country="RO")
    data.update(overrides)
    return tuple(data.values())


def test_typed_lanes_and_provenance():
    assert len(TAXONOMIES) == 17
    item = parse_pointer(pointer(primary="industrial_company",
                                 category="laser_cutting_service"), plan())
    assert item["category_hint"] == "laser_cutting_service"
    assert item["source_primary_taxonomy"] == "industrial_company"
    assert item["source_dataset"] == "meta"
    assert item["source_license"] == "CDLA-Permissive-2.0"
    assert item["source_release"] == RELEASE
    assert item["search_tile"] == "1-2"
    assert item["status"] == "research_only"
    assert not {"legal_name", "role", "city", "address", "email"} & set(item)


@pytest.mark.parametrize("changes", [
    {"country":"DE"}, {"lon":10}, {"lat":60}, {"confidence":.74},
    {"confidence":float("nan")}, {"dataset":"unknown"}, {"license_id":None},
    {"license_id":"odbl"}, {"category":"keyword_industrial_hint"},
    {"website":"https://directory.europages.com/foo"},
    {"website":"https://user:pass@example.ro/"},
    {"website":"https://a-.example.ro"}, {"website":"http://example.ro"},
    {"gers":"not-uuid"},
])
def test_fail_closed(changes):
    assert parse_pointer(pointer(**changes), plan()) is None


def test_gers_domain_conflicts_held_not_merged():
    rows = [pointer(1), pointer(1), pointer(2, website="https://example-1.ro/"),
            pointer(3), pointer(3, website="https://second.ro/"), pointer(4)]
    result = build_report(rows, plan())
    assert result["valid_pointers"] == 6
    assert result["held_conflicting_pairs"] == 4
    assert result["eligible_unique_pointers"] == 1
    assert result["candidates"][0]["domain"] == "example-4.ro"
    assert result["staged"] == result["published"] == 0
    assert "conflicting_pointers" not in result
    from app.net_eu_engine1_overture import COMPLETE_CONTRACT, build_complete_report
    complete = build_complete_report(rows, plan())
    assert complete["contract"] == COMPLETE_CONTRACT
    assert len(complete["conflicting_pointers"]) == 4
    assert len({(i["domain"], i["gers_id"]) for i in complete["conflicting_pointers"]}) == 4
    assert all(i["status"] == "research_only" for i in complete["conflicting_pointers"])
    assert complete["candidates"] == result["candidates"]


def test_limits_and_checkpoint():
    result = build_report([pointer(1), pointer(2)], plan(), limit=1)
    assert result["returned_candidates"] == 1
    assert result["eligible_unique_pointers"] == 2
    assert result["checkpoint_key"] == list(plan().checkpoint_key)
    with pytest.raises(RuntimeError):
        build_report([pointer()] * 1281, plan())
    for bad in (0, 251, True, 1.5):
        with pytest.raises(ValueError):
            build_report([], plan(), bad)


def test_real_duckdb_parquet_query(tmp_path):
    # The dedicated acceptance workflow installs the pinned DuckDB runtime.
    duckdb = pytest.importorskip("duckdb")
    path = tmp_path / "synthetic.parquet"
    with duckdb.connect() as con:
        con.execute("""
            CREATE TABLE places (
              id VARCHAR, names STRUCT("primary" VARCHAR),
              websites VARCHAR[], taxonomy STRUCT("primary" VARCHAR,
                hierarchy VARCHAR[], alternates VARCHAR[]),
              sources STRUCT(dataset VARCHAR, license VARCHAR)[],
              bbox STRUCT(xmin DOUBLE, ymin DOUBLE), confidence DOUBLE,
              addresses STRUCT(country VARCHAR)[], operating_status VARCHAR)
        """)
        def place(i, *, country="RO", lon=26.0, lat=46.0,
                  primary="metal_fabricator", hierarchy=None, alternates=None,
                  dataset="meta", license_id="CDLA-Permissive-2.0",
                  name="Synthetic industrial business", status="open"):
            return (str(UUID(int=i)), {"primary":name},
                    [f"https://fixture-{i}.{country.lower()}/"],
                    {"primary":primary,"hierarchy":hierarchy or [],
                     "alternates":alternates or []},
                    [{"dataset":dataset,"license":license_id}],
                    {"xmin":lon,"ymin":lat}, .91,
                    [{"country":country}], status)
        rows = [place(i) for i in range(1,162)]
        rows += [place(162, lon=21.5, primary="generic", hierarchy=["metal_supplier"]),
                 place(163, lon=21.5, primary="generic", alternates=["laser_cutting_service"]),
                 place(164, country="DE", lon=10.2, lat=51.5),
                 place(165, country="DE", lon=26.0, lat=46.0),
                 place(166, country="RO", lon=10.2, lat=51.5),
                 place(167, dataset="unknown"), place(168, license_id=None),
                 place(169, license_id="ODbL"), place(170, primary="hotel"),
                 place(171, name="Hotel metalworks"), place(172, status="permanently_closed")]
        con.executemany("INSERT INTO places VALUES (?,?,?,?,?,?,?,?,?)", rows)
        # Exact duplicate must not consume a rank window.
        con.execute("INSERT INTO places SELECT * FROM places WHERE id = ?", [str(UUID(int=1))])
        con.execute("COPY places TO ? (FORMAT PARQUET)", [str(path)])
        ro0 = select_rows(con, str(path), plan("RO", 0))
        ro1 = select_rows(con, str(path), plan("RO", 1))
        de0 = select_rows(con, str(path), plan("DE", 0))
        assert len(ro0) == 162
        assert len(ro1) == 1
        assert len(de0) == 1
        assert {r[0] for r in ro0}.isdisjoint({r[0] for r in ro1})
        assert all(r[-1] == "RO" for r in ro0 + ro1)
        assert all(r[-1] == "DE" for r in de0)
        assert {r[3] for r in ro0} == {
            "metal_fabricator", "metal_supplier", "laser_cutting_service"}
        assert select_rows(con, str(path), plan("RO", 0)) == ro0
        assert build_report(ro0, plan("RO"))["returned_candidates"] == 162
        evidence = select_rows(con, str(path), plan("RO", 0), include_source_label=True)
        assert [r[:10] for r in evidence] == ro0
        assert all(r[10] == "Synthetic industrial business" for r in evidence)
        from app.net_eu_engine1_national_adapters import prepare_window
        assert len(prepare_window(evidence, plan("RO"))["prepared"]) == 162
        # A conflicting label for the identical ten-field record cannot alter
        # rank windows or be arbitrarily chosen for the national adapter.
        con.execute("UPDATE places SET names={'primary':'Other industrial business'} WHERE rowid=(SELECT max(rowid) FROM places)")
        conflict_path = tmp_path / "ambiguous.parquet"
        con.execute("COPY places TO ? (FORMAT PARQUET)", [str(conflict_path)])
        conflicting = select_rows(con, str(conflict_path), plan("RO",0), include_source_label=True)
        assert [r[:10] for r in conflicting] == ro0
        result = prepare_window(conflicting, plan("RO"))
        assert len(result["prepared"]) == 161
        assert len(result["held_for_adapter"]) == 1
        assert result["held_for_adapter"][0]["gers_id"] == str(UUID(int=1))


def test_full_window_export_preserves_candidates_beyond_audit_limit():
    from app.net_eu_engine1_overture import build_complete_report
    rows = [pointer(i) for i in range(1,792)]
    summary = build_report(rows, plan())
    complete = build_complete_report(rows, plan())
    assert summary["eligible_unique_pointers"] == 791
    assert summary["returned_candidates"] == 250
    assert complete["returned_candidates"] == 791
    assert len(complete["candidates"]) == 791
    assert complete["candidates"][:250] == summary["candidates"]
    assert complete["published"] == complete["staged"] == 0
    assert complete["conflicting_pointers"] == []
