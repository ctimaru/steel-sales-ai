# NET-EU-ENGINE1 — European Autonomous Industrial Discovery

Founder-approved roadmap, 2026-12-04. Notion: https://app.notion.com/p/42cf059cecb581558345cff1bcf75882

## A: inventory and safe convergence

Production readback at 09:11 CET: 5,772 published, IT 5,409, RO 320, DE 5, other 38; 512 IT AUTO3 publications in preceding 24h. Historical observation, not a live counter. IT crawl cap 5,000/day, AUTO3 1,000/day, no queued domains at observation; GEO cap 360. RO discovery inspected 248 places, 74 pointers, zero new. RO #1665 open (three exact-head gates green at observation), DE #1672 merged but migrations not applied; #1683 open. Do not equate merge with release.

| Existing implementation | Reuse / boundary |
|---|---|
| app/net_it_autofeed.py | Immutable CSV pointer selection, taxonomy/license checks; preserve SEED1 server gates and AUTO2/AUTO3 |
| app/net_ro_overture1_feed.py | Stable STAC release resolver, validated release, ranked windows and country+bbox scan; #1665 modifies this file; don't edit concurrently |
| app/net_de_auto1_discovery.py | Bound parameter DuckDB query, explicit country and license, bounded tiles; reuse lessons, keep old audit intact |
| app/net_de_auto1_cycle.py | Maintenance-only verified TLS and target guard; no publisher |
| private net_it_seed1_domains / national ledgers | Keep current producer/consumer contracts until controlled migration |
| RO #1665 / DE #1683 | Preserve branches and gates; integrate through versioned adapters after acceptance |

A introduces an offline shared discovery planning contract only. It must not import network clients, invoke existing workers, write DB, publish, schedule or consume credentials. Country scope is a discovery hint, never a legal entity or facility. A future adapter must validate source and rights independently; no name-only role inference. Do not merge legal entities simply because domains or GERS IDs match; hold conflicting identities.

## B–H acceptance
- B: parameterized Overture query, explicit country + geometry, typed category/rights, stable release, bounded windows; synthetic parquet acceptance before one authorized real audit. No automatic intake.
- C: private durable queue and checkpoint; transactional provenance, dedup/suppression, replay, lease/retry and concurrent budget tests; RLS and least privilege; no cross-country silent merges.
- D: IT, RO, DE adapters preserve national gates; shadow compare with existing pipeline; no duplicate claims or publication. Complete existing RO/DE activation independently.
- E: central scheduler chooses eligible queues, per-country and global caps, reserved IT capacity, idempotent claims, circuit breaker and kill switch; costs and fairness measured before activation.
- F: authorized admin dashboard with last success, failure, backlog, attempts, distinct new candidates, actual publication ledger, yield and cost; compact desktop/mobile, no secrets or tenant data.
- G: evidence-backed specialist agents; untrusted web content treated as data; no AI override of rights, identity, authorization or publication policy.
- H: expand to FR/ES/PL/GB and other markets individually after rights, local language and quality canary. Target 100k is a planning hypothesis; Italy 15k remains approved.

## Transition gates
Do not pause IT or replace existing cron. No production migration or new schedule in A. Before cutover: protected CI and review, staging acceptance, per-country shadow evidence, operator-approved plan, exact migration history and readback. Keep one Vercel production deployment/day. Measure actual unique publications separately from attempts, candidate and enrichments. Preserve national stop switches and existing authorization expirations. Rollback by disabling new scheduler and restoring prior route without deleting provenance or replaying published records.
