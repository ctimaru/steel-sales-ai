"use client";

import { useMemo, useState, useTransition } from "react";

import {
  assignExpert1Request,
  saveExpert1Draft,
  searchExpert1Companies,
  sendExpert1Response,
  sendExpert1StaffMessage,
  takeExpert1Request,
} from "@/app/(platform)/platform/price-requests/actions";
import {
  EXPERT1_DISCLAIMER,
  lineAmount,
  previewHash,
  statusLabel,
  type Expert1RecommendationInput,
  type Expert1ResponseLineInput,
} from "@/lib/expert1-price-request";

type StaffDetail = {
  id: string;
  public_code: string;
  status: string;
  destination_place: string;
  row_version: number;
  assignment_version: number;
  assigned_user_id: string | null;
  lines: Array<Record<string, unknown>>;
  messages: Array<{ id: string; visibility: string; author_kind: string; body: string }>;
  draft: { lines?: Expert1ResponseLineInput[]; recommendations?: Expert1RecommendationInput[] } | null;
  responses?: Array<{ version_no: number; sent_at: string }>;
};

export function Expert1StaffConsole({
  detail,
  isOwner,
  experts,
}: {
  detail: StaffDetail;
  isOwner: boolean;
  experts: Array<{ user_id: string; email?: string }>;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [assignee, setAssignee] = useState(detail.assigned_user_id ?? experts[0]?.user_id ?? "");
  const [message, setMessage] = useState("");
  const [internal, setInternal] = useState("");
  const [preview, setPreview] = useState(false);
  const [draftSaved, setDraftSaved] = useState(false);
  const [lines, setLines] = useState<Expert1ResponseLineInput[]>(
    detail.draft?.lines ??
      detail.lines.map((line) => ({
        request_line_id: String(line.id),
        valuation_kind: "range",
        price_min: "",
        price_max: "",
        price_unit: "eur_t",
        yield_place: detail.destination_place,
        transport_term: "included",
        vat_treatment: "excluded",
        valuation_date: new Date().toISOString().slice(0, 10),
        valid_until: "",
        availability_note: "",
        comment: "",
      })),
  );
  const [recommendations, setRecommendations] = useState<Expert1RecommendationInput[]>(detail.draft?.recommendations ?? []);
  const [companyQuery, setCompanyQuery] = useState("");
  const [companyHits, setCompanyHits] = useState<Array<{ id: string; name: string }>>([]);
  const [motivation, setMotivation] = useState("Gamma compatibile, stock da verificare");
  const [relationship, setRelationship] = useState("");
  const hash = useMemo(() => previewHash({ lines, recommendations }), [lines, recommendations]);

  function updateLine(index: number, patch: Partial<Expert1ResponseLineInput>) {
    setPreview(false);
    setLines((current) => current.map((line, i) => (i === index ? { ...line, ...patch } : line)));
  }

  return (
    <div className="space-y-4" data-testid="expert1-expert-workspace">
      <header className="rounded-xl border bg-white p-4">
        <p className="text-xs font-bold uppercase tracking-wide text-[var(--brand-primary)]">Postazione esperti</p>
        <p className="text-xs font-bold">{detail.public_code}</p>
        <h1 className="text-xl font-extrabold text-[var(--brand-deep)]">{statusLabel(detail.status)}</h1>
        <p className="text-sm">{detail.destination_place}</p>
        {detail.responses?.length ? <p className="text-xs">Revisioni inviate: {detail.responses.map((item) => `v${item.version_no}`).join(" · ")}</p> : null}
      </header>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
      <section className="rounded-xl border bg-white p-4">
        <h2 className="text-sm font-bold">Distinta ricevuta</h2>
        {detail.lines.map((line) => (
          <p key={String(line.id)} className="mt-2 text-sm">
            {String(line.product_description)} · {String(line.quantity)} {String(line.quantity_unit)}
            {line.dimensions ? ` · ${String(line.dimensions)}` : ""}
            {line.grade_code ? ` · ${String(line.grade_code)}` : ""}
            {line.standard_code ? ` · ${String(line.standard_code)}` : ""}
          </p>
        ))}
      </section>

      {isOwner ? (
        <section className="flex flex-wrap gap-2 rounded-xl border bg-white p-4">
          <button type="button" className="app-secondary min-h-11 rounded-lg px-3 text-sm font-semibold" disabled={pending} onClick={() => start(async () => {
            const result = await takeExpert1Request(detail.id, detail.row_version, crypto.randomUUID());
            if (!result.ok) setError(result.error); else window.location.reload();
          })}>Prendi in carico</button>
          <select className="min-h-11 rounded-lg border px-2" value={assignee} onChange={(event) => setAssignee(event.target.value)} aria-label="Esperto assegnatario">
            {experts.map((expert) => <option key={expert.user_id} value={expert.user_id}>{expert.email || expert.user_id}</option>)}
          </select>
          <button type="button" className="app-primary min-h-11 rounded-lg px-3 text-sm font-semibold" disabled={pending || !assignee} onClick={() => start(async () => {
            const result = await assignExpert1Request(detail.id, assignee, detail.assignment_version, crypto.randomUUID());
            if (!result.ok) setError(result.error); else window.location.reload();
          })}>Assegna / riassegna</button>
        </section>
      ) : null}

      <section className="rounded-xl border bg-white p-4 space-y-3">
        <h2 className="text-sm font-bold">Risposta</h2>
        {detail.status === "answered" ? (
          <p className="text-sm">Una correzione genera una nuova versione visibile. La precedente resta nello storico.</p>
        ) : null}
        {lines.map((line, index) => (
          <fieldset key={line.request_line_id} className="rounded-lg border p-3">
            <legend className="text-xs font-bold">Riga {index + 1}</legend>
            <select className="mt-1 rounded border px-2 py-1" value={line.valuation_kind} onChange={(event) => updateLine(index, { valuation_kind: event.target.value as Expert1ResponseLineInput["valuation_kind"] })}>
              <option value="point">Prezzo puntuale</option>
              <option value="range">Intervallo</option>
              <option value="deepen">Da approfondire</option>
            </select>
            {line.valuation_kind === "deepen" ? (
              <input className="mt-2 w-full rounded border px-2 py-1" placeholder="Motivazione" value={line.deepen_reason ?? ""} onChange={(event) => updateLine(index, { deepen_reason: event.target.value, price_min: "", price_max: "" })} />
            ) : (
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <input className="rounded border px-2 py-1" placeholder="Min" value={line.price_min ?? ""} onChange={(event) => updateLine(index, { price_min: event.target.value })} />
                {line.valuation_kind === "range" ? <input className="rounded border px-2 py-1" placeholder="Max" value={line.price_max ?? ""} onChange={(event) => updateLine(index, { price_max: event.target.value })} /> : null}
                <select className="rounded border px-2 py-1" value={line.price_unit} onChange={(event) => updateLine(index, { price_unit: event.target.value as "eur_t" | "eur_m" })}>
                  <option value="eur_t">€/t</option>
                  <option value="eur_m">€/m</option>
                </select>
                <input className="rounded border px-2 py-1" placeholder="Resa" value={line.yield_place ?? ""} onChange={(event) => updateLine(index, { yield_place: event.target.value })} />
                <select className="rounded border px-2 py-1" value={line.transport_term ?? ""} onChange={(event) => updateLine(index, { transport_term: event.target.value as Expert1ResponseLineInput["transport_term"] })}>
                  <option value="included">Trasporto incluso</option>
                  <option value="excluded">Trasporto escluso</option>
                  <option value="tbd">Trasporto da definire</option>
                </select>
                <select className="rounded border px-2 py-1" value={line.vat_treatment ?? ""} onChange={(event) => updateLine(index, { vat_treatment: event.target.value as Expert1ResponseLineInput["vat_treatment"] })}>
                  <option value="excluded">IVA esclusa</option>
                  <option value="included">IVA inclusa</option>
                  <option value="tbd">IVA da definire</option>
                </select>
                <input type="date" className="rounded border px-2 py-1" value={line.valuation_date ?? ""} onChange={(event) => updateLine(index, { valuation_date: event.target.value })} aria-label="Data valutazione" />
                <input type="date" className="rounded border px-2 py-1" value={line.valid_until ?? ""} onChange={(event) => updateLine(index, { valid_until: event.target.value })} aria-label="Validità" />
                <input className="rounded border px-2 py-1 sm:col-span-2" placeholder="Reperibilità indicativa" value={line.availability_note ?? ""} onChange={(event) => updateLine(index, { availability_note: event.target.value })} />
                <input className="rounded border px-2 py-1 sm:col-span-2" placeholder="Commento" value={line.comment ?? ""} onChange={(event) => updateLine(index, { comment: event.target.value })} />
              </div>
            )}
          </fieldset>
        ))}
        <div className="flex flex-wrap gap-2">
          <input className="rounded border px-2 py-1" placeholder="Cerca azienda Network" value={companyQuery} onChange={(event) => setCompanyQuery(event.target.value)} />
          <button type="button" className="app-secondary min-h-11 rounded-lg px-3 text-sm" onClick={() => start(async () => {
            setCompanyHits(await searchExpert1Companies(companyQuery));
          })}>Cerca</button>
        </div>
        <input className="w-full rounded border px-2 py-1" placeholder="Motivazione azienda" value={motivation} onChange={(event) => setMotivation(event.target.value)} />
        <input className="w-full rounded border px-2 py-1" placeholder="Rapporto commerciale rilevante, se presente" value={relationship} onChange={(event) => setRelationship(event.target.value)} />
        {companyHits.map((company) => (
          <button key={company.id} type="button" className="block text-left text-sm underline" onClick={() => {
            setPreview(false);
            setRecommendations((current) => [...current, {
              network_company_id: company.id,
              company_name_snapshot: company.name,
              motivation,
              commercial_relationship: relationship || undefined,
            }]);
          }}>{company.name}</button>
        ))}
        <button type="button" className="text-sm underline" onClick={() => {
          setPreview(false);
          setRecommendations((current) => [...current, { motivation, general_channel_note: "Canale generale: nessun profilo Network idoneo." }]);
        }}>Aggiungi indicazione di canale generale</button>
        {recommendations.map((rec, index) => (
          <p key={index} className="text-sm">{rec.company_name_snapshot || rec.general_channel_note} · {rec.motivation}</p>
        ))}
        <div className="flex flex-wrap gap-2">
          <button type="button" className="app-secondary min-h-11 rounded-lg px-3 text-sm font-semibold" onClick={() => start(async () => {
            const result = await saveExpert1Draft(detail.id, { lines, recommendations });
            setDraftSaved(result.ok);
            if (!result.ok) setError(result.error);
          })}>Salva bozza privata</button>
          {draftSaved ? <p role="status" className="text-sm">Bozza privata salvata.</p> : null}
          <button type="button" className="app-secondary min-h-11 rounded-lg px-3 text-sm font-semibold" onClick={() => setPreview(true)}>Anteprima cliente</button>
          <button type="button" className="app-primary min-h-11 rounded-lg px-3 text-sm font-semibold" disabled={pending || !preview} onClick={() => start(async () => {
            const result = await sendExpert1Response({
              id: detail.id,
              version: detail.row_version,
              key: crypto.randomUUID(),
              previewConfirmed: preview,
              preview_hash: hash,
              requestLines: detail.lines.map((line) => ({
                id: String(line.id),
                quantity: String(line.quantity),
                quantity_unit: String(line.quantity_unit),
                length_m: line.length_m == null ? null : String(line.length_m),
                weight_kg_m: line.weight_kg_m == null ? null : String(line.weight_kg_m),
              })),
              lines,
              recommendations,
            });
            if (!result.ok) setError(result.error); else window.location.reload();
          })}>Invia risposta</button>
        </div>
        {preview ? (
          <div className="rounded-lg bg-[var(--brand-primary-soft)] p-3 text-sm" data-testid="expert1-customer-preview">
            <p className="font-semibold">{EXPERT1_DISCLAIMER.it}</p>
            <p className="text-xs">Indicazione dell'esperto, non offerta vincolante e non disponibilità verificata.</p>
            {lines.map((line) => {
              const source = detail.lines.find((row) => String(row.id) === line.request_line_id);
              const amountMin = line.valuation_kind === "deepen" ? null : lineAmount({
                quantity: String(source?.quantity ?? ""),
                quantity_unit: String(source?.quantity_unit ?? ""),
                length_m: source?.length_m == null ? null : String(source.length_m),
                weight_kg_m: source?.weight_kg_m == null ? null : String(source.weight_kg_m),
                price: line.price_min,
                price_unit: line.price_unit,
              });
              const amountMax = line.valuation_kind === "deepen" ? null : lineAmount({
                quantity: String(source?.quantity ?? ""),
                quantity_unit: String(source?.quantity_unit ?? ""),
                length_m: source?.length_m == null ? null : String(source.length_m),
                weight_kg_m: source?.weight_kg_m == null ? null : String(source.weight_kg_m),
                price: line.valuation_kind === "range" ? line.price_max : line.price_min,
                price_unit: line.price_unit,
              });
              const transport = line.transport_term === "included" ? "Trasporto incluso" : line.transport_term === "excluded" ? "Trasporto escluso" : "Trasporto da definire";
              const vat = line.vat_treatment === "included" ? "IVA inclusa" : line.vat_treatment === "excluded" ? "IVA esclusa" : "IVA da definire";
              const amountLabel = amountMin?.amount
                ? `${amountMin.amount}${amountMax?.amount && amountMax.amount !== amountMin.amount ? `–${amountMax.amount}` : ""} €`
                : "importo non calcolabile";
              return (
                <p key={line.request_line_id}>
                  {line.valuation_kind === "deepen"
                    ? `Da approfondire: ${line.deepen_reason ?? ""}`
                    : `${line.price_min}${line.price_max ? "–" + line.price_max : ""} ${line.price_unit === "eur_m" ? "€/m" : "€/t"} · ${amountLabel} · ${transport} · ${vat}`}
                </p>
              );
            })}
            {recommendations.map((rec, index) => (
              <p key={index}>{rec.company_name_snapshot || rec.general_channel_note}: {rec.motivation}</p>
            ))}
          </div>
        ) : null}
      </section>

      <section className="rounded-xl border bg-white p-4 space-y-2">
        <h2 className="text-sm font-bold">Comunicazioni</h2>
        {detail.messages.map((item) => (
          <p key={item.id} className="text-sm">
            <span className={item.visibility === "internal" ? "font-semibold text-[#8a5a00]" : "font-semibold"}>
              {item.visibility === "internal" ? "Nota interna" : "Visibile al cliente"}
            </span>
            {" · "}{item.author_kind}: {item.body}
          </p>
        ))}
        <textarea className="w-full rounded border px-2 py-1" value={message} onChange={(event) => setMessage(event.target.value)} placeholder="Messaggio visibile al cliente" />
        <button type="button" className="app-secondary min-h-11 rounded-lg px-3 text-sm" onClick={() => start(async () => {
          const result = await sendExpert1StaffMessage(detail.id, message, "requester", crypto.randomUUID());
          if (!result.ok) setError(result.error); else window.location.reload();
        })}>Invia al cliente</button>
        <textarea className="w-full rounded border px-2 py-1" value={internal} onChange={(event) => setInternal(event.target.value)} placeholder="Nota interna riservata (non visibile al cliente)" />
        <button type="button" className="app-secondary min-h-11 rounded-lg px-3 text-sm" onClick={() => start(async () => {
          const result = await sendExpert1StaffMessage(detail.id, internal, "internal", crypto.randomUUID());
          if (!result.ok) setError(result.error); else window.location.reload();
        })}>Salva nota interna</button>
      </section>
      </div>
      {error ? <p role="alert" className="text-sm font-semibold text-[#8a1f1f]">{error}</p> : null}
    </div>
  );
}
