# MAINT-ACCESS1 — staging maintenance access

This is a tooling-only candidate. It does not activate the German crawler, grant access to the agent, change production, or deploy Vercel. The first fixed operation is the reviewed DE staging schema repair and migrations from PR #1672. No arbitrary SQL, URL, repository or project input.

## One-time owner setup

Existing staging credential: `STAGING_READY1_DB_URL` (Supabase ref `lwrrrphakpbjhbzljqhn`, direct/session pooler port 5432). The password is not changed. For verified TLS, configure the official staging project CA PEM as environment secret `STAGING_READY1_DB_CA_PEM` (Supabase Dashboard → Database → Settings → SSL Configuration → Download Certificate; copy the PEM certificate, not a private key). When absent, the runner uses the reviewed bundled public roots from the official hosted Supabase CLI source (see below). An invalid nonempty override fails closed. Both psql and the pinned CLI receive the same explicit CA path and `verify-full`; no unverified fallback. The CA digest is part of the approval manifest. Do not copy the database URL or password to chat or logs. The public CA is not a private key. In GitHub Settings → Environments → staging, restrict deployment branches to protected `main` and configure owner approval where available. Prefer the environment-scoped credential; do not remove the existing repository secret until other consumers have migrated. The workflow never receives a production URL.

After this tooling PR is independently reviewed and merged, open Actions → SSS Maintenance Runner - DE staging → Run workflow (branch main). First run:

- mode: `plan`
- approval: `SSS_STAGING_PLAN`
- candidate_sha: blank (current exact #1672 head) or exact SHA
- manifest_sha256: blank

This is read-only against hosted staging. It verifies connectivity, TLS, target, catalog and exact migration history. It fetches already-applied migration files into a private disposable runner directory, checks their version set against the same staging ledger, adds only the two hash-pinned candidates and checks that the official CLI dry run lists exactly the expected pending files. No global migration push, repair, seed, reset or data import. The run emits only fixed diagnostic categories and phase markers, access state, catalog state, candidate SHA, manifest hash and pending filenames. A TLS_CERTIFICATE failure requires the official CA; AUTHENTICATION requires verifying the existing staging connection secret in GitHub; DNS or NETWORK failures require checking the staging session-pooler route. No raw database stderr is printed. No historical SQL or credential values are uploaded.

## Actual staging application

Only after a successful PLAN, current exact #1672 P0, Chrome, A/B/C/C2 gates, and clean independent Codex review with all review threads resolved:

- mode: `apply`
- approval: `SSS_STAGING_APPLY_REVIEWED`
- candidate_sha: exact current reviewed SHA from PLAN
- manifest_sha256: exact hash from PLAN

The trusted main workflow obtains only the fixed SQL bytes via GitHub API and verifies SHA256. It checks the current PR head/review/gates and refuses a candidate behind main. The required workflow IDs, paths and definition blobs are pinned to an immutable examined reference; a trusted workflow change requires review of the tooling allowlist. The manifest also binds the exact main tooling commit and the pinned CLI version and CA fingerprint, so any main or trust-store change requires a fresh PLAN. The runner rehearses the restoration of nine missing schema objects and two DE migrations in a transaction rolled back; verifies the original state; restores the nine objects only when all absent, with catalog signature, ACL/RLS and empty legacy view checked before commit; repeats the official CLI selective dry run and applies only pending DE versions in the isolated history workspace. Verify both ledger and schema after application. A partial failure stops and requires readback; never use reset/repair to bypass it.

The schema snapshot was reconstructed from read-only production catalog metadata (not a pg_dump or production data copy). It restores structure only, including the original relation and column descriptions; it does not claim older migration versions applied. The fixture uses synthetic empty dependencies. It is not a full staging/production parity guarantee. The hosted credential, CA trust and actual CLI history format must be verified by PLAN. Production promotion and activation are explicitly separate, not supported by this workflow.

## Manual start from CLI

With an authenticated GitHub CLI belonging to an authorized operator (no token shared with ChatGPT):

```sh
gh workflow run sss-maintenance-staging.yml --repo ctimaru/steel-sales-ai --ref main -f mode=plan -f approval=SSS_STAGING_PLAN
```

The chat connector can inspect logs and results but does not currently expose workflow dispatch. Use the Actions interface or the authenticated CLI for the explicit start. Do not re-run the old pristine-state STAGING-READY1 apply on the nonempty staging database.

## Maintenance of trusted gates

The DE gate reference is the immutable independently inspected workflow revision `9adc88df8dd8e24c837fa60f2f9bfb021f7dfe96`. The six workflow IDs must be obtained from genuine GitHub Actions run records, and the paths and workflow blobs must match that reference. If an ID or workflow definition changes, update the reviewed tooling allowlist through a separate protected PR; do not disable the gate or reuse a previous PLAN. After merging this runner, reconcile #1672 with the new main before requesting its final review and staging APPLY.

### P0 rotation after AGENTS1.C3

The existing P0 workflow ID 358887567 is pinned to immutable main `0ae24823c28f0bb9dc2c9f8bbffd3ec908f321d6` (AGENTS1.C3, #1675), whose only P0 workflow change adds `agents1_c3b3_service_acl.sql` to the required SQL acceptance list. The other five definitions retain their original reference. No gate removed. For DE staging APPLY, keep #1672 open, current with main and independently reviewed; staging is the acceptance gate before its protected merge. A PLAN from older tooling or candidate is invalid.

## Public hosted CA fallback and protected-main PLAN

The fallback file `scripts/maintenance/supabase-hosted-ca.pem` contains only the two public hosted-production roots from official `supabase/cli` at immutable upstream commit `7e9503114580b26487648e7261644632c5088040`:

- `apps/cli/src/command-internal/supabase-ca-templates/prod-ca-2021.ts` (blob `bb81be6980c90343c56501375897767f80399207`).
- `apps/cli/src/command-internal/supabase-ca-templates/prod-ca-2025.ts` (blob `cbc3299123ef6475424adf0695c5c11fcb68e32a`).

[Official CLI TLS trust selection](https://github.com/supabase/cli/blob/7e9503114580b26487648e7261644632c5088040/apps/cli/src/command-internal/supabase-tls.ts) uses these roots for hosted Supabase. Our application staging is a hosted project, not the vendor's internal staging platform. Only these two hosted roots are included; do not download certificates from the unverified database endpoint. Both clients retain verify-full, existing target guard and CA manifest digest; configured project-specific CA remains preferred.

A protected-main merge changing the public bundle automatically runs the existing read-only PLAN against staging, with the current exact open #1672 candidate. This is the only new trigger. It cannot APPLY, even if a manifest is present, and is rejected on unprotected branches or other repositories. PR jobs remain credential-free. Manual dispatch and exact review/manifest gates for APPLY are unchanged. Hosted PLAN evidence must be verified; if the official roots do not match the hosted endpoint or the staging Environment requires approval, stop. A later candidate/tooling change requires a fresh PLAN; no automatic production action is introduced.

## Explicit owner command alternative (DE staging only)

When the founder cannot open GitHub Actions, the existing owner-authenticated connector may post a new, exact command on the open #1672. This is a separate reviewed ingress equivalent to explicit workflow dispatch, not an automatic APPLY on push. Only original, unedited owner comments (owner login ctimaru, immutable GitHub user ID 22219219), created on #1672 in this repository, first run attempt, within two hours and on protected main are accepted. The trusted workflow reads the event file as data, verifies the live comment via GitHub API and confirms current main before any hosted credential use. It never checks out or executes candidate code; only the two pinned SQL files may be fetched. Ordinary comments, bots, collaborators, edited/deleted comments, replayed run attempts and other PRs are rejected. Existing staging Environment protections and exact CI/review/thread/manifest gates remain unchanged.

Exact forms (replace placeholders with hex, do not paste literal brackets):

```
SSS_STAGING_PLAN <40-character-current-candidate-sha>
SSS_STAGING_APPLY_REVIEWED <40-character-current-candidate-sha> <64-character-successful-plan-manifest>
```

Post the second command only following a successful current PLAN, explicit founder authorization for the staging application, exact reviewed candidate, closed review threads, and all required gates. No production command is supported. If environment approval is required, do not bypass it. A new commit or CA change invalidates the plan digest. A rerun of an owner-comment action is rejected; use a fresh explicitly authorized command after inspecting any partial state.

### Live authorization revalidation

The credentialed runner revalidates the live owner comment, current protected main, and exact open candidate immediately before its first staging connection, before rollback rehearsal, before committing prerequisite restore, and before migration push. Full exact-CI/review gate is repeated at initial connection and durable-write boundaries; a changed/deleted command, expired authorization, new main or changed candidate stops execution. GitHub CLI receives only its read-only GitHub token and minimal environment, never staging credentials; DB CLI continues to receive only its existing allowlisted environment. A stop after prerequisite restore requires readback and a new PLAN, not replay.
