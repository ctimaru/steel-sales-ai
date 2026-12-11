# COMPANY-UX2.D.3 — Importazione governata Stock e arrivi

Stato: PR in sviluppo · 1 dicembre 2026 · Nessuna migrazione o importazione eseguita in produzione.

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

Applicare **prima** del nuovo frontend, coordinando merge/release dopo review. Il frontend tratta RPC mancante o indisponibile come errore senza modificare dati o ripetere chiamate. Nessuna migrazione in produzione durante lo sviluppo.

Controlli consolidati:
- `apps/web/tests/company-stock-import.test.mjs`: CSV (quote, BOM, separatori), Excel/date, alias industriali, convalida, decimali/unità, limiti, duplicati in file, guard server e compatibilità.
- `supabase/tests/company_ux2d3_stock_import.sql`: grants, security invoker/definer, claim e tenant, creazione bozza, idempotenza, errori/iniezioni e atomicità con rollback locale.
- `apps/web/tests/company-ux2d3-chrome.mjs`: Chrome 1440/390/320 su tenant locali sintetici, upload CSV, mapping automatico, preview, errori, conferma, salvataggio, dedup, isolamento pubblicazione ed Excel `.xlsx` di prova a 1440. Usa il workflow Chrome COMPANY esistente senza ulteriori suite indipendenti.

**Escluso da D.3:** import automatico da ERP o email, sincronizzazione continua, .xls legacy, consolidamento automatico quantità, riconoscimento AI dei prodotti, cambio stato a `published`, bulk overwrite o feed commerciali pubblici non confermati.

**Prossimi KPI:** file importati e righe confermate, % errori, duplicati saltati, tempo da file a bozza, conversione volontaria bozza→pubblicata, senza inventare metriche prima del pilota.
