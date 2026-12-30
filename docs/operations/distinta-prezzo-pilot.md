# Distinta + prezzo — primo pilota pagante (da autorizzare)

Configurazione concreta del pilota GPT esistente. **Nessuna chiamata a pagamento è autorizzata da questo documento.** Attendere decisione esplicita del fondatore.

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

## Prima chiamata (solo dopo autorizzazione)

1. Staging Supabase `lwrrrphakpbjhbzljqhn`, trial `authorize_trial` con cap ≤ 5 USD.
2. Variabili server-only elencate sopra, attore allowlist di una coppia reale e lecita.
3. Pacchetto sintetico invariato; niente testo cliente nel primo tentativo.
4. Una chiamata, no retry automatico, no produzione.
5. Verificare ledger: admission, usage token, `actual_microusd` dopo reconcile, stop se overrun.

## Estensione futura (da verificare col modello reale)

- Interpretazione di richieste composte Distinta/prezzo/RFQ oltre il parser deterministico.
- Conferma che il modello proponga solo tool tipizzati e non calcoli prezzi da sé.
- Binding Auth/tenant sul percorso autenticato A4.5 (workflow `super-ai1-e1b2-a45-application.yml`).
- Nessun invio RFQ, nessuna quotazione di mercato inventata, nessuna attivazione PDF privato senza flag e token.

Rollback: togliere `SUPER_AI1_GENERATIVE_PILOT` / attore / chiave. Il modulo Distinta resta usabile in locale con «Simula GPT» e i turni prezzo deterministici.
