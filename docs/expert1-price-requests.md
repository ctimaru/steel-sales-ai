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

- Compratore: `/rfq-hub/price-requests` e `/rfq-hub/price-requests/new`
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

1. Review PR e CI.
2. Piano OPS1 / apply protetto, mai da questa attività.
3. Dopo apply il modulo resta spento finché il titolare non lo attiva.
4. Rollback: disattivare il flag; non cancellare le tabelle in emergenza.

## Fuori perimetro

Listini pubblici, benchmark interaziendali, training sui dati, prezzi automatici, email reali, invio RFQ.
