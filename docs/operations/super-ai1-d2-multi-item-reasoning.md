# SUPER-AI1.D.2 — Multi-item reasoning and explicit technical alternatives

## Scope
Extend the isolated D.1 draft #1739, stacked on #1733 exact 28a4788.
D.1 b8784d5 passed 85 tests and strict TypeScript. Preserve both hosted
PDF deployments and flags; no UI, LLM, crawler, DB, migration, purchase,
RFQ or shared writer. Export only two existing D.1 internal pure helpers
for reuse (calculation and evidence-review projection). D.2 dedicated
CI now includes D.1 and A/B/RFQAI1 regressions. Full P0 on integrated
main-target release is still required.

## Input and constraints
Typed envelope {country, locale:"it-IT"|"en-GB", purpose:"buyer_request",
items:[{id, spec, quantity, barLengthM?, targetEurT?, source?,
alternatives?:[{id,spec}]}]}. Explicit EN 10219/10210 family/part,
full grade, RHS/SHS/CHS mm. Up to 12 original lines and 2 explicit
alternative tuples per line, globally unique bounded IDs. Numeric
normalized inputs or locale decimal-only strings. Reject ambiguous
single separators with exactly three trailing digits after a nonzero
1–3 digit prefix (consistent with RFQAI), grouping, mixed separators,
unsupported "tons" and missing required length. Optional target is
buyer EUR/t only; no inheritance between original lines. Source ref
is an unverified opaque source ID and bounded known locator compatible
with RFQAI; never asserts attachment access, provenance authenticity,
approval or actual parser accuracy. Top-level purpose is not auth.
D.2 intentionally has no arbitrary natural language interpretation.
D.3/D.4 will bind authorized ingestion and chat to this typed contract.

All original calculations reuse D.1 canonical mass and quantity math
without display rounding. Keep invalid/unresolved lines with issue
codes, valid partial subtotals separate; full totals null until all
original estimates present and full target null until every original
line has a target. Empty subtotal null, not zero. Alternatives retain
the original explicit quantity basis/amount and bar length; cannot
override price, quantity or length. Each distinct spec change is shown
(norm, grade, shape, dimension) with theoretical kg/m, metres, tonnes
delta, target null; no auto-substitution, price savings claim or
technical equivalence. Alternative always pending human and engineering
review; never part of original totals, supplier coverage or a writer.
An unresolved original cannot be repaired automatically by alternative.

## Authority and coverage
One batch calculation step plus one evidence read step per distinct
canonical country/spec tuple, max four reads under A.1 five-step
mandate. Require both tools/country permissions, plan only within
initial capacity, revalidate all planned indices, actor, tenant,
mandate, clock and country before/after each read and final output.
No quota reset via repeated D.1 missions. Originals before alternatives,
same tuple dedup local only. All unsearched due to budget explicit
not_searched_budget, distinct from unavailable or no matches.
Trusted callback must implement real server Auth, access, source
freshness and timeout; injected runtime is not authorization issuer.
Changed authority, locked directory or foreign scope/country discards
ALL output. Reader exception / invalid evidence preserves authorized
estimate only. No raw diagnostics. Use B.1 matcher per tuple; never
join atomic facts. Coverage by company and original line: exact, range,
candidate, undocumented, conflicting, not observed; all-original exact
only when actual joint evidence matches every original line with
consistent name. Not observed is not proof of inability. No ranking
by price, stock or lead time, no whole-market coverage. Alternatives
have their own evidence. No automatic saving, sending, purchasing or
training.

## Acceptance
Dedicated tests on synthetic evidence and actual canonical calculators:
mixed quantities, IT/EN decimals, ambiguous separators, missing rows
and prices, alternatives and deltas, no implicit price/quantity,
duplicate IDs/tuples, bounded provenance, shared lookup without quota
reset, original-first selection, per-line coverage, unavailable vs
unsearched, auth changes and foreign/locked second page, no cross-
request cache, no unauthorized writes. Strict TS and existing D.1
regressions. D.3 next: live-reader adapter composition and authorization
with staged acceptance; D.4 integrate one canonical chat. No live
supplier acceptance implied by synthetic tests.
