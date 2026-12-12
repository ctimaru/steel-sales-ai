# SUPER-AI1.D.4.C2.B1 — Authenticated pilot driver & staging package

Base #1744 exact 0cc635ea653ae08cd2120e0d500cb3e4284dc89f:
[CI 48163030845](https://github.com/ctimaru/steel-sales-ai/actions/runs/48163030845)
188/188 tests, strict TS, isolated PostgreSQL ledger/ACL and synthetic
Chrome plan-review PASS. Not a hosted or actual provider acceptance.

## Staging readback and decision
Verified Supabase project lwrrrphakpbjhbzljqhn (steel-sales-ai-p0-validation)
healthy; schema sss_super_ai1_pilot and dedicated role absent, membership
and migration ledger tables present. Non-system public relation grants
were observed only on four relations in schemas without PUBLIC USAGE
(cron/extensions); no reachable PUBLIC SECURITY DEFINER observed by the
catalog query. This is baseline metadata, not runtime-role acceptance.
No database write, key creation, Vercel configuration, deploy or AI call.

The npm registry is not accessible from the agent container. Pin
postgres@3.4.7 with matching SHA512 integrity from independently visible
public lockfiles; CI checks the official registry metadata and npm ci.
No default credential or shared maintenance connection. Reconcile this
dependency with parallel stock-import package changes before main merge.

## Concrete runtime
Node-only Postgres.js driver, exact fixed statements from the prior
ledger bridge, bound parameters, READ COMMITTED and explicit COMMIT
before returning, no application retry. Query timeouts/lock timeout,
dedicated SSL CA and hostname verification, max one connection per
operation, no persisted transaction across model HTTP. Exact staging
Supabase API URL, preview deployment only; explicit direct staging host
or regional session pooler on port 5432, dedicated role user derived
from target, password and CA required. No arbitrary connection URL,
OIDC key fallback, service role, shared maintenance password or production.

Review SQL creates sss_super_ai1_runtime NOLOGIN NOINHERIT, no admin
rights, schema USAGE, four function EXECUTEs plus an invoker-only
runtime_context check. It cannot authorize, pause, reconcile or recover,
or directly read/write ledger tables. Every driver transaction requires
actual current_user/session_user role, exact context marker, primary
postgres database and READ COMMITTED, no elevated attributes, role
memberships, non-system schema CREATE, other accessible data tables/
column privileges or reachable other SECURITY DEFINER routines.
This is a pilot guard, not a proof of global DB security. Check hosted
effective ACL/advisors before LOGIN; never change unrelated PUBLIC
privileges to force acceptance. Marker is installed by exact target-
verified OPS1 package, not independent proof of target.

Existing Distinta page supplies optional server actions only when the
staging flag, exact actor/organization, dedicated DB config, dedicated
Gateway key and canonical synthetic packet hash are all configured.
Direct action independently derives current session and write-role
scope with canonical B.2 readers. The prior D.4.C2.A ledger still
checks consent, trial, exact actor/packet/credential and review receipt.
Existing D.4.B deterministic behavior otherwise unchanged.
No provider call on page load or implicit retry. No commercial writes.

## First benchmark
One entirely synthetic EN bill, Italy, Italian language:
40 RHS 200x100x6 S355J2H EN 10219, length 12m; 100m SHS 100x100x5
S235JRH EN 10219. Objective: compare row 1 wall 6 -> 8 mm and find
producers in Italy for all rows, checking one-company candidate coverage.
The exact UTF-8 prompt is in syntheticPlannerCase(); the hash covers
model, provider protocol, schema and limits. It is printed by CI.
Expected original length 580m, one hypothetical unapplied comparison;
source-backed coverage may be partial/unknown, not availability.
Model eval remains unmeasured until a separately authorized real request.

## Offline installation package and OPS1 registration
CI uses pinned Supabase CLI 2.118.0 to generate the migration filename,
then combines the exact two review SQL sources into ONE transaction.
It tests the actual generated migration on disposable PG17, with
dedicated synthetic LOGIN only inside that isolated test, concurrency,
real committed transactions, replay rejection and negative ACL/drift.
Package artifact includes exact migration filename, SHA256, source
digests, head and run IDs. No file is added to production migrations.
Commit/pin that exact accepted artifact under supabase/staging-only/
migrations and register a staging-only batch in protected OPS1.
The existing main runner recognizes only registered batches; its
owner workflow_dispatch is currently scoped to AUTOFEED5. Do not reuse
that authorization or forge an owner event. Separate owner-approved
PLAN/APPLY with verified target, fresh receipt and catalog readback.
Before runtime LOGIN/password provisioning, verify inert policy,
exact empty schema, role and ACL; no production path.
A registry/runner registration requires a separate main-based change
with exact candidate CI and existing protected gates. This PR only
prepares the migration package; it does not register/install it.

## Hosted activation checklist (not performed)
- Exact candidate CI plus P0/other protected release requirements and
  B.2/PRO staging data access; register/install the exact staging batch.
- Provision dedicated synthetic organization, user and real authenticated
  session with allowed write role and Italy Producer PRO. Do not reuse
  customer accounts or an administrator impersonation.
- Owner approves budget explicitly (proposed USD 5, max seven days,
  key-specific nonrenewing limit; one first inference), privacy/provider
  attestations, separate Gateway key. No shared EU/Niki credentials.
  Gateway API-key budget metadata list did not show a budget during readback.
  The external budget is a soft cap; verify actual key, no BYOK, model,
  provider routing, retention/no-training and reconciliation.
- Secure staging Preview-only variables: SUPER_AI1_GENERATIVE_PILOT,
  SUPER_AI1_GENERATIVE_ACTOR, SUPER_AI1_GENERATIVE_SYNTHETIC_PACKET_SHA256,
  SUPER_AI1_GENERATIVE_GATEWAY_KEY, SUPER_AI1_GENERATIVE_DB_HOST,
  SUPER_AI1_GENERATIVE_DB_PASSWORD, SUPER_AI1_GENERATIVE_DB_CA_PEM and
  existing D.4 actor flags. Credentials never in Git, chat or artifacts.
- Protected exact hosted artifact, fresh Auth/RLS and negative multi-user
  tests; one explicit preview request, typed plan, review confirmation,
  actual generation/usage/provider cost verification and reconciliation
  before further inference. No real commercial data; no RFQ dispatch.
- Pause trial, disable dedicated LOGIN and remove pilot flags/key upon
  expiry or uncertainty; no automatic recovery of ambiguous charges.
