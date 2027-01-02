# Incarico per Grok Build in Cursor

Completa Smart Steel Sales trasformando Distinta e prezzo in un’unica chat operativa. Lavora nel repository esistente https://github.com/ctimaru/steel-sales-ai. Procedi con implementazione, correzioni e verifiche in autonomia. Avvisa il fondatore e attendi la sua autorizzazione prima di attivare API a pagamento, acquistare crediti o aumentare costi di infrastruttura. L’uso di Grok come assistente di sviluppo non cambia automaticamente il fornitore AI della piattaforma. La richiesta attuale prevede GPT tramite il collegamento esistente.

## Obiettivo di prodotto

Una sola conversazione accompagna l’utente da una richiesta o un documento fino a Distinta, peso, prezzo, ricerca fornitori, bozza RFQ, offerte e confronto. La chat deve condividere lo stesso stato con i componenti esistenti. Distinta e prezzi devono restare visibili e modificabili attraverso schede o pannelli contestuali nella stessa esperienza. L’utente deve poter parlare normalmente, senza comandi obbligatori come “Pianifica” o “Simula GPT”. Questi comandi possono restare strumenti di collaudo.

Esempio del percorso desiderato

1. “Mi servono 40 barre 200×100×6 S355J2H EN 10219 da 12 metri.”
2. La chat prepara le righe, chiede soltanto i dati mancanti e mostra i calcoli verificabili.
3. “Il fornitore chiede 900 euro a tonnellata, quanto spendo?”
4. La chat converte le unità con le funzioni del progetto e mostra prezzo unitario e totale. Distingue prezzo indicato dall’utente, offerta documentata, target di acquisto e prezzo di vendita.
5. “Porta lo spessore a 8 mm.” Quantità, peso, importo e confronti vengono aggiornati insieme. Una precedente offerta resta legata alla sua specifica originale e non viene automaticamente attribuita al nuovo materiale.
6. “Cerca produttori italiani e prepara la richiesta.” Usa il Network e le funzioni RFQ esistenti, con fonti, limiti della compatibilità e conferma della versione prima dell’invio.
7. “Confronta queste due offerte.” Mantiene valuta, €/t, €/m o €/pezzo, trasporto, IVA, validità e quantità. I dati mancanti restano espliciti.
8. Un documento importato entra nello stesso percorso dopo revisione delle righe.

Per “prezzo” copri innanzitutto prezzo unitario, conversioni e totale della Distinta. Riusa confronto offerte e funzioni di ricarico già presenti quando applicabili. Non inventare quotazioni di mercato, disponibilità o condizioni commerciali. Non presumere che ricarico e margine siano la stessa percentuale. Richiedi la distinzione se il messaggio è ambiguo.

## Stato reale del lavoro precedente

PR esistente https://github.com/ctimaru/steel-sales-ai/pull/1887
Branch feat/distinta-gpt-local-preview
Il punto iniziale della PR era 7cdd097898485fa653a09d51f84710ba570ebafa. Per riprendere usa il commit più recente del ramo, che comprende questo documento e le modifiche successive.
Main verificato durante il lavoro f1f3dcecd49891dd57d895d82bb73dddfc408672.
Controlla i riferimenti aggiornati prima di intervenire.

Il ramo della PR contiene l’anteprima locale del peso del piano GPT, la simulazione nella chat esistente e gli interventi successivi descritti qui. L’integrazione complessiva resta da completare. È stato incorporato anche il main indicato sopra, senza conflitti.

Per riprendere in Cursor apri il repository, recupera il ramo remoto `feat/distinta-gpt-local-preview` e leggi questo file. Se il ramo locale esiste già, verifica prima eventuali modifiche non salvate e aggiornalo senza sovrascriverle. Non occorre applicare patch manualmente. Il ramo non è ancora una versione pubblicata in produzione.

I file di lavoro temporanei, le credenziali locali, i database di collaudo, le dipendenze installate e il worktree storico “candidate” sono esclusi dal commit. Non sono necessari per recuperare il codice. Il workflow descrive come ricreare l’ambiente di prova.

## Modifiche incluse nel ramo

- Ripristino del parser PDF privato e dell’endpoint del worker già esistenti nel precedente candidato d1fffe3c4df8a6f46f63dc2673fe41c07d8d715f. Il frontend li richiamava, ma mancavano nel worker corrente. Endpoint disattivato per impostazione predefinita.
- Correzione del collaudo browser per caricare i CSS modules della Distinta e verificare le risposte attuali, la simulazione senza API e il piano su schermo mobile.
- Prova integrata del passaggio da documento privato a pianificazione, evidenze fornitori ed esportazione RFQ.
- Prova su PostgreSQL reale locale di attribuzione token/costi sintetici, riconciliazione duplicata negata e arresto dopo sforamento della riserva.
- Estensione della condizione del workflow super-ai1-e1b2-a45-application.yml al branch della PR. Prima il collaudo completo risultava skipped sulla PR #1887. Questa modifica al workflow non era ancora stata eseguita su GitHub.

## Componenti da riutilizzare

Frontend principale in apps/web, Next.js e TypeScript, Node 22. Worker FastAPI in services/worker.

- apps/web/components/buyer-distinta-builder.tsx
- apps/web/components/use-super-ai1-industrial-conversation.ts
- apps/web/components/rfq-ai-intake-ux.tsx
- apps/web/components/distinta-smart-box.tsx
- apps/web/components/distinta-sheet.tsx
- apps/web/components/super-ai1-industrial-coverage-panel.tsx
- apps/web/lib/buyer-distinta.ts e international-tube-mass.ts
- apps/web/lib/super-ai1-generative-plan.ts
- apps/web/lib/super-ai1-controlled-gateway.ts
- apps/web/lib/super-ai1-controlled-workspace-planner.ts
- apps/web/lib/super-ai1-authenticated-generative-planner.ts
- apps/web/lib/super-ai1-hosted-generative-pilot.ts
- apps/web/lib/super-ai1-committed-planner-ledger.ts
- apps/web/lib/super-ai1-postgres-driver.ts
- apps/web/lib/super-ai1-private-document.ts
- apps/web/app/(italian)/(workspace)/rfq-hub/distinta/generative-plan-actions.ts
- apps/web/app/(italian)/(workspace)/rfq-hub/distinta/private-pdf-actions.ts
- services/worker/app/super_ai1_private_pdf.py e super_ai1_private_pdf_route.py, inclusi nel ramo
- servizi commerciali esistenti per prezzi, offerte, confronto e ricarico. Localizzali con ricerche mirate prima di aggiungere nuovi motori.

Leggi le istruzioni applicabili del repository e docs/operations/super-ai1-v1-integrated-release.md. Le PR storiche #1744 e #1745 sono rimaste aperte anche dopo integrazioni di codice. Il loro stato non dimostra l’assenza del codice su main. Verifica i file effettivi. Mantieni separate le attività di Niki dai flussi AI dei clienti.

## Stato dopo l’intervento Grok Build (PR #1887)

Implementato nel ramo. Distinti: verificato in locale su questa revisione / ancora da collaudare / non pubblicato.

1. Worker PDF: router montato in `services/worker/app/main.py` (`include_router(private_pdf_router)`), default off, token HMAC, MIME/size. File worker non modificati in questo commit; FastAPI/huggingface assenti in questo ambiente, quindi i 30 test Python non sono stati ripetuti qui.
2. Unificazione Distinta/prezzo: `apps/web/lib/distinta-prezzo-workspace.ts` + pannello `distinta-prezzo-panel.tsx`. Prezzo indicato, offerta documentata, target Distinta e vendita restano distinti. Un €/t indicato aggiorna il totale sulla Distinta corrente (anche a più righe). Un’offerta documentata resta sul fingerprint della specifica originale e non segue lo spessore nuovo.
3. Orchestrazione deterministica (trasporto AI simulato): `distinta-prezzo-conversation.ts` nella chat esistente. «Pianifica» / «Simula GPT» restano collaudo. Calcoli dai servizi Distinta, non dal testo del modello. Materiale libero («Mi servono 40 barre…») resta sull’intake RFQ.
4. Documenti: parser PDF testuale + richiesta esplicita; scansioni non dichiarate. Excel resta sul percorso intake esistente (`spreadsheet_row`). Le righe revisionate condividono lo stesso workspace prezzo.
5. «Cerca produttori italiani e prepara la richiesta» avvia la ricerca Network e guida la bozza RFQ; l’invio resta sulla schermata destinatari. Nessun click sintetico di invio.
6. Collaudo autenticato isolato A4.5: **non completato**. Collaudo browser Playwright: non eseguito in questo ambiente (playwright non è dipendenza di `apps/web`).
7. Limiti pilota ricontrollati in `PLANNER_LIMITS` (8000/768 token, 0,025 USD). Configurazione in `docs/operations/distinta-prezzo-pilot.md`. **Nessuna inferenza pagata.**
8. Test di questa revisione: TypeScript `tsc --noEmit` ok; `distinta-prezzo-workspace.test.mjs` + hook industrial-dialog / bill-edit / comm-rfq-ux2b: tutti superati (percorso 900 €/t, quantità vs spessore, ricarico≠margine, confronto, ricerca+RFQ senza invio, Distinta mista).
9. Prima chiamata GPT: **autorizzata il 30 dicembre 2026, non eseguita.** Manca OPS1 (chiave dedicata, attore, LOGIN runtime, `authorize_trial`). Dettaglio in `docs/operations/distinta-prezzo-pilot.md`.

## Vincoli del gateway attuale da comprendere

Il codice esistente usa Vercel AI Gateway con openai/gpt-5.4-mini, presente nel catalogo pubblico del gateway verificato il 30 dicembre 2026. Non sono state eseguite inferenze reali. Il modello è una scelta dell’implementazione preesistente, non una scelta definitiva del fondatore.

Il pilota attuale è ristretto a un attore e a un pacchetto sintetico esatto. Espone strumenti per calcoli e ricerca di evidenze, non l’intera automazione commerciale richiesta. Non presentare questo pilota come chat generale già pronta. Prepara la futura estensione attraverso contratti e test offline e documenta cosa richiederà verifica col modello reale.

Limiti esistenti da ricontrollare nel codice e nel database prima dell’attivazione

- 8.000 token di ingresso e 768 di uscita.
- Riserva di 0,025 USD per tentativo.
- Massimo 5 ammissioni giornaliere globali e limite mensile di 5 USD nel pilota.
- Vincolo giornaliero su attore/pacchetto, una richiesta irrisolta alla volta e riconciliazione prima di proseguire.
- Credenziale dedicata, nessun riuso delle chiavi di Niki e nessun ripiego automatico su altre credenziali.

Sono controlli del pilota, non misure dei consumi di clienti reali. I costi per utente discussi in precedenza erano scenari teorici. Non riportarli come osservazioni di produzione.

## Evidenze disponibili e limiti

Prima delle ultime modifiche al worker e dei nuovi test di integrazione, la regressione estesa locale ha prodotto 446 test superati e 8 saltati su 454. TypeScript dell’app è passato. I nuovi test di orchestrazione documento/piano hanno prodotto 20 superati. Il collaudo browser dei componenti reali è passato su 1440, 768, 390 e 320 pixel, con verifiche della conversazione e del piano simulato. Il worker recuperato ha superato 30 test PDF/parser, con avvisi di deprecazione FastAPI. Il controllo PostgreSQL isolato è passato, incluse riconciliazione e pausa per sforamento sintetico.

Questi risultati riguardano verifiche locali con dati sintetici. Il collaudo autenticato completo dell’app non è stato completato. L’avvio di Supabase locale aveva incontrato limiti di download e spazio; è stato rilanciato escludendo servizi non necessari. Non esiste un risultato finale verificato di quel percorso. Nessun deploy o attivazione GPT a pagamento è stato eseguito.

La procedura per il collaudo autenticato è nel workflow esistente .github/workflows/super-ai1-e1b2-a45-application.yml. Usa la base locale isolata prescritta, credenziali sintetiche, reale GoTrue e server applicativo. Non sostituire i controlli Auth con mock per dichiarare collaudato il percorso autenticato.

## Criteri di completamento

Un utente può gestire materiale, quantità, peso, prezzo e aggiornamenti nella stessa conversazione e vedere uno stato coerente. I documenti revisionati alimentano quella Distinta. La ricerca usa dati verificabili. Una bozza RFQ usa la revisione corrente e mostra i destinatari. Le offerte sono confrontate su unità e condizioni esplicite. Un secondo utente di un’altra azienda non accede ai dati privati. Gli errori e i tentativi ripetuti non duplicano righe o azioni commerciali. Il tutto può essere collaudato con trasporto AI simulato prima dell’autorizzazione alla spesa.

Mantieni il lavoro economico in termini di crediti di sviluppo. Leggi solo il contesto rilevante, riusa i risultati ancora validi e ripeti prove soltanto quando modifiche o errori lo richiedono. Non avviare agenti aggiuntivi, servizi ricorrenti o nuovi ambienti a pagamento senza richiesta. Non fermarti a un piano quando puoi implementare e verificare. Se trovi un blocco reale, indica cosa impedisce, quali tentativi hai fatto e prosegui sulle parti indipendenti.
