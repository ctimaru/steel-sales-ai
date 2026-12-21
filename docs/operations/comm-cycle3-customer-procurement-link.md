# COMM-CYCLE3.A.2 — Collegamento richiesta cliente / acquisti

La creazione esplicita di una richiesta fornitori salva un legame privato con la richiesta cliente nella stessa transazione. Una Distinta può produrre una sola campagna nel nuovo percorso; i retry restituiscono l'identificativo precedente soltanto se l'origine coincide. Per un'altra campagna si usa una nuova Distinta. Le campagne esistenti non vengono collegate automaticamente. Nessun dato, riferimento o recapito cliente viene aggiunto al messaggio o alla vista fornitore.

## Ordine di rilascio

- Qualificare il commit esatto e il pacchetto della migrazione `20261221091000`. Il percorso ordinario senza origine mantiene la RPC esistente.
- Applicare la migrazione in produzione solo dopo l'autorizzazione OPS1 specifica, con PLAN, APPLY e ricevuta di readback. Solo dopo l'installazione rilasciare il codice applicativo: il nuovo salvataggio dipende dalla RPC e non ripiega su una campagna non collegata.
- Una sola prova autenticata e sintetica: cliente → Distinta → «Scegli i fornitori» → ritorno al cliente. Dopo il reload verificare entrambi i collegamenti; non selezionare/invitare destinatari né inviare la RFQ. La prova non estende #1852 e non esercita confronti, ricarichi o ordini.

## Ripristino

Ripristinare la revisione applicativa precedente senza cancellare i collegamenti già acquisiti. Il rollback dello schema è un intervento separato e non va eseguito se esistono legami da preservare; non pubblicare o riscrivere dati per ricostruire relazioni.
