# OPS1 — collaudo browser autenticato (produzione)

Script riusabile dopo **APPLY** verificato su batch commerciali OPS1. Scrive **una sola nota interna** (`comm_cycle2d_log` / `negotiation_note`); nessuna email, nessun contatto esterno.

## Script

`apps/web/tests/ops1-production-commercial-smoke.mjs` (Node 22, Playwright Chrome come negli altri smoke di produzione).

## Variabili obbligatorie

| Variabile | Descrizione |
|-----------|-------------|
| `OPS1_SMOKE_CONFIRM` | Deve essere esattamente `I_APPROVE_OPS1_PRODUCTION_SMOKE` |
| `OPS1_SMOKE_EMAIL` | Utente commerciale **write** dedicato (prefisso sintetico `ops1-`, `comm-cycle2d-` o tag `rqg32`) |
| `OPS1_SMOKE_PASSWORD` | Password dell'account |
| `OPS1_SMOKE_RFQ_PATH` | `/commercial/rfqs/<uuid>` nella stessa organizzazione |

## Variabili opzionali

| Variabile | Default |
|-----------|---------|
| `OPS1_SMOKE_BASE_URL` | `https://www.smartsteelsales.com` |
| `OPS1_SMOKE_SUPABASE_URL` | URL progetto Supabase produzione (solo POST login) |
| `OPS1_SMOKE_VERCEL_BYPASS` | Header bypass protezione Vercel, se attiva |

## Esecuzione locale (dopo APPLY)

```bash
cd apps/web
export OPS1_SMOKE_CONFIRM=I_APPROVE_OPS1_PRODUCTION_SMOKE
export OPS1_SMOKE_EMAIL='ops1-commercial@…'
export OPS1_SMOKE_PASSWORD='…'
export OPS1_SMOKE_RFQ_PATH='/commercial/rfqs/<uuid>'
node tests/ops1-production-commercial-smoke.mjs
```

## COMM-CYCLE2.D

Stesso script; impostare `OPS1_SMOKE_RFQ_PATH` sulla richiesta usata per il collaudo post–`comm-cycle2d-production-1855`. Dettaglio batch in [comm-cycle2d-production.md](./comm-cycle2d-production.md).