# COMPANY-UX2.D.3 — Importazione governata Stock e arrivi

Stato: backend production verificato · 12 dicembre 2026 · Frontend in qualificazione di rilascio.

## Esperienza (un pannello, non una nuova pagina)

1. Dentro `/company/profile#stock`, l'utente con accesso al workspace apre **Importa CSV / Excel**.
2. Legge il file **localmente nel browser** (CSV UTF-8 con `; `, virgola o tab; Excel `.xlsx`, primo foglio). Massimo **2 MB / 500 righe / 32 colonne**; `.xls` non supportato.
3. Associa **Prodotto · Quantità · Unità**; può aggiungere **Tipo · Norma · Grado · Dimensioni · Magazzino · Data prevista**. Sceglie inoltre il **formato numerico esplicito** (IT: `1.250` = 1250; EN: `1.250` = 1,25). CSV predefinito IT, `.xlsx` predefinito EN per non reinterpretare i numeri nativi restituiti dal lettore Excel; l'utente può cambiare formato. La preview mostra la quantità effettivamente interpretata e l'unità prima di ogni conferma. Non si presume mai una conversione fra metri, pezzi e tonnellate.
4. Anteprima con conteggi completi: righe valide, errate e duplicati nel file, prime 15 righe mostrate e un elenco espandibile delle prime 20 righe errate (senza overflow della pagina mobile). Richiede conferma esplicita sul numero di righe valide. Le righe errate o duplicate non vengono importate.
5. Con un click, salva **solo bozze private**, 50 righe per richiesta, con progresso e conteggi. Nessuna pubblicazione automatica; l'amministratore può usare l'editor Stock esistente per pubblicare singolarmente dopo la verifica.
6. Gli eventuali duplicati già nel database vengono ignorati dal server anche se non visibili tra le **100 posizioni più recenti** dell'elenco. Non vengono sovrascritte quantità più recenti: modifica manuale esplicita nell'editor. Importazioni parzialmente confermate sono ripetibili senza duplicare record identici.

## Dati e autorizzazioni

- Il browser non carica il file originale in Storage o a worker AI: invia soltanto le righe normalizzate **dopo conferma**.
- Server Action `saveCompanyStockImport` controlla autenticazione amministrativa, forma stretta, limite 50, tipi, data, unità e pubblicazione `draft`, riusando `companyInventoryInput` e `requireWorkspaceAdmin`.
- RPC `public.company_ux2d3_import_drafts` resta **SECURITY INVOKER**, chiamabile soltanto da `authenticated`. La funzione interna è `SECURITY DEFINER` in schema `private` e riusa `private.netprofile_ux1b_can_manage` per l'appartenenza claim/tenant.
- Ogni lotto è transazionale e serializzato per company tramite advisory lock. Le chiavi deduplica includono **tipo, prodotto, norma, grado, dimensioni, unità, località e data prevista**, ma **non quantità**. La ricerca riguarda tutte le bozze e le posizioni pubblicate della company; i record archiviati non bloccano il reimport.
- Per creare righe usa `private.netprofile_ux1b_upsert_impl(...,'draft')`, quindi mantiene gli eventi audit e gli stessi limiti del writer esistente. Nessun accesso diretto del browser alla tabella `private.netprofile_ux1b_inventory`.
- Nessun prezzo, cliente, listino, documento catalogo o contenuto Commercial Memory entra nello Stock. Le dichiarazioni aziendali non diventano dati verificati dalla piattaforma.

## Migrazione e collaudo

Migrazione **additiva**: `supabase/migrations/20261201122900_company_ux2d3_stock_import.sql`.

Applicata **prima** del nuovo frontend tramite OPS1, con PLAN e APPLY distinti. Il frontend tratta RPC mancante o indisponibile come errore senza modificare dati o ripetere chiamate.

- Sorgente collaudata immutabile: `7b433902731d0bde6e1589ce0e4bebb6f63082c5` (#1656).
- [Staging hosted acceptance 48986640415](https://github.com/ctimaru/steel-sales-ai/actions/runs/48986640415): 4 CSV, 2 XLSX, 4 replay, 6 accessi non autorizzati respinti, 6 bozze archiviate e 12 eventi di audit, cleanup verificato.
- [Production PLAN 48989732848](https://github.com/ctimaru/steel-sales-ai/actions/runs/48989732848) e [APPLY 48990618721](https://github.com/ctimaru/steel-sales-ai/actions/runs/48990618721) SUCCESS: manifest `6bd0951ac42c8e7d2dcf2f1eac7ca01584ca41e5561e0779354efc75413861c6`, tooling `707685a77c17817439d89c5e978b5c7fa1b00742`. Ledger 700→701; solo `20261201122900`, due routine import identiche allo staging, RLS/grants e guard preservati, 0 inventory/0 events. Le due migrazioni prerequisite già installate non sono state ripetute.
- Il rename storico `20261201112500` → `20261201122807` della migrazione CARP1 conserva esattamente il blob preesistente e riconcilia la versione effettivamente registrata in production; non è parte dell'APPLY Stock. Nessun'altra migrazione è stata eseguita.
- Il candidato viene riallineato al main corrente mantenendo tutti i blob funzionali identici alla sorgente collaudata. Il rilascio applicativo resta subordinato alla CI exact-head e alla verifica effettiva del deployment.

Controlli consolidati:
- `apps/web/tests/company-stock-import.test.mjs`: CSV (quote, BOM, separatori), Excel/date, alias industriali, convalida, decimali/unità, limiti, duplicati in file, guard server e compatibilità.
- `supabase/tests/company_ux2d3_stock_import.sql`: grants, security invoker/definer, claim e tenant, creazione bozza, idempotenza, errori/iniezioni e atomicità con rollback locale.
- `apps/web/tests/company-ux2d3-chrome.mjs`: Chrome 1440/390/320 su tenant locali sintetici, upload CSV, mapping automatico, preview, errori, conferma, salvataggio, dedup, isolamento pubblicazione ed Excel `.xlsx` di prova a 1440. Usa il workflow Chrome COMPANY esistente senza ulteriori suite indipendenti.

**Escluso da D.3:** import automatico da ERP o email, sincronizzazione continua, .xls legacy, consolidamento automatico quantità, riconoscimento AI dei prodotti, cambio stato a `published`, bulk overwrite o feed commerciali pubblici non confermati.

**Prossimi KPI:** file importati e righe confermate, % errori, duplicati saltati, tempo da file a bozza, conversione volontaria bozza→pubblicata, senza inventare metriche prima del pilota.
