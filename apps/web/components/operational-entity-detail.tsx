import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import type { OperationalEntityData } from "@/lib/commercial-data";
import { appRoutes } from "@/lib/routes";

import premium from "./commercial-premium.module.css";

function tone(kind: OperationalEntityData["kind"]) {
  if (kind === "rfq") return "blue" as const;
  if (kind === "offer") return "green" as const;
  return "violet" as const;
}

function englishKind(kind: OperationalEntityData["kind"]) {
  if (kind === "rfq") return "RFQ";
  if (kind === "offer") return "Offer";
  return "Order";
}

function italianKind(kind: OperationalEntityData["kind"]) {
  if (kind === "rfq") return "Richiesta d'offerta";
  if (kind === "offer") return "Offerta";
  return "Ordine";
}

export function OperationalEntityDetail({
  entity,
  presentation = "default",
}: {
  entity: OperationalEntityData;
  presentation?: "default" | "commercial";
}) {
  const commercial = presentation === "commercial";
  const kindLabel = commercial ? italianKind(entity.kind) : englishKind(entity.kind);
  const backHref = commercial ? appRoutes.commercial.home : "/explorer";
  const backLabel = commercial ? "← Richieste d'offerta" : "← Commercial Explorer";

  return (
    <div
      className={"border border-[#bfd0c5] bg-white p-4 sm:p-5 " + premium.listSurface}
      data-testid={commercial ? "commercial-operational-entity" : "operational-entity-detail"}
    >
      <Link href={backHref} className="text-xs font-semibold text-[#5c7063] hover:text-[#175640]">
        {backLabel}
      </Link>

      <div className="mt-4 flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={tone(entity.kind)}>{kindLabel}</Badge>
            <Badge tone="neutral">{entity.status}</Badge>
            {entity.companyId ? (
              <Link
                href={appRoutes.commercial.company(entity.companyId)}
                className="text-xs font-semibold text-[#175640] underline underline-offset-2 hover:text-[#104632]"
              >
                {entity.company} · Company 360 →
              </Link>
            ) : (
              <Badge tone="amber">Cliente non attribuito</Badge>
            )}
          </div>

          <h1 className="mt-3 text-xl font-bold tracking-tight text-[#0f2e23] sm:text-2xl">
            {commercial ? kindLabel : `${kindLabel} · ${entity.id.slice(0, 8)}`}
          </h1>
          <p className="mt-2 text-sm text-[#5c7063]">
            {commercial
              ? `${entity.occurredAt} · ${entity.lines.length} ${entity.lines.length === 1 ? "riga articolo" : "righe articolo"}`
              : `Entità commerciale normalizzata · ${entity.occurredAt} · ${entity.lines.length} righe.`}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {entity.relationshipLinks.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="min-h-10 rounded-lg border border-[#d6e5db] bg-white px-3 py-2 text-xs font-semibold text-[#254f3d] shadow-sm hover:border-[#a9d3b9] hover:bg-[#f5faf7]"
            >
              {link.label} →
            </Link>
          ))}
          {entity.conversationHref ? (
            <Link
              href={entity.conversationHref}
              className="min-h-10 rounded-lg border border-[#d6e5db] bg-white px-3 py-2 text-xs font-semibold text-[#254f3d] shadow-sm hover:border-[#a9d3b9] hover:bg-[#f5faf7]"
            >
              {entity.conversationLabel} →
            </Link>
          ) : null}
        </div>
      </div>

      {entity.metadata.length ? (
        <div className={"mt-6 grid gap-3 " + (commercial ? "sm:grid-cols-2 lg:grid-cols-3" : "sm:grid-cols-2 lg:grid-cols-4")}>
          {entity.metadata.map((item) => (
            <Card key={item.label} className="border-[#e0eae4] p-4 shadow-[0_1px_2px_rgba(15,46,35,0.04)]">
              <p className="text-xs font-semibold text-[#3d6b52]">{item.label}</p>
              <p className="mt-1 text-sm font-semibold text-[#143f30]">{item.value}</p>
            </Card>
          ))}
        </div>
      ) : null}

      <div className="mt-8 space-y-4">
        {entity.lines.map((line, index) => (
          <Card key={line.id} className="border-[#e0eae4]">
            <CardContent className={"grid gap-4 " + (commercial ? "md:grid-cols-2" : "gap-5 lg:grid-cols-[80px_1.25fr_0.75fr_1fr]")}>
              {!commercial ? (
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.1em] text-[#3d6b52]">
                    Riga {index + 1}
                  </p>
                  <p className="mt-2 text-xs font-semibold text-[#52685b]">
                    {Math.round(line.confidence * 100)}%
                  </p>
                </div>
              ) : (
                <p className="text-xs font-semibold uppercase tracking-[0.1em] text-[#3d6b52] md:col-span-2">
                  Riga {index + 1}
                </p>
              )}

              <div className={commercial ? "md:col-span-2" : undefined}>
                <p className="font-semibold text-[#143f30]">{line.product}</p>
                <p className="mt-2 text-sm text-[#52685b]">
                  {line.grade} · {line.standard}
                </p>
                <p className="mt-2 text-xs text-[#5c7063]">
                  Quantità: <b>{line.quantity}</b> · Prezzo: <b>{line.price}</b>
                </p>
                {commercial ? (
                  <p className="mt-1 text-xs text-[#5c7063]">Disponibilità: {line.availability}</p>
                ) : null}
              </div>

              {!commercial ? (
                <>
                  <div>
                    <p className="text-xs text-[#3d6b52]">Disponibilità</p>
                    <p className="mt-1 text-sm font-semibold text-[#173f35]">{line.availability}</p>
                    <p className="mt-3 text-xs text-[#3d6b52]">Source observation</p>
                    <p className="mt-1 text-xs font-semibold text-[#52685b]">
                      {line.sourceObservationId ?? "—"}
                    </p>
                  </div>

                  <div className="rounded-xl border border-[#e2eee6] bg-[#f4faf6] p-4">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#3d6b52]">
                      Provenance
                    </p>
                    <p className="mt-2 text-xs font-semibold text-[#52685b]">
                      {line.sourceFilename ?? "Fonte strutturata"}
                    </p>
                    <p className="mt-2 text-sm italic leading-6 text-[#2d4a3c]">
                      {line.sourceText ? `“${line.sourceText}”` : "Nessun source text disponibile."}
                    </p>
                  </div>
                </>
              ) : (
                <details className="md:col-span-2 rounded-xl border border-[#e2eee6] bg-[#f4faf6] p-3">
                  <summary className="cursor-pointer text-xs font-semibold text-[#175640]">
                    Provenienza tecnica · confidenza {Math.round(line.confidence * 100)}%
                  </summary>
                  <div className="mt-2 space-y-2 text-xs text-[#52685b]">
                    <p>
                      Osservazione sorgente:{" "}
                      <span className="font-semibold tabular-nums">{line.sourceObservationId ?? "—"}</span>
                    </p>
                    <p className="font-semibold">{line.sourceFilename ?? "Fonte strutturata"}</p>
                    <p className="text-sm italic leading-6 text-[#2d4a3c]">
                      {line.sourceText ? `“${line.sourceText}”` : "Nessun testo sorgente disponibile."}
                    </p>
                  </div>
                </details>
              )}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}