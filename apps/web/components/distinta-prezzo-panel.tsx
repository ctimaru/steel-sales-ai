"use client";

import {
  formatMoney,
  kindLabel,
  projectPriceWorkspace,
  type DistintaPriceQuote,
} from "@/lib/distinta-prezzo-workspace";
import type { BuyerDistintaDraftLine } from "@/lib/buyer-distinta";

export function DistintaPrezzoPanel({
  lines,
  quotes,
  locale = "it",
}: {
  lines: readonly BuyerDistintaDraftLine[];
  quotes: readonly DistintaPriceQuote[];
  locale?: "it" | "en";
}) {
  const projected = projectPriceWorkspace(lines, quotes);
  const it = locale === "it";
  if (!lines.length && !quotes.length) return null;
  return (
    <section
      data-testid="distinta-prezzo-panel"
      className="mt-3 rounded-xl border border-[#c5d5cb] bg-white p-3"
      aria-label={it ? "Prezzi della Distinta" : "Bill prices"}
    >
      <p className="text-[10px] font-bold uppercase tracking-wide text-[#52685b]">
        {it ? "Stesso stato · Distinta e prezzo" : "Shared state · bill and price"}
      </p>
      <p className="mt-1 text-sm font-semibold text-[#173f35]">
        {projected.billMeters !== null
          ? formatMoney(projected.billMeters, locale) + " m · " + formatMoney(projected.billTonnes, locale) + " t"
          : it
            ? "Completa le righe per i totali"
            : "Complete the rows for totals"}
        {projected.billTargetTotalEur !== null
          ? " · " + (it ? "target " : "target ") + formatMoney(projected.billTargetTotalEur, locale) + " €"
          : ""}
      </p>
      {projected.current.length ? (
        <ul className="mt-2 space-y-1 text-xs text-[#315345]">
          {projected.current.map((row) => (
            <li key={row.quoteId}>
              <strong>{kindLabel(row.kind, locale)}</strong>
              {": "}
              {formatMoney(row.unitEurT, locale)} €/t
              {row.totalEur !== null ? " · " + formatMoney(row.totalEur, locale) + " €" : ""}
              {row.missing.length ? " · " + (it ? "manca " : "missing ") + row.missing.join(", ") : ""}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-xs text-[#52685b]">
          {it
            ? "Nessun prezzo attribuito alla specifica attuale. Indica €/t, €/m o €/pezzo in chat."
            : "No price on the current specification. State €/t, €/m or €/piece in chat."}
        </p>
      )}
      {projected.stale.length ? (
        <p className="mt-2 text-xs text-[#8c511c]">
          {it
            ? projected.stale.length +
              (projected.stale.length === 1
                ? " offerta resta sulla specifica originale e non è attribuita al materiale aggiornato."
                : " offerte restano sulla specifica originale e non sono attribuite al materiale aggiornato.")
            : projected.stale.length +
              (projected.stale.length === 1
                ? " offer stays on its original specification and is not attributed to the updated material."
                : " offers stay on their original specification and are not attributed to the updated material.")}
        </p>
      ) : null}
    </section>
  );
}
