# EU-ENGINE1.G2.B2 — Initial Live AI Pilot

## Status and boundaries

Protected operator runner candidate. No actual hosted activation, migration,
provider key creation, paid inference, scheduled request or production
deployment. The first call is gated by the real installed G2.B1 ledger,
the actual staging owner session, an exact merged protected-main revision,
the two pinned exact-head P0 and ledger gates, and explicit PLAN/RUN.
No second pilot run, even after reconciliation, because pristine ledger
state is mandatory for this initial one-shot. The broader five-per-day,
USD 5/month and seven-day G2.B1 envelope remains; this first pilot allows
at most ONE reservation and immediately attempts a CAS pause afterwards.

## Before running (operator, staging only)

1. Consolidate and merge reviewed candidate without an additional production
   release outside the daily budget. Install prerequisite migrations via
   existing authorized Supabase CLI maintenance; verify exact ledger names,
   RLS, ownership and ACL. This runner does not apply or repair migrations.
2. In Vercel Gateway dashboard, provision a dedicated staging pilot key with
   an individual USD 5 monthly budget, confirm exact key ID, no BYOK,
   no model rewrite, direct openai/gpt-5.4-mini, ZDR/no training, pricing,
   and availability. Keep the key exclusively for this initial request.
   Do not use team-wide or shared project/default budget as a substitute.
   Save authoritative provider evidence privately; retain its SHA256.
   Provider soft cap is not a guaranteed invoice limit.
3. On the authorized operator machine, using reviewed current protected
   main and installed lockfile dependencies (Node 22, Python 3, psql,
   gh), provide secrets directly through approved secret manager:
   STAGING_READY1_DB_URL, optional official STAGING_READY1_DB_CA_PEM,
   G2_PILOT_GATEWAY_KEY, G2_PILOT_STAGING_PUBLISHABLE_KEY (modern publishable
   key), G2_PILOT_OWNER_ACCESS_TOKEN (real current staging owner session).
   Never paste keys or tokens into chat, GitHub comments, PRs or files.
   gh must be authenticated as repository owner; no fabricated JWT.
4. Create a private attestation JSON file outside the repo. Exact fields:
   contract=net-eu-g2b2-provider-attestation-v1, team=team_UOHjmeMwmplUldDocZfjBmns,
   keyId=dedicated key ID, keySha256=SHA256 of actual secret (derive in
   trusted local process, do not print secret or send hash to UI),
   budgetUsd="5.00", period="monthly", byok=false, zdr=true,
   noTraining=true, noRewrite=true, model=openai/gpt-5.4-mini,
   provider=openai, checkedAt/attestedUntil/trialExpiresAt ISO UTC Z,
   evidenceSha256=hash of verified provider evidence, approvalId and
   requestId distinct UUIDs. Attestation maximum 24h, trial maximum 7d,
   at least 2 minutes remaining. This file is a trusted operator assertion
   verified against the actual dashboard; the hash alone does NOT prove
   the key identity, provider budget, routing or external charges.
5. Read-only PLAN:
   `python3 scripts/maintenance/net_eu_engine1_g2b2_pilot.py plan --attestation /private/attestation.json`
   The launcher checks actual GitHub protected main and owner, tested
   ledger ancestry/gates, file hash, exact staging migrations, TLS
   verify-full and private ledger ACL. It uses actual authenticated
   /auth/v1/user and owner RPCs, all three recent decoded F1/F2/F3
   aggregates and pristine recent budget. If no meaningful G1 model choice
   exists, stop; do not generate fake findings or run new crawler jobs.
   PLAN binds tooling, actual owner, attestation, stable evidence digest
   and revision. It never writes or contacts Gateway.
6. Only with explicit approved matching manifest:
   `python3 scripts/maintenance/net_eu_engine1_g2b2_pilot.py run --attestation /private/attestation.json --approved-manifest <PLAN_SHA256>`
   Re-read and compare; changed evidence => new PLAN, no spend. No arbitrary
   DB/project/URL input. Prepared PostgreSQL statements with fixed types,
   ASCII hex values and per-operation committed transactions; no shell
   interpolation. Authorize one trial via CAS, reserve/claim through the
   real ledger, one HTTP request, validated result, receipt then CAS
   pause. A lost authorization/claim response never causes retry. If
   process interruption prevents pause, inspect private ledger and use
   existing protected ai_pause with exact current revision. Never clear
   rows, reset policy or remove holds to retry. No page action/cron.
7. Actual result is not billed-cost evidence. Inspect protected receipt
   by exact request UUID and check provider Logs or GET /v1/generation
   using the actual generation ID and dedicated credential attribution.
   No automatic lookup of unknown generation and no guessed zero.
   Through trusted maintenance use existing private
   net_eu_engine1_ai_reconcile(id,generation,binding,actual_cost_usd,
   evidence_sha) with exact matched provider charge and evidence. Keep
   unknown receipt held, even if request returned a timeout. The
   provider reconciliation is still an operator step, not a fully
   automated verified external API integration. Verify pause, receipt
   state, exact actual USD, rounded-up microUSD and owner aggregate.
   Only then report completed live pilot. No second request in this runner.

## Acceptance

Isolated real PostgreSQL ledger and actual PREPARE/COMMIT adapter, synthetic
owner HTTP and Gateway only. Verify explicit scope/expiry, no arbitrary SQL,
changed manifest, owner/target and exact gate guards, one send after
committed claim, accepted receipt and pause, no replay even after
reconciliation, uncertain timeout, lost committed authorization response,
and TypeScript. No secrets passed to CI. Hosted acceptance remains separate.

Current external blockers: staging C1/F3/G2.B ledger absent; no dedicated
key budget returned by Gateway budget listing (including defaults), and
current connector supports only team/project/user budget writes, not
individual API-key budget creation. Do not create an orphan key or
change shared budgets to force completion. The operator must verify the
actual dedicated credential and budget in the authorized environment.
