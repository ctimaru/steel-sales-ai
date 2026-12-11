from datetime import date, datetime
import pytest

from app.net_eu_engine1_plan import CONTRACT, plan_window

TODAY = date(2026, 12, 4)
RELEASE = "2026-11-18.0"


@pytest.mark.parametrize("country,pages,rows", [("RO", 4, 1280), ("DE", 8, 2560)])
def test_windows_are_bounded_and_disjoint(country, pages, rows):
    plans = [plan_window(country, RELEASE, page, today=TODAY) for page in range(pages)]
    assert len({p.checkpoint_key for p in plans}) == pages
    assert all(p.maximum_rows == rows and p.high - p.low == 160 for p in plans)
    assert all(a.high == b.low for a, b in zip(plans, plans[1:]))
    assert plans[0].checkpoint_key == (CONTRACT, country, RELEASE, 0)
    with pytest.raises(ValueError):
        plan_window(country, RELEASE, pages, today=TODAY)


@pytest.mark.parametrize("country", ["IT", "FR", "ro", "", None, [], "RO;DROP"])
def test_unapproved_scope_fails_closed(country):
    with pytest.raises(ValueError):
        plan_window(country, RELEASE, 0, today=TODAY)


@pytest.mark.parametrize("page", [-1, True, 0.0, "0", None])
def test_bad_page_rejected(page):
    with pytest.raises(ValueError):
        plan_window("RO", RELEASE, page, today=TODAY)


@pytest.mark.parametrize("release", ["2026-11-17.0", "2026-12-05.0",
    "2026-11-31.0", "2026-11-18.0/../", "", None])
def test_invalid_release_rejected(release):
    with pytest.raises(ValueError):
        plan_window("DE", release, 0, today=TODAY)


def test_checkpoint_isolated_by_country_and_release():
    ro = plan_window("RO", RELEASE, 0, today=TODAY)
    de = plan_window("DE", RELEASE, 0, today=TODAY)
    later = plan_window("RO", "2026-12-01.0", 0, today=TODAY)
    assert len({ro.checkpoint_key, de.checkpoint_key, later.checkpoint_key}) == 3


def test_explicit_clock_required():
    with pytest.raises(ValueError):
        plan_window("RO", RELEASE, 0, today=datetime(2026, 12, 4))
