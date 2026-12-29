# GEO3 — candidato atomico SITUAS e recupero

**Candidato eseguibile, NON registrato in OPS1 e NON applicato in produzione.** I
due file SQL restano fuori da `supabase/migrations` intenzionalmente: un replay
generico su un database nuovo non possiede il riferimento storico e la catena
esistenti. Non introdurre salti o versioni fittizie nel ledger per far passare il
CI. Qualificare l'esatto pacchetto in un adattatore OPS1 revisionato con una
strategia di catalogo/ledger riproducibile, mantenendo PLAN e APPLY distinti.
Il [preflight](geo3-situas-reference-preflight.md) resta il riferimento.

## Attivazione candidata

- `geo3-situas-reference-activation-candidate.sql`: singolo blocco atomico, ruolo
  manutenzione, lock immediati e timeout breve. Ricontrolla fingerprint dati e
  21 definizioni, tutte le 27 pre-immagini, zero collisioni, esattamente una
  catena storica collegata e nessun nuovo perimetro da riesaminare. Se qualcosa
  cambia interrompe prima di applicare.
- La sola nuova origine ammessa nel CHECK è il report 61 SITUAS 26/12/2026
  con URL, data e SHA-256 esatti; il legacy resta ammesso ma l'attivatore
  rifiuta downgrade e fonti discordanti alla stessa data, e verifica i dati
  staged del nuovo riferimento. Conserva l'ACL service-role-only esistente.
- 27 pre-immagini per codice, data, fonte e valori esatti archiviate in
  `private.net_geo3_istat_reference_history`, RLS attiva, senza diritti per
  anon/authenticated/service_role; non sono alias né nuovi predicati di
  ammissione. Crea batch e staging attraverso il modello esistente, attiva con
  l'RPC esistente e ricontrolla 7.894 righe e fingerprint.
- Il matcher non cambia. Camino/AL non è nuova prova automatica dopo il
  cambio; Camino Monferrato/AL mantiene il codice 006027. La pagina [Contatti
  del comune](https://www.comune.camino.al.it/Contatti) mostra realmente
  titolo nuovo e indirizzo con nome precedente. Conservare il testo
  osservato; la data del report è provenienza, non data legale del cambio.
- Non modifica aziende, impianti, osservazioni, ledger di pubblicazione,
  ruoli, cap, code o autorizzazioni di crawler; acquisire i lock solo in una
  finestra autorizzata, interrompere se occupati.

## Recovery candidata

`geo3-situas-reference-recovery-candidate.sql` è un **secondo intervento
protetto**, non un comando da eseguire automaticamente. Rifiuta ripristino
se cambiano lettori, riferimento, pre-immagini, osservazioni, candidati,
revisioni o impianti rilevanti. Se il perimetro resta identico, ripristina i dati
e la provenienza precedente, verifica tutte le 27 immagini e fingerprint
completo, mantiene batch e archivio storico e aggiunge una ricevuta di
ripristino privata. Non elimina o riscrive versioni del ledger. Nessun
ripristino del codice per indebolire le guardie.

## Prova locale effettuata il 27/12/2026

PostgreSQL 17.5 tramite PGlite 0.3.14 già disponibile, senza infrastruttura o
connessione remota. Schema fixture minimo, 7.894 righe pubbliche ricostruite
dal CSV SHA-pinned più manifesto delle 27 variazioni; una catena Masainas
interamente sintetica. Caricate le definizioni esatte di 21 lettori in
catalogo (`check_function_bodies=false` solo per installare quelle non
esercitate; la loro fingerprint pre-cutover coincide esattamente con quella
reale, non significa test funzionale di tutti i lettori). Il matcher e
l'attivatore sono stati effettivamente esercitati.

- Preflight 7.894/27/21 e digest uguali a quelli della lettura reale,
  attivazione effettiva nella fixture a 7.894 correnti e 27 immagini storiche.
- Positivi Camino Monferrato, Montà d'Alba, Vallecrosia al mare, Carbonia/SU,
  Sanluri/VS, Camagna Monferrato e Masainas/SU; negativi Camino/AL,
  Masainas/CI e Sanluri/SU dopo il cutover. Stesso codice ISTAT dove previsto.
- Catena Masainas/CI intatta; RLS e ACL di archivio e attivatore; rifiuto
  sorgente non pinnata e batch legacy arretrato. Rollback transazionale
  ripristina riferimento, archivio e batch assenti; nuova evidenza pendente
  blocca l'attivazione.
- Cutover locale committato, nuova evidenza con nome nuovo blocca recovery
  senza modificare il riferimento, poi recovery in fixture ripristina digest
  dell'intera riga (11 campi) per tutti 7.894; conservate 27 pre-immagini e
  ricevuta di attivazione, una ricevuta di ripristino. Rerun rifiutato.
- Post-cutover fingerprint delle 21 definizioni `11247d17c060b4fa3400e2e64238020e`.
  La fixture non costituisce collaudo browser, PostgreSQL hosted, concorrenza
  di più sessioni o verifica dell'intero schema Supabase. Non è CI remota.

Rehearsal riproducibile **solo locale**, con modulo PGlite già installato,
CSV originale e manifesto hash-pinned; nessuna lettura di dati cliente.
`geo3-situas-reference-rehearsal-data.py CSV MANIFEST BASELINE.sql` genera
soltanto il dataset di riferimento pubblico precedente.
Fornire a `node geo3-situas-reference-rehearsal.mjs PGLITE_MODULE_FILE BASELINE.sql READER_DEFS.sql`
il file delle definizioni SQL esatte delle 21 funzioni del preflight (raccolta
read-only con `pg_get_functiondef`, con il controllo del corpo disabilitato
solo durante la creazione delle funzioni fixture). Lo script crea un database
WASM in memoria, non accetta DSN. Il test esige il fingerprint esatto; se le
definizioni cambiano, non sostituire i digest alla cieca.

## Rilascio residuo

Revisione del pacchetto e adattatore OPS1, registrazione versioni/manifest,
controlli obbligatori esatti e prova di lock/rollback sul percorso governato.
Non eseguire il SQL direttamente sul target o aggirare il ledger. Mantenere
quelle letture e i controlli stretti; riprendere la pubblicazione solo con le
autorizzazioni esistenti, distinte dalla geografia.
