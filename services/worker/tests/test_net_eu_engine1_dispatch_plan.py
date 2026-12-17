from dataclasses import replace
from datetime import datetime, timedelta, timezone

import pytest

from app.net_eu_engine1_dispatch_plan import (
    GlobalCapacity, MarketCapacity, plan_dispatch, CONTRACT,
)

NOW = datetime(2026, 12, 4, 12, tzinfo=timezone.utc)
LATER = NOW + timedelta(hours=1)
G = GlobalCapacity(NOW, True, LATER, 100)


def market(country="RO", **kwargs):
    base = MarketCapacity(country, NOW, True, True, LATER, True, LATER,
                          True, LATER, 200, 200, 200, 200, 200, 10, 250, 0, 100)
    return replace(base, **kwargs)


def plans(ro=None, de=None, **kwargs):
    snapshots = tuple(x for x in (ro, de) if x is not None)
    return plan_dispatch(kwargs.pop("global_capacity", G), snapshots, as_of=NOW, **kwargs)


def allocations(p):
    return {m.country: m.allocated for m in p.markets}


def test_balanced_and_hard_per_market_bound():
    p = plans(market(), market("DE"), cycle_limit=100)
    assert allocations(p) == {"RO":50, "DE":50}
    assert p.total == p.global_limit == 100
    assert p.contract == CONTRACT and p.execution_allowed is False


def test_dynamic_redistribution_not_fixed_quota():
    p = plans(market(ready_count=3), market("DE"), cycle_limit=40)
    assert allocations(p) == {"RO":3,"DE":37}
    assert p.markets[0].binding_constraints == ("ready_queue",)


def test_weighted_distribution_and_rotation():
    p = plans(market(weight=3), market("DE"), cycle_limit=20)
    assert allocations(p) == {"RO":15,"DE":5}
    first = plans(market(), market("DE"), cycle_limit=1)
    second = plans(market(), market("DE"), cycle_limit=1, next_country=first.next_country)
    assert allocations(first) == {"RO":1,"DE":0}
    assert allocations(second) == {"RO":0,"DE":1}


@pytest.mark.parametrize("changes,reason", [
    ({"activation_ready":False},"activation_not_verified"),
    ({"route_enabled":False},"route_disabled_or_expired"),
    ({"handoff_expires_at":NOW},"handoff_disabled_or_expired"),
    ({"native_enabled":False},"native_disabled_or_expired"),
    ({"observed_at":NOW-timedelta(minutes=6)},"stale_or_future_snapshot"),
    ({"observed_at":NOW+timedelta(seconds=1)},"stale_or_future_snapshot"),
    ({"native_backlog_cap":501},"invalid_capacity_snapshot"),
    ({"route_remaining":True},"invalid_capacity_snapshot"),
    ({"weight":0},"invalid_capacity_snapshot"),
])
def test_fail_closed_market(changes, reason):
    p = plans(market(**changes), market("DE"), cycle_limit=12)
    assert allocations(p) == {"RO":0,"DE":12}
    assert p.markets[0].reason == reason


@pytest.mark.parametrize("changes,constraint", [
    ({"route_remaining":2},"route_daily"),
    ({"handoff_remaining":2},"handoff_daily"),
    ({"shared_intake_remaining":2},"shared_intake_daily"),
    ({"native_crawl_remaining":2},"native_crawl_daily"),
    ({"native_backlog":248},"native_backlog"),
    ({"inflight":98},"route_inflight"),
])
def test_every_market_ceiling_is_enforced(changes, constraint):
    p = plans(market(**changes), market("DE"), cycle_limit=20)
    assert allocations(p) == {"RO":2,"DE":18}
    assert p.markets[0].binding_constraints == (constraint,)


def test_overcap_missing_and_global_expiry():
    p = plans(market(native_backlog=999), None)
    assert p.total == 0
    assert p.markets[0].reason == "capacity_exhausted"
    assert p.markets[1].reason == "snapshot_missing"
    for g in (replace(G, enabled=False), replace(G, expires_at=NOW),
              replace(G, observed_at=NOW-timedelta(minutes=6)),
              replace(G, route_remaining=-1)):
        p = plans(market(), market("DE"), global_capacity=g)
        assert p.total == p.global_limit == 0
        assert all(m.reason == "global_policy_or_snapshot_hold" for m in p.markets)


def test_global_budget_and_no_invention():
    p = plans(market(), market("DE"), global_capacity=replace(G,route_remaining=7))
    assert p.total == 7
    with pytest.raises(ValueError):
        plans(market("IT"), market("DE"))
    with pytest.raises(ValueError):
        plans(market(), market())
    with pytest.raises(ValueError):
        plans(market(), market("DE"), cycle_limit=101)
    with pytest.raises(ValueError):
        plans(market(), market("DE"), next_country="FR")


def test_deterministic_bounded_grid():
    for ro in (0,1,7,50,100):
        for de in (0,1,7,50,100):
            for budget in (0,1,3,17,50,100):
                kwargs = dict(cycle_limit=budget)
                a = plans(market(ready_count=ro),market("DE",ready_count=de),**kwargs)
                b = plans(market(ready_count=ro),market("DE",ready_count=de),**kwargs)
                assert a == b
                assert a.total == min(budget,min(ro,50)+min(de,50))
                assert all(0 <= m.allocated <= m.capacity <= 50 for m in a.markets)
