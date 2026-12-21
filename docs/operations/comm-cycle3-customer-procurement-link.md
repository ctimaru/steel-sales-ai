# COMM-CYCLE3.A.2–A.5 — Collegamento commerciale e preparazione acquisti

La creazione esplicita di una richiesta fornitori salva un legame privato con la richiesta cliente nella stessa transazione. Una Distinta può produrre una sola campagna nel nuovo percorso; i retry restituiscono l'identificativo precedente soltanto se l'origine coincide. Per un'altra campagna si usa una nuova Distinta. Le campagne esistenti non vengono collegate automaticamente. Nessun dato, riferimento o recapito cliente viene aggiunto al messaggio o alla vista fornitore.

Con A.5, dall'ordine cliente confermato si apre la RFQ acquisti già collegata. Per associare una bozza RFQH9 esistente, l'Ufficio acquisti o la Direzione sceglie esplicitamente la bozza. Si riusano il campo `commercial_order_id` e l'evento audit RFQH7: nessuna emissione, invio, modifica a prezzi o stato. Il passaggio conserva il percorso preesistente delle campagne senza origine cliente.

## Ordine di rilascio

- Qualificare il commit esatto e il pacchetto della migrazione `20261221091000`. Il percorso ordinario senza origine mantiene la RPC esistente.
- Applicare la migrazione in produzione solo dopo l'autorizzazione OPS1 specifica, con PLAN, APPLY e ricevuta di readback. Solo dopo l'installazione rilasciare il codice applicativo: il nuovo salvataggio dipende dalla RPC e non ripiega su una campagna non collegata.
- Una sola prova autenticata e sintetica: cliente → Distinta → «Scegli i fornitori» → ritorno al cliente. Dopo il reload verificare entrambi i collegamenti; non selezionare/invitare destinatari né inviare la RFQ. La prova non estende #1852. Per A.5, usare soltanto un ordine cliente già confermato e una bozza fornitore sintetica preesistente: collegarla, ricaricare, verificare entrambi i riferimenti e che lo stato resti bozza. Non aggiudicare, emettere o inviare durante il collaudo.

## Ripristino

Ripristinare la revisione applicativa precedente senza cancellare i collegamenti già acquisiti. Il rollback dello schema è un intervento separato e non va eseguito se esistono legami da preservare; non pubblicare o riscrivere dati per ricostruire relazioni. Per il ripristino dello schema, rimuovere soltanto gli oggetti COMM-CYCLE3 nell’ordine dichiarato nel supporto OPS1; la funzione RFQH7 di produzione e le sue protezioni preesistenti non vengono mai sostituite. Prima di ogni rollback preservare i collegamenti già acquisiti; nessuna cancellazione in produzione è autorizzata da questo documento.
