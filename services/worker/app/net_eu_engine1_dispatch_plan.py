"""E1: deterministic read-only European dispatch capacity planner.

No IO, claims, intake, scheduler, website calls or publication. E2 must
obtain authenticated fresh snapshots and revalidate all budgets/leases
transactionally. A plan is never execution authority.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta
from fractions import Fraction

CONTRACT = "net-eu-dispatch-shadow-v1"
MARKETS = ("RO", "DE")  # IT remains on its existing independent pipeline.
MAX_SNAPSHOT_AGE = timedelta(minutes=5)
MAX_PER_MARKET_BATCH = 50  # existing C2 claim limit
MAX_CYCLE = len(MARKETS) * MAX_PER_MARKET_BATCH
MAX_DAILY = 5000


@dataclass(frozen=True)
class GlobalCapacity:
    observed_at: datetime
    enabled: bool
    expires_at: datetime
    route_remaining: int


@dataclass(frozen=True)
class MarketCapacity:
    country: str
    observed_at: datetime
    activation_ready: bool  # requires independently verified runtime/canary
    route_enabled: bool
    route_expires_at: datetime
    handoff_enabled: bool
    handoff_expires_at: datetime
    native_enabled: bool
    native_expires_at: datetime
    ready_count: int
    route_remaining: int
    handoff_remaining: int
    shared_intake_remaining: int
    native_crawl_remaining: int
    native_backlog: int
    native_backlog_cap: int
    inflight: int
    inflight_cap: int
    weight: int = 1


@dataclass(frozen=True)
class MarketPlan:
    country: str
    capacity: int
    allocated: int
    reason: str
    binding_constraints: tuple[str, ...]


@dataclass(frozen=True)
class DispatchPlan:
    contract: str
    as_of: datetime
    global_limit: int
    markets: tuple[MarketPlan, ...]
    next_country: str
    total: int
    execution_allowed: bool = False


def _aware(value: datetime) -> bool:
    return isinstance(value, datetime) and value.utcoffset() is not None


def _valid_int(value: int, upper: int) -> bool:
    return type(value) is int and 0 <= value <= upper


def _fresh(observed: datetime, as_of: datetime) -> bool:
    return _aware(observed) and timedelta(0) <= as_of - observed <= MAX_SNAPSHOT_AGE


def _active(enabled: bool, expires: datetime, as_of: datetime) -> bool:
    return enabled is True and _aware(expires) and expires > as_of


def _market_capacity(market: MarketCapacity, as_of: datetime) -> tuple[int, str, tuple[str, ...]]:
    """Fail closed on stale evidence, invalid policy or unavailable capacity."""
    if not _fresh(market.observed_at, as_of):
        return 0, "stale_or_future_snapshot", ()
    if market.activation_ready is not True:
        return 0, "activation_not_verified", ()
    if not _active(market.route_enabled, market.route_expires_at, as_of):
        return 0, "route_disabled_or_expired", ()
    if not _active(market.handoff_enabled, market.handoff_expires_at, as_of):
        return 0, "handoff_disabled_or_expired", ()
    if not _active(market.native_enabled, market.native_expires_at, as_of):
        return 0, "native_disabled_or_expired", ()
    # Actual backlog/ready counts may exceed policy caps. Preserve them,
    # never clip an over-cap observation into a fabricated available slot.
    bounded = (market.route_remaining, market.handoff_remaining,
               market.shared_intake_remaining, market.native_crawl_remaining)
    if (not all(_valid_int(x, MAX_DAILY) for x in bounded)
        or not _valid_int(market.ready_count, 10_000_000)
        or not _valid_int(market.native_backlog, 10_000_000)
        or not _valid_int(market.native_backlog_cap, 500 if market.country == "RO" else 10_000)
        or not _valid_int(market.inflight, 100_000)
        or not _valid_int(market.inflight_cap, 100)
        or type(market.weight) is not int or not 1 <= market.weight <= 3):
        return 0, "invalid_capacity_snapshot", ()
    ceilings = {
        "ready_queue": market.ready_count,
        "route_daily": market.route_remaining,
        "handoff_daily": market.handoff_remaining,
        "shared_intake_daily": market.shared_intake_remaining,
        "native_crawl_daily": market.native_crawl_remaining,
        "native_backlog": max(0, market.native_backlog_cap - market.native_backlog),
        "route_inflight": max(0, market.inflight_cap - market.inflight),
        "per_market_batch": MAX_PER_MARKET_BATCH,
    }
    cap = min(ceilings.values())
    binding = tuple(key for key, value in ceilings.items() if value == cap)
    return cap, "capacity_available" if cap else "capacity_exhausted", binding


def plan_dispatch(
    global_capacity: GlobalCapacity,
    market_snapshots: tuple[MarketCapacity, ...],
    *,
    as_of: datetime,
    cycle_limit: int = MAX_CYCLE,
    next_country: str = "RO",
) -> DispatchPlan:
    """Propose bounded allocations; rotate ties and redistribute unused slots.

    Weights (1..3) bias allocations within a cycle, not guaranteed long-term
    shares. The next-country cursor prevents a repeated one-slot tie from
    starving the other market when the future coordinator persists it.
    Missing/disabled/stale markets get zero. No new country is inferred.
    """
    if not _aware(as_of) or not _valid_int(cycle_limit, MAX_CYCLE) or next_country not in MARKETS:
        raise ValueError("Invalid dispatch plan parameters")
    if len(market_snapshots) > len(MARKETS):
        raise ValueError("Too many market snapshots")
    by_country = {}
    for market in market_snapshots:
        if not isinstance(market, MarketCapacity) or market.country not in MARKETS or market.country in by_country:
            raise ValueError("Unsupported or duplicate market")
        by_country[market.country] = market

    global_ok = (_fresh(global_capacity.observed_at, as_of)
                 and _active(global_capacity.enabled, global_capacity.expires_at, as_of)
                 and _valid_int(global_capacity.route_remaining, MAX_DAILY))
    budget = min(cycle_limit, global_capacity.route_remaining) if global_ok else 0
    availability = {
        country: _market_capacity(by_country[country], as_of) if country in by_country
        else (0, "snapshot_missing", ())
        for country in MARKETS
    }
    allocated = {country: 0 for country in MARKETS}
    order = MARKETS[MARKETS.index(next_country):] + MARKETS[:MARKETS.index(next_country)]
    last = None
    for _ in range(budget):
        candidates = [c for c in order if allocated[c] < availability[c][0]]
        if not candidates:
            break
        chosen = min(candidates, key=lambda c: (Fraction(allocated[c], by_country[c].weight), order.index(c)))
        allocated[chosen] += 1
        last = chosen
    plans = []
    for country in MARKETS:
        cap, reason, binding = availability[country]
        if cap and not global_ok:
            reason = "global_policy_or_snapshot_hold"
        elif cap and not allocated[country]:
            reason = "global_capacity_exhausted"
        elif allocated[country] < cap and allocated[country] > 0:
            reason = "global_capacity_shared"
        plans.append(MarketPlan(country, cap, allocated[country], reason, binding))
    cursor = MARKETS[(MARKETS.index(last) + 1) % len(MARKETS)] if last else next_country
    return DispatchPlan(CONTRACT, as_of, budget, tuple(plans), cursor, sum(allocated.values()))
