"use client";

import Link from "next/link";
import { useState, useTransition } from "react";

import { addExpert1Clarification, closeExpert1Request } from "@/app/(workspace)/rfq-hub/price-requests/actions";
import { Expert1ValuationCard } from "@/components/expert1-valuation-card";
import {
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
        <h1 className="mt-1 text-xl font-extrabold text-[var(--brand-deep)]">{it ? "Valutazione sulla Distinta" : "Bill valuation"}</h1>
        <p className="mt-1 text-sm">{statusLabel(detail.status, locale)} · {new Date(detail.created_at).toLocaleString(it ? "it-IT" : "en-GB")}</p>
        <p className="mt-1 text-sm">{detail.destination_mode === "pickup" ? (it ? "Ritiro" : "Pickup") : (it ? "Consegna" : "Delivery")}: {detail.destination_place}</p>
        {detail.source_distinta_id ? (
          <Link href={`${appRoutes.rfqHub.savedDistinta(detail.source_distinta_id)}#valutazione`} className="mt-2 inline-block text-sm font-semibold underline">
            {it ? "Apri nella Distinta originale" : "Open in the original bill"}
          </Link>
        ) : null}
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
        <Expert1ValuationCard response={latest} locale={locale} sourceDistintaId={detail.source_distinta_id} />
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
