# Identity B6.C3.B — hosted application acceptance (staging only)

## Scope and evidence

Identity source #1717 remains open, exact commit `ec7c6a4123c4bb43d217748a565fba50a9c84d58`, accepted by eight pinned CI workflows. Actual hosted APPLY [47538458668](https://github.com/ctimaru/steel-sales-ai/actions/runs/47538458668) verified all six versions, tooling `f519a27e73541f77af73f2674d0ed70caf776f77`, Single Founder comment 7440186829, manifest `de4de645baac0a6a35e516f2b57d75ee1af4ffcc117a3540e5937b2e5d5ec1d3`. This is a new bounded QA operation, not a second schema APPLY, not independent review, not production release.

The tooling-only PR must pass offline checks, actual disposable fixture SQL, and required repository gates before normal merge. Do not edit #1717 or #1720. Preserve concurrent #1715 and AUTOFEED5 changes. Source and installation evidence are frozen. The existing OPS1 receipt reader retains its 24h PLAN/APPLY authorization window unchanged. The live-QA gate separately checks the registered historical installation record (see below); never replay an installed migration to regenerate a receipt.

## Exact owner commands

The authenticated repository owner posts a new comment personally on #1717, after the workflow is on protected main:

```
SSS_IDENTITY_LIVE staging ec7c6a4123c4bb43d217748a565fba50a9c84d58 47538458668
```

This first performs the read-only schema and Auth preflight, then builds and proves the isolated candidate before creating any fixture. For read-only validation without a test run:

```
SSS_IDENTITY_PREFLIGHT staging ec7c6a4123c4bb43d217748a565fba50a9c84d58 47538458668
```

Both commands are exact, staging-only, owner event, first attempt, protected main. Actual current PR/review state and exact CI are rechecked. The job uses the existing staging environment and maintenance concurrency group, TLS verification, STAGING_READY1_DB_URL/CA and STAGING_READY2B_AUTH_SECRET_KEY. The staging publishable key is public by design and may be rotated via STAGING_IDENTITY_PUBLISHABLE_KEY variable; no privileged key is in source, passed to application, or exported.

## Fixture and application

Run-bound UUIDs and reserved .test identities; 3 new confirmed GoTrue accounts (owner/admin, viewer, separate-tenant admin), 2 organizations, 1 nonpublished draft, synthetic approved/verified claim and link. Never alter another user's membership, claim, company or rights. No superadmin, paid entitlement or real-person consent. The fixed legal version is the current synthetic test contract. The previously used synthetic VAT 12345678903 must be unoccupied; this is only an offline checksum fixture, not evidence that any real VAT belongs to the test company. No external VAT, website, reader, AI, publication or delivery call. The same canonical row must remain unchanged during the journey.

App is built from git archive of exact accepted source and lockfile, inside a credential-free Docker container. Node 22 official image digest resolved and recorded per execution; runtime nonroot, no host mounts/socket, capabilities dropped. Egress limited to one resolved staging API IP on TLS port 443, with host services blocked and no provider or production credentials. TLS uses the exact staging hostname. Browser routes restricted to loopback application and staging origin. No Vercel deployment. Test screenshot only synthetic correction panel, not full pages, traces or browser storage. Fresh signed GoTrue sessions exercise actual RPC read/write denial for viewer, other tenant, anon; owner proposes, requests verification and withdraws at 1440/390/320. Actual staged readback requires 3 proposals, 6 immutable events, 3 requests, unchanged canonical snapshot/catalog/migrations, zero dispatch, result, assessment, transition, AI activity.

## Retirement and stop conditions

No deletion of immutable records or Auth users referenced by them. At completion (including test failure) stop app, ban only exact marked GoTrue accounts, revoke exact synthetic memberships/link/claim, archive the draft and clear the synthetic VAT, delete only those accounts' sessions (FK cascade removes associated refresh tokens). Retain labelled synthetic evidence. Verify zero active fixture access and all marked accounts banned. Main drift or removal of the original owner comment after seeding does not prevent automatic retirement on that same genuine run. On runner crash/cancellation, owner may issue:

```
SSS_IDENTITY_RETIRE staging <actual completed hosted QA run ID>
```

The runner validates the actual original workflow provenance and deterministic fixture markers; no arbitrary UUID, SQL, target or cleanup range. Never disable triggers, erase immutable history, modify real data, rerun a partially completed seed or retry automatically. First live fixture requires the currently empty Identity ledgers; subsequent runs after retained test history require reviewed admission of that exact retired synthetic history (do not falsify emptiness). No production or paid AI authority. A redacted receipt and six panel screenshots are emitted only if signed browser, readback and retirement all pass. Otherwise acceptance remains incomplete.

## Historical installation record — 2026-12-07

The genuine owner comment 7483554712 triggered [run 47831114248](https://github.com/ctimaru/steel-sales-ai/actions/runs/47831114248). Offline contracts passed; gate stopped with `Receipt expired` before hosted access; hosted job skipped. Independent read-only staging check: 487 ledger versions, 6/6 exact Identity versions, 0 marked fixture users, 0 corrections, requests, transitions and AI requests; shared AI policy disabled, 0 trials. No migration replay or seed occurred.

The exact historical receipt is registered from the actual successful maintenance job 145731204226, timestamp 2026-12-05T15:51:54.838947+00:00. Original artifact 15939969436, 511 bytes, SHA256 `2027badfdf7d95c7a7e02b4c9bfb322bf18ec5201707587c2c157e8355ff5df0`, retention until 2026-12-12T15:51:55Z. The registration PR must pass real GitHub archive download/digest and exact JSON comparison using a read-only token, plus negative contract tests. Live gate checks the original completed owner-run metadata, exact recorded receipt, artifact identity/digest/content while available, fails closed if missing before the recorded retention deadline, and accepts only this registered record after actual retention expiry. It cannot authorize any migration, schema write, production or AI action. Current PR source, eight gates, pinned SQL, current protected owner event (2h), live DB preflight, exact scope and retirement all remain required. No change to generic OPS1 expiry or production authorization. The owner must issue a new genuine live-QA command after protected merge; the failed command is not replayed.
