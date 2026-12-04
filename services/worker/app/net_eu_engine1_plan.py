"""Offline European discovery planning contract; no IO, claims or publication.

Country scopes are source search scopes, never verified legal identity or
facility locations. Existing national publishers remain authoritative.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date
import re

CONTRACT = "net-eu-discovery-plan-v1"
MAX_PER_TILE = 160
MAX_WINDOWS = 32
# Initial pilot scopes only; Italy retains its existing immutable audit path.
# Geographic bounds are discovery filters, not administrative boundaries.
@dataclass(frozen=True)
class Scope:
    country: str
    bounds: tuple[float, float, float, float]
    tiles: int
    windows: int

SCOPES = (
    Scope("RO", (20.0, 30.3, 43.5, 48.4), 8, 4),
    Scope("DE", (5.8, 15.1, 47.2, 55.1), 16, 8),
)

@dataclass(frozen=True)
class DiscoveryWindow:
    country: str
    release: str
    page: int
    low: int
    high: int
    maximum_rows: int
    bounds: tuple[float, float, float, float]

    @property
    def checkpoint_key(self) -> tuple[str, str, str, int]:
        return CONTRACT, self.country, self.release, self.page


def plan_window(country: str, release: str, page: int, *, today: date) -> DiscoveryWindow:
    """Construct a deterministic bounded read-only plan; no activation implied."""
    if not isinstance(country, str):
        raise ValueError("Invalid country")
    scope = next((s for s in SCOPES if s.country == country), None)
    if scope is None:
        raise ValueError("Country not supported in initial pilot")
    if not isinstance(release, str) or not re.fullmatch(r"20[0-9]{2}-[0-9]{2}-[0-9]{2}[.][0-9]{1,4}", release):
        raise ValueError("Invalid release")
    release_date = date.fromisoformat(release.split(".")[0])
    if type(today) is not date or not date(2026, 11, 18) <= release_date <= today:
        raise ValueError("Release outside supported range")
    if type(page) is not int or not 0 <= page < min(scope.windows, MAX_WINDOWS):
        raise ValueError("Invalid discovery window")
    return DiscoveryWindow(country, release, page, page * MAX_PER_TILE,
                           (page + 1) * MAX_PER_TILE, scope.tiles * MAX_PER_TILE,
                           scope.bounds)
