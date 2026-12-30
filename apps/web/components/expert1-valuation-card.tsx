import Link from "next/link";

import {
  EXPERT1_DISCLAIMER,
  compatibleSubtotal,
  isExpired,
  statusLabel,
  type Expert1Locale,
} from "@/lib/expert1-price-request";
import { appRoutes } from "@/lib/routes";

export type Expert1ValuationLine = Record<string, unknown>;

export type Expert1ValuationResponse = {
  id: string;
  version_no: number;
  sent_at: string;
  disclaimer?: string;
  lines: Expert1ValuationLine[];
  recommendations: Array<Record<string, unknown>>;
};

export function Expert1PriceLabel({
  line,
  locale = "it",
}: {
  line: Expert1ValuationLine;
  locale?: Expert1Locale;
}) {
  const it = locale === "it";
  if (line.valuation_kind === "deepen") {
    return <p>{it ? "Da approfondire" : "Needs review"}: {String(line.deepen_reason ?? "")}</p>;
  }
  const unit = line.price_unit === "eur_m" ? "€/m" : "€/t";
  const range = String(line.price_min ?? "") +
    (line.price_max && line.price_max !== line.price_min ? `–${String(line.price_max)}` : "");
  const amount = line.amount_min
    ? `${String(line.amount_min)}${line.amount_max && line.amount_max !== line.amount_min ? `–${String(line.amount_max)}` : ""} €`
    : (it ? "importo non calcolabile" : "amount not calculable");
  return <p>{range} {unit} · {amount}</p>;
}

export function Expert1ValuationConditions({
  line,
  locale = "it",
}: {
  line: Expert1ValuationLine;
  locale?: Expert1Locale;
}) {
  const it = locale === "it";
  const transport = line.transport_term === "included" ? (it ? "Trasporto incluso" : "Transport included")
    : line.transport_term === "excluded" ? (it ? "Trasporto escluso" : "Transport excluded")
    : (it ? "Trasporto da definire" : "Transport to be defined");
  const vat = line.vat_treatment === "included" ? (it ? "IVA inclusa" : "VAT included")
    : line.vat_treatment === "excluded" ? (it ? "IVA esclusa" : "VAT excluded")
    : (it ? "IVA da definire" : "VAT to be defined");
  return (
    <>
      <p className="text-xs">{transport} · {vat}</p>
      {line.yield_place ? <p className="text-xs">{it ? "Resa" : "Yield"}: {String(line.yield_place)}</p> : null}
      {line.valid_until ? <p className="text-xs">{it ? "Validità" : "Valid until"}: {String(line.valid_until)}</p> : null}
      {line.availability_note ? <p className="text-xs">{it ? "Disponibilità indicativa" : "Indicative availability"}: {String(line.availability_note)}</p> : null}
      {line.comment ? <p className="text-xs">{String(line.comment)}</p> : null}
    </>
  );
}

export function Expert1ValuationCard({
  response,
  locale = "it",
  sourceDistintaId,
  staleLineIds,
}: {
  response: Expert1ValuationResponse;
  locale?: Expert1Locale;
  sourceDistintaId?: string | null;
  staleLineIds?: Set<string>;
}) {
  const it = locale === "it";
  const subtotal = compatibleSubtotal(response.lines.map((line) => ({
    amount_min: line.amount_min == null ? null : String(line.amount_min),
    amount_max: line.amount_max == null ? null : String(line.amount_max),
    transport_term: line.transport_term == null ? null : String(line.transport_term),
    vat_treatment: line.vat_treatment == null ? null : String(line.vat_treatment),
  })));

  return (
    <section className="rounded-xl border border-[var(--border)] bg-white p-4" data-testid="expert1-valuation-card">
      <h2 className="text-sm font-bold">{it ? "Valutazione dell’esperto" : "Expert valuation"} · v{response.version_no}</h2>
      <p className="mt-1 text-xs">{new Date(response.sent_at).toLocaleString(it ? "it-IT" : "en-GB")}</p>
      <p className="mt-2 text-sm font-semibold">{response.disclaimer || EXPERT1_DISCLAIMER[locale]}</p>
      <ul className="mt-3 space-y-3">
        {response.lines.map((line) => {
          const expired = isExpired(typeof line.valid_until === "string" ? line.valid_until : null);
          const stale = staleLineIds?.has(String(line.request_line_id ?? line.source_line_id ?? ""));
          return (
            <li key={String(line.request_line_id)} className="rounded-lg border p-3 text-sm">
              <Expert1PriceLabel line={line} locale={locale} />
              <Expert1ValuationConditions line={line} locale={locale} />
              <p className="text-xs">{it ? "Indicazione dell'esperto, non offerta vincolante e non disponibilità verificata." : "Expert indication, not a binding offer and not verified availability."}</p>
              {expired ? <p className="text-xs font-semibold text-[#8a1f1f]">{it ? "Indicazione scaduta" : "Guidance expired"}</p> : null}
              {stale ? <p className="text-xs font-semibold text-[#8a5a00]" data-testid="expert1-stale-line">{it ? "L’articolo è cambiato dopo questa valutazione: l’indicazione precedente potrebbe non essere più applicabile." : "This item changed after the valuation: the previous indication may no longer apply."}</p> : null}
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-sm font-semibold">
        {subtotal.blocked
          ? subtotal.blocked
          : subtotal.min
            ? `${it ? "Sintesi valutabile" : "Comparable subtotal"}: ${subtotal.min}${subtotal.max !== subtotal.min ? `–${subtotal.max}` : ""} € · ${subtotal.covered}/${subtotal.total}`
            : (it ? "Nessun subtotale: dati insufficienti o non confrontabili" : "No subtotal: insufficient or incomparable data")}
      </p>
      <ul className="mt-3 space-y-2">
        {response.recommendations.map((rec) => (
          <li key={String(rec.id ?? rec.network_company_id ?? rec.motivation)} className="text-sm">
            {rec.visible && rec.network_company_id ? (
              <Link href={appRoutes.network.company(String(rec.network_company_id))} className="font-semibold underline">
                {String(rec.company_name ?? rec.network_company_id)}
              </Link>
            ) : (
              <span>{String(rec.general_channel_note || (it ? "Profilo non più visibile" : "Profile no longer visible"))}</span>
            )}
            <span className="block text-xs">{String(rec.motivation ?? "")}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs">{it ? "La stima è dell'esperto e non è attribuita alle aziende consigliate. Nessuna RFQ è stata inviata." : "The estimate belongs to the expert and is not attributed to recommended companies. No RFQ has been sent."}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Link
          href={sourceDistintaId ? `${appRoutes.rfqHub.savedDistinta(sourceDistintaId)}?from=expert1` : `${appRoutes.rfqHub.createDistinta}?from=expert1`}
          className="app-primary inline-flex min-h-11 items-center rounded-lg px-4 text-sm font-semibold"
        >
          {it ? "Cerca fornitori e prepara RFQ" : "Find suppliers and prepare an RFQ"}
        </Link>
      </div>
    </section>
  );
}

export function Expert1RequestStatusChip({ status, locale = "it" }: { status: string; locale?: Expert1Locale }) {
  return (
    <span className="inline-flex min-h-7 items-center rounded-full bg-[var(--brand-primary-soft)] px-2 text-[11px] font-bold text-[var(--brand-deep)]">
      {statusLabel(status, locale)}
    </span>
  );
}
