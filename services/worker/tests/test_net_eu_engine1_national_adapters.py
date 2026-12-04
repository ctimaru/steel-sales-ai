from datetime import date
from uuid import UUID

import pytest

from app.net_eu_engine1_national_adapters import CATEGORY_MAP, prepare_window, prepare_payload
from app.net_eu_engine1_overture import TAXONOMIES, parse_pointer
from app.net_eu_engine1_plan import plan_window


def plan(country="RO"):
    return plan_window(country, "2026-11-18.0", 0, today=date(2026, 12, 4))


def row(i=1, country="RO", category="laser_cutting_service", label="Industrial Fixture SRL"):
    lon, lat = (26.01, 46.02) if country == "RO" else (10.12, 51.34)
    return (str(UUID(int=i)), f"https://fixture-{i}.{country.lower()}/",
            category, category, "meta", "cdla-permissive-2.0", lon, lat, .93, country, label)


def change(r, index, value):
    values = list(r)
    values[index] = value
    return tuple(values)


@pytest.mark.parametrize("country", ["RO", "DE"])
@pytest.mark.parametrize("category", sorted(TAXONOMIES))
def test_every_typed_lane_has_native_mapping(country, category):
    r = row(country=country, category=category)
    result = prepare_window([r], plan(country))
    assert len(result["prepared"]) == 1
    item = result["prepared"][0]
    payload = item["national_payload"]
    assert item["source_taxonomy"] == category
    assert payload.get("category", payload.get("category_hint")) == CATEGORY_MAP[category]
    assert payload.get("longitude", payload.get("discovery_longitude")) == r[6]
    assert payload.get("latitude", payload.get("discovery_latitude")) == r[7]
    assert payload.get("license", payload.get("source_license")) == "CDLA-Permissive-2.0"
    assert result["national_writes"] == result["published"] == 0
    assert result["requires_atomic_handoff"]
    assert "legal_name" not in payload and "proposed_role" not in payload


@pytest.mark.parametrize("label", [None, "", "ab", "bad@example.com", "<html>", "bad\nname", "a"*181])
def test_ro_missing_or_unsafe_source_label_held(label):
    result = prepare_window([row(label=label)], plan())
    assert result["prepared"] == []
    assert len(result["held_for_adapter"]) == 1
    assert len(result["c1_report"]["candidates"]) == 1


def test_de_does_not_invent_label():
    result = prepare_window([row(country="DE", label=None)], plan("DE"))
    assert len(result["prepared"]) == 1
    assert "label" not in result["prepared"][0]["national_payload"]


def test_conflicting_coordinates_or_labels_not_arbitrarily_selected():
    r = row()
    for other in (change(r, 6, 26.02), change(r, 10, "Other source label")):
        result = prepare_window([r,other],plan())
        assert not result["prepared"]
        assert len(result["held_for_adapter"]) == 1


def test_identical_repeated_row_is_idempotent():
    r = row()
    result = prepare_window([r,r],plan())
    assert len(result["prepared"]) == 1
    assert not result["held_for_adapter"]


def test_c1_conflict_never_prepared():
    r = row()
    result = prepare_window([r,change(r,0,str(UUID(int=2)))],plan())
    assert not result["prepared"]
    assert len(result["c1_report"]["conflicting_pointers"]) == 2


def test_wrong_release_country_or_tampered_pointer_is_rejected():
    r = row()
    p = plan()
    pointer = parse_pointer(r[:10],p)
    assert prepare_payload({**pointer, "source_release":"2026-12-01.0"},r,p) is None
    assert prepare_payload(pointer,change(r,9,"DE"),p) is None
    assert prepare_payload(pointer,r[:10],p) is None
    assert prepare_payload(pointer,change(r,6,float("nan")),p) is None
