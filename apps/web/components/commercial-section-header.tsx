import Link from "next/link";

import premium from "./commercial-premium.module.css";

/** Intestazione coerente per hub e schede Ufficio commerciale (solo presentazione). */
export function CommercialSectionHeader({
  kicker,
  title,
  description,
  backHref,
  backLabel,
}: {
  kicker: string;
  title: string;
  description?: string;
  backHref?: string;
  backLabel?: string;
}) {
  return (
    <header className={"flex flex-wrap items-end justify-between gap-3 px-4 py-3 sm:px-5 sm:py-4 " + premium.pageHeaderBar}>
      <div className="min-w-0">
        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#3d6b52]">{kicker}</p>
        <h1 className="mt-1 text-xl font-bold tracking-tight text-[#0f2e23] sm:text-2xl">{title}</h1>
        {description ? <p className="mt-1 max-w-2xl text-sm leading-relaxed text-[#52685b]">{description}</p> : null}
      </div>
      {backHref ? (
        <Link
          href={backHref}
          className="inline-flex min-h-10 shrink-0 items-center rounded-full border border-[#d6e5db] bg-white px-4 text-xs font-semibold !text-[#175640] shadow-sm hover:bg-[#f2f8f4] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#175640]"
        >
          {backLabel ?? "← Indietro"}
        </Link>
      ) : null}
    </header>
  );
}