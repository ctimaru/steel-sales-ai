# Identity B6.C3.B — hosted application acceptance (staging only)

## Scope and evidence

Identity source #1717 remains open, exact commit `ec7c6a4123c4bb43d217748a565fba50a9c84d58`, accepted by eight pinned CI workflows. Actual hosted APPLY [47538458668](https://github.com/ctimaru/steel-sales-ai/actions/runs/47538458668) verified all six versions, tooling `f519a27e73541f77af73f2674d0ed70caf776f77`, Single Founder comment 7440186829, manifest `de4de645baac0a6a35e516f2b57d75ee1af4ffcc117a3540e5937b2e5d5ec1d3`. This is a new bounded QA operation, not a second schema APPLY, not independent review, not production release.

The tooling-only PR must pass offline checks, actual disposable fixture SQL, and required repository gates before normal merge. Do not edit #1717 or #1720. Preserve concurrent #1715 and AUTOFEED5 changes. Source and receipt are frozen; the existing OPS1 receipt reader has a 24h validity window and requires the actual artifact. If that window elapses, register durable installation evidence through a reviewed change; never replay an installed migration to regenerate a receipt.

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
