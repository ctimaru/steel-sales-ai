# SUPER-AI1.D.1 — Industrial Reasoning Core

## Scope and release isolation

Stacked draft candidate based on the exact all-green document pilot
28a47883610426179f73df54f2e74cae5a67ce1f (#1733). Do not merge this into
the document release candidate during the hosted acceptance; Railway and
Vercel remain pinned to their already deployed SHA. No production deployment,
model, token, license, Auth account or DB change. P0 and integrated review
remain required before eventual integration into main. The D.1 dedicated
workflow tests the stacked PR, not the existing protected release workflows.

## Contract and acceptance

Single structured EN 10219 / EN 10210 CHS/RHS/SHS request, exact grade
suffix, standard part preserved, normalized RHS axes, explicit country,
quantity unit/amount and bar length where required, optional buyer EUR/t
target. Numeric bounds for this pilot: 1e6 whole bars, 1e7 m, 1e5 t,
100m length, 10000mm dimension, 1e6 EUR/t target; decimals limited to
three places for quantities/dimensions/length and two for target.
These are computational guardrails, not purchasing limits or product specs.
Missing values clarify; invalid or unsupported geometries and nominal radii
fail before evidence reads. No default length, no auto-rounding to bars,
no assumed EN/ASTM or grade equivalence, no arbitrary free-text or multi-line
parser yet. D.2 must produce this typed request with provenance and review.

Reuse existing calculateTubeSection (CALC-INT2 theoretical model with
7850 kg/m3, nominal corners) and calculateBuyerDistintaLine with unrounded
mass. Preserve requested standard part while using its family for the
mass convention only. Return theoretical mass/length/tonnes and optional
buyer target; no supplier quote, transport/tax estimate, conformity,
certificate or structural approval. Gold fixture: EN 10219 S355J2H
RHS 200x100x6, 40 x 12m, 26.40184225171343 kg/m, 480m,
12.672884280822446 theoretical tonnes; at explicit 900 EUR/t buyer
target, 23.761658026542087 EUR/m and 11405.595852740202 EUR before
unstated charges.

One bounded evidence-page callback. Reuse A.1 authorization for
propose_distinta and find_industrial_evidence; check both against current
trusted authority, mandate, scope, country access, time and quota
before/after calculation and evidence read. Deny a changed scope, revoked
grant, exhausted quota, foreign page or locked directory with no partial
data. Reader failure/malformed evidence returns only the authorized
estimate and explicit unavailable state; not "no producer".
Caller MUST supply genuine server-side scope, current entitlement/country
registry, canonical evidence reader with its own checks and timeout.
The injected runtime is NOT hosted Auth or an authorization issuer.
D.1 is not connected to the commercial chat, B.2 live RPC or LLM.
Never mount arbitrary client/model input as the authority or evidence.

Reuse B.1 matcher; exact, range, atomic candidate, undocumented and
conflicting evidence counted separately, with actual source link,
observed date and locator where present. Conflicts exclude claims;
separate atomic claims do not prove a joint tuple. One page is not
coverage of the market. Stock, lead time, price and manufacturer
confirmation remain unknown. Recommended next-step codes are review
and verification steps, not RFQ recipient lists, saving, sending or
purchasing. Human review always required. No training on private data.

Dedicated CI: golden math for RHS/CHS/SHS, bars/metres/tonnes,
invalid/unset specs, bounds, no substitutions, conflict and missing/
unavailable evidence, scoped source projection, user/country/mandate
changes during async read, no write/provider calls, plus A.1/B.1/B.2/
RFQAI1 regressions and strict app TypeScript. All fixtures synthetic.
D.2 next: normalize multilingual multi-item requests and explicitly
review alternatives without inventing grade or mass/availability.
D.3: connect authorized B.2 reads only after correct hosted gates.
C.3.P.4.D remains blocked by authorized Auth provisioning;
C.3.3 requires genuine rights, B.2.A.4 requires shared OPS1 coordination.
