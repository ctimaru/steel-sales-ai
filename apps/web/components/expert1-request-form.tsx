"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { createExpert1Request } from "@/app/(workspace)/rfq-hub/price-requests/actions";
import {
  EXPERT1_PRIVACY_NOTICE,
  detectAmbiguities,
  validateRequestDraft,
  type Expert1LineInput,
  type Expert1Locale,
} from "@/lib/expert1-price-request";
import { appRoutes } from "@/lib/routes";

const emptyLine = (): Expert1LineInput => ({
  product_description: "",
  quantity: "",
  quantity_unit: "",
  geometry: "",
  dimensions: "",
  thickness: "",
  standard_code: "",
  grade_code: "",
  finish_code: "",
  length_m: "",
  weight_kg_m: "",
});

export function Expert1RequestForm({
  locale = "it",
  initialLines,
  sourceKind = "manual",
  sourceDistintaId,
  sourceLabel,
  lockedFromDistinta = false,
}: {
  locale?: Expert1Locale;
  initialLines?: Expert1LineInput[];
  sourceKind?: string;
  sourceDistintaId?: string;
  sourceLabel?: string;
  lockedFromDistinta?: boolean;
}) {
  const it = locale === "it";
  const router = useRouter();
  const [pending, start] = useTransition();
  const [step, setStep] = useState<"edit" | "review">("edit");
  const [error, setError] = useState("");
  const [destinationMode, setDestinationMode] = useState<"delivery" | "pickup">("delivery");
  const [destinationPlace, setDestinationPlace] = useState("");
  const [purpose, setPurpose] = useState("");
  const [notes, setNotes] = useState("");
  const [neededBy, setNeededBy] = useState("");
  const [lines, setLines] = useState<Expert1LineInput[]>(
    initialLines?.length ? initialLines.map((line) => ({ ...emptyLine(), ...line })) : [emptyLine()],
  );
  const [selected, setSelected] = useState<boolean[]>(
    (initialLines?.length ? initialLines : [emptyLine()]).map(() => true),
  );
  const idempotency = useMemo(() => crypto.randomUUID(), []);

  const chosen = lines.filter((_, index) => selected[index]);

  function updateLine(index: number, patch: Partial<Expert1LineInput>) {
    setLines((current) => current.map((line, i) => (i === index ? { ...line, ...patch } : line)));
  }

  function goReview() {
    const errors = validateRequestDraft({
      destination_mode: destinationMode,
      destination_place: destinationPlace,
      lines: chosen,
    });
    if (errors.length) {
      setError(errors[0]);
      return;
    }
    setError("");
    setStep("review");
  }

  function submit() {
    if (pending) return;
    start(async () => {
      const result = await createExpert1Request({
        destination_mode: destinationMode,
        destination_place: destinationPlace,
        purpose,
        notes,
        needed_by: neededBy,
        source_kind: sourceKind,
        source_distinta_id: sourceDistintaId,
        source_label: sourceLabel,
        lines: chosen,
        idempotency_key: idempotency,
        confirmed: true,
      });
      if (!result.ok || !result.id) {
        setError(result.ok ? "Invio non riuscito" : result.error);
        return;
      }
      router.push(
        sourceDistintaId
          ? `${appRoutes.rfqHub.savedDistinta(sourceDistintaId)}#valutazione`
          : appRoutes.rfqHub.priceRequest(result.id),
      );
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      {step === "edit" ? (
        <>
          <fieldset className="rounded-xl border border-[var(--border)] bg-white p-4">
            <legend className="px-1 text-sm font-bold text-[var(--brand-deep)]">
              {it ? "Destinazione" : "Destination"}
            </legend>
            <div className="mt-2 flex flex-wrap gap-3">
              <label className="inline-flex min-h-11 items-center gap-2 text-sm">
                <input type="radio" name="dest" checked={destinationMode === "delivery"} onChange={() => setDestinationMode("delivery")} />
                {it ? "Consegna" : "Delivery"}
              </label>
              <label className="inline-flex min-h-11 items-center gap-2 text-sm">
                <input type="radio" name="dest" checked={destinationMode === "pickup"} onChange={() => setDestinationMode("pickup")} />
                {it ? "Ritiro" : "Pickup"}
              </label>
            </div>
            <label className="mt-3 block text-sm font-semibold">
              {it ? "Zona di consegna o ritiro" : "Delivery or pickup area"}
              <input
                className="mt-1 w-full rounded-lg border border-[var(--border)] px-3 py-2"
                value={destinationPlace}
                onChange={(event) => setDestinationPlace(event.target.value)}
                required
                maxLength={160}
              />
            </label>
            <label className="mt-3 block text-sm font-semibold">
              {it ? "Data richiesta" : "Requested date"}
              <input type="date" className="mt-1 w-full rounded-lg border border-[var(--border)] px-3 py-2" value={neededBy} onChange={(event) => setNeededBy(event.target.value)} />
            </label>
            <label className="mt-3 block text-sm font-semibold">
              {it ? "Finalità" : "Purpose"}
              <input className="mt-1 w-full rounded-lg border border-[var(--border)] px-3 py-2" value={purpose} onChange={(event) => setPurpose(event.target.value)} maxLength={500} />
            </label>
            <label className="mt-3 block text-sm font-semibold">
              {it ? "Note per questa richiesta" : "Notes for this request"}
              <textarea className="mt-1 w-full rounded-lg border border-[var(--border)] px-3 py-2" value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={2000} />
            </label>
          </fieldset>

          {lines.map((line, index) => {
            const ambiguities = detectAmbiguities(line);
            return (
              <fieldset key={index} className="rounded-xl border border-[var(--border)] bg-white p-4">
                <legend className="px-1 text-sm font-bold text-[var(--brand-deep)]">
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={selected[index] ?? false}
                      onChange={(event) => setSelected((current) => current.map((value, i) => (i === index ? event.target.checked : value)))}
                    />
                    {it ? `Articolo ${index + 1}` : `Item ${index + 1}`}
                  </label>
                </legend>
                {lockedFromDistinta ? (
                  <p className="mt-2 text-sm">
                    <strong>{line.product_description}</strong>
                    <span className="mt-1 block text-xs text-[var(--text-secondary)]">
                      {line.quantity} {line.quantity_unit}
                      {[line.standard_code, line.grade_code].filter(Boolean).length
                        ? ` · ${[line.standard_code, line.grade_code].filter(Boolean).join(" · ")}`
                        : ""}
                    </span>
                  </p>
                ) : (
                <>
                <label className="mt-2 block text-sm font-semibold">
                  {it ? "Prodotto" : "Product"}
                  <input className="mt-1 w-full rounded-lg border px-3 py-2" value={line.product_description} onChange={(event) => updateLine(index, { product_description: event.target.value })} />
                </label>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  <label className="text-sm font-semibold">{it ? "Geometria" : "Geometry"}<input className="mt-1 w-full rounded-lg border px-3 py-2" value={line.geometry ?? ""} onChange={(event) => updateLine(index, { geometry: event.target.value })} /></label>
                  <label className="text-sm font-semibold">{it ? "Dimensioni" : "Dimensions"}<input className="mt-1 w-full rounded-lg border px-3 py-2" value={line.dimensions ?? ""} onChange={(event) => updateLine(index, { dimensions: event.target.value })} /></label>
                  <label className="text-sm font-semibold">{it ? "Spessore" : "Thickness"}<input className="mt-1 w-full rounded-lg border px-3 py-2" value={line.thickness ?? ""} onChange={(event) => updateLine(index, { thickness: event.target.value })} /></label>
                  <label className="text-sm font-semibold">{it ? "Norma" : "Standard"}<input className="mt-1 w-full rounded-lg border px-3 py-2" value={line.standard_code ?? ""} onChange={(event) => updateLine(index, { standard_code: event.target.value })} /></label>
                  <label className="text-sm font-semibold">{it ? "Qualità" : "Grade"}<input className="mt-1 w-full rounded-lg border px-3 py-2" value={line.grade_code ?? ""} onChange={(event) => updateLine(index, { grade_code: event.target.value })} /></label>
                  <label className="text-sm font-semibold">{it ? "Finitura" : "Finish"}<input className="mt-1 w-full rounded-lg border px-3 py-2" value={line.finish_code ?? ""} onChange={(event) => updateLine(index, { finish_code: event.target.value })} /></label>
                  <label className="text-sm font-semibold">{it ? "Lunghezza (m)" : "Length (m)"}<input className="mt-1 w-full rounded-lg border px-3 py-2" value={line.length_m ?? ""} onChange={(event) => updateLine(index, { length_m: event.target.value })} /></label>
                  <label className="text-sm font-semibold">{it ? "kg/m teorico" : "Theoretical kg/m"}<input className="mt-1 w-full rounded-lg border px-3 py-2" value={line.weight_kg_m ?? ""} onChange={(event) => updateLine(index, { weight_kg_m: event.target.value })} /></label>
                  <label className="text-sm font-semibold">{it ? "Quantità" : "Quantity"}<input className="mt-1 w-full rounded-lg border px-3 py-2" value={line.quantity} onChange={(event) => updateLine(index, { quantity: event.target.value })} /></label>
                  <label className="text-sm font-semibold">{it ? "Unità" : "Unit"}
                    <select className="mt-1 w-full rounded-lg border px-3 py-2" value={line.quantity_unit} onChange={(event) => updateLine(index, { quantity_unit: event.target.value as Expert1LineInput["quantity_unit"] })}>
                      <option value="">{it ? "Scegli" : "Choose"}</option>
                      <option value="kg">kg</option>
                      <option value="t">t</option>
                      <option value="m">m</option>
                      <option value="bars">{it ? "barre" : "bars"}</option>
                      <option value="pcs">{it ? "pezzi" : "pcs"}</option>
                    </select>
                  </label>
                </div>
                </>
                )}
                {ambiguities.length ? (
                  <p className="mt-2 text-xs font-semibold text-[#8a5a00]" role="status">
                    {it ? "Dati da completare: " : "Missing details: "}{ambiguities.join(" · ")}
                  </p>
                ) : null}
              </fieldset>
            );
          })}
          {lockedFromDistinta ? null : (
          <button type="button" className="app-secondary inline-flex min-h-11 items-center rounded-lg px-4 text-sm font-semibold" onClick={() => { setLines((current) => [...current, emptyLine()]); setSelected((current) => [...current, true]); }}>
            {it ? "Aggiungi riga" : "Add line"}
          </button>
          )}
          {error ? <p role="alert" className="text-sm font-semibold text-[#8a1f1f]">{error}</p> : null}
          <button type="button" className="app-primary inline-flex min-h-11 items-center rounded-lg px-4 text-sm font-semibold" onClick={goReview}>
            {it ? "Rivedi riepilogo" : "Review summary"}
          </button>
        </>
      ) : (
        <section className="rounded-xl border border-[var(--border)] bg-white p-4">
          <h2 className="text-lg font-bold text-[var(--brand-deep)]">{it ? "Riepilogo esatto" : "Exact summary"}</h2>
          <p className="mt-2 text-sm">{destinationMode === "delivery" ? (it ? "Consegna" : "Delivery") : (it ? "Ritiro" : "Pickup")}: {destinationPlace}</p>
          {purpose ? <p className="text-sm">{it ? "Finalità" : "Purpose"}: {purpose}</p> : null}
          {notes ? <p className="text-sm">{it ? "Note" : "Notes"}: {notes}</p> : null}
          <ul className="mt-3 space-y-2">
            {chosen.map((line, index) => (
              <li key={index} className="rounded-lg bg-[var(--brand-primary-soft)] p-3 text-sm">
                <strong>{line.product_description}</strong>
                <div>{line.quantity} {line.quantity_unit} · {[line.dimensions, line.standard_code, line.grade_code].filter(Boolean).join(" · ")}</div>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm font-semibold text-[var(--brand-deep)]">{EXPERT1_PRIVACY_NOTICE[locale]}</p>
          {error ? <p role="alert" className="mt-2 text-sm font-semibold text-[#8a1f1f]">{error}</p> : null}
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" className="app-secondary inline-flex min-h-11 items-center rounded-lg px-4 text-sm font-semibold" onClick={() => setStep("edit")}>
              {it ? "Modifica" : "Edit"}
            </button>
            <button type="button" disabled={pending} className="app-primary inline-flex min-h-11 items-center rounded-lg px-4 text-sm font-semibold disabled:opacity-50" onClick={submit}>
              {pending ? (it ? "Invio…" : "Sending…") : (it ? "Conferma e invia" : "Confirm and send")}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
