# Distinta + prezzo — primo pilota pagante

Configurazione concreta del pilota GPT esistente. Autorizzazione del fondatore ricevuta il **30 dicembre 2026** (chat Cursor: prima chiamata). **OPS1 è stato eseguito lo stesso giorno:** LOGIN runtime, trial, ledger e una `preview()` sul pacchetto sintetico. **L’inferenza modello è stata rifiutata da Gateway con HTTP 403 (free tier, 0 USD).** Non è un merge su `main` e non è produzione.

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

## Stato verificato il 30 dicembre 2026 (dopo oneshot OPS1)

| Voce | Esito |
|------|--------|
| Staging `lwrrrphakpbjhbzljqhn` | attivo; schema `sss_super_ai1_pilot` presente |
| Policy pilota | `enabled=false` (`pause_trial` dopo oneshot), `overrun=false`, trial `7c0e1a12-9b44-4f6a-8d3e-2a5c91f0b8d4` |
| Ruolo `sss_super_ai1_runtime` | **LOGIN** su staging (password + CA solo preview di questo branch); `NOINHERIT`, non superuser |
| Host DB preview | `aws-1-eu-west-3.pooler.supabase.com` (session 5432). `db.*.supabase.co` è solo IPv6 |
| `runtime_context().safe` | `true` via pooler aws-1 |
| Attore | admin purchasing `e069a80a-…:35d3fba9-…` |
| Chiave Gateway | dedicata, 30g, tetto 5 USD/mese, **non Niki**; presente solo preview di questo branch |
| Pacchetto sintetico | `1e29fe9fb838fdb060d9bb0cc7b3d3edd92a93b4259103c0e88bb7a01a2f77c5` |
| Tentativo ledger | `fc285505-e86f-4b73-ac39-cf59de731573`: reserve → claim → `uncertain` (HTTP 403) → **reconciled `actual_microusd=0`** |
| Flag | `SUPER_AI1_GENERATIVE_PILOT=0` (riacceso solo dopo crediti Gateway acquistati e nuova attestazione 24h) |
| Inferenza modello | **non completata**: Gateway 403 *Free tier users do not have access to this model* (`openai/gpt-5.4-mini`). Il tetto 5 USD sulla chiave **non** equivale a crediti AI Gateway acquistati |

Stesso pacchetto + stesso attore: una sola ammissione al giorno. Un retry dello stesso digest non è possibile fino al cambio di `admission_day` (UTC). L’attestazione 24h del trial corrente scade il **31 dicembre 2026 10:21 UTC**.

## Cosa serve per la prima inferenza riuscita

1. Acquisto **crediti AI Gateway** (o piano Pro a pagamento) sul team Vercel. Senza questo, `gpt-5.4-mini` resta 403 anche con chiave dedicata e ZDR.
2. Nuova `authorize_trial` (attestazione ≤24h) dopo `pause_trial`; binding e packet invariati.
3. `SUPER_AI1_GENERATIVE_PILOT=1` solo preview di questo branch, una `preview()` sul caso sintetico, poi `PILOT=0`.
4. Verificare ledger: `response_received` / `reconciled` con `actual_microusd` dal provider, non dai token.

Rollback già applicato dopo l’oneshot: `SUPER_AI1_GENERATIVE_PILOT=0`; `pause_trial()`. La chiave dedicata e LOGIN restano per il retry dopo i crediti. Non revocare finché il fondatore non lo chiede.

## Estensione futura (da verificare col modello reale)

- Interpretazione di richieste composte Distinta/prezzo/RFQ oltre il parser deterministico.
- Conferma che il modello proponga solo tool tipizzati e non calcoli prezzi da sé.
- Binding Auth/tenant sul percorso autenticato A4.5 (workflow `super-ai1-e1b2-a45-application.yml`).
- Nessun invio RFQ, nessuna quotazione di mercato inventata, nessuna attivazione PDF privato senza flag e token.
