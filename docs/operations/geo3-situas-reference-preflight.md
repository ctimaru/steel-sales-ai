# GEO3 — SITUAS 26 dicembre 2026: preflight e ripristino

## Stato e uso

`geo3-situas-reference-preflight.sql` è una query **soltanto SELECT**, da
eseguire in lettura sul database target prima di registrare il cambiamento
OPS1. Non è una migrazione e non è un'autorizzazione APPLY. Non esporta
identità aziendali, fonti aziendali o dati di contatto. Restituisce una
ricevuta con `apply:false`, confronto del riferimento e contatori di impatto.
Se cambia uno dei digest o compare un nuovo perimetro storico non collegato,
ripetere la qualificazione sul nuovo stato; non cambiare la soglia.

- Riferimento precedente: XLSX ISTAT, 2026-02-21.
- Riferimento proposto: [SITUAS report 61, 2026-12-26](https://situas.istat.it/web/#/home/piu-consultati?id=61&dateFrom=2026-12-26), export CSV ufficiale UTF-8 BOM, SHA-256 `7c690fc2e56117195a4bcc84a12016e9f1b8c647f100b303135b33842ba117e4`.
- Il manifesto delle 27 variazioni è incorporato per codice, denominazione e sigla esatte; **non** è un elenco di alias ammessi. La sigla SU riguarda i 24 comuni del Sulcis Iglesiente identificati dal codice 119, non il precedente Sud Sardegna o ogni comune in Sardegna. Sanluri resta VS. Vedi [DPR 183/2026](https://www.gazzettaufficiale.it/eli/id/2026/10/13/26G00198/sg).
- I digest MD5 di confronto riguardano cinque campi pubblici ordinati per codice (codice, comune, sigla, regione, provincia); sono controlli di uguaglianza e non sostituiscono il pin SHA-256 del CSV.
- La proiezione `prospective` conserva la chiave e la regione, aggiorna esclusivamente le 27 coppie reali e la provenienza dell'intero riferimento. `restored` ricostruisce il precedente stato in memoria; confronto bidirezionale `EXCEPT ALL` di tutte le colonne, inclusi normalizzazione, data, URL e timestamp originale. Nessuna tabella temporanea o UPDATE nella query.

## Riscontro del 27 dicembre (preflight, non migrazione)

- 7.894/7.894 righe, 20 regioni, 27/27 immagini precedenti esatte; **0** disallineamenti di normalizzazione/provenienza.
- Digest riferimento precedente `bde03e759770e8dd9cf2fd226efd153d`, proiezione `cd6bb60bd6af5cea97327fb22ab245ea`: coincide con la ricostruzione indipendente del CSV ufficiale.
- 0 differenze al ripristino simulato, 0 collisioni inter-codice tra nuove coppie e vecchie coppie.
- 21 routine SQL individuate, digest definizioni `41786aca3992bc75c23811eed4008ad4`. Non basta contare i nomi; tutte le definizioni devono coincidere prima della prossima qualificazione.
- 0 revisioni impianto, 0 evidenze candidate, 0 evidenze provvisorie, 0 impianti attivi con i tre nomi precedenti, 0 candidature discovery con le esatte coppie prima/dopo. 1 osservazione e 1 riga ledger storiche (Masainas/CI, codice 119010), legate alla stessa azienda e a un impianto attivo. **Conservarle integralmente**, non rettificare il testo originario o l'audit. Nessun record storico pendente nel perimetro rilevato; il dato può cambiare.
- Non è provato che gli errori ISTAT dei crawler provengano da queste 27 coppie. La diagnostica del worker è separata.

## Contratti da preservare nella migrazione candidata

| Famiglia | Routine | Vincolo |
|---|---|---|
| Riferimento e conteggi | netux3a_activate_istat_import, netux3_geographic_backlog_impl, crawl_it64_geographic_scale_snapshot, net_geo3_national_evidence_cycle, net_geo3b_official_text_cycle | Chiave e regioni invarianti; data e fonte autentiche; nessun ritorno silenzioso a un riferimento anteriore. |
| Acquisizione/record | crawl_it4_match_municipality, net_geo3b_contact_record, net_it_piemonte2_contact_record, netux3a_stage_facility_match_impl, netux3b_stage_geo_core, netcompact4b_stage_canonical_geo, neteima2_stage_provisional_geo | Continua a richiedere la coppia letterale corrente, non ammettere alias storici come nuova evidenza. La provenienza osservata resta intatta. |
| Ammissione/pubblicazione e review | net_it_region_auto3_evidence_geo_publish, net_it_region_auto3_postal_publish, net_it_region_geo_auto_publish, net_it_region_official_text_geo_publish, netux3a_decide_facility_match_impl, netux3b_check_istat_before_publish, netux3a_reconciliation_queue_impl | Nessun allargamento di gate o rivalutazione distruttiva di evidenze già pubblicate. Trattenere le eventuali evidenze pendenti con vecchie coppie per nuova revisione documentale. |
| Ricerca | m6_search_network_geo, m6_network_geo_facets | I risultati correnti usano codice/denominazione corrente; non mutare le località storiche degli impianti. Verificare che gli impianti già visibili restino tali e nessun nuovo risultato sfrutti una coincidenza non documentata. |

## Guardie di rilascio ancora richieste

1. Il vincolo `network_it_istat_import_batches_source_url_check` ammette soltanto il permalink XLSX; non falsificare l'origine del CSV. L'attuale `netux3a_activate_istat_import` può sovrascrivere il riferimento con un batch precedente non ancora attivato. La migrazione candidata dovrà conservare il percorso legacy consentito ma impedire downgrade e accettare il solo nuovo pacchetto ufficiale esplicitamente ammesso.
2. Archiviare lo snapshot precedente di tutte le 27 coppie con codice, data, fonte e valori precedenti, non come alias generalizzato. Mantenere separati valori storici e denotazioni correnti. Per una nuova evidenza con denominazione o sigla superata, richiedere riscontro documentale e non sostituire automaticamente il testo.
3. Preparare migrazione transazionale e ripristino protetti OPS1. Rieseguire questo preflight all'esatta revisione; preservare la catena già pubblicata. Validare piena copertura, integrità referenziale, nessun cambio delle 21 routine senza revisione, proprietà/ACL, e rollback su database isolato con dati di riferimento pubblici e fixture sintetiche. Un ripristino in produzione deve bloccare se nel frattempo sono entrate nuove evidenze dipendenti dal nuovo riferimento.
4. Registrare e qualificare esclusivamente il pacchetto autorizzato nel runner OPS1; PLAN e APPLY restano separati. La ricevuta qui non abilita automaticamente nulla. Verificare post-installazione fonte, conteggi, denominazioni nuove, storico e controlli negativi (es. Sanluri/SU, codice distinto Camagna/AL), senza pubblicazioni o riattivazioni di crawler.

Non modificare la policy AUTO3, SEED1, i limiti, i contatti o i dati aziendali.
