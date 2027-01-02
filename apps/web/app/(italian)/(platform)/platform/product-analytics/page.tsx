import Link from "next/link";
import { appRoutes } from "@/lib/routes";

import { ProductAnalyticsDashboard } from "@/components/product-analytics-dashboard";
import { getAdminCompanyClaimQueue } from "@/lib/company-claims";
import { getPlatformAnalyticsSnapshot } from "@/lib/platform-product-analytics";
import { getRegistrationQueue, requirePlatformSuperadmin } from "@/lib/platform-admin";

export const dynamic = "force-dynamic";

export default async function PlatformProductAnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>;
}) {
  await requirePlatformSuperadmin();
  const { range } = await searchParams;
  const [snapshot, activation, claims] = await Promise.all([
    getPlatformAnalyticsSnapshot(range),
    Promise.all([
      getRegistrationQueue(null, null),
      getRegistrationQueue("approved", null),
      getRegistrationQueue("activated", null),
    ]).then(([all, approved, activated]) => ({
      total: all.total,
      approved: approved.total,
      activated: activated.total,
      last7d: all.summary.activated_last_7d,
      ready: all.summary.ready_activation,
    })).catch(() => null),
    Promise.all([
      getAdminCompanyClaimQueue("requested"),
      getAdminCompanyClaimQueue("under_review"),
      getAdminCompanyClaimQueue("approved"),
    ]).then(([requested, inReview, approved]) => ({
      requested: requested.total,
      inReview: inReview.total,
      approved: approved.total,
    })).catch(() => null),
  ]);

  const inviteClicks = snapshot.ingestion.state === "receiving"
    ? (snapshot.events.find((event) => event.name === "company_pilot_invite_click")?.count ?? 0)
    : null;

  return (
    <div className="mx-auto max-w-[1500px] space-y-4">
      <div className="flex flex-wrap justify-end">
        <Link href={appRoutes.platform.feedInsights} className="inline-flex min-h-11 items-center rounded-xl border border-[#c7d8ce] bg-white px-4 text-sm font-semibold text-[#175640] hover:bg-[#f1f7f3] focus-visible:outline-2 focus-visible:outline-offset-2">
          DASH-FEED7 · Engagement e retention →
        </Link>
      </div>
      <ProductAnalyticsDashboard snapshot={snapshot} />
      <section aria-labelledby="claim1b-acquisition" className="rounded-3xl border border-[#dce2df] bg-white p-5 sm:p-6">
        <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#1a5144]">COMPANY-CLAIM1.B · Acquisizione aziende</p>
        <h2 id="claim1b-acquisition" className="mt-2 text-xl font-semibold text-[#173f35]">Dall’interesse alla gestione del profilo</h2>
        <p className="mt-2 text-xs leading-5 text-[#52615b]">
          I clic sugli inviti provengono da Analytics e seguono il periodo selezionato.
          I claim sono invece conteggi attuali della coda Supabase: non sono attribuiti
          ai clic e non rappresentano conversioni della stessa coorte.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {([
            ["Clic per richiedere un invito", inviteClicks, "Analytics, periodo selezionato"],
            ["Claim richiesti", claims?.requested ?? null, "Coda attuale"],
            ["Claim in revisione", claims?.inReview ?? null, "Coda attuale"],
            ["Claim approvati", claims?.approved ?? null, "Coda attuale"],
          ] as const).map(([label, count, source]) => (
            <div key={label} className="rounded-xl border border-[#dfe8e2] bg-[#f8faf9] p-4">
              <p className="text-2xl font-bold tabular-nums text-[#174b37]">{count === null ? "—" : count.toLocaleString("it-IT")}</p>
              <p className="mt-1 text-xs font-semibold text-[#52615b]">{label}</p>
              <p className="mt-1 text-[11px] text-[#718078]">{source}</p>
            </div>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap gap-3 text-xs font-semibold">
          <Link href="/platform/company-acquisition" className="text-[#175640] underline underline-offset-4">Gestisci inviti e priorità</Link>
          <Link href="/platform/company-claims" className="text-[#175640] underline underline-offset-4">Apri coda claim</Link>
          <Link href="/platform/registrations" className="text-[#175640] underline underline-offset-4">Apri registrazioni</Link>
        </div>
        <p className="mt-3 text-xs text-[#718078]">
          Un clic sul link email non prova l’invio o la ricezione di una richiesta.
          La registrazione resta su invito finché è attivo il gate legale.
        </p>
      </section>
      <section aria-labelledby="ssp1c-profile-plan-metrics" className="rounded-3xl border border-[#dce2df] bg-white p-5 sm:p-6">
        <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#1a5144]">SSP1.C · Smart Steel Profile</p>
        <h2 id="ssp1c-profile-plan-metrics" className="mt-2 text-xl font-semibold text-[#173f35]">
          Interesse per i piani Profile+
        </h2>
        <p className="mt-2 max-w-4xl text-xs leading-5 text-[#52615b]">
          Fonte: eventi Vercel Analytics aggregati, nel periodo selezionato. Rilevazione soltanto con consenso analytics valido.
          Le selezioni indicano ruoli <strong>esplorati da visitatori</strong>, non il ruolo verificato di un&apos;azienda.
          Ricerca e avvio claim vengono attribuiti al piano solo dopo un clic esplicito su
          &laquo;Cerca e rivendica gratis&raquo;, nella stessa pagina e per un massimo di 15 minuti.
        </p>
        {snapshot.profilePlanAnalytics.state === "unavailable" ? (
          <p role="status" className="mt-4 rounded-xl border border-[#ead9ba] bg-[#fff9ef] px-4 py-3 text-xs leading-5 text-[#865b27]">
            {snapshot.profilePlanAnalytics.note}
          </p>
        ) : null}
        <div className="mt-4 rounded-2xl border border-[#d7e5da] bg-[#f0f7f1] p-4">
          <p className="text-2xl font-bold tabular-nums text-[#164b34]">
            {snapshot.profilePlanAnalytics.sectionViews === null
              ? "—"
              : snapshot.profilePlanAnalytics.sectionViews.toLocaleString("it-IT")}
          </p>
          <p className="mt-1 text-xs font-semibold text-[#315843]">Visualizzazioni misurate della sezione</p>
          <p className="mt-1 text-[11px] leading-5 text-[#61776a]">La sezione entra nel viewport; non sono visitatori unici né tutte le visite senza consenso.</p>
        </div>
        <div className="mt-4 overflow-x-auto rounded-xl border border-[#dde8df]">
          <table className="w-full min-w-[690px] text-left text-xs">
            <thead className="bg-[#edf4ee] text-[#365745]">
              <tr>
                <th scope="col" className="px-4 py-3 font-semibold">Profilo esplorato</th>
                <th scope="col" className="px-3 py-3 text-right font-semibold">Selezioni ruolo</th>
                <th scope="col" className="px-3 py-3 text-right font-semibold">Interesse Profile+</th>
                <th scope="col" className="px-3 py-3 text-right font-semibold">CTA claim gratis</th>
                <th scope="col" className="px-3 py-3 text-right font-semibold">Ricerche</th>
                <th scope="col" className="px-4 py-3 text-right font-semibold">Avvii claim</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e7eee8]">
              {snapshot.profilePlanAnalytics.roles.map((row) => (
                <tr key={row.key} className="text-[#244735]">
                  <th scope="row" className="whitespace-nowrap px-4 py-3 font-semibold">{row.label}</th>
                  {([row.selections, row.planInterest, row.freeClaimCtas, row.searches, row.claimStarts] as const).map((count, index) => (
                    <td key={index} className="px-3 py-3 text-right tabular-nums">
                      {count === null ? "—" : count.toLocaleString("it-IT")}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-4 text-xs leading-5 text-[#61776a]">
          {snapshot.profilePlanAnalytics.note} Non usare questi conteggi per calcolare tassi di conversione individuali:
          uno stesso browser può selezionare più ruoli o ripetere una ricerca. L&apos;avvio claim è un clic
          verso la registrazione, <strong>non</strong> un claim approvato, una registrazione attivata o una vendita.
          La richiesta di informazioni apre soltanto una bozza email, non prova un messaggio inviato.
        </p>
      </section>
      <section aria-labelledby="real-company-activation" className="rounded-3xl border border-[#dce2df] bg-white p-5 sm:p-6">
        <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#1a5144]">CALC-UX3.7 · Fonte canonica Supabase</p>
        <h2 id="real-company-activation" className="mt-2 text-xl font-semibold text-[#173f35]">Registrazioni e attivazioni aziendali reali</h2>
        <p className="mt-2 text-xs leading-5 text-[#52615b]">
          Conteggi dello stato attuale delle pratiche aziendali, indipendenti dai clic Analytics e dal periodo 24h/7g/30g.
          Le attivazioni degli ultimi 7 giorni sono una misura distinta. Nessuna attribuzione individuale al calcolatore.
        </p>
        {activation === null ? (
          <p role="status" className="mt-4 rounded-xl bg-[#fff5ec] p-4 text-sm text-[#865320]">
            Stato registrazioni non disponibile: impossibile leggere la coda canonica. Nessun valore zero viene ipotizzato.
          </p>
        ) : (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            {([
              ["Pratiche totali", activation.total],
              ["Approvate, non attivate", activation.approved],
              ["Attivate totali", activation.activated],
              ["Attivate negli ultimi 7 giorni", activation.last7d],
              ["Da attivare", activation.ready],
            ] as const).map(([label, value]) => (
              <div key={label} className="rounded-xl border border-[#dfe8e2] bg-[#f8faf9] p-4">
                <p className="text-2xl font-bold tabular-nums text-[#174b37]">{value.toLocaleString("it-IT")}</p>
                <p className="mt-1 text-xs font-semibold text-[#52615b]">{label}</p>
              </div>
            ))}
          </div>
        )}
        {activation !== null ? (
          <div className="mt-5 border-t border-[#e0e8e3] pt-4">
            <h3 className="text-sm font-bold text-[#173f35]">Priorità operative · acquisizione → attivazione</h3>
            <p className="mt-1 text-xs leading-5 text-[#66736e]">
              Indicazioni basate sulla coda attuale, non su attribuzione utenti o tassi di conversione fra sistemi.
            </p>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <div className="rounded-xl border border-[#dfe8e2] bg-[#f8faf9] p-4">
                <p className="text-sm font-bold text-[#174b37]">
                  {activation.ready > 0 ? "Attivazioni da completare" : "Nessuna attivazione in attesa"}
                </p>
                <p className="mt-1 text-xs text-[#52615b]">
                  {activation.ready > 0
                    ? `${activation.ready} pratiche pronte richiedono un intervento operativo.`
                    : "La coda non segnala pratiche pronte per l'attivazione."}
                </p>
                <Link href="/platform/registrations?status=approved"
                  className="mt-3 inline-flex min-h-11 items-center text-xs font-bold text-[#176647] underline underline-offset-4">
                  Apri pratiche approvate →
                </Link>
              </div>
              <div className="rounded-xl border border-[#dfe8e2] bg-[#f8faf9] p-4">
                <p className="text-sm font-bold text-[#174b37]">Monitoraggio acquisizione</p>
                <p className="mt-1 text-xs text-[#52615b]">
                  {snapshot.calculatorFunnelQuality.state === "unavailable"
                    ? "I dati Web Analytics non sono affidabili: verifica la raccolta prima di dedurre tendenze."
                    : snapshot.calculatorFunnelQuality.state === "awaiting_events"
                      ? "Nessun evento del nuovo funnel rilevato nel periodo: controlla consenso, traffico e rilascio."
                      : "Eventi del calcolatore osservati. Confronta i trend nel tempo; registrazioni e attivazioni restano indipendenti."}
                </p>
                <Link href="/platform/registrations"
                  className="mt-3 inline-flex min-h-11 items-center text-xs font-bold text-[#176647] underline underline-offset-4">
                  Apri tutte le registrazioni →
                </Link>
              </div>
            </div>
            <p className="mt-3 text-xs text-[#718078]">
              Le pratiche totali includono anche bozze e rifiuti; le approvate e le attivate sono stati distinti.
              Non dividere attivazioni per visite o clic: periodi e popolazioni non coincidono.
            </p>
          </div>
        ) : null}
        <p className="mt-3 text-xs text-[#718078]">
          Fonte: RPC di governance già autorizzate per la piattaforma. L'attivazione indica lo stato della pratica,
          non prova di utilizzo continuativo del prodotto; nessun dato identificativo viene mostrato.
        </p>
      </section>
    </div>
  );
}
