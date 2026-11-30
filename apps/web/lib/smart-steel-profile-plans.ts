/**
 * SSP1.B — Public MARKETING prototype only.
 *
 * These figures are hypothesis prices, NOT a billing price book and NOT grants
 * of company profile rights, Network PRO, RFQ or Marketplace entitlements.
 * The existing manual company profile remains free for authorized admins.
 */
export const SMART_STEEL_PROFILE_PLANS = [
  {
    key: "end_user",
    label: "Utilizzatore",
    shortLabel: "Acquisto",
    kicker: "Acquisti industriali",
    heading: "Il tuo profilo resta gratuito.",
    description:
      "Presenta l'azienda e le tue attività industriali. Non serve un abbonamento Profile+ per essere un utilizzatore.",
    annualFromEuro: null,
    plusName: null,
    freeFeatures: [
      "Rivendicazione e gestione del profilo aziendale",
      "Attività, contatti e sedi aziendali consentiti",
      "Informazioni tecniche di base già disponibili",
    ],
    plusFeatures: [],
  },
  {
    key: "processor_service_provider",
    label: "Terzista",
    shortLabel: "Lavorazioni",
    kicker: "Servizi industriali",
    heading: "Fai capire come lavori l'acciaio.",
    description:
      "Saldatura, taglio, piegatura, carpenteria: i dati essenziali restano gratuiti, gli strumenti avanzati ti aiuteranno a organizzarli.",
    annualFromEuro: 29,
    plusName: "Servizi+",
    freeFeatures: [
      "Sedi, lavorazioni e capacità industriali di base",
      "Prodotti e materiali trattati, dichiarati manualmente",
      "Contatti e richieste di pubblicazione governate",
    ],
    plusFeatures: [
      "Schede lavorazione con parametri tecnici più dettagliati",
      "Importazione e aggiornamento di più lavorazioni",
      "Controllo della completezza dei servizi dichiarati",
    ],
  },
  {
    key: "trader_distributor",
    label: "Commerciante",
    shortLabel: "Stock",
    kicker: "Commercio e magazzini",
    heading: "Aggiorna lo stock senza ripartire da zero.",
    description:
      "Mostra la tua gamma e compila manualmente le disponibilità gratuitamente. Stock+ sarà pensato per chi gestisce aggiornamenti frequenti.",
    annualFromEuro: 59,
    plusName: "Stock+",
    freeFeatures: [
      "Famiglie di prodotto e sedi di magazzino",
      "Inserimento manuale di stock, arrivi e specifiche",
      "Bozze e pubblicazione secondo lo stato del profilo",
    ],
    plusFeatures: [
      "Import CSV e aggiornamento massivo delle disponibilità",
      "Riconciliazione dei codici prodotto e delle varianti",
      "Segnalazioni dei dati da aggiornare o verificare",
    ],
  },
  {
    key: "producer",
    label: "Produttore",
    shortLabel: "Produzione",
    kicker: "Gamma e impianti",
    heading: "Una gamma produttiva leggibile, non solo un PDF.",
    description:
      "Norme, gradi, dimensioni e capacità manuali sono già gestibili. Produzioni+ studia come trasformare cataloghi complessi in dati aggiornabili.",
    annualFromEuro: 99,
    plusName: "Produzioni+",
    freeFeatures: [
      "Gamma manuale con norme, gradi e range dimensionali",
      "Sedi produttive, capacità e certificazioni dichiarate",
      "Stock e programmazione con i flussi già disponibili",
    ],
    plusFeatures: [
      "Elaborazione assistita di cataloghi in batch, con limiti",
      "Aggiornamento coordinato di più impianti e prodotti",
      "Report di coerenza e copertura della gamma tecnica",
    ],
  },
] as const;

export type SmartSteelProfileRole = (typeof SMART_STEEL_PROFILE_PLANS)[number]["key"];

export const SMART_STEEL_PROFILE_FREE_CONTRACT = {
  claimIsFree: true,
  managementIsFree: true,
  manualProductAndStockIsFree: true,
  networkProIncluded: false,
  purchasable: false,
  pricingStatus: "hypothesis",
} as const;
