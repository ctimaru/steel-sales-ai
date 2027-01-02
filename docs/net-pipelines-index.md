# NET pipelines index — inventario di consolidamento (passo 1)

> Indice soltanto: questo documento non disattiva, non cancella e non modifica nessuna pipeline, workflow, modulo o documento esistente. Serve a congelare la superficie operativa del modulo network prima di qualsiasi consolidamento.

- Data inventario: 2026-12-30 (sera, Europe/Rome)
- Repo: `ctimaru/steel-sales-ai`, branch `main`, commit `3fa99de5f464a5049677e8907b36ee46912058c1` (merge PR #1890), riverificato in sola lettura prima dell'inventario: main non si era mossa rispetto alla verifica precedente della stessa sera.
- Metodo: elenchi completi di `.github/workflows/`, `docs/` e `services/worker/app/` letti dal connettore GitHub (read-only), più lettura integrale dei 48 file workflow `net-*.yml` per trigger, nome e riferimenti a moduli/documenti. Storico ed esiti delle run non sono disponibili con gli strumenti read-only usati: nessuna affermazione qui sotto riguarda l'esito dell'ultima run.
- Nota costi: la quota GitHub Actions inclusa di dicembre 2026 risulta esaurita, con reset il 2027-01-01; i check su una PR aperta prima del reset possono essere addebitati.

## Conteggi vs baseline 2026-12-16

| Superficie | 2026-12-16 (main `70b5c9f`) | 2026-12-30 (main `3fa99de`) | Nota sul conteggio |
|---|---:|---:|---|
| Workflow totali | 159 | 163 | file in `.github/workflows/` |
| Workflow `net-*` | 48 | 48 | invariati nel numero |
| Documenti in `docs/` | 121 | 123 file + 10 cartelle | metodi di conteggio possono differire dalla baseline |
| Documenti `docs/net-*` | 82 | 80 | include `.md` e `.sql` di review; più 2 file in `docs/network/` e `docs/network-geo4-c1-*.md` fuori prefisso `net-` |
| Moduli worker net/crawl/geo | 73 | 57 `net_*.py` + 9 correlati | correlati = `netcompact*`, `crawl_*`, `geo_enrichment.py`; la baseline usava un perimetro più largo, quindi i due numeri non sono direttamente confrontabili |

## Classificazione: criteri ed evidenze

- **attiva**: il file workflow dichiara uno `schedule` cron. È evidenza di esecuzione ricorrente programmata, non dell'esito delle run.
- **manutenzione**: nessun schedule, ma `workflow_dispatch`/`push`, oppure gate PR esplicitamente di staging/offline/manutenzione/recovery dal nome del workflow.
- **da confermare**: solo gate `pull_request` su paths di accettazione/review. Dal solo file non si può stabilire se la fase è conclusa (gate candidato a chiusura) o se il gate serve ancora a ogni modifica: serve la conferma di Hank.
- **chiusa**: nessuna. Nei file letti non c'è evidenza sufficiente per dichiarare chiusa una pipeline; nessuna viene proposta per cancellazione in questo passo.

Distribuzione sui 48 workflow `net-*`: **8 attive, 14 manutenzione, 26 da confermare, 0 chiuse**.

Evidenze documentali lette a supporto: `docs/net-eu-engine1.md` (roadmap approvata 2026-12-04; avverte che merge non equivale a release e che alcuni moduli nazionali vanno preservati) e `docs/network-geo4-c1-production-cutover.md` (cutover GEO4.C1 rilasciato e verificato in staging, percorso operatore autorizzato per la produzione; i runner GEO4 sono dichiarati staging-only).

## Workflow `net-*` (48 su 48)

| Workflow | Nome dichiarato | Trigger | Moduli/documenti riferiti nel file | Stato | Evidenza |
|---|---|---|---|---|---|
| `net-de-auto1-b-review.yml` | NET-DE-AUTO1.B database acceptance | pull_request | `docs/net-de-auto1-b-private-intake-review.sql` | da confermare | solo gate PR su paths; manca evidenza repo se la fase è chiusa o il gate serve ancora |
| `net-de-auto1-c-review.yml` | NET-DE-AUTO1.C first-party verifier acceptance | pull_request | — | da confermare | solo gate PR su paths; manca evidenza repo se la fase è chiusa o il gate serve ancora |
| `net-de-auto1-c2-canary.yml` | NET-DE-AUTO1.C2 bounded real first-party canary | pull_request | — | da confermare | solo gate PR su paths; manca evidenza repo se la fase è chiusa o il gate serve ancora |
| `net-de-auto1-c2-review.yml` | NET-DE-AUTO1.C2 cycle acceptance | pull_request | `docs/net-de-auto1-b-private-intake-review.sql`, `docs/net-de-auto1-c2-cycle-review.sql` | da confermare | solo gate PR su paths; manca evidenza repo se la fase è chiusa o il gate serve ancora |
| `net-de-auto1-discovery-audit.yml` | NET-DE-AUTO1 - Germany discovery audit | workflow_dispatch, pull_request | `app.net_de_auto1_discovery` | manutenzione | dispatch manuale/push, nessuno schedule |
| `net-de-quality-audit.yml` | NET-DE-AUTO1 quality diagnostic audit | pull_request | — | da confermare | solo gate PR su paths; manca evidenza repo se la fase è chiusa o il gate serve ancora |
| `net-de-staging-first-cycle.yml` | NET-DE-AUTO1 staging first evidence cycle | push, pull_request | — | manutenzione | dispatch manuale/push, nessuno schedule |
| `net-eu-engine1-b-acceptance.yml` | NET-EU-ENGINE1.B — Offline discovery acceptance | pull_request | — | da confermare | solo gate PR su paths; manca evidenza repo se la fase è chiusa o il gate serve ancora |
| `net-eu-engine1-c1-acceptance.yml` | NET-EU-ENGINE1.C1 — Private queue database acceptance | pull_request | `docs/net-eu-engine1-c1-private-queue-review.sql` | da confermare | solo gate PR su paths; manca evidenza repo se la fase è chiusa o il gate serve ancora |
| `net-eu-engine1-c1-stage-guard.yml` | NET-EU-ENGINE1.C1 — Operator staging guard acceptance | pull_request | — | manutenzione | gate PR di staging/offline/manutenzione dal nome e trigger PR |
| `net-eu-engine1-c2-acceptance.yml` | NET-EU-ENGINE1.C2 — Routing reservation acceptance | pull_request | `docs/net-eu-engine1-c2-routing-review.sql` | da confermare | solo gate PR su paths; manca evidenza repo se la fase è chiusa o il gate serve ancora |
| `net-eu-engine1-d2a-acceptance.yml` | NET-EU-ENGINE1.D2A — Durable national adapter evidence | pull_request | `docs/net-eu-engine1-d2a-adapter-evidence-review.sql` | da confermare | solo gate PR su paths; manca evidenza repo se la fase è chiusa o il gate serve ancora |
| `net-eu-engine1-d2b-de-acceptance.yml` | NET-EU-ENGINE1.D2B-DE — Atomic native handoff | pull_request | `docs/net-eu-engine1-d2b-de-handoff-review.sql` | da confermare | solo gate PR su paths; manca evidenza repo se la fase è chiusa o il gate serve ancora |
| `net-eu-engine1-d2b-ro-acceptance.yml` | NET-EU-ENGINE1.D2B-RO — Atomic Romanian native handoff | pull_request | `docs/net-eu-engine1-d2b-ro-handoff-review.sql` | da confermare | solo gate PR su paths; manca evidenza repo se la fase è chiusa o il gate serve ancora |
| `net-eu-engine1-e1-acceptance.yml` | NET-EU-ENGINE1.E1 — Shadow capacity planner | pull_request | — | da confermare | solo gate PR su paths; manca evidenza repo se la fase è chiusa o il gate serve ancora |
| `net-eu-engine1-e2-acceptance.yml` | NET-EU-ENGINE1.E2 — Ledger and transactional coordinator | pull_request | `docs/net-eu-engine1-e2-ledger-coordinator-review.sql` | da confermare | solo gate PR su paths; manca evidenza repo se la fase è chiusa o il gate serve ancora |
| `net-eu-engine1-e3-acceptance.yml` | NET-EU-ENGINE1.E3 — Periodic dispatch | pull_request | `docs/net-eu-engine1-e3-periodic-dispatch-review.sql` | da confermare | solo gate PR su paths; manca evidenza repo se la fase è chiusa o il gate serve ancora |
| `net-eu-engine1-f1-acceptance.yml` | NET-EU-ENGINE1.F1 — Owner Control Center | pull_request | `docs/net-eu-engine1-f1-owner-monitor-review.sql` | da confermare | solo gate PR su paths; manca evidenza repo se la fase è chiusa o il gate serve ancora |
| `net-eu-engine1-f2-acceptance.yml` | NET-EU-ENGINE1.F2 — Intelligent Operations | pull_request | `docs/net-eu-engine1-f2-owner-operations-review.sql` | da confermare | solo gate PR su paths; manca evidenza repo se la fase è chiusa o il gate serve ancora |
| `net-eu-engine1-f3-acceptance.yml` | NET-EU-ENGINE1.F3 — Operational Intelligence | pull_request | `docs/net-eu-engine1-f3-owner-intelligence-review.sql` | da confermare | solo gate PR su paths; manca evidenza repo se la fase è chiusa o il gate serve ancora |
| `net-eu-engine1-g1-acceptance.yml` | NET-EU-ENGINE1.G1 — Specialist advisory | pull_request | — | da confermare | solo gate PR su paths; manca evidenza repo se la fase è chiusa o il gate serve ancora |
| `net-eu-engine1-g2-acceptance.yml` | NET-EU-ENGINE1.G2 — Reasoning contract | pull_request | — | da confermare | solo gate PR su paths; manca evidenza repo se la fase è chiusa o il gate serve ancora |
| `net-eu-engine1-g2b-acceptance.yml` | NET-EU-ENGINE1.G2B — AI budget ledger | pull_request | `docs/net-eu-engine1-g2b-ai-budget-review.sql` | da confermare | solo gate PR su paths; manca evidenza repo se la fase è chiusa o il gate serve ancora |
| `net-eu-engine1-g2b2-acceptance.yml` | NET-EU-ENGINE1.G2B2 — Protected one-shot pilot | pull_request | — | da confermare | solo gate PR su paths; manca evidenza repo se la fase è chiusa o il gate serve ancora |
| `net-eu-engine1-integrated-stage.yml` | NET-EU-ENGINE1 — Integrated staging release | pull_request | — | manutenzione | gate PR di staging/offline/manutenzione dal nome e trigger PR |
| `net-eu-tubifici1-canary.yml` | NET-EU-TUBIFICI1.D5.B — Bounded NL/BE/CH identity canary | workflow_dispatch, push | `app.net_eu_tubifici1_reviewer` | manutenzione | dispatch manuale/push, nessuno schedule |
| `net-eu-tubifici1-d3-recovery.yml` | NET-EU-TUBIFICI1.D3 — Bounded first-party identity recovery | workflow_dispatch, push | `app.net_eu_tubifici1_d3_recover` | manutenzione | dispatch manuale/push, nessuno schedule |
| `net-geo4-c1-local-review.yml` | NETWORK-GEO4.C1 - Isolated attempt-budget acceptance | pull_request | — | manutenzione | gate PR di staging/offline/manutenzione dal nome e trigger PR |
| `net-geo4-production-offline.yml` | NETWORK-GEO4.C1 - Production cutover offline acceptance | pull_request | — | manutenzione | gate PR di staging/offline/manutenzione dal nome e trigger PR |
| `net-geo4-staging-maintenance.yml` | NETWORK-GEO4.C1 - Staging maintenance | pull_request | — | manutenzione | gate PR di staging/offline/manutenzione dal nome e trigger PR |
| `net-it-auto2-reviewer.yml` | NET-IT-AUTO2 — Hourly first-party identity review | schedule 17 * * * *, workflow_dispatch, pull_request | `app.net_it_auto2_reviewer`, `scripts.net_it_cloud_recovery` | attiva | schedule nel file workflow |
| `net-it-autofeed-review.yml` | NET-IT-AUTOFEED database review | pull_request | `docs/net-it-autofeed1-atomic-intake-review.sql`, `docs/net-it-lombardia1c-review.sql`, `docs/net-it-lombardia1i-review.sql`, `docs/net-it-lombardia1o-retry-review.sql` | da confermare | solo gate PR su paths; manca evidenza repo se la fase è chiusa o il gate serve ancora |
| `net-it-autofeed5-ops1-adapter.yml` | AUTOFEED5.C3 - Exact OPS1 adapter acceptance | pull_request | — | da confermare | solo gate PR su paths; manca evidenza repo se la fase è chiusa o il gate serve ancora |
| `net-it-autofeed5-phase1.yml` | NET-IT-AUTOFEED5 phase1 acceptance | pull_request | `docs/net-it-autofeed5-phase1-review.sql` | da confermare | solo gate PR su paths; manca evidenza repo se la fase è chiusa o il gate serve ancora |
| `net-it-autofeed5-phase2.yml` | NET-IT-AUTOFEED5 phase2 acceptance | pull_request | `docs/net-it-autofeed5-phase1-review.sql`, `docs/net-it-autofeed5-phase2-review.sql` | da confermare | solo gate PR su paths; manca evidenza repo se la fase è chiusa o il gate serve ancora |
| `net-it-autofeed5-recovery-generate.yml` | AUTOFEED5.C3 - Verify staging-only recovery registration | pull_request | — | manutenzione | gate PR di staging/offline/manutenzione dal nome e trigger PR |
| `net-it-autofeed5-staging-baseline.yml` | AUTOFEED5.C2 - Staging baseline offline acceptance | pull_request | — | manutenzione | gate PR di staging/offline/manutenzione dal nome e trigger PR |
| `net-it-growthb2-regional-source-discovery.yml` | NET-IT-GROWTH.B2 — Two Italian regions daily, CC0 sources | schedule 17 6 * * *, workflow_dispatch, push | `app.net_it_growthb2_regional_discovery` | attiva | schedule nel file workflow |
| `net-it-growthb3-firstparty-referrals.yml` | NET-IT-GROWTH.B3 — First-party industrial referrals | schedule 43 7 * * *, workflow_dispatch, push | `app.net_it_growthb3_firstparty_referrals` | attiva | schedule nel file workflow |
| `net-it-growthb3b-cordis-italian-industrial-sources.yml` | NET-IT-GROWTH.B3.B — CORDIS Italian industrial sources | schedule 13 8 * * *, workflow_dispatch, push | `app.net_it_growthb3b_cordis` | attiva | schedule nel file workflow |
| `net-it-piemonte2-contact-research.yml` | NET-GEO3 — First-party contact locality backfill (Piemonte + Italy) | schedule 07 * * * *,37 * * * *, workflow_dispatch, push | `app.net_geo3b_contact_recovery`, `app.net_it_piemonte2_contact_research` | attiva | schedule nel file workflow |
| `net-it-scale15k-atomic-acceptance.yml` | NET-IT-SCALE15K Atomic Publisher Acceptance | workflow_dispatch, pull_request | — | manutenzione | dispatch manuale/push, nessuno schedule |
| `net-it-seed1-finder.yml` | NET-IT-SEED1 — Hourly site finder and first-party staging | schedule 22 3 * * *,52 * * * *, workflow_dispatch, push | `app.net_it_seed1_pipeline` | attiva | schedule nel file workflow |
| `net-research2a-offline.yml` | NET-RESEARCH2.A - Isolated international acceptance | workflow_dispatch, pull_request | — | manutenzione | dispatch manuale/push, nessuno schedule |
| `net-ro-auto1-cycle-review.yml` | NET-RO-AUTO1 database review | pull_request | `docs/net-ro-auto1-cycle-review.sql` | da confermare | solo gate PR su paths; manca evidenza repo se la fase è chiusa o il gate serve ancora |
| `net-ro-auto1-firstparty-cycle.yml` | NET-RO-AUTO1 Romanian first-party cycle | schedule 7,17,27,37,47,57 * * * *, workflow_dispatch | `app.net_ro_auto1_reviewer` | attiva | schedule nel file workflow |
| `net-ro-overture1-private-discovery.yml` | NET-RO-OVERTURE1 — Romania industrial discovery (private only) | schedule 31 6 * * *,17 */2 * * *, workflow_dispatch, push | `app.net_ro_overture1_feed` | attiva | schedule nel file workflow |
| `net-ux-filters1-responsive.yml` | NET-UX-FILTERS1 Chrome Responsive Acceptance | workflow_dispatch, pull_request | — | manutenzione | dispatch manuale/push, nessuno schedule |

Note sui trigger: i workflow con `pull_request` sono quasi tutti limitati a `paths` specifici (gate di accettazione della singola fase); i workflow schedulati hanno anche `workflow_dispatch` e in alcuni casi `push` su paths. Gli orari cron sono UTC, come da sintassi GitHub Actions.

## Documenti `docs/net-*` (80)

### `net-de-*` (2)

- `docs/net-de-auto1-b-private-intake-review.sql`
- `docs/net-de-auto1-c2-cycle-review.sql`

### `net-eu-*` (18)

- `docs/net-eu-engine1-c1-private-queue-review.sql`
- `docs/net-eu-engine1-c2-routing-review.sql`
- `docs/net-eu-engine1-d-national-adapters.md`
- `docs/net-eu-engine1-d2a-adapter-evidence-review.sql`
- `docs/net-eu-engine1-d2b-de-handoff-review.sql`
- `docs/net-eu-engine1-d2b-ro-handoff-review.sql`
- `docs/net-eu-engine1-e2-ledger-coordinator-review.sql`
- `docs/net-eu-engine1-e3-periodic-dispatch-review.sql`
- `docs/net-eu-engine1-f-control-center.md`
- `docs/net-eu-engine1-f1-owner-monitor-review.sql`
- `docs/net-eu-engine1-f2-owner-operations-review.sql`
- `docs/net-eu-engine1-f3-owner-intelligence-review.sql`
- `docs/net-eu-engine1-g-specialists.md`
- `docs/net-eu-engine1-g2-reasoning.md`
- `docs/net-eu-engine1-g2b-ai-budget-review.sql`
- `docs/net-eu-engine1-g2b-budget.md`
- `docs/net-eu-engine1-g2b2-pilot.md`
- `docs/net-eu-engine1.md`

### `net-it-*` (7)

- `docs/net-it-autofeed1-atomic-intake-review.sql`
- `docs/net-it-autofeed1.md`
- `docs/net-it-autofeed5-phase1-review.sql`
- `docs/net-it-autofeed5-phase2-review.sql`
- `docs/net-it-lombardia1c-review.sql`
- `docs/net-it-lombardia1i-review.sql`
- `docs/net-it-lombardia1o-retry-review.sql`

### `net-launch5-*` (1)

- `docs/net-launch5-production-acceptance.md`

### `net-launch5c-*` (1)

- `docs/net-launch5c-connection-acceptance.md`

### `net-pro-*` (1)

- `docs/net-pro-producers1-auto1a4-release.md`

### `net-producers-*` (16)

- `docs/net-producers-auto1-a5-2-audit.md`
- `docs/net-producers-auto1-a53-structural-fingerprint.md`
- `docs/net-producers-auto1-a54-technical-sheet-discovery.md`
- `docs/net-producers-auto1-a55-readonly-product-audit.md`
- `docs/net-producers-auto1-a551-sample-priority.md`
- `docs/net-producers-b1-licensed-catalogue-a56-diagnostics.md`
- `docs/net-producers-b2-licensed-catalogue-ledger.md`
- `docs/net-producers-b3a-source-verification.md`
- `docs/net-producers-b3b-pdf-intake.md`
- `docs/net-producers-b3c1-intake-queue.md`
- `docs/net-producers-b3c2-corporate-catalogue-intake.md`
- `docs/net-producers-b3c2b-verified-firstparty-issuer.md`
- `docs/net-producers-c3data1-structured-live-publishing.md`
- `docs/net-producers-c3data2-real-pdf-size-rows.md`
- `docs/net-producers-catalogs-all-producers-coverage.md`
- `docs/net-producers-public-catalogue-preview.md`

### `net-profile-*` (6)

- `docs/net-profile-prod1-firstparty-product-pages.md`
- `docs/net-profile-prod1b-verified-activity.md`
- `docs/net-profile-prod1c-deep-official-sections.md`
- `docs/net-profile-prod1d-semantic-html-evidence.md`
- `docs/net-profile-prod1e-modern-editorial-blocks.md`
- `docs/net-profile-prod1f-evidence-funnel-acronyms.md`

### `net-profile1c3-*` (1)

- `docs/net-profile1c3-persistence.md`

### `net-profile1c4-*` (1)

- `docs/net-profile1c4-first-evidence-pilot.md`

### `net-profile1e-*` (1)

- `docs/net-profile1e-batch-acceptance.md`

### `net-ro-*` (2)

- `docs/net-ro-auto1-cycle-review.sql`
- `docs/net-ro-autofeed1.md`

### `net-ro1-*` (8)

- `docs/net-ro1-growth7-bulk40.md`
- `docs/net-ro1-growth8-reconciliation-and-end-user-intake.md`
- `docs/net-ro1-growth8b-protected-end-user-launch.md`
- `docs/net-ro1-growth9-fabricators-and-company-contacts.md`
- `docs/net-ro1-growth9c-72-fabricators-reconciliation-release.md`
- `docs/net-ro1-growth9d-reconcile57-fabricators.md`
- `docs/net-ro1-growth9e-fabricators14-source-publisher.md`
- `docs/net-ro1-romania-industrial-expansion.md`

### `net-ro1.3-*` (1)

- `docs/net-ro1.3-legal-identity-source-rights-import-readiness.md`

### `net-ro1.3b-*` (1)

- `docs/net-ro1.3b-onrc-snapshot-reconciliation-runbook.md`

### `net-ro1.4-*` (1)

- `docs/net-ro1.4-web-growth-claimable-network.md`

### `net-ro1.4c-*` (1)

- `docs/net-ro1.4c-claimable-profiles-release.md`

### `net-ro14c1-*` (1)

- `docs/net-ro14c1-live-acceptance-and-ro14d-web20.md`

### `net-ro14e-*` (1)

- `docs/net-ro14e-romanian-bulk-release.md`

### `net-ux-*` (9)

- `docs/net-ux-compact4-geo-completeness.md`
- `docs/net-ux-compact4b-25-geo-sprint.md`
- `docs/net-ux-compact4c-geographic-batch-acceptance.md`
- `docs/net-ux-compact4d-source-confidence-scaling.md`
- `docs/net-ux-europe1a-eu-country-foundation.md`
- `docs/net-ux-europe1b-interactive-european-map.md`
- `docs/net-ux-europe1c-regional-intelligence.md`
- `docs/net-ux-europe1d-one-screen-ux.md`
- `docs/net-ux-europe1e-conversational-geography.md`

Fuori prefisso ma pertinenti: `docs/network-geo4-c1-production-cutover.md`, `docs/network-geo4-c1-staging-reconciliation.md`, `docs/network-pro-f1-f2-stripe-rollout.md`, `docs/network/net-pipeline1b2-eligibility-audit.sql`, `docs/network/net-pipeline1b2j-bulk-434-preflight.sql`.

## Moduli worker (`services/worker/app/`)

### `net_*.py` (57)

- `net_contact2_*` (1): `net_contact2_collector.py`
- `net_de_*` (3): `net_de_auto1_cycle.py`, `net_de_auto1_discovery.py`, `net_de_auto1_reviewer.py`
- `net_eu_*` (7): `net_eu_engine1_dispatch_ledger.py`, `net_eu_engine1_dispatch_plan.py`, `net_eu_engine1_national_adapters.py`, `net_eu_engine1_overture.py`, `net_eu_engine1_plan.py`, `net_eu_tubifici1_d3_recover.py`, `net_eu_tubifici1_reviewer.py`
- `net_geo3b_*` (1): `net_geo3b_contact_recovery.py`
- `net_intel1_*` (4): `net_intel1_canary.py`, `net_intel1_fields.py`, `net_intel1_ingest.py`, `net_intel1_progressive.py`
- `net_it_*` (11): `net_it_auto2_reviewer.py`, `net_it_autofeed.py`, `net_it_autofeed_worker.py`, `net_it_growthb2_regional_discovery.py`, `net_it_growthb3_firstparty_referrals.py`, `net_it_growthb3b_cordis.py`, `net_it_identity_extract.py`, `net_it_operator_evidence.py`, `net_it_piemonte2_contact_research.py`, `net_it_seed1_pipeline.py`, `net_it_vies1_unblock.py`
- `net_pro_*` (22): `net_pro_producers_a56_change.py`, `net_pro_producers_auto1.py`, `net_pro_producers_auto1a4.py`, `net_pro_producers_auto1a5.py`, `net_pro_producers_auto1a53.py`, `net_pro_producers_auto1a54.py`, `net_pro_producers_auto1a55_audit.py`, `net_pro_producers_auto1a5_audit.py`, `net_pro_producers_catalog_b1.py`, `net_pro_producers_catalog_b2.py`, `net_pro_producers_catalog_b3.py`, `net_pro_producers_catalog_b3b_pdf.py`, `net_pro_producers_catalog_b3c2b_issuer.py`, `net_pro_producers_catalog_b3c_queue.py`, `net_pro_producers_catalog_discovery.py`, `net_pro_producers_pdf_claims_f2.py`, `net_pro_producers_pdf_positions_c3.py`, `net_pro_producers_pdf_public_facts_b3e.py`, `net_pro_producers_pdf_table_geometry_c3.py`, `net_pro_producers_pdf_table_sizes_c3.py`, `net_pro_producers_pdf_thickness_geometry.py`, `net_pro_producers_pdf_windows_b3e.py`
- `net_profile_*` (1): `net_profile_prod1b.py`
- `net_research1_*` (2): `net_research1_extract.py`, `net_research1_pipeline.py`
- `net_ro_*` (2): `net_ro_auto1_reviewer.py`, `net_ro_overture1_feed.py`
- `net_vat1_*` (3): `net_vat1_collector.py`, `net_vat1_extract.py`, `net_vat1_vies.py`

### Correlati crawl/geo (9)

- `crawl_it610b4_acceptance.py`
- `crawl_it610b7b_pilot.py`
- `crawl_it610b_evidence.py`
- `crawl_it68_preflight.py`
- `crawl_it68b_source_audit.py`
- `crawl_it69_domain_preview.py`
- `geo_enrichment.py`
- `netcompact4b_geo_batch.py`
- `netcompact4d_geo_scale.py`

I moduli senza workflow `net-*` che li invochi direttamente (per esempio le famiglie `net_pro_producers_*`, `net_profile_*`, `net_intel1_*`, `net_vat1_*`, `net_contact2_*`) non sono classificati qui: possono essere invocati dal worker Railway, da altri workflow non `net-*` o da script; stabilirlo richiede una ricerca sui riferimenti, prevista come passo successivo, non un'assunzione.

## Da confermare — domande per Hank

I 26 gate PR di accettazione/review elencati come "da confermare" nella tabella: per ciascuno, la fase è conclusa (gate candidato a chiusura in un passo successivo, con PR separata) o il gate deve restare a protezione delle modifiche future?
- `net-de-auto1-b-review.yml` — NET-DE-AUTO1.B database acceptance
- `net-de-auto1-c-review.yml` — NET-DE-AUTO1.C first-party verifier acceptance
- `net-de-auto1-c2-canary.yml` — NET-DE-AUTO1.C2 bounded real first-party canary
- `net-de-auto1-c2-review.yml` — NET-DE-AUTO1.C2 cycle acceptance
- `net-de-quality-audit.yml` — NET-DE-AUTO1 quality diagnostic audit
- `net-eu-engine1-b-acceptance.yml` — NET-EU-ENGINE1.B — Offline discovery acceptance
- `net-eu-engine1-c1-acceptance.yml` — NET-EU-ENGINE1.C1 — Private queue database acceptance
- `net-eu-engine1-c2-acceptance.yml` — NET-EU-ENGINE1.C2 — Routing reservation acceptance
- `net-eu-engine1-d2a-acceptance.yml` — NET-EU-ENGINE1.D2A — Durable national adapter evidence
- `net-eu-engine1-d2b-de-acceptance.yml` — NET-EU-ENGINE1.D2B-DE — Atomic native handoff
- `net-eu-engine1-d2b-ro-acceptance.yml` — NET-EU-ENGINE1.D2B-RO — Atomic Romanian native handoff
- `net-eu-engine1-e1-acceptance.yml` — NET-EU-ENGINE1.E1 — Shadow capacity planner
- `net-eu-engine1-e2-acceptance.yml` — NET-EU-ENGINE1.E2 — Ledger and transactional coordinator
- `net-eu-engine1-e3-acceptance.yml` — NET-EU-ENGINE1.E3 — Periodic dispatch
- `net-eu-engine1-f1-acceptance.yml` — NET-EU-ENGINE1.F1 — Owner Control Center
- `net-eu-engine1-f2-acceptance.yml` — NET-EU-ENGINE1.F2 — Intelligent Operations
- `net-eu-engine1-f3-acceptance.yml` — NET-EU-ENGINE1.F3 — Operational Intelligence
- `net-eu-engine1-g1-acceptance.yml` — NET-EU-ENGINE1.G1 — Specialist advisory
- `net-eu-engine1-g2-acceptance.yml` — NET-EU-ENGINE1.G2 — Reasoning contract
- `net-eu-engine1-g2b-acceptance.yml` — NET-EU-ENGINE1.G2B — AI budget ledger
- `net-eu-engine1-g2b2-acceptance.yml` — NET-EU-ENGINE1.G2B2 — Protected one-shot pilot
- `net-it-autofeed-review.yml` — NET-IT-AUTOFEED database review
- `net-it-autofeed5-ops1-adapter.yml` — AUTOFEED5.C3 - Exact OPS1 adapter acceptance
- `net-it-autofeed5-phase1.yml` — NET-IT-AUTOFEED5 phase1 acceptance
- `net-it-autofeed5-phase2.yml` — NET-IT-AUTOFEED5 phase2 acceptance
- `net-ro-auto1-cycle-review.yml` — NET-RO-AUTO1 database review

Altre domande aperte:

1. Le 8 pipeline schedulate sono tutte volute allo stato attuale, incluse le due orarie NET-GEO3 (`net-it-piemonte2-contact-research.yml`, cron `07 * * * *` e `37 * * * *`) e NET-RO-AUTO1 ogni 10 minuti (`7,17,27,37,47,57 * * * *`)? Con la quota Actions di dicembre esaurita, ogni run fino al reset del 2027-01-01 può essere addebitata.
2. Il cutover GEO4.C1 in produzione descritto in `docs/network-geo4-c1-production-cutover.md` è stato eseguito dall'operatore autorizzato, o è ancora in attesa? Da questo dipende se i 3 workflow `net-geo4-*` restano manutenzione o diventano candidati a chiusura.
3. I moduli worker senza workflow `net-*` diretto sono invocati dal worker Railway (fermo dal 2026-12-23 per il pagamento non riuscito) o sono residui di fasi concluse?
4. Esiste un elenco autorevole fuori repo (per esempio Notion, citato in `docs/net-eu-engine1.md`) con cui riconciliare questo indice prima di dichiarare chiusa qualsiasi pipeline?

## Limiti di questo inventario

- Sola lettura repo: niente storico run, log, costi reali, configurazione Supabase (RLS effettiva, cron, segreti) o dati di produzione verificati.
- La classificazione usa solo trigger e documenti citati: "attiva" significa schedulata, non "verde"; "da confermare" non significa inutile.
- Nessuna pipeline è stata disattivata, cancellata o modificata per produrre questo indice.
