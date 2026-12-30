# Distinta + prezzo — primo pilota pagante

Configurazione concreta del pilota GPT esistente. Autorizzazione del fondatore ricevuta il **30 dicembre 2026** (chat Cursor: prima chiamata). **La prima inferenza non è stata eseguita:** manca la catena OPS1 su staging.

Autorizzazione interpretata: una chiamata sintetica su staging/preview, tetto 5 USD, nessuna produzione, nessun merge su `main`, nessun riuso delle chiavi Niki.

## Cosa è già nel codice (verificato a livello di sorgente)

| Controllo | Valore nel codice |
|-----------|-------------------|
| Gateway | Vercel AI Gateway `https://ai-gateway.vercel.sh/v1/chat/completions` |
| Modello (implementazione preesistente, non scelta definitiva) | `openai/gpt-5.4-mini` |
| Token ingresso / uscita | 8.000 / 768 (`PLANNER_LIMITS` in `apps/web/lib/super-ai1-controlled-gateway.ts`) |
| Riserva per tentativo | 25.000 microUSD = **0,025 USD** |
| Ammissioni giornaliere globali | massimo **5** (`sss_super_ai1_pilot.reserve`) |
| Tetto mensile pilota | **5 USD** (`+25000>5000000` microUSD) |
| Attore | una coppia `organizationId:userId` esatta (`SUPER_AI1_GENERATIVE_ACTOR`) |
| Pacchetto | digest sintetico esatto (`SUPER_AI1_GENERATIVE_SYNTHETIC_PACKET_SHA256`) |
| Credenziale | `SUPER_AI1_GENERATIVE_GATEWAY_KEY` dedicata; vietato riuso chiavi Niki e ripiego automatico |
| Ambiente | `SUPER_AI1_GENERATIVE_PILOT=1` e `VERCEL_ENV` **non** production; URL staging `lwrrrphakpbjhbzljqhn` |
| Coda | una richiesta irrisolta alla volta; riconciliazione prima di un nuovo tentativo |
| Stati costo | prenotato (`reservedMicrousd`) ≠ stimato ≠ riconciliato (`actual_microusd`) |

Il pilota espone strumenti di **calcolo e ricerca evidenze**, non l’intera automazione commerciale. La chat Distinta/prezzo di questa PR è collaudabile con trasporto simulato, senza inferenza.

## Stato verificato il 30 dicembre 2026

| Voce | Esito |
|------|--------|
| Staging `lwrrrphakpbjhbzljqhn` | attivo; schema `sss_super_ai1_pilot` presente |
| Policy pilota | `enabled=false`, nessun trial, 0 tentativi |
| Ruolo `sss_super_ai1_runtime` | esiste, **NOLOGIN** (il driver hosted richiede LOGIN + password dedicata) |
| `SUPER_AI1_GENERATIVE_GATEWAY_KEY` | assente da Vercel (preview e production) |
| `SUPER_AI1_GENERATIVE_ACTOR` | assente da Vercel |
| `SUPER_AI1_GENERATIVE_DB_*` | assenti da Vercel |
| Preview di `feat/distinta-gpt-local-preview` | nessun deployment |
| Flag su questo branch | `SUPER_AI1_GENERATIVE_PILOT=0` (preview only) |
| Pacchetto sintetico su questo branch | `1e29fe9fb838fdb060d9bb0cc7b3d3edd92a93b4259103c0e88bb7a01a2f77c5` |
| Inferenza Distinta di questa PR | **non eseguita** |

Gateway team (ultimi 30 giorni, aggregato, non Distinta): `openai/gpt-5.4-mini` 1 richiesta a costo 0. Non è il ledger di questo pilota.

## Cosa serve per la prima chiamata (OPS1, solo preview/staging)

1. Coppia lecita `organizationId:userId` su staging (membro purchasing, non un UUID inventato).
2. OPS1: LOGIN e password dedicata per `sss_super_ai1_runtime`; `SUPER_AI1_GENERATIVE_DB_HOST` / `_PASSWORD` / `_CA_PEM` solo preview di questo branch.
3. Chiave Gateway dedicata, scadenza 30 giorni, tetto **5 USD**/mese, salvata in `SUPER_AI1_GENERATIVE_GATEWAY_KEY` (sensitive, solo questo branch). Non riusare chiavi Niki.
4. `authorize_trial` su staging, cap 5 USD, binding = SHA della chiave, packet = digest sopra.
5. Accendere `SUPER_AI1_GENERATIVE_PILOT=1` solo su preview di questo branch, una chiamata sul caso sintetico, no retry, no production.
6. Verificare ledger: admission, token, `actual_microusd`, stop se overrun.

Rollback: lasciare `SUPER_AI1_GENERATIVE_PILOT=0`; revocare la chiave; `pause_trial()` se il trial è attivo.

## Estensione futura (da verificare col modello reale)

- Interpretazione di richieste composte Distinta/prezzo/RFQ oltre il parser deterministico.
- Conferma che il modello proponga solo tool tipizzati e non calcoli prezzi da sé.
- Binding Auth/tenant sul percorso autenticato A4.5 (workflow `super-ai1-e1b2-a45-application.yml`).
- Nessun invio RFQ, nessuna quotazione di mercato inventata, nessuna attivazione PDF privato senza flag e token.
