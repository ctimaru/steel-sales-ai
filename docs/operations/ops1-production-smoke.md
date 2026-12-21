# OPS1 — collaudo browser autenticato (produzione)

Script riusabile dopo **APPLY** verificato su batch commerciali OPS1. Scrive **una sola nota interna e una sola controproposta interna** (`comm_cycle2d_log` / `negotiation_note` e `negotiation_counter`) sulla stessa RFQ sintetica dedicata. Verifica entrambe, ricarica una volta la pagina e controlla che entrambe persistano senza duplicati. Nessuna email, nessun contatto esterno.

## Script

`apps/web/tests/ops1-production-commercial-smoke.mjs` (Node 22, Playwright Chrome come negli altri smoke di produzione).

## Variabili obbligatorie

| Variabile | Descrizione |
|-----------|-------------|
| `OPS1_SMOKE_CONFIRM` | Deve essere esattamente `I_APPROVE_OPS1_SYNTHETIC_NOTE_AND_COUNTER` |
| `OPS1_SMOKE_EMAIL` | Utente commerciale **write** dedicato (prefisso sintetico `ops1-`, `comm-cycle2d-` o tag `rqg32`) |
| `OPS1_SMOKE_PASSWORD` | Password dell'account |
| `OPS1_SMOKE_RFQ_PATH` | `/commercial/rfqs/<uuid>` della RFQ sintetica dedicata nella stessa organizzazione; mai una richiesta cliente reale |

## Variabili opzionali

| Variabile | Default |
|-----------|---------|
| `OPS1_SMOKE_BASE_URL` | `https://www.smartsteelsales.com` |
| `OPS1_SMOKE_SUPABASE_URL` | URL progetto Supabase produzione (solo POST login) |
| `OPS1_SMOKE_VERCEL_BYPASS` | Header bypass protezione Vercel, se attiva |

## Esecuzione locale (dopo APPLY)

```bash
cd apps/web
export OPS1_SMOKE_CONFIRM=I_APPROVE_OPS1_SYNTHETIC_NOTE_AND_COUNTER
export OPS1_SMOKE_EMAIL='ops1-commercial@…'
export OPS1_SMOKE_PASSWORD='…'
export OPS1_SMOKE_RFQ_PATH='/commercial/rfqs/<uuid>'
node tests/ops1-production-commercial-smoke.mjs
```

## COMM-CYCLE2.D

Stesso script; impostare `OPS1_SMOKE_RFQ_PATH` sulla richiesta usata per il collaudo post–`comm-cycle2d-production-1855`. Dettaglio batch in [comm-cycle2d-production.md](./comm-cycle2d-production.md).

Il nuovo valore di conferma autorizza esplicitamente le due scritture sulla sola RFQ sintetica; il precedente valore non è valido. Se una scrittura ha esito incerto, non rilanciare automaticamente lo smoke: verificare prima la cronologia della RFQ. Il risultato PASS richiede due POST, entrambe le voci con marcatori distinti e readback dopo un reload.
