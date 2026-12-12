# SUPER-AI1.D.4.C1 — Generative planner protocol and governed tool orchestration

## State and product scope
Stacked on #1742 exact 3be6ea98350dc7f56453ec6724333480c8f165bd:
[CI 48153769973](https://github.com/ctimaru/steel-sales-ai/actions/runs/48153769973)
158/158 tests, strict TypeScript and synthetic Chrome dialogue PASS.
Preserve the single Distinta workspace and all D.4.A/B controls. This
increment is an unmounted server-only OFFLINE rehearsal, not a live
generative model, customer chat or new endpoint. No SDK, paid inference,
credential, environment flag, deployment, database, ACL or Niki change.

## Planning and execution contract
Fixed provider-neutral instruction and versioned strict JSON protocol.
Input: objective <=1000 characters, IT/EN locale, explicit one-country
selection or null, 1–12 canonical reviewed EN tube rows. Project only
row position, typed specification, requested quantity/unit and explicit
bar length to the planner fixture. No tenant/user/row IDs, notes, prices,
entered weight, attachments, source content or prior chat history.
Raw objective is still user text and may contain private information:
only synthetic objectives permitted in rehearsal; before any provider
integration require authorized privacy/data-processing rules and validation.

Provider-shaped callback can propose a clarification enum or one of three
ordered plans: propose_distinta; propose_distinta + find_industrial_evidence;
or those two + suggest_suppliers. Reuse A.1 registry; unknown, duplicate,
reordered, additional fields/authority claims, wrong territory, unsupported
tools and model-written claims are rejected. No generated prose as truth.
The model cannot choose recipients, change rows, create/send RFQs, award,
purchase, browse arbitrary URLs, invoke other tools or train.

Server rehearsal checks trusted authority, current scope and expiry before
and after async steps. Initial grant/territory/capacity cannot expand.
At most one fixture call, 2048 output characters, planner wait <=5s,
mission <=30s, bounded pre/post checks and approval wait, no retry.
The actual model adapter, USD/token reservation and global cost ledger are
NOT implemented. Production explicitly rejected; no live mode.
A fresh SHA256 digest binds nonce, exact normalized input, proposed plan,
scope, current mandate, expiry and initial capacity. Preview shows
minimized material rows and lookup limit. The trusted synthetic approval
callback must return this invocation's digest; old or altered approval
does not execute. No durable approval receipt or human UI in this block.
Geometry preflight validates before approval; result only after approval.
No directory reads before plan confirmation. Actual hosted release must
bind a human approval to a protected receipt, identity and current bill.

## Reused tools and strategy
D.1 canonical estimate for original totals and one optional hypothetical
wall comparison; original quantity/standard/grade/outer dimensions
preserved, alternative never applied, never counted in original totals
or searched as a substitute. No structural equivalence or availability.
D.3/B.2 canonical coverage and fresh scope/PRO checks; one invocation,
first pages only, original-first and deduplication. Max five logical
steps: one calculation + max four distinct searches; reserve one step
for supplier strategy (at most three searches in that plan).
Revalidate permission and territory at return; sticky revocation or
uncertainty suppresses all earlier results. Actual directory transport
unavailable differs from an observed empty page. No claims beyond
validated evidence.

Strategy is deterministic projection of the authorized D.3 output:
candidate single-company coverage on all original rows, or bounded
greedy partial-candidate verification sequence when no single candidate.
Exclude conflicting or inconsistently named companies; each row carries
level (exact/range/atomic candidate) and real source IDs from that company
and row. Link-only catalogs do not prove a tuple. Explicit uncovered,
unavailable and unsearched lines; no inferred stock, supplier award,
recipient selection, best-price or market-wide optimization. This is
a strategy for what to verify, not a purchase recommendation.

## Gates
Dedicated synthetic tests + D.1–D.4.B regressions, strict TypeScript,
existing Chrome component rehearsal. Exact-head CI before merge.
D.4.C2: provider adapter through existing approved AI infrastructure,
separate data permission and actor/environment gate, model/version
selection, token and USD reservation/reconciliation, protected human
plan-review receipt, multi-account staging tests and actual cost/eval
readback. No paid call until explicitly authorized. Keep deterministic
D.4.B fallback and no customer rollout. B.2 recovery, real hosted Auth/RLS,
C.3.3 governed joint evidence and integrated P0 remain separate gates.
