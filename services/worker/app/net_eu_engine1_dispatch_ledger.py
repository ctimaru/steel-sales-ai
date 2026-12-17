"""Translate authenticated database ledger snapshots into E1 dispatch requests.

The caller supplies the result of private.net_eu_engine1_dispatch_snapshot()
from an authorized maintenance connection. No credentials, IO, scheduler,
direct crawler calls or publication here. The private SQL coordinator must
recheck the fingerprint, policy, budgets and source evidence transactionally.
"""
from __future__ import annotations

from dataclasses import dataclass, fields
from datetime import datetime, date, timezone
import re
from uuid import UUID

from app.net_eu_engine1_dispatch_plan import (
    DispatchPlan, GlobalCapacity, MarketCapacity, MARKETS, plan_dispatch,
)

SNAPSHOT = "net-eu-dispatch-ledger-v1"
REQUEST = "net-eu-dispatch-request-v1"
MARKET_META = {"readiness_verified_at", "readiness_verified_until"}
TIME_FIELDS = {"route_expires_at", "handoff_expires_at", "native_expires_at"}


@dataclass(frozen=True)
class LedgerPlan:
    observed_at: datetime
    fingerprint: str
    plan: DispatchPlan


def _exact(value, keys):
    if not isinstance(value, dict) or set(value) != set(keys):
        raise ValueError("Invalid ledger snapshot shape")


def _time(value, *, optional=False):
    if value is None and optional:
        return None
    if not isinstance(value, str):
        raise ValueError("Invalid ledger timestamp")
    parsed = datetime.fromisoformat(value)
    if parsed.utcoffset() is None:
        raise ValueError("Ledger timestamp must have timezone")
    return parsed


def decode_and_plan(snapshot: dict, *, as_of: datetime) -> LedgerPlan:
    """Reject missing/unknown keys rather than silently inventing counters."""
    _exact(snapshot, {"contract", "observed_at", "state", "fingerprint"})
    if snapshot["contract"] != SNAPSHOT or not isinstance(snapshot["fingerprint"], str) or not re.fullmatch(r"[a-f0-9]{32}",snapshot["fingerprint"]):
        raise ValueError("Invalid ledger snapshot contract")
    observed = _time(snapshot["observed_at"])
    state = snapshot["state"]
    _exact(state, {"utc_day", "cycle_limit", "next_country", "revision", "global_capacity", "markets"})
    if not isinstance(state["utc_day"], str) or date.fromisoformat(state["utc_day"]) != observed.astimezone(timezone.utc).date():
        raise ValueError("Ledger day mismatch")
    if type(state["revision"]) is not int or state["revision"] < 0:
        raise ValueError("Invalid ledger revision")
    raw_global = state["global_capacity"]
    _exact(raw_global, {"enabled","expires_at","route_remaining"})
    global_capacity = GlobalCapacity(
        observed, raw_global["enabled"], _time(raw_global["expires_at"], optional=True),
        raw_global["route_remaining"],
    )
    market_keys = {f.name for f in fields(MarketCapacity)} - {"observed_at"}
    raw_markets = state["markets"]
    if not isinstance(raw_markets,list) or len(raw_markets)!=len(MARKETS):
        raise ValueError("Missing or duplicate ledger market")
    markets = []
    for raw in raw_markets:
        _exact(raw, market_keys | MARKET_META)
        values = {k: raw[k] for k in market_keys}
        verified_at = _time(raw["readiness_verified_at"], optional=True)
        verified_until = _time(raw["readiness_verified_until"], optional=True)
        if (verified_at is None) != (verified_until is None):
            raise ValueError("Invalid canary attestation")
        actual_ready = bool(verified_at is not None and verified_until is not None
                            and verified_at <= observed < verified_until)
        if raw["activation_ready"] is not actual_ready:
            raise ValueError("Inconsistent canary attestation")
        for key in TIME_FIELDS:
            values[key] = _time(values[key], optional=True)
        markets.append(MarketCapacity(observed_at=observed, **values))
    plan = plan_dispatch(global_capacity, tuple(markets), as_of=as_of,
                         cycle_limit=state["cycle_limit"], next_country=state["next_country"])
    return LedgerPlan(observed,snapshot["fingerprint"],plan)


def make_request(ledger: LedgerPlan, cycle_id: UUID) -> dict | None:
    """Prepare an exact request; a zero allocation never generates a commit."""
    if not isinstance(cycle_id, UUID):
        raise ValueError("Cycle id must be UUID")
    if ledger.plan.execution_allowed is not False:
        raise ValueError("Planner must not confer execution authority")
    if ledger.plan.total == 0:
        return None
    return {
        "contract":REQUEST, "cycle_id":str(cycle_id),
        "observed_at":ledger.observed_at.isoformat(),
        "fingerprint":ledger.fingerprint,
        "allocations":{market.country:market.allocated for market in ledger.plan.markets},
        "next_country":ledger.plan.next_country,
    }
