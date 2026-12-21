# COMM-CYCLE3 — Registrazione OPS1 della #1867

Pacchetto produzione limitato alla migrazione `20261221091000` sul candidato
`acb0b4f44d16fa9ec2abd4b65e0b8fa05a62f2ff`. La PR applicativa resta in
bozza mentre il pacchetto viene qualificato e installato. Questa PR è solo
strumentazione: non contiene codice app o migrazioni da applicare.

## Sequenza protetta

1. Verificare che P0 (job required), FLOW1, DEMOTEST, Chrome Company, PERF e contrasto siano verdi sul commit esatto. Non basta il risultato del commit precedente.
2. Integrare la registrazione su main protetto solo dopo i suoi controlli. La registrazione non avvia PLAN/APPLY, deploy o workflow commerciali.
3. Il proprietario avvia PLAN sul batch esatto e con il run P0 qualificato. Il runner impone evento non modificato, branch protetto, una sola migrazione pendente, digest e baseline di produzione; non accetta un candidato già fuso o mutato.
4. APPLY usa un'autorizzazione separata e la ricevuta PLAN dello stesso tooling e manifesto. Il runner prova il ripristino in transazione prima di installare, verifica che RFQH7 non cambi e rilegge il ledger in modo indipendente. Non ripetere una scrittura dall'esito incerto.
5. Solo dopo readback della migrazione, qualificare e rilasciare l'app con la protezione e il budget Vercel previsti. Un collaudo sintetico in produzione non deve inviare RFQ o ordini.

Il piano di ripristino applicativo non cancella collegamenti. Il suffisso SQL è per la prova del runner con tabella appena creata e vuota, non è un’istruzione di cancellazione su produzione.
