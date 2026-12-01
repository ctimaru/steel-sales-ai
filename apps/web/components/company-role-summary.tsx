import type { CompanyRoleOverview } from "@/lib/company-role-overview";

/** Dense, management-style summary. Uses only verified reader payloads. */
export function CompanyRoleSummary({ overview }: { overview: CompanyRoleOverview }) {
  return (
    <section
      className="min-w-0 rounded-xl border border-[#dce2df] bg-white p-3 sm:p-4"
      aria-label="Riepilogo industriale"
      data-testid="company-role-summary"
      data-industrial-role={overview.roleKey || "general"}
    >
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#1a5144]">
            Profilo industriale · {overview.primaryRoleName ?? "Ruolo da definire"}
          </p>
          <h2 className="mt-1 text-base font-semibold leading-6 text-[#1d2824] sm:text-lg">
            {overview.title}
          </h2>
          <p className="mt-1 max-w-3xl text-xs leading-5 text-[#52645b] sm:text-sm">
            {overview.description}
          </p>
          {overview.secondaryRoleNames.length > 0 ? (
            <p className="mt-2 text-xs leading-5 text-[#52645b]" data-testid="company-secondary-roles">
              <span className="font-semibold">{overview.primaryRoleName ? "Altre attività:" : "Ruoli associati:"}</span> {overview.secondaryRoleNames.join(" · ")}
            </p>
          ) : null}
        </div>
        <a
          href="#positioning"
          className="inline-flex min-h-11 sm:min-h-9 shrink-0 items-center rounded-lg border border-[#d7dfdb] px-2.5 py-1.5 text-xs font-semibold text-[#1a5144] hover:bg-[#f3f6f4] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1a5144]"
        >
          Modifica ruolo
        </a>
      </div>

      <dl className="mt-3 grid min-w-0 grid-cols-2 gap-2 xl:grid-cols-4" data-testid="company-role-metrics">
        {overview.metrics.map((item) => (
          <div key={item.key} className="min-w-0 rounded-lg border border-[#e1e9e4] bg-[#f7faf8] p-2.5">
            <dt className="break-words text-xs leading-5 text-[#52645b]">{item.label}</dt>
            <dd
              className="mt-1 text-lg font-semibold leading-6 tabular-nums text-[#1d2824]"
              aria-label={item.value === null ? "Dato non disponibile" : undefined}
            >
              {item.value === null ? "—" : item.value}
            </dd>
            {item.value === null ? <p className="text-[11px] text-[#7b5947]">Dato non disponibile</p> : null}
            <a href={item.href} className="mt-1 inline-block text-xs font-semibold text-[#1a5144] underline underline-offset-2 hover:text-[#28705d]">
              Apri sezione
            </a>
          </div>
        ))}
      </dl>

      <div className="mt-3 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 border-t border-[#e6ebe8] pt-3">
        <p className="shrink-0 text-[11px] font-semibold uppercase tracking-wide text-[#52645b]">Accessi rapidi</p>
        <div className="flex min-w-0 flex-wrap gap-1.5">
          {overview.actions.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="inline-flex min-h-11 sm:min-h-9 max-w-full items-center rounded-lg border border-[#cfddd5] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1a5144] hover:bg-[#edf5f1] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1a5144]"
            >
              {item.label}
            </a>
          ))}
        </div>
      </div>
      <p className="mt-2 text-[11px] leading-5 text-[#66736e]">
        Indicatori basati sui dati registrati nel profilo, non su stime o punteggi di affidabilità.
        {overview.inventoryLimited ? " Le posizioni di stock e arrivo si riferiscono agli ultimi 100 record caricabili, non a quantità totali." : ""}
      </p>
    </section>
  );
}
