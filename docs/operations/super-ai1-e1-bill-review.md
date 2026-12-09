# SUPER-AI1 E.1 — deterministic bill review (independent candidate)

Founder constraint: no incremental spend before revenue. This candidate
extends the existing gated industrial dialogue, not hosted deployment.
Accepted application baseline 4fd8dc3d8de1434bd45aadecc535cb972a1eac29 remains unchanged in #1750.
Existing production/staging flags, Auth, RLS, OPS1, providers and Niki stay
unchanged. No new endpoint, editor, calculator, database, or model.

Explicit IT/EN commands "riepiloga distinta", "controlla i dati della distinta",
"bill summary", and "summarize the bill" run locally on reviewed original
rows through the canonical coverage projection/normalizer and D.1 estimator.
Show number of rows and theoretical aggregate metres/tonnes; do not sum
partial results, infer grades or dimensions, use entered manual weights or
buyer prices, or imply structural conformity, actual mass, stock or supplier
availability. Mixed unit quantities preserve their original meaning. Keep
the existing 12-row limit; incomplete/duplicate/ambiguous/unsupported rows
receive actionable review guidance. Existing intake, pending-proposal guard,
revision handling, source lookup, RFQ focus and separate dispatch unchanged.
Reply only; no external reads or writes. Update existing help text.

Four added unit-test cases cover the above and regress existing search and
RFQ intent. Bounded standard public GitHub runner executes existing D.1-D.4
regression group plus strict TypeScript; no secrets, paid compute, deployment,
cache or artifact upload. Candidate-specific results must be read back.
Full integrated CI and responsive browser acceptance remain mandatory before
integration/release. Hosted D1.B remains explicitly deferred; no change to
the prior accepted exact head.
