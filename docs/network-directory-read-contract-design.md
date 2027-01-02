# Design — Contratto di lettura unico della directory network

> Stato: proposta di design, nessuna implementazione. Passo 2 del consolidamento
> del modulo network, dopo l'indice delle pipeline `net-*` (PR draft #1891).
> Questo documento non modifica codice, schema, pipeline o dati.

- Data: 2026-12-30 (sera, Europe/Rome)
- Repo: `ctimaru/steel-sales-ai`, branch `main`, commit
  `3fa99de5f464a5049677e8907b36ee46912058c1` (merge PR #1890), riverificato
  in sola lettura prima dell'analisi: main non si era mossa.
- Metodo: lettura integrale dei moduli lib elencati in §1.3 e della pagina
  directory, più la migrazione M6. Le definizioni SQL delle RPC più recenti
  (browse, free, spec, steel, europe) **non** sono state lette: di quelle si
  conoscono firma di chiamata, contratto di risposta validato in TypeScript e
  commenti nel codice. Dove il design dipende dal loro interno, è dichiarato.

## 1. Problema e stato attuale

### 1.1 Il problema

La directory aziende è una sola superficie di prodotto, ma la lista delle
aziende si ottiene oggi da almeno otto strade diverse, ciascuna con la propria
RPC, il proprio contratto di risposta, la propria paginazione e le proprie
regole su quali filtri si possono combinare. Il modulo
`apps/web/lib/network-compact-directory.ts` (365 righe) fa da regista: in base
ai filtri sceglie una strada, cuce insieme due feed con finestre calcolate a
mano (`compactSourceWindows`, `sourceSlice`), rimappa le righe di un formato
nell'altro perdendo campi (`location: null`, prodotti ridotti a nomi), e poi
riarricchisce la pagina con altre quattro letture (geo overlay, capability
labels, readiness, reachability, saved ids).

Il risultato funziona ed è onesto — provenienza e gating restano separati —
ma ogni nuovo filtro deve essere reso coerente con ogni strada, e alcune
combinazioni sono già impossibili o silenziose:

- la ricerca per specifica tecnica ignora product/capability/market/paese
  estero e deve dichiararlo (`specIgnored`);
- il ranking steel si disattiva in silenzio se ci sono filtri tecnici o un
  paese estero;
- la ricerca per mercato è l'unica che attraversa published + discovered con
  evidenza; product/capability restano published-only;
- paese estero e regione europea sono due RPC diverse con scope diversi
  (published canonical vs published facilities only);
- la pagina directory ha in più una strada legacy completa (advanced/fallback)
  che chiama `searchNetwork` (M6), il browse published e la discovery pro in
  parallelo e poi riconcilia i risultati con una `Map`.

### 1.2 Le strade di lettura attuali

| # | Strada | Codice | RPC / sorgente | Serve | Paginazione | Filtri | Gating |
|---|---|---|---|---|---|---|---|
| 1 | Browse per sorgente | `network-free.ts` `getNetworkBrowsePage` | `netlaunch4b_browse_page` | published **o** unconfirmed, una sorgente alla volta | page, limit 18 fisso | q, role, region, persona | `p_access` free/pro + org; contratto `netlaunch4b-page-v1` validato |
| 2 | Compact stitching | `network-compact-directory.ts` `getCompactNetworkPage` | compone 1+1 (published poi discovered) | lista unica published+discovered | 18/pagina, finestre sulle due sorgenti | q, role, region, persona | eredita da 1; discovery assente = `discoveryUnavailable`, non errore |
| 3 | Technical finder M6 | `network.ts` `searchNetwork` | `m6_search_network` / `m6_search_network_geo` | solo published, attributi strutturati | limit 18, offset da page | q, role, product, capability, country, market, region/province/city (geo) | security invoker, RLS tabelle; commento nel codice: RLS restrittiva pro, **restituisce 0 ai free legittimi** |
| 4 | Paese estero | `network-free.ts` `getNetworkCountryPage` | `netux_filters3_country_page` | published canonical di un paese ≠ IT | page, 18 | country, q, role, product, capability, market | free/pro + org; esiste proprio per non usare M6 con i free |
| 5 | Regione europea | `network-europe-regional.ts` `getEuropeRegionalSearch` | `net_europe1c_region_search` o `net_europe2_region_search` (CH/GB/RS/TR/UA) | published facilities only, una regione | page, limit passato (18) | country, region_code, q, role, product, capability, market | free/pro + org; scope dichiarato nel contratto |
| 6 | Spec search | `network-spec-search.ts` `getNetworkSpecPage` | `netaudit1_spec_search_v2`, fallback v1 se manca la funzione | published, scope tecnico dichiarato; exact vs undeclared | offset/limit | std, grade, shape, od, wt, side, side2, stock + q, role, region | **pro only** (guard in SQL); free = stato locked esplicito, zero righe |
| 7 | Steel relevance | `network-free.ts` `getNetworkSteelRelevancePage` | `netdata1b4_steel_relevance_page` | published+discovered rankati globalmente, evidenza candidate/accepted | offset/limit | q, role, region | free/pro + org; opt-in `steel=1`, si spegne con filtri tecnici/paese estero |
| 8 | Market discovery | `network-free.ts` `getNetworkDiscoveredMarketPage` | `netdata1c_market_discovery_page` | solo discovered con evidenza di mercato candidate | offset/limit | market, q, role, region | free/pro + org; cucita con M6 nel compact per la ricerca market-only |
| 9 | Free directory legacy | `network-free.ts` `getFreeNetworkDirectory` | `netux11_free_directory` + `netfast_free_directory` | published + discovered concatenati | limit 100+100, **nessuna paginazione vera** | q, role, region | contratto `netux11-free-v1`; viewer_role incluso |
| 10 | Pro discovery | `network-free.ts` `getProNetworkDiscoveryDirectory` | riusa 1 con source unconfirmed | solo discovered, per pro | page 18 | q, role, region, persona | entitlement PA1.3, non il link free |
| 11 | Producer directory | `network-producer-directory.ts` | `netproducers2_directory` / `netproducers2_facets` | produttori con cataloghi/mention, facet | non letto in dettaglio | facet produttori | separata; candidata a restare fuori dal contratto v1 |
| 12 | Dashboard / preview | `dashboard-network-discovery.ts`, `dashboard-free-network-preview.ts` | selettori puri su dati già letti | match/preview in dashboard | — | — | nessuna lettura propria; consumano liste altrui |

Arricchimenti post-pagina, fuori da tutte le strade sopra:

- `network-compact-geo.ts` `withCompactGeoEvidence` → RPC
  `netcompact4_geo_overlay`: aggiunge city/region e `geography_status`
  (`published` | `sourced_unverified`) per gli id già in pagina; in caso di
  errore restituisce le righe invariate, in silenzio.
- `network-compact-capabilities.ts` `getPublishedCapabilityLabels`: legge
  direttamente `network_facilities`, `network_facility_capabilities`,
  `network_capabilities` con query PostgREST, bypassando le RPC.
- Readiness/reachability/saved: `getNetworkRecipientReadiness`,
  `getNetworkRfqReachability` (solo pro), `getSavedNetworkCompanyIds`,
  chiamate in parallelo dal compact; ognuna con il proprio fallback.

Accesso e flag:

- `network-access.ts`: `getNetworkAccessState` chiama la RPC
  `pa1_3_network_access_state` (stati entitled/locked/expired/revoked,
  memoizzata per request con React `cache()`); `requireNetworkAccess`
  reindirizza se `can_access_network` è falso.
- `network-flags.ts`: kill switch env `NETWORK_FRONTEND_ENABLED` e
  `NETWORK_FREE_READ_ENABLED`, entrambi attivi salvo `"false"` esplicito.
- La pagina `apps/web/app/(italian)/(workspace)/network/page.tsx` (641 righe)
  decide: free-read se non entitled e flag attivo; compact pro come prima
  schermata; strada legacy advanced/fallback (`advanced=1`, province/city, o
  compact fallito) con M6 + browse published + discovery pro riconciliati.

Formati riga: due tipi principali non allineati.

- `FreeCompany` (`network-free.ts`): id, legal/trading name, country, website,
  claimed/verification status, roles, products come **stringhe**, location,
  più campi opzionali di evidenza che compaiono solo su alcune strade
  (`discovery_status`, `source_url`, `license_url`, `origin`,
  `geography_status`, `geo_source_url`, `market_*`, `steel_*`).
- `NetworkSearchItem` (`network.ts`, M6): stessi campi base ma products,
  markets, capabilities come **oggetti** `{key, name, ...}`, `website_domain`,
  `facility_countries`. Il compact rimappa M6 → `FreeCompany` perdendo
  markets, capabilities (recuperate a parte come labels), facility_countries
  e location.

### 1.3 File letti per questa analisi

`network-compact-directory.ts`, `network-free.ts`, `network-access.ts`,
`network-flags.ts`, `network.ts` (parte directory/profilo),
`network-spec-search.ts`, `network-europe-regional.ts`,
`network-compact-geo.ts`, `network-compact-capabilities.ts` (firme),
`network-rfq-supplier-handoff.ts`, `company-directory-privacy.ts`,
`network-relevance.ts`, `companies-network-lists.ts`,
`dashboard-network-discovery.ts` e `dashboard-free-network-preview.ts`
(firme), `network-producer-directory.ts` (firme), `public-network-counts.ts`
(firme), pagina directory (righe 1–330 circa), migrazione
`supabase/migrations/20260925191708_m6_network_read_model.sql` integralmente.
Non letti: definizioni SQL delle RPC post-M6, componenti UI
(`network-compact-experience`, `free-network-directory`), `network/actions.ts`,
test. `search_code` del connettore ha restituito risultati incompleti (0 item):
l'elenco dei consumatori è quindi parziale e va completato in locale con grep.

### 1.4 Rischi di coerenza già visibili nel codice

1. **Totali non confrontabili.** Ogni strada conta un universo diverso
   (published, discovered, facilities-only, exact+undeclared, evidence total):
   la UI mostra `total`, `published`, `discovered` ma il significato cambia
   con i filtri attivi.
2. **Ordinamenti diversi per strada.** Persona ordering solo nel browse;
   steel ranking globale; spec exact prima di undeclared; M6 con il suo
   ordine; la pagina legacy riordina localmente con `orderNetworkDiscovery`.
   Cambiare un filtro può cambiare l'ordine senza che sia dichiarato.
3. **Filtri che si escludono in silenzio** (steel vs tecnici, spec vs
   product/capability/market/country): oggi gestiti con flag di ritorno
   (`specIgnored`, `technicalOnly`, `regionPublishedOnly`, `geoInvalid`) che
   ogni consumatore deve ricordarsi di interpretare.
4. **Fallback che nascondono guasti.** Geo overlay e discovery assente
   degradano in silenzio; il compact fallito fa cadere la pagina sulla strada
   legacy, che però ignora alcuni filtri — con l'eccezione già codificata per
   la spec search, che non deve mai degradare in una lista che ignora la
   specifica.
5. **Doppia verità free/pro.** M6 è inutilizzabile dai free per RLS; per questo
   esistono RPC parallele country/browse con guard propri. Ogni nuova lettura
   deve decidere da che parte del confine sta, e sbagliare significa 0 righe
   ai free o dati pro esposti.
6. **Arricchimenti fuori contratto.** Capability labels lette da tabelle,
   geo da overlay, readiness/reachability/saved da altre RPC: la card finale
   è un assemblaggio che nessun singolo contratto descrive o testa per intero.

## 2. Contratto proposto

### 2.1 Principio

Un'unica interfaccia di query per la directory, con **modi di ricerca
espliciti** invece di strade implicite scelte dai filtri. Le sorgenti restano
quelle attuali (stesse RPC, stessi guard) finché una slice non le sostituisce:
il contratto unifica interfaccia, tipi, paginazione, semantica dei totali e
dichiarazione di cosa è stato applicato o ignorato. Non unifica i dati a
forza: published e discovered restano distinguibili riga per riga.

### 2.2 Interfaccia (sketch TypeScript, design — non codice esistente)

```ts
// apps/web/lib/network-directory-contract.ts  (nuovo, server-only)
export type DirectoryAccess = "free" | "pro";

export type DirectoryMode =
  | "browse"        // published + discovered, ordine persona/browse
  | "technical"     // published, filtri product/capability/market/country
  | "spec"          // published, specifica tecnica, pro only
  | "steel"         // ranking steel globale con evidenza
  | "regional";     // paese estero / regione europea, published

export type DirectoryQuery = {
  organizationId: string;
  access: DirectoryAccess;          // derivato da pa1_3, mai dal client
  mode: DirectoryMode;              // esplicito, scelto dalla UI/URL
  text?: string;                    // q, max 120 come oggi
  role?: string;
  persona?: string;                 // solo browse; ignorato altrove, dichiarato
  geo?: {
    country?: string;               // ISO, validato come normalizeCompactGeoFilters
    region?: string;                // IT: nome regione; estero: codice regione
    province?: string;              // solo technical (oggi: strada legacy)
    city?: string;
  };
  taxonomy?: { product?: string; capability?: string; market?: string };
  spec?: NetworkSpecFilters;        // solo mode spec
  page: number;                     // 1-based, clamp all'ultima pagina valida
  pageSize?: 18;                    // fisso in v1: è il vincolo comune alle sorgenti
};

export type GeographicEvidence = "published" | "sourced_unverified" | "unknown";

export type DirectoryCompany = {
  id: string;
  legalName: string;
  tradingName: string | null;
  countryCode: string;
  websiteUrl: string | null;
  // Stati separati, mai fusi in un unico "verified":
  publication: "published" | "unconfirmed";   // sorgente della riga
  claimedStatus: string;
  verificationStatus: string;
  roles: { key: string; name: string; isPrimary: boolean }[];
  products: { key: string | null; name: string }[];   // key null se la sorgente ha solo nomi
  markets: { key: string; name: string }[];
  capabilities: { key: string | null; name: string }[];
  location: { city: string | null; region: string | null } | null;
  evidence: {
    geography: GeographicEvidence;
    geoSourceUrl: string | null;        // solo se sourced_unverified
    sourceUrl: string | null;           // provenienza discovered
    licenseUrl: string | null;
    origin: string | null;
    market?: { name: string; status: "candidate" | "accepted"; sourceUrl: string | null };
    steel?: { priority: number; reason: string; status: "candidate" | "accepted" | null; sourceUrl: string | null };
    spec?: SpecMatch;                   // exact | undeclared, mai "compatible"
  };
};

export type DirectoryPage = {
  contract: "network-directory-v1";
  mode: DirectoryMode;
  items: DirectoryCompany[];
  total: number;              // universo del mode, vedi §2.3
  totals: { published: number; discovered: number };
  page: number; pages: number; pageSize: 18;
  first: number; last: number; hasMore: boolean;
  appliedFilters: string[];   // nomi dei filtri effettivamente applicati
  ignoredFilters: string[];   // dichiarati, mai silenziosi (ex specIgnored)
  locked?: "spec_pro_only";    // stato esplicito, zero righe
  degraded: ("discovery" | "geo" | "capabilities")[];  // fallback dichiarati
  viewerRole: NetworkCompanyRole | null;
};

export async function queryNetworkDirectory(
  query: DirectoryQuery,
): Promise<DirectoryPage>;
```

Note sullo sketch:

- `access` e `organizationId` arrivano dal contesto server
  (`getWorkspaceContext` + `getNetworkAccessState`), mai da parametri URL.
  Il contratto non decide l'entitlement: lo riceve e lo passa alle RPC, che
  restano l'autorità (guard SQL esistenti).
- Gli arricchimenti per-utente (readiness, reachability, saved) **non**
  entrano nel contratto v1: restano letture separate keyed by id, come oggi.
  Entrano invece geo evidence e capability, perché descrivono l'azienda, non
  il rapporto con chi guarda. (Decisione aperta, §6.)
- `products`/`capabilities` con `key: string | null` rendono esplicita la
  perdita attuale invece di fingere che i nomi siano chiavi.

### 2.3 Semantica dei totali e della paginazione

- `total` è sempre la dimensione dell'universo del mode con i filtri
  applicati; `totals.published + totals.discovered === total` deve valere in
  ogni mode (oggi vale per steel, è imposto da validazione; per spec
  `discovered` è 0 e `published = total`, con exact/undeclared come
  sotto-totali aggiuntivi da esporre in un campo mode-specifico).
- Paginazione offset a pagina fissa 18 in v1, clamp all'ultima pagina valida
  (comportamento attuale del compact, da preservare: URL stale non deve dare
  pagina vuota). Cursor/keyset è rinviato: le sorgenti attuali sono
  offset/page e i totali servono alla UI; si rivaluta se una RPC unica
  sostituirà lo stitching (§2.4).
- `hasMore` derivato da `page < pages`, non da flag eterogenei delle sorgenti.
- Ordinamento dichiarato per mode in documentazione del contratto: browse =
  ordine RPC con persona; technical/regional = ordine M6/RPC; spec = exact
  poi undeclared; steel = ranking SQL. Nessun riordino locale dopo la lettura
  (la strada legacy che riordina va ritirata, §4).

### 2.4 Dove vive: modulo lib prima, RPC unica dopo (forse)

Opzione A — **adapter in `apps/web/lib/`** sopra le RPC esistenti (raccomandata
per le prime slice): il contratto è TypeScript server-only, internamente
riusa `getNetworkBrowsePage`, `searchNetwork`, spec/steel/europe/country
page, geo overlay e capability labels. Pro: nessuno schema nuovo, guard e
RLS invariati, rollback banale, testabile con mock delle RPC. Contro: lo
stitching resta (ma confinato in un file con test), N chiamate per pagina.

Opzione B — **una RPC Supabase unica** `network_directory_page(...)` che fa
union published+discovered, filtri, ranking e paginazione in SQL. Pro: una
chiamata, totali e ordine coerenti per costruzione, paginazione corretta
senza finestre. Contro: è la slice più rischiosa — deve replicare in SQL
tutti i guard free/pro, la privacy dei contatti, l'evidenza geo/market/steel
e la spec; un errore di guard espone dati o azzera i free; richiede
migrazione, review SQL e test di acceptance dedicati. Da fare solo dopo che
l'adapter ha stabilizzato il contratto e i test di parità esistono.

Opzione C — view/materialized view unica: scartata per ora (inferenza: le
regole free/pro e di evidenza sono per-organizzazione e per-record, difficili
da esprimere in una view senza ricadere in funzioni security definer opache).

Raccomandazione: A ora, B come slice finale opzionale e solo per i mode
browse/technical; spec e steel possono restare RPC dedicate dietro lo stesso
contratto, perché il loro ranking è il prodotto, non un dettaglio.

## 3. Invarianti che non devono regredire

1. **RLS e published-only dove previsto.** M6 resta `security invoker`
   (verificato nella migrazione: `m6_search_network` e
   `m6_network_company_profile`, grant solo a authenticated/service_role,
   filtro `publication_status='published'` su aziende, facility e contatti).
   Il contratto non deve mai usare service-role per aggirare un guard.
2. **Confine free/pro.** I free non leggono mai da M6 (RLS pro → 0 righe);
   la spec search resta pro-only con stato locked esplicito; reachability
   RFQ resta pro-only. `access` deriva da `pa1_3_network_access_state`.
3. **Privacy contatti fail-closed.** Il contratto directory non restituisce
   contatti personali: valgono le regole di
   `company-directory-privacy.ts` (LIA + Art. 14 per record, claim ≠
   verifica ≠ autorizzazione a pubblicare contatti). Nessuna slice aggiunge
   campi contatto alla card.
4. **Onestà discovered vs published.** Ogni riga dichiara `publication` ed
   evidenza geografica (`published` / `sourced_unverified` / `unknown`);
   candidate non è mai presentato come verificato (market, steel, spec
   undeclared). Gli stati publication/claim/verification restano tre campi
   separati.
5. **RFQ handoff invariato.** Solo UUID azienda + riassunto spec, max 20,
   scadenza 15 minuti, sessionStorage scoped org+utente; il ricevente
   rivalida server-side (RLS, entitlement, readiness) e chiede conferma
   esplicita. Il contratto fornisce id e readiness separata, niente altro.
6. **Nessun filtro ignorato in silenzio.** Ciò che il mode non applica finisce
   in `ignoredFilters` e la UI lo dichiara (generalizzazione di `specIgnored`).
7. **Degradazione dichiarata.** Discovery/geo/capabilities assenti →
   `degraded[]`, mai pagina vuota mascherata né fallback su una lista che
   ignora i filtri richiesti (regola già codificata per la spec).
8. **Kill switch esistenti** (`NETWORK_FRONTEND_ENABLED`,
   `NETWORK_FREE_READ_ENABLED`) restano a monte del contratto, nella pagina.

## 4. Piano di migrazione a slice

Ogni slice è una PR draft separata, mergiabile da sola, senza schema nuovo
fino alla slice 5. Test esistenti pertinenti già in repo (nomi letti
nell'elenco `apps/web/tests/`, contenuto non letto): `net-launch4b-server-pagination`,
`net-audit1-1-spec-search`, `net-audit1-4-compact-list`,
`net-audit1-3-rfq-selection`, `net-count-parity1`, `net-launch5-visibility-contract`.
Comandi attesi in locale (non eseguiti in questa analisi): typecheck, test
mirati, build in `apps/web`.

- **Slice 0 — questo design** in `docs/`, nessuna riga di codice.
  Rollback: non mergiare.
- **Slice 1 — contratto + adapter, nessun consumatore nuovo.**
  Nuovo `network-directory-contract.ts` con tipi §2.2 e
  `queryNetworkDirectory` che delega alle funzioni esistenti per mode,
  riusando la logica di `buildCompactNetworkPage` spostata, non riscritta.
  Test nuovi: mapping filtri→mode, `ignoredFilters`, semantica totali,
  clamp pagina, degraded dichiarati, con RPC mockate. Nessun cambio UI.
  Rollback: revert del file nuovo.
- **Slice 2 — pagina directory pro sul contratto.** La prima schermata
  compact chiama `queryNetworkDirectory`; `getCompactNetworkPage` diventa
  wrapper o viene assorbito. Test di parità: per una matrice di filtri
  (browse, market, technical, country, region, steel, spec free/pro) stessi
  id, totali e flag prima/dopo, su fixture. Rollback: flag o revert della
  pagina; l'adapter resta inutilizzato senza danni.
- **Slice 3 — free-read e discovery sullo stesso contratto.** La vista free
  e `getProNetworkDiscoveryDirectory` passano dal contratto; si ritira
  `getFreeNetworkDirectory` limit-100 e `getFreeNetworkPagedDirectory` se
  nessun altro consumatore li usa (da verificare con grep locale: qui
  `search_code` era incompleto). Test: free non tocca M6, spec locked,
  discovery assente = degraded. Rollback: revert per-consumatore.
- **Slice 4 — ritiro strada legacy.** Via il fallback advanced con
  riconciliazione M6+browse+discovery e riordino locale dalla pagina;
  province/city diventano filtri `geo` del mode technical (M6 geo esiste
  già: `m6_search_network_geo`). Se compact/contratto fallisce: notice
  onesta, non lista diversa. Test: matrice filtri advanced, URL vecchi
  (`p`, `dpage`, `advanced=1`) mappati o reindirizzati dichiaratamente.
  Rollback: revert della pagina; è la slice con più superficie UI, va da sola.
- **Slice 5 (opzionale, separata) — RPC unica browse/technical.**
  Migrazione SQL con guard replicati e test di acceptance free/pro,
  parità contro l'adapter su dati staging prima del cutover, adapter tenuto
  come fallback dietro flag per un ciclo. Rollback: flag all'adapter.
  Non iniziare senza decisione esplicita (§6) e senza worker/Railway e
  staging in stato noto.

Fuori piano: producer directory e dashboard preview restano consumatori
separati finché il contratto v1 non è stabile; potranno adottare i tipi
`DirectoryCompany` senza cambiare sorgente.

## 5. Evoluzione della ricerca testuale (fase successiva)

Oggi: M6 usa `ilike '%q%'` su legal_name, trading_name, website_domain
(verificato nella migrazione); le altre RPC non sono state lette, quindi il
loro matching testuale è **non verificato** e va inventariato nella slice 1
leggendo le definizioni SQL.

Fase successiva, non nella prima slice: full-text Postgres (`tsvector` +
`ts_rank`, configurazione italiana) su nome, trading name, dominio, più
sinonimi di settore governati (es. tubi/tubifici, coils/lamiere — esempi da
validare con Hank, non dati), typo tolerance valutata solo se i volumi lo
richiedono. Vincoli: stesso perimetro RLS/entitlement per mode, ranking
dichiarato nel contratto (`text` diventa un criterio di ordine solo in browse,
mai mescolato in silenzio con persona/steel/spec), totali coerenti con il
filtro testuale. Prima di scriverla: metriche su query reali senza risultati
(oggi non disponibili in questa analisi).

## 6. Domande aperte per Hank

1. I mode espliciti in URL (`mode=spec|steel|technical|regional`) vanno bene,
   o preferisci che la UI continui a dedurli dai filtri come oggi?
2. Readiness/reachability/saved restano fuori dal contratto (raccomandato) o
   vuoi la card completa in una chiamata sola, accettando accoppiamento?
3. La strada legacy advanced si può ritirare (slice 4), o qualcuno la usa
   davvero per province/city?
4. Producer directory dentro il contratto in futuro, o superficie separata
   per sempre?
5. Slice 5 RPC unica: la vuoi come obiettivo, o l'adapter TypeScript basta
   finché le performance reggono?
6. Sinonimi di settore per la ricerca: hai una lista tua, o la costruiamo
   dalle query senza risultati?
7. Ordinamento browse: persona ordering resta il default, o a parità di
   filtri vuoi published sempre prima di discovered in modo dichiarato?

## 7. Rischi e non verificato

- Definizioni SQL delle RPC post-M6 non lette: guard, ordinamenti e matching
  testuale interni sono inferiti da chiamate, contratti validati e commenti.
- Consumatori reali di ogni funzione non enumerati (`search_code`
  incompleto): la slice 3 richiede grep locale prima di ritirare alcunché.
- Dati live, volumi, qualità geo/contatti, configurazione Supabase in
  produzione (RLS effettiva, cron, segreti), esiti run workflow, uso reale:
  non verificati, come nell'analisi del 16 dicembre.
- Performance: l'adapter non riduce le chiamate per pagina; se la latenza
  della prima schermata è il problema, serve la slice 5 o caching, non
  questo design da solo.
- La quota Actions di dicembre è esaurita (reset 2027-01-01): check PR prima
  del reset possono essere addebitati.

## 8. Non-obiettivi espliciti

- Nessun nuovo paese, nessuna nuova pipeline, nessuna modifica ai workflow
  `net-*` o ai moduli worker.
- Nessun cambio di schema nella slice 1 (e in nessuna slice prima della 5,
  che è opzionale e separata).
- Nessuna modifica a claim, verifica, pubblicazione, contatti o RFQ handoff.
- Nessuna unificazione dei profili azienda: questo contratto copre la lista
  directory, non `getNetworkProfile` / free profile / pro profile.
- Nessuna promessa di ranking "migliore": il contratto dichiara l'ordine,
  non lo giudica.
