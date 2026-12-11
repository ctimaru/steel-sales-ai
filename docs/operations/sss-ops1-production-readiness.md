# SSS-OPS1.C — Production connection bootstrap (read-only)

This is the one-time setup for the existing maintenance infrastructure.
It does NOT install AUTOFEED5 or authorize any other batch. No new service,
deployment provider, repository-wide secret or paid IPv4 add-on is required.

## Administrator setup (once)

1. Open the production Supabase project `ecrafjdummcdfycznitx` in the
   dashboard, Connect → Session pooler (port 5432). Copy the actual URI,
   including its correct pooler hostname. Replace the placeholder password
   locally with the existing authorized database password, percent-encoded
   where necessary. Do not copy the staging URI or a service-role API key.
   Do not reset the production password just for this workflow: a reset
   affects existing clients. If the password is unavailable, stop and
   coordinate the credential rotation with its owners.
2. On the repository Settings → Environments, create
   `sss-production-maintenance` if absent. Select Selected branches and tags,
   add exactly branch `main` (not a tag or wildcard). Keep all existing
   protection rules and configure required reviewers where available.
3. Add the URI as an Environment secret named `SSS_OPS1_PRODUCTION_DB_URL`.
   Use the existing official bundled Supabase CA roots, or add an official
   CA override `SSS_OPS1_PRODUCTION_DB_CA_PEM` if required. Never paste the
   password, URI or secret into an issue, commit, logs, chat or screenshot.
4. Keep `SSS_OPS1_PRODUCTION_ENABLED` unset or 0 while checking readiness.
   Do not grant the existing runner write permission by enabling it yet.
5. After the readiness workflow is reviewed and merged into protected main,
   the real repository owner posts exactly `SSS_OPS1_PRODUCTION_CHECK`
   as a new comment on PR #1719. The bot comment or edited/re-run event
   is not an owner authorization. Follow configured deployment approvals.
   No administrator bypass. Read the redacted receipt from the original run.

The preflight verifies a genuine fresh original owner event, unchanged
protected main and the pre-existing environment with exactly main allowed.
The secret-bearing job shares the production maintenance concurrency
group and rechecks the owner and environment before and after the
fixed read-only query; it also checks the pinned CLI and checkout.
It uses the original OPS1 connection/TLS guard and a transaction set
read-only at both session and transaction levels. It logs only the
redacted catalog fingerprint and aggregate migration count. A successful
probe demonstrates connectivity; not DDL authorization, installation
or full acceptance. The production enable flag remains off.

## Separate requirements for AUTOFEED5

The exact #1719 candidate was accepted at 75ff7264708e2015980b19717b595c38011b1bc2
(4/4 workflows; independent code review no findings). Production function
hash c07034db4585993653aaa59cda5e3407 and expected post-migration hash
ae629ffdaa6f2dd763b7fcef4b7b4bf7 were observed/calculated from live read-only
catalog. Migration 20261205114850 is absent; the first 1212 domains are
net-new on five registries. The latest hosted staging catalog has most
Italian private tables but no SEED1 functions and no policy relation.
A reviewed, definition-only staging prerequisite restore and exact
batch adapter with actual staging PLAN/APPLY evidence are still required.
Do not enable SEED1 in staging, create a synthetic owner, copy production
rows, apply the candidate by direct SQL, change the migration version,
manually repair the migration ledger or substitute a readiness receipt
for a staging APPLY receipt. Revalidate exact candidate SHA after main changes.

Admin setup and batch engineering are independent. This PR adds only the
bootstrap diagnostic, not any permission or migration. No deployment
of a worker is triggered intentionally. Coordinate any main merge with
the existing Vercel release budget.
