import Link from "next/link";

import { CommercialSectionHeader } from "@/components/commercial-section-header";
import premium from "@/components/commercial-premium.module.css";
import { appRoutes } from "@/lib/routes";

// COMM-UX1A: a task-oriented entry point, not seven more permanent tabs.
const analysisGroups = [
  {
    title: "Prezzi e prodotti",
    description: "Verifica prezzi realmente offerti e trova articoli comparabili nello storico.",
    links: [
      { label: "Storico prezzi", href: appRoutes.commercial.priceIntelligence, detail: "Offerte, date e provenienza" },
      { label: "Product 360", href: appRoutes.commercial.products, detail: "Prodotti, norme, misure e quantità" },
    ],
  },
  {
    title: "Mercato e domanda",
    description: "Consulta evidenze operative e indicatori senza confondere fonti esterne e prezzi privati.",
    links: [
      { label: "Indicatori di mercato", href: appRoutes.commercial.marketIntelligence, detail: "Serie esterne e relative fonti" },
      { label: "Commercial Explorer", href: appRoutes.commercial.explorer, detail: "Filtri per prodotti, norme e ruoli" },
      { label: "Segnali di domanda", href: appRoutes.commercial.demand, detail: "Segnali documentati dal workspace" },
    ],
  },
  {
    title: "Opportunità e relazioni",
    description: "Individua occasioni da approfondire, mantenendo l'utente responsabile delle azioni.",
    links: [
      { label: "Riattivazione clienti", href: appRoutes.commercial.reengagement, detail: "Clienti e trattative da riprendere" },
      { label: "Conversione", href: appRoutes.commercial.conversion, detail: "Richieste, offerte e ordini" },
      { label: "Relazioni tra conversazioni", href: appRoutes.commercial.crossThreadRelationships, detail: "Connessioni supportate dalle fonti" },
    ],
  },
] as const;

export default function CommercialAnalysisPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-4 pb-8" data-testid="commercial-analysis-hub">
      <CommercialSectionHeader
        kicker="Ufficio commerciale · Analisi"
        title="Analisi per decidere"
        description="Parti dalla domanda commerciale, poi apri lo strumento adatto. Fonti e autorizzazioni restano quelle dei dati originali."
        backHref={appRoutes.commercial.home}
        backLabel="← Richieste d'offerta"
      />
      <div className="grid gap-3 lg:grid-cols-3">
        {analysisGroups.map((group) => (
          <section key={group.title} className={"min-w-0 border border-[#bfd0c5] bg-white p-4 " + premium.listSurface}>
            <h2 className="text-base font-bold tracking-tight text-[#0f2e23]">{group.title}</h2>
            <p className="mt-1 min-h-10 text-xs leading-relaxed text-[#52685b]">{group.description}</p>
            <ul className="mt-3 space-y-2">
              {group.links.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className={"flex min-h-[3.25rem] items-center justify-between gap-2 px-3 py-2.5 " + premium.analysisLinkCard + " focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#175640]"}
                  >
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-[#143f30]">{link.label}</span>
                      <span className="block text-xs leading-4 text-[#5c7063]">{link.detail}</span>
                    </span>
                    <span aria-hidden="true" className="shrink-0 text-[#175640]">→</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <p className="rounded-lg border border-dashed border-[#c9dccf] bg-white/70 px-3 py-2.5 text-xs text-[#52685b]">
        L&apos;analisi non invia offerte, non pubblica richieste nel Marketplace e non crea automaticamente relazioni CRM.
      </p>
    </div>
  );
}