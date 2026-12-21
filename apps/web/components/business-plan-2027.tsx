import type { BusinessPlanLocale } from "@/lib/business-plan-locale";
import { calculatePlan2027, plan2027Scenarios } from "@/lib/business-plan-2027";

const copy = {
  it: {
    badge: "BUSINESS PLAN · DICEMBRE 2026",
    title: "La piattaforma intelligente per la filiera dell’acciaio",
    intro: "Smart Steel Sales è una piattaforma digitale in sviluppo che aiuta le aziende siderurgiche a trovare informazioni, individuare partner commerciali e organizzare acquisti e vendite.",
    founder: "Il progetto nasce dall’esperienza di Claudiu Timaru, fondatore con quattro anni di attività nella vendita di tubi in acciaio. Il lancio è previsto nel 2027, partendo dall’Italia e dai tubi, con una prospettiva europea.",
    stage: "Stato del progetto",
    stageBody: "Il Network, gli strumenti tecnici e i flussi commerciali sono in sviluppo e progressiva verifica. L’esperienza completa dalla richiesta all’ordine e la disponibilità delle singole funzioni devono essere verificate prima di presentarle come operative.",
    problem: "Il problema",
    problemBody: "Richieste, offerte, specifiche e relazioni commerciali sono spesso distribuite tra email, fogli di calcolo, gestionali e persone. Ricostruire una trattativa, individuare un fornitore e confrontare le proposte richiede tempo.",
    solution: "Tre aree, un percorso",
    pillars: [
      ["Strumenti tecnici e School", "Calcoli, informazioni e contenuti per orientarsi tra prodotti e normative."],
      ["Network industriale", "Ricerca di produttori, distributori, terzisti e utilizzatori, dall’Italia verso l’Europa."],
      ["Ufficio commerciale intelligente", "Distinte, ricerca fornitori, richieste di offerta e gestione delle trattative."],
    ],
    exampleTitle: "Dalla richiesta alla decisione",
    example: "Un’azienda descrive i tubi che cerca, con dimensioni, qualità e quantità. La piattaforma punta a organizzare la distinta, individuare fornitori compatibili, preparare le richieste e aiutare a confrontare le risposte. Le funzioni e la copertura effettiva restano soggette a verifica.",
    business: "Modello di business",
    businessBody: "Accesso gratuito controllato per favorire l’utilizzo e la crescita del Network. I ricavi iniziali sono ipotizzati da abbonamenti PRO modulari e servizi. Prezzi e pacchetti sono da validare. In seguito si potranno valutare commissioni marketplace e pagamenti tramite partner autorizzati.",
    partner: "Collaborazione e investimento",
    partnerBody: "Il progetto è aperto a collaborazioni industriali e tecnologiche per prodotto, distribuzione e accesso ai clienti. Un’eventuale partecipazione nel capitale sarà valutata con il partner. Importo, valutazione e condizioni non sono deliberati.",
    plan: "Costi e fabbisogno · primi 12 mesi",
    assumption: "Scenari illustrativi elaborati a dicembre 2026, non preventivi, costi rilevati o impegni di spesa. Importi in euro, al netto IVA. Le risorse, i fornitori e i volumi effettivi sono da verificare.",
    rows: ["Infrastruttura, email e servizi", "Sviluppo esterno", "Network e attività commerciali", "Amministrazione ordinaria"],
    monthly: "Totale mensile ipotizzato",
    annual: "Costi ricorrenti per 12 mesi",
    setup: "Avvio una tantum, inclusi costituzione e consulenze",
    subtotal: "Totale prima della riserva",
    reserve: "Riserva imprevisti 10%",
    total: "Fabbisogno lordo illustrativo",
    lean: "Essenziale",
    accelerated: "Con sviluppo accelerato",
    exclusions: "Entrambi gli scenari assumono zero compenso al founder, nessun dipendente e nessun ricavo. Non includono imposte sul reddito, contributi o compensi del founder, costi di personale, IVA non recuperabile, spese legali straordinarie e costi aggiuntivi legati a crescita, AI o pagamenti. Non rappresentano un preventivo sufficiente per impegnare capitale.",
    funding: "Il fabbisogno netto dipende da costi effettivi e tempi di cassa, disponibilità iniziali, ricavi incassati e contributi effettivamente ottenuti. In assenza di questi dati, i totali sono simulazioni lorde, non una richiesta di investimento approvata. Il lavoro e le risorse eventualmente offerti da un partner vanno valorizzati e concordati separatamente.",
    source: "Riferimenti pubblici per i servizi, da verificare rispetto a piani, utilizzo e condizioni commerciali effettive",
    roadmap: "Tappe proposte per il 2027",
    timeline: [
      ["Primo trimestre", "Consolidare il percorso commerciale, verificare gli strumenti tecnici e il Network, definire struttura societaria, costi e condizioni PRO."],
      ["Secondo trimestre", "Preparare il lancio italiano con accesso controllato, materiali di presentazione e supporto. Raccogliere riscontri reali dagli utenti che aderiscono."],
      ["Terzo trimestre", "Misurare utilizzo, richieste e risposte, migliorare attivazione e offerta PRO. Sviluppare le partnership compatibili con le priorità del prodotto."],
      ["Quarto trimestre", "Valutare risultati e sostenibilità, decidere l’espansione europea e definire le priorità successive del marketplace."],
    ],
    timelineNote: "Sequenza indicativa, non date di rilascio o risultati garantiti. Le fasi dipendono da disponibilità, verifiche e decisioni del founder.",
  },
  en: {
    badge: "BUSINESS PLAN · DECEMBER 2026",
    title: "An intelligent platform for the steel value chain",
    intro: "Smart Steel Sales is a digital platform in development that helps steel companies find information, identify business partners and organize buying and selling activities.",
    founder: "The project draws on the experience of founder Claudiu Timaru, who has spent four years selling steel tubes. Launch is planned for 2027, beginning with Italy and steel tubes, with a European perspective.",
    stage: "Project stage",
    stageBody: "The Network, technical tools and commercial workflows are under development and progressive verification. The full request-to-order journey and availability of individual functions must be checked before being presented as operational.",
    problem: "The problem",
    problemBody: "Requests, offers, specifications and commercial relationships are often spread across email, spreadsheets, business systems and individuals. Reconstructing a deal, finding a supplier and comparing offers takes time.",
    solution: "Three areas, one journey",
    pillars: [
      ["Technical tools and School", "Calculations, information and educational content about products and standards."],
      ["Industrial Network", "Search for producers, distributors, processors and industrial buyers, starting in Italy and expanding across Europe."],
      ["Intelligent commercial workspace", "Bills of materials, supplier discovery, requests for quotation and deal management."],
    ],
    exampleTitle: "From request to decision",
    example: "A company describes the tubes it needs, including dimensions, grade and quantity. The platform aims to organize a bill of materials, identify compatible suppliers, prepare requests and help compare responses. Features and actual coverage remain subject to verification.",
    business: "Business model",
    businessBody: "Controlled free access supports adoption and Network growth. Initial revenue is expected from modular PRO subscriptions and services. Prices and packages require market validation. Marketplace fees and payments through authorized partners may be considered later.",
    partner: "Partnership and investment",
    partnerBody: "The project welcomes discussions with industrial and technology partners who can support product development, distribution and customer access. A possible equity investment can be evaluated together. Amount, valuation and terms have not been approved.",
    plan: "Costs and funding · first 12 months",
    assumption: "Illustrative scenarios prepared in December 2026, not quotes, actual expenses or spending commitments. Amounts in euros excluding VAT. Actual resources, suppliers and volumes require verification.",
    rows: ["Infrastructure, email and services", "External development", "Network and commercial activities", "Routine administration"],
    monthly: "Assumed monthly total",
    annual: "Recurring costs for 12 months",
    setup: "One-time setup, including incorporation and advice",
    subtotal: "Total before contingency",
    reserve: "10% contingency",
    total: "Illustrative gross funding need",
    lean: "Lean",
    accelerated: "Accelerated development",
    exclusions: "Both scenarios assume no founder compensation, employees or revenue. They exclude income taxes, founder contributions or compensation, employee costs, irrecoverable VAT, extraordinary legal costs and additional costs from growth, AI or payments. They are not sufficient quotations on which to commit capital.",
    funding: "Net funding depends on actual costs and cash timing, opening cash, collected revenue and grants actually received. Without those inputs, totals are gross illustrations, not an approved investment ask. A partner’s work and resources require separate valuation and agreement.",
    source: "Public service references, subject to actual plans, usage and commercial conditions",
    roadmap: "Proposed 2027 milestones",
    timeline: [
      ["First quarter", "Consolidate the commercial journey, verify technical tools and the Network, define the company structure, costs and PRO terms."],
      ["Second quarter", "Prepare the Italian launch with controlled access, presentation materials and support. Gather feedback from participating users."],
      ["Third quarter", "Measure usage, requests and responses, improve activation and the PRO offering. Develop partnerships aligned with product priorities."],
      ["Fourth quarter", "Review results and sustainability, decide on European expansion and define the next marketplace priorities."],
    ],
    timelineNote: "Indicative sequence, not guaranteed release dates or outcomes. Phases depend on resources, verification and founder decisions.",
  },
} as const;

export function BusinessPlan2027({ locale, details = false }: { locale: BusinessPlanLocale; details?: boolean }) {
  const c = copy[locale];
  const money = (value: number) => new Intl.NumberFormat(locale === "it" ? "it-IT" : "en-GB", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(value);
  const results = plan2027Scenarios.map((scenario) => calculatePlan2027(scenario.monthly, scenario.oneOff, scenario.contingencyPercent));

  return (
    <div className="space-y-5">
      <section className="rounded-3xl bg-[#123d34] p-6 text-white sm:p-8">
        <p className="text-xs font-bold tracking-wider text-[#b8d7cb]">{c.badge}</p>
        <h1 className="mt-3 max-w-4xl text-2xl font-semibold sm:text-3xl">{c.title}</h1>
        <p className="mt-4 max-w-4xl text-sm leading-7 text-[#e2eee9]">{c.intro}</p>
        <p className="mt-3 max-w-4xl text-sm leading-7 text-[#e2eee9]">{c.founder}</p>
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        {[[c.stage, c.stageBody], [c.problem, c.problemBody]].map(([title, body]) => (
          <article key={title} className="rounded-2xl border border-[#dce2df] bg-white p-5">
            <h2 className="text-lg font-semibold text-[#173f35]">{title}</h2>
            <p className="mt-2 text-sm leading-6 text-[#52615b]">{body}</p>
          </article>
        ))}
      </section>

      <section className="rounded-2xl border border-[#dce2df] bg-white p-5 sm:p-6">
        <h2 className="text-lg font-semibold text-[#173f35]">{c.solution}</h2>
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          {c.pillars.map(([title, body]) => (
            <article key={title} className="rounded-xl bg-[#f2f6f4] p-4">
              <h3 className="text-sm font-semibold text-[#173f35]">{title}</h3>
              <p className="mt-2 text-sm leading-6 text-[#52615b]">{body}</p>
            </article>
          ))}
        </div>
        <h3 className="mt-5 text-sm font-semibold text-[#173f35]">{c.exampleTitle}</h3>
        <p className="mt-2 text-sm leading-6 text-[#52615b]">{c.example}</p>
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        {[[c.business, c.businessBody], [c.partner, c.partnerBody]].map(([title, body]) => (
          <article key={title} className="rounded-2xl border border-[#dce2df] bg-white p-5">
            <h2 className="text-lg font-semibold text-[#173f35]">{title}</h2>
            <p className="mt-2 text-sm leading-6 text-[#52615b]">{body}</p>
          </article>
        ))}
      </section>

      {details ? (
        <section className="rounded-2xl border border-[#dce2df] bg-white p-5 sm:p-6">
          <h2 className="text-xl font-semibold text-[#173f35]">{c.plan}</h2>
          <p className="mt-2 text-sm leading-6 text-[#52615b]">{c.assumption}</p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead><tr className="border-b border-[#dce2df] text-[#173f35]"><th className="p-2" scope="col">{locale === "it" ? "Voce" : "Item"}</th><th className="p-2 text-right" scope="col">{c.lean}</th><th className="p-2 text-right" scope="col">{c.accelerated}</th></tr></thead>
              <tbody>
                {c.rows.map((label, index) => <tr key={label} className="border-b border-[#edf1ef]"><th scope="row" className="p-2 font-normal text-[#52615b]">{label} / {locale === "it" ? "mese" : "month"}</th>{plan2027Scenarios.map((s) => <td key={s.id} className="p-2 text-right">{money(s.monthly[index])}</td>)}</tr>)}
                {([[c.monthly, "monthlyTotal"], [c.annual, "annualOperating"], [c.setup, "oneOff"], [c.subtotal, "subtotal"], [c.reserve, "contingency"], [c.total, "total"]] as const).map(([label, key]) => <tr key={key} className="border-b border-[#edf1ef]"><th scope="row" className="p-2 font-semibold text-[#173f35]">{label}</th>{results.map((result, index) => <td key={plan2027Scenarios[index].id} className="p-2 text-right">{money(result[key])}</td>)}</tr>)}
              </tbody>
            </table>
          </div>
          <p className="mt-4 text-sm leading-6 text-[#52615b]">{c.exclusions}</p>
          <p className="mt-3 text-sm leading-6 text-[#52615b]">{c.funding}</p>
          <p className="mt-4 text-xs leading-5 text-[#52615b]">{c.source} · <a className="underline" href="https://vercel.com/pricing" target="_blank" rel="noreferrer">Vercel</a> · <a className="underline" href="https://supabase.com/pricing" target="_blank" rel="noreferrer">Supabase</a> · <a className="underline" href="https://resend.com/pricing" target="_blank" rel="noreferrer">Resend</a></p>
        </section>
      ) : null}

      <section className="rounded-2xl border border-[#dce2df] bg-white p-5 sm:p-6">
        <h2 className="text-xl font-semibold text-[#173f35]">{c.roadmap}</h2>
        <div className="mt-4 grid gap-3 md:grid-cols-2">{c.timeline.map(([period, body]) => <article key={period} className="rounded-xl bg-[#f2f6f4] p-4"><h3 className="text-sm font-semibold text-[#173f35]">{period}</h3><p className="mt-2 text-sm leading-6 text-[#52615b]">{body}</p></article>)}</div>
        <p className="mt-4 text-xs leading-5 text-[#52615b]">{c.timelineNote}</p>
      </section>
    </div>
  );
}
