# EXPERT1 — Richieste di prezzo a un esperto

Modulo privato: la carpenteria chiede un'indicazione, la console Smart Steel Sales risponde. Nessuna RFQ automatica, nessun listino pubblico.

## Attivazione locale

Il flag `public.expert1_module_settings.enabled` è `false` di default. La lettura pubblica del flag passa da `expert1_module_status()` in SECURITY INVOKER; le RPC operative restano SECURITY DEFINER e solo per utenti autenticati.

1. Applica le migrazioni sul database locale isolato (`supabase db reset --local` oppure migrate locale).
2. Accedi come titolare Platform.
3. Apri `/platform/price-requests` e usa **Attiva in locale**, oppure:
   `select public.expert1_set_module_enabled(true, 'prova locale');`
4. In alternativa non produttiva: `EXPERT1_PRICE_REQUESTS_ENABLED=1`.
5. Per spegnere: **Disattiva modulo**. Accessi nascosti, azioni dirette bloccate, dati conservati.

## Ruoli di prova

- Compratore: Distinta `/rfq-hub/distinta` e Distinta salvata `/rfq-hub/distinte/[id]#valutazione`. Route compatibili: `/rfq-hub/price-requests` (storico) e `/rfq-hub/price-requests/new`
- Titolare: `/platform/price-requests` — coda completa, presa in carico, assegnazione
- Esperto: assegna il ruolo `price_expert` da `/platform/people`, poi apre solo le pratiche assegnate

Fixture locale ripetibile (solo database isolato):

1. Crea gli utenti Auth locali `expert1-buyer@example.test`, `expert1-owner@example.test`, `expert1-expert@example.test`, `expert1-expert2@example.test`, `expert1-staff@example.test`, `expert1-colleague@example.test`, `expert1-other@example.test` con password locale `Expert1Local!2026`.
2. Esegui `psql ... -f supabase/tests/expert1_local_browser_fixture.sql`.
3. Il titolare assegna l'esperto dalla pratica; l'esperto non vede le pratiche non assegnate.

## Prova SQL

```
psql -h 127.0.0.1 -p 54322 -U postgres -d postgres -v ON_ERROR_STOP=1 -f supabase/tests/expert1_price_requests.sql
```

## Migrazioni in una release autorizzata

Migrazione canonica: `supabase/migrations/20261229160000_expert1_price_requests.sql` (SHA blob atteso in FLOW1: `97ea730e8bd38a456926464ea9a1779dd3ff5f87`). Integrata su `main` con la PR #1879; **nessun APPLY automatico** su push o merge.

### Prerequisiti (founder / OPS1)

1. Registrare un batch OPS1 dedicato (o estendere un batch maintenance già qualificato) con il blob esatto della migrazione, gate CI richiesti e adapter protetto — stesso modello di [sss-ops1-maintenance-release.md](./operations/sss-ops1-maintenance-release.md).
2. Non usare `supabase db push` o apply manuale su produzione fuori dal runner OPS1 autorizzato.
3. Dopo ogni APPLY il modulo resta **spento** (`expert1_module_settings.enabled = false`) finché il titolare non lo attiva esplicitamente.

### Sequenza consigliata: staging → smoke → produzione → attivazione

| Fase | Azione | Verifica minima |
|------|--------|-----------------|
| **A. Staging APPLY** | `SSS_OPS1_PLAN` / `SSS_OPS1_APPLY` su **staging** con head `main` che include la migrazione | Versione `20261229160000` presente nel ledger; `supabase db lint` / advisor senza nuovi errori EXPERT1 |
| **B. Accettazione SQL** | Connessione **sola lettura** o sessione transazionale su staging: `psql … -f supabase/tests/expert1_price_requests.sql` (rollback in test) oppure controlli equivalenti su RPC/RLS | Modulo default off; anon senza SECURITY DEFINER EXPERT1; tabelle pratica non leggibili direttamente da `authenticated` |
| **C. Smoke browser (staging)** | Deploy preview/staging dell’app su `main`; **non** attivare ancora in produzione | Vedi checklist sotto; solo identità **sintetiche** o account di collaudo dedicati |
| **D. Attivazione staging** | Titolare platform: `/platform/price-requests` → **Attiva in locale** (o equivalente staging) oppure `expert1_set_module_enabled(true, 'collaudo staging autorizzato')` | CTA visibili; invio pratica di prova; esperto assegnato risponde; cliente legge dopo refresh; modulo spento = 404/azioni bloccate |
| **E. Produzione APPLY** | Solo dopo staging verificato: `SSS_OPS1_PLAN production` con ricevuta staging, poi `SSS_OPS1_APPLY production` | Stessi controlli ledger/catalogo del batch registrato |
| **F. Produzione — flag ancora OFF** | Deploy app (se non già allineata a `main`); **non** chiamare `expert1_set_module_enabled(true)` finché il titolare non decide il go-live | `select enabled from public.expert1_module_settings` → `false`; home/calcolatore senza CTA EXPERT1 |
| **G. Go-live modulo** | Titolare: attivazione da console con motivazione registrata; assegnare ruolo `price_expert` al personale autorizzato da `/platform/people` | Percorso acquisto → coda → risposta; nessuna RFQ automatica |

### Checklist smoke manuale (tre ruoli, staging o prod dopo APPLY)

Usare dati **fittizi** (es. Verona, rettangolare S355, importi di prova). Non inoltrare RFQ ai fornitori.

1. **Compratore** (org di collaudo): Distinta salvata → **Chiedi una valutazione** (o route compatibile `/rfq-hub/price-requests/new?distintaId=…`) → conferma esplicita → la risposta compare sulla Distinta originale.
2. **Titolare**: `/platform/price-requests` → presa in carico o assegnazione a esperto delegato.
3. **Esperto** (`price_expert`, solo pratiche assegnate): bozza → anteprima → invio risposta con intervallo €/t e al massimo tre aziende Network **pubblicate**.
4. **Compratore**: refresh dettaglio → importi aggregati e disclaimer orientativo; opzionale “Prepara richiesta d’offerta” **senza invio**.
5. **Negativo**: collega stessa org non vede pratica altrui; seconda org e anonimo negati; staff senza permesso senza coda.

### Rollback operativo (senza DROP)

1. `expert1_set_module_enabled(false, 'rollback operativo')` — nasconde accessi, blocca RPC operative, **conserva** dati.
2. Ripristino schema solo tramite piano OPS1 approvato; in emergenza non cancellare le tabelle EXPERT1 a mano.

Riferimenti OPS1: batch registrato in [expert1-protected-release.md](./operations/expert1-protected-release.md); generici [sss-ops1-maintenance-release.md](./operations/sss-ops1-maintenance-release.md), [sss-ops1-production-readiness.md](./operations/sss-ops1-production-readiness.md).

## Fuori perimetro

Listini pubblici, benchmark interaziendali, training sui dati, prezzi automatici, email reali, invio RFQ.
