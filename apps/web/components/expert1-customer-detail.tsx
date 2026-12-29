"use client";

import Link from "next/link";
import { useState, useTransition } from "react";

import { addExpert1Clarification, closeExpert1Request } from "@/app/(workspace)/rfq-hub/price-requests/actions";
import {
  EXPERT1_DISCLAIMER,
  compatibleSubtotal,
  isExpired,
  statusLabel,
  type Expert1Locale,
} from "@/lib/expert1-price-request";
import { appRoutes } from "@/lib/routes";

type Detail = {
  id: string;
  public_code: string;
  status: string;
  destination_mode: string;
  destination_place: string;
  created_at: string;
    purpose: string | null;
    notes: string | null;
    source_distinta_id?: string | null;
    lines: Array<Record<string, unknown>>;
  messages: Array<{ id: string; author_kind: string; body: string; created_at: string }>;
  responses: Array<{
    id: string;
    version_no: number;
    sent_at: string;
    disclaimer: string;
    lines: Array<Record<string, unknown>>;
    recommendations: Array<Record<string, unknown>>;
  }>;
};

export function Expert1CustomerDetail({ detail, locale = "it" }: { detail: Detail; locale?: Expert1Locale }) {
  const it = locale === "it";
  const [pending, start] = useTransition();
  const [body, setBody] = useState("");
  const [error, setError] = useState("");
  const latest = detail.responses.at(-1);

  return (
    <div className="space-y-4">
      <header className="rounded-xl border border-[var(--border)] bg-white p-4">
        <p className="text-xs font-bold uppercase tracking-wide text-[var(--brand-primary)]">{detail.public_code}</p>
        <h1 className="mt-1 text-xl font-extrabold text-[var(--brand-deep)]">{it ? "Richiesta di prezzo" : "Price request"}</h1>
        <p className="mt-1 text-sm">{statusLabel(detail.status, locale)} · {new Date(detail.created_at).toLocaleString(it ? "it-IT" : "en-GB")}</p>
        <p className="mt-1 text-sm">{detail.destination_mode === "pickup" ? (it ? "Ritiro" : "Pickup") : (it ? "Consegna" : "Delivery")}: {detail.destination_place}</p>
      </header>

      <section className="rounded-xl border bg-white p-4">
        <h2 className="text-sm font-bold">{it ? "Righe inviate" : "Submitted lines"}</h2>
        <ul className="mt-2 space-y-2">
          {detail.lines.map((line) => (
            <li key={String(line.id)} className="text-sm">
              <strong>{String(line.product_description)}</strong> · {String(line.quantity)} {String(line.quantity_unit)}
              {Array.isArray(line.ambiguities) && line.ambiguities.length ? <span className="block text-xs text-[#8a5a00]">{(line.ambiguities as string[]).join(" · ")}</span> : null}
            </li>
          ))}
        </ul>
      </section>

      {latest ? (
        <section className="rounded-xl border bg-white p-4">
          <h2 className="text-sm font-bold">{it ? "Risposta dell'esperto" : "Expert response"} · v{latest.version_no}</h2>
          <p className="mt-1 text-xs">{new Date(latest.sent_at).toLocaleString(it ? "it-IT" : "en-GB")}</p>
          <p className="mt-2 text-sm font-semibold">{latest.disclaimer || EXPERT1_DISCLAIMER[locale]}</p>
          <ul className="mt-3 space-y-3">
            {latest.lines.map((line) => {
              const expired = isExpired(typeof line.valid_until === "string" ? line.valid_until : null);
              return (
                <li key={String(line.request_line_id)} className="rounded-lg border p-3 text-sm">
                  {line.valuation_kind === "deepen" ? (
                    <p>{it ? "Da approfondire" : "Needs review"}: {String(line.deepen_reason ?? "")}</p>
                  ) : (
                    <p>
                      {String(line.price_min)}{line.price_max && line.price_max !== line.price_min ? `–${String(line.price_max)}` : ""} {line.price_unit === "eur_m" ? "€/m" : "€/t"}
                      {line.amount_min ? ` · ${String(line.amount_min)}${line.amount_max && line.amount_max !== line.amount_min ? `–${String(line.amount_max)}` : ""} €` : ` · ${it ? "importo non calcolabile" : "amount not calculable"}`}
                    </p>
                  )}
                  <p className="text-xs">{line.transport_term === "included" ? (it ? "Trasporto incluso" : "Transport included") : line.transport_term === "excluded" ? (it ? "Trasporto escluso" : "Transport excluded") : (it ? "Trasporto da definire" : "Transport to be defined")} · {line.vat_treatment === "included" ? (it ? "IVA inclusa" : "VAT included") : line.vat_treatment === "excluded" ? (it ? "IVA esclusa" : "VAT excluded") : (it ? "IVA da definire" : "VAT to be defined")}</p>
                  {line.yield_place ? <p className="text-xs">{it ? "Resa" : "Yield"}: {String(line.yield_place)}</p> : null}
                  {line.availability_note ? <p className="text-xs">{it ? "Reperibilità indicativa" : "Indicative availability"}: {String(line.availability_note)}</p> : null}
                  {line.comment ? <p className="text-xs">{String(line.comment)}</p> : null}
                  <p className="text-xs text-[var(--text-secondary)]">{String(line.conversion_note ?? "")}</p>
                  <p className="text-xs">{it ? "Indicazione dell'esperto, non offerta vincolante e non disponibilità verificata." : "Expert indication, not a binding offer and not verified availability."}</p>
                  {expired ? <p className="text-xs font-semibold text-[#8a1f1f]">{it ? "Indicazione scaduta" : "Guidance expired"}</p> : null}
                </li>
              );
            })}
          </ul>
          {(() => {
            const subtotal = compatibleSubtotal(latest.lines.map((line) => ({
              amount_min: line.amount_min == null ? null : String(line.amount_min),
              amount_max: line.amount_max == null ? null : String(line.amount_max),
              transport_term: line.transport_term == null ? null : String(line.transport_term),
              vat_treatment: line.vat_treatment == null ? null : String(line.vat_treatment),
            })));
            return (
              <p className="mt-3 text-sm font-semibold">
                {subtotal.blocked
                  ? subtotal.blocked
                  : subtotal.min
                    ? `${it ? "Subtotale righe valutabili" : "Valued-lines subtotal"}: ${subtotal.min}${subtotal.max !== subtotal.min ? `–${subtotal.max}` : ""} € · ${subtotal.covered}/${subtotal.total}`
                    : (it ? "Nessun subtotale: dati insufficienti" : "No subtotal: insufficient data")}
              </p>
            );
          })()}
          <ul className="mt-3 space-y-2">
            {latest.recommendations.map((rec) => (
              <li key={String(rec.id)} className="text-sm">
                {rec.visible && rec.network_company_id ? (
                  <Link href={appRoutes.network.company(String(rec.network_company_id))} className="font-semibold underline">
                    {String(rec.company_name ?? rec.network_company_id)}
                  </Link>
                ) : (
                  <span>{String(rec.general_channel_note || (it ? "Profilo non più visibile" : "Profile no longer visible"))}</span>
                )}
                <span className="block text-xs">{String(rec.motivation)}</span>
                {rec.commercial_relationship ? <span className="block text-xs">{String(rec.commercial_relationship)}</span> : null}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs">{it ? "La stima è dell'esperto e non è attribuita alle aziende consigliate. Nessuna RFQ è stata inviata." : "The estimate belongs to the expert and is not attributed to recommended companies. No RFQ has been sent."}</p>
          <Link
            href={detail.source_distinta_id ? `${appRoutes.rfqHub.savedDistinta(detail.source_distinta_id)}?from=expert1` : `${appRoutes.rfqHub.createDistinta}?from=expert1`}
            className="app-primary mt-3 inline-flex min-h-11 items-center rounded-lg px-4 text-sm font-semibold"
          >
            {it ? "Prepara richiesta d'offerta" : "Prepare a request for quotation"}
          </Link>
          <p className="mt-2 text-xs">{it ? "Scegli tu i destinatari nel flusso RFQ esistente. Stime, note e conversazione privata non vengono inoltrate ai fornitori." : "You choose recipients in the existing RFQ flow. Estimates, notes and the private conversation are not forwarded to suppliers."}</p>
        </section>
      ) : (
        <p className="rounded-xl border bg-white p-4 text-sm">{it ? "Nessuna risposta ancora disponibile." : "No response yet."}</p>
      )}

      {detail.responses.length > 1 ? (
        <section className="rounded-xl border bg-white p-4">
          <h2 className="text-sm font-bold">{it ? "Versioni precedenti" : "Previous versions"}</h2>
          {detail.responses.slice(0, -1).map((response) => (
            <div key={response.id} className="mt-2 rounded-lg border p-3 text-sm">
              <p>v{response.version_no} · {new Date(response.sent_at).toLocaleString(it ? "it-IT" : "en-GB")}</p>
              {response.lines.map((line) => (
                <p key={String(line.request_line_id)}>
                  {line.valuation_kind === "deepen"
                    ? String(line.deepen_reason ?? "")
                    : `${String(line.price_min)}${line.price_max && line.price_max !== line.price_min ? `–${String(line.price_max)}` : ""} · ${String(line.amount_min ?? "")}${line.amount_max && line.amount_max !== line.amount_min ? `–${String(line.amount_max)}` : ""} €`}
                </p>
              ))}
            </div>
          ))}
        </section>
      ) : null}

      <section className="rounded-xl border bg-white p-4">
        <h2 className="text-sm font-bold">{it ? "Conversazione privata" : "Private conversation"}</h2>
        <ul className="mt-2 space-y-2">
          {detail.messages.map((message) => (
            <li key={message.id} className="text-sm"><strong>{message.author_kind}</strong>: {message.body}</li>
          ))}
        </ul>
        {detail.status !== "closed" ? (
          <form
            className="mt-3 space-y-2"
            onSubmit={(event) => {
              event.preventDefault();
              start(async () => {
                const result = await addExpert1Clarification(detail.id, body, crypto.randomUUID());
                if (!result.ok) setError(result.error);
                else {
                  setBody("");
                  window.location.reload();
                }
              });
            }}
          >
            <label className="block text-sm font-semibold">
              {it ? "Chiarimento" : "Clarification"}
              <textarea className="mt-1 w-full rounded-lg border px-3 py-2" value={body} onChange={(event) => setBody(event.target.value)} required />
            </label>
            {error ? <p role="alert" className="text-sm text-[#8a1f1f]">{error}</p> : null}
            <button disabled={pending} className="app-primary inline-flex min-h-11 items-center rounded-lg px-4 text-sm font-semibold">{it ? "Invia chiarimento" : "Send clarification"}</button>
          </form>
        ) : null}
        {detail.status !== "closed" && latest?.lines.some((line) => isExpired(typeof line.valid_until === "string" ? line.valid_until : null)) ? (
          <button
            type="button"
            className="app-secondary mt-3 inline-flex min-h-11 items-center rounded-lg px-4 text-sm font-semibold"
            onClick={() => start(async () => {
              const result = await addExpert1Clarification(detail.id, it ? "Richiedo un aggiornamento dell'indicazione scaduta." : "I request an update of the expired guidance.", crypto.randomUUID());
              if (!result.ok) setError(result.error); else window.location.reload();
            })}
          >
            {it ? "Richiedi aggiornamento" : "Request an update"}
          </button>
        ) : null}
        {detail.status !== "closed" ? (
          <button
            type="button"
            className="app-secondary mt-3 inline-flex min-h-11 items-center rounded-lg px-4 text-sm font-semibold"
            onClick={() => start(async () => { await closeExpert1Request(detail.id, crypto.randomUUID()); window.location.reload(); })}
          >
            {it ? "Chiudi pratica" : "Close request"}
          </button>
        ) : null}
      </section>
    </div>
  );
}
