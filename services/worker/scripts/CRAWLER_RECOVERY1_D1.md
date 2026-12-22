# CRAWLER-RECOVERY1.D.1 — private preflight, not a production release

Use the repository's existing protected worker environment, from `services/worker`.
Keep the two SQL outputs in an approved private local directory, never in Git,
workflow logs or public artifacts. Execute the SELECT-only queries using an
authorized read-only connection. Do not copy production credentials to a test host.

- `supabase/audits/crawler_recovery1_d1_identity_manifest.sql`: up to 12 items.
- `supabase/audits/crawler_recovery1_d1_known_domains.sql`: six-registry snapshot.

For the bounded identity replay (no claim, correction, evidence write, restoration
or publication), after reconciling active SEED1 and Niki's current workload:
```sh
python -m scripts.net_it_continuity_preflight identity --manifest /private/manifest.json
```

For Overture, only after the actual published dataset and schema are available,
and a fresh private snapshot exists:
```sh
python -m scripts.net_it_continuity_preflight overture --release 2026-12-16.0 --known /private/known.json --out /private/delta-december
```

The latter validates the actual dataset schema, reuses the MASS12 public source
reader and canonical AUTOFEED ordinary taxonomy list, excludes known domains
and conflicting GERS identifiers, and produces local six-field CSV shards with
a digest report. Output is not an admitted feed. Reconcile again against live
registries before committing an immutable, reviewed audit, then use the existing
source rotation with unchanged rights and caps. Do not replay MASS13 or treat
the release calendar as proof of availability. New special categories remain
outside this scope.

Registry comparison uses the same lowercase, whitespace and single `www.`
prefix normalization as the MASS12 website reader. This applies to all six
registries, including suppressed domains. Other subdomains, redirects and
cross-domain legal identities are not inferred. A snapshot still must contain
all six registries and be no more than 24 hours old. This is a conservative
preflight exclusion, not a change to transactional intake or publication.

The identity CLI is an aggregate-only measurement using the existing
`review_batch(..., deep_recovery=True)`. A positive evidence count is NOT an
approval or removal of a discard. If it demonstrates useful yield, design a
bounded governed campaign using the existing restore/finalize safeguards.
Historical campaigns remain untouched. No new schedule, paid AI or rollout.


## D.2.A — explicit website operator diagnostics

For the same protected, read-only twelve-case identity replay, add
`--operator-evidence` to the identity command above. AUTO2 reuses its own
already fetched official pages; the observer produces aggregate status counts
only. A positive diagnostic needs an explicit site operator declaration,
a separately corroborated legal name and identical, checksum-valid Italian
VAT on distinct same-domain HTTPS pages. It is not a registry validation,
not a new identity verdict and not authorization to remove a discard.
Privacy controllers alone, ambiguous declarations, repeated footers, blocked
or unrelated reasons remain held. No extra HTTP fetch, credentials, RPC,
automatic correction, evidence persistence, cron or publication is introduced.
The default reviewer and scheduled worker do not enable the observer.
The deliberately narrow grammar may miss legitimate differently worded sites.
