"use client";

import Link from "next/link";

import { Expert1RequestForm } from "@/components/expert1-request-form";
import { Expert1RequestStatusChip, Expert1ValuationCard } from "@/components/expert1-valuation-card";
import { isExpertValuationStale, mapSavedDistintaLineToExpert } from "@/lib/expert1-distinta-bridge";
import { statusLabel, type Expert1Locale, type Expert1LineInput } from "@/lib/expert1-price-request";
import { appRoutes } from "@/lib/routes";

type DistintaLine = {
  id: string;
  description?: string | null;
  standard_code?: string | null;
  grade_code?: string | null;
  finish_code?: string | null;
  quantity_mode?: string | null;
  quantity?: unknown;
  bar_length_m?: unknown;
  weight_kg_m?: unknown;
};

type RelatedRequest = {
  id: string;
  public_code: string;
  status: string;
  created_at: string;
  destination_place?: string;
  lines: Array<Record<string, unknown>>;
  responses: Array<{
    id: string;
    version_no: number;
    sent_at: string;
    disclaimer?: string;
    lines: Array<Record<string, unknown>>;
    recommendations: Array<Record<string, unknown>>;
  }>;
};

export function Expert1DistintaWorkspace({
  distintaId,
  title,
  lines,
  requests,
  locale = "it",
}: {
  distintaId: string;
  title: string;
  lines: DistintaLine[];
  requests: RelatedRequest[];
  locale?: Expert1Locale;
}) {
  const it = locale === "it";
  const initialLines: Expert1LineInput[] = lines.map(mapSavedDistintaLineToExpert);
  const latest = requests[0];
  const latestResponse = latest?.responses.at(-1);
  const staleIds = new Set<string>();
  if (latestResponse && latest) {
    for (const requestLine of latest.lines) {
      const current = lines.find((line) => line.id === String(requestLine.source_line_id ?? ""));
      const snapshot = (requestLine.snapshot && typeof requestLine.snapshot === "object"
        ? requestLine.snapshot
        : requestLine) as Record<string, unknown>;
      if (current && isExpertValuationStale(mapSavedDistintaLineToExpert(current), snapshot)) {
        staleIds.add(String(requestLine.id));
      }
    }
  }

  const bySource = new Map<string, { status: string; line: Record<string, unknown> | null; stale: boolean }>();
  if (latest) {
    for (const requestLine of latest.lines) {
      const sourceId = String(requestLine.source_line_id ?? "");
      const responseLine = latestResponse?.lines.find((row) => String(row.request_line_id) === String(requestLine.id)) ?? null;
      bySource.set(sourceId, {
        status: latest.status,
        line: responseLine,
        stale: staleIds.has(String(requestLine.id)),
      });
    }
  }

  return (
    <div className="space-y-4" id="valutazione" data-testid="expert1-distinta-workspace">
      <section className="rounded-xl border border-[var(--border)] bg-white p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--brand-primary)]">
              {it ? "Valutazione nella Distinta" : "Valuation in the bill"}
            </p>
            <h2 className="mt-1 text-base font-extrabold text-[var(--brand-deep)]">
              {it ? "Indicazione di prezzo dell’esperto" : "Expert price indication"}
            </h2>
            <p className="mt-1 text-xs leading-5 text-[var(--text-secondary)]">
              {it
                ? "Gli articoli restano quelli della Distinta. La valutazione è indicativa: l’offerta vincolante arriva solo dal fornitore."
                : "Items stay those of the bill. The valuation is indicative: a binding offer comes only from a supplier."}
            </p>
          </div>
          {latest ? <Expert1RequestStatusChip status={latest.status} locale={locale} /> : null}
        </div>
        {lines.length ? (
          <ul className="mt-3 divide-y divide-[var(--border)]">
            {lines.map((line) => {
              const valuation = bySource.get(line.id);
              return (
                <li key={line.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <span className="min-w-0 font-semibold text-[var(--brand-deep)]">{line.description}</span>
                  <span className="text-xs text-[var(--text-secondary)]">
                    {valuation?.line
                      ? (valuation.line.valuation_kind === "deepen"
                        ? (it ? "Da approfondire" : "Needs review")
                        : `${String(valuation.line.price_min ?? "")}${valuation.line.price_max && valuation.line.price_max !== valuation.line.price_min ? `–${String(valuation.line.price_max)}` : ""} ${valuation.line.price_unit === "eur_m" ? "€/m" : "€/t"}`)
                      : valuation
                        ? statusLabel(valuation.status, locale)
                        : (it ? "Non valutato" : "Not valued")}
                    {valuation?.stale ? (it ? " · da rivedere" : " · review needed") : ""}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-[var(--text-secondary)]">{it ? "Nessun articolo in questa Distinta." : "No items in this bill."}</p>
        )}
      </section>

      {latestResponse ? (
        <Expert1ValuationCard
          response={latestResponse}
          locale={locale}
          sourceDistintaId={distintaId}
          staleLineIds={staleIds}
        />
      ) : null}

      {requests.length > 1 ? (
        <section className="rounded-xl border border-[var(--border)] bg-white p-4">
          <h3 className="text-sm font-bold">{it ? "Storico sulla Distinta" : "History on this bill"}</h3>
          <ul className="mt-2 space-y-2">
            {requests.map((item) => (
              <li key={item.id} className="text-sm">
                <Link href={appRoutes.rfqHub.priceRequest(item.id)} className="font-semibold underline">
                  {item.public_code}
                </Link>
                {" · "}{statusLabel(item.status, locale)} · {new Date(item.created_at).toLocaleString(it ? "it-IT" : "en-GB")}
              </li>
            ))}
          </ul>
        </section>
      ) : latest ? (
        <p className="text-xs">
          <Link href={appRoutes.rfqHub.priceRequest(latest.id)} className="font-semibold underline">
            {latest.public_code}
          </Link>
          {it ? " — conversazione e versioni complete" : " — full conversation and versions"}
        </p>
      ) : null}

      {initialLines.length ? (
        <section className="rounded-xl border border-[var(--border)] bg-white p-4">
          <h3 className="text-sm font-bold text-[var(--brand-deep)]">
            {latest ? (it ? "Nuova valutazione (tutti o solo articoli selezionati)" : "New valuation (all or selected items)") : (it ? "Richiedi una valutazione" : "Request a valuation")}
          </h3>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            {it ? "Seleziona gli articoli, indica consegna o ritiro, rivedi il riepilogo e conferma. Nessun fornitore viene contattato." : "Select items, enter delivery or pickup, review the summary and confirm. No supplier is contacted."}
          </p>
          <div className="mt-3">
            <Expert1RequestForm
              locale={locale}
              initialLines={initialLines}
              sourceKind="distinta"
              sourceDistintaId={distintaId}
              sourceLabel={title}
              lockedFromDistinta
            />
          </div>
        </section>
      ) : null}

      <p className="text-xs text-[var(--text-secondary)]">
        {it
          ? "Percorso: Distinta → valutazione facoltativa → ricerca fornitori → RFQ → offerte → ordine. I prezzi restano distinti."
          : "Path: bill → optional valuation → supplier search → RFQ → offers → order. Prices stay distinct."}
      </p>
    </div>
  );
}
