"use client";

import { useRef, useState } from "react";
import { importStockPilotCsv, type StockCsvImportPilotResult } from "@/app/(italian)/(workspace)/network/actions";
import {
  parseStockCsvImport,
  SSP1D_STOCK_CSV_MAX_BYTES,
  SSP1D_STOCK_CSV_MAX_ROWS,
  SSP1D_STOCK_CSV_HEADERS,
} from "@/lib/ssp1d-stock-csv";

const CSV_EXAMPLE = [
  SSP1D_STOCK_CSV_HEADERS.join(";"),
  "stock;Tubo strutturale;12,5;t;EN 10219;S355J2H;100x100x6;Milano;",
  "incoming;Tubo tondo;180;m;EN 10219;S235JRH;60,3x3;Brescia;2027-01-20",
].join("\n");

export function StockCsvPilotImport({ companyId, disabled, onSaved }: {
  companyId: string;
  disabled: boolean;
  onSaved: (message: string) => void;
}) {
  const [csv, setCsv] = useState<string | null>(null);
  const [filename, setFilename] = useState("");
  const [loadError, setLoadError] = useState("");
  const [feedback, setFeedback] = useState<StockCsvImportPilotResult | null>(null);
  const [saving, setSaving] = useState(false);
  const requestInFlight = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const preview = csv === null ? null : parseStockCsvImport(csv, companyId);

  async function loadFile(file?: File) {
    setFeedback(null);
    setCsv(null);
    setLoadError("");
    setFilename("");
    if (!file) return;
    if (!/\.csv$/i.test(file.name) || file.size > SSP1D_STOCK_CSV_MAX_BYTES) {
      setLoadError("Seleziona un file .csv di massimo 32 KB.");
      return;
    }
    try {
      const content = await file.text();
      const result = parseStockCsvImport(content, companyId);
      setCsv(content);
      setFilename(file.name);
      if (!result.ok) setLoadError(result.message);
    } catch {
      setLoadError("Impossibile leggere il file selezionato.");
    }
  }

  async function saveDrafts() {
    if (requestInFlight.current || saving || disabled || !csv || !preview?.ok) return;
    requestInFlight.current = true;
    setSaving(true);
    setFeedback(null);
    try {
      const result = await importStockPilotCsv(companyId, csv);
      setFeedback(result);
      if (result.status === "saved") {
        setCsv(null);
        setFilename("");
        if (fileInput.current) fileInput.current.value = "";
        onSaved(result.message);
      } else if (result.status === "partial") {
        onSaved(result.message); // refresh the real list before the user considers a retry
      }
    } catch {
      setFeedback({
        status: "error", imported: 0, skipped: 0,
        message: "Esito non confermato. Aggiorna l'elenco prima di riprovare; alcune bozze potrebbero essere state create.",
      });
    } finally {
      requestInFlight.current = false;
      setSaving(false);
    }
  }

  return (
    <details data-testid="ssp1d-stock-csv-pilot" className="group min-w-0 overflow-hidden rounded-[24px] border border-[#bfd8c6] bg-[#f2f8f2]">
      <summary className="flex min-h-20 cursor-pointer list-none items-center justify-between gap-4 p-4 marker:hidden focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-[#1a7651] sm:p-5 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0">
          <span className="block text-[10px] font-bold uppercase tracking-[0.17em] text-[#27734f]">Stock+ · Pilota riservato</span>
          <span className="mt-1 block text-base font-semibold tracking-[-0.02em] text-[#173e2c]">Importa le tue disponibilità da CSV</span>
          <span className="mt-1 block text-xs leading-5 text-[#526c5b]">Anteprima e controllo prima di creare bozze private, senza pubblicazione automatica.</span>
        </span>
        <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#bdd3c3] bg-white text-[#23573d] transition-transform group-open:rotate-180">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="m3 6 5 5 5-5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </span>
      </summary>

      <div className="space-y-5 border-t border-[#d6e5d9] bg-white p-4 sm:p-5">
        <div className="grid gap-3 sm:grid-cols-3">
          {[
            ["01", "Carica", "CSV con prodotti, quantità e specifiche."],
            ["02", "Controlla", "Verifica ogni riga prima di salvare."],
            ["03", "Crea bozze", "Pubblicherai poi dall'editor gratuito."],
          ].map(([step, title, caption]) => (
            <div key={step} className="rounded-2xl border border-[#e1e9e3] bg-[#fafcf9] p-3">
              <span className="text-[11px] font-bold text-[#3d8b5a]">{step}</span>
              <p className="mt-1 text-sm font-bold text-[#1d4832]">{title}</p>
              <p className="mt-1 text-xs leading-5 text-[#58705f]">{caption}</p>
            </div>
          ))}
        </div>

        <div>
          <label htmlFor="ssp1d-stock-csv-file" className="block text-xs font-bold text-[#244b35]">Seleziona il CSV del magazzino</label>
          <input
            ref={fileInput}
            id="ssp1d-stock-csv-file"
            type="file"
            accept=".csv,text/csv"
            disabled={disabled || saving}
            onChange={(event) => void loadFile(event.currentTarget.files?.[0])}
            className="mt-2 block w-full min-w-0 rounded-xl border border-[#d3e2d7] bg-[#f8faf8] p-3 text-xs text-[#315241] file:mr-3 file:rounded-lg file:border-0 file:bg-[#deefe3] file:px-3 file:py-2 file:text-xs file:font-semibold file:text-[#164c33] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#227447]"
          />
          <p className="mt-2 text-xs leading-5 text-[#5b7161]">
            Massimo {SSP1D_STOCK_CSV_MAX_ROWS} righe e 32 KB per lotto; separatore <strong>;</strong> oppure <strong>,</strong>.
            Per i decimali italiani usa <strong>;</strong> e quantità come <strong>12,5</strong>.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <a href={"data:text/csv;charset=utf-8," + encodeURIComponent(CSV_EXAMPLE)} download="smart-steel-stock-modello.csv"
              className="inline-flex min-h-10 items-center rounded-full border border-[#bbd3c3] px-4 py-2 text-xs font-bold text-[#185f3c] hover:bg-[#ecf5ef] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#185f3c]">
              Scarica modello CSV
            </a>
            <span className="text-xs text-[#6b7b70]">Nove colonne obbligatorie; le celle vuote sono ammesse dove facoltative.</span>
          </div>
        </div>

        {loadError ? (
          <p role="alert" data-testid="ssp1d-csv-error" className="rounded-xl border border-[#eac4b7] bg-[#fff7f2] px-4 py-3 text-xs leading-6 text-[#93472e]">{loadError}</p>
        ) : null}

        {preview?.ok ? (
          <div data-testid="ssp1d-csv-preview" className="min-w-0 space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#2c7752]">Anteprima privata</p>
                <h3 className="mt-1 text-base font-semibold text-[#163e2c]">{preview.rows.length} {preview.rows.length === 1 ? "posizione valida" : "posizioni valide"}</h3>
              </div>
              <span className="text-xs text-[#58725e]">{filename}</span>
            </div>
            <div className="overflow-x-auto rounded-2xl border border-[#dae8de]">
              <table className="min-w-[670px] w-full text-left text-xs">
                <thead className="bg-[#ebf4ed] text-[#2d6345]">
                  <tr><th scope="col" className="px-3 py-3">Riga</th><th scope="col" className="px-3 py-3">Tipo</th><th scope="col" className="px-3 py-3">Prodotto e specifiche</th><th scope="col" className="px-3 py-3 text-right">Quantità</th><th scope="col" className="px-3 py-3">Località / data</th><th scope="col" className="px-3 py-3">Stato</th></tr>
                </thead>
                <tbody className="divide-y divide-[#ecf1ed] text-[#34523e]">
                  {preview.rows.map(({ line, input }) => (
                    <tr key={line}>
                      <td className="px-3 py-3 tabular-nums">{line}</td>
                      <td className="px-3 py-3">{input.kind === "stock" ? "Stock" : input.kind === "incoming" ? "Arrivo" : "Produzione"}</td>
                      <td className="max-w-[240px] break-words px-3 py-3">
                        <span className="font-semibold">{input.productName}</span>
                        <span className="mt-1 block text-[11px] text-[#627669]">{[input.standard, input.grade, input.dimensions].filter(Boolean).join(" · ") || "Nessuna specifica"}</span>
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums">{input.quantity} {input.unit}</td>
                      <td className="px-3 py-3">{[input.location, input.availableOn].filter(Boolean).join(" · ") || "—"}</td>
                      <td className="px-3 py-3"><span className="rounded-full bg-[#e6eee7] px-2 py-1 font-semibold text-[#406149]">Bozza</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs leading-5 text-[#66776a]">
              Le posizioni già presenti vengono ignorate dopo un nuovo controllo sul server. L'importazione pilota
              non è una transazione unica: se si interrompe, alcune bozze potrebbero essere state salvate. Verifica
              l'elenco prima di ripetere il file.
            </p>
            <button type="button" onClick={() => void saveDrafts()} disabled={disabled || saving}
              className="inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-[#1a5144] px-6 py-3 text-sm font-bold text-white transition-colors hover:bg-[#246b51] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#21634b] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-45 sm:w-auto">
              {saving ? "Importazione in corso…" : "Conferma e crea " + preview.rows.length + " bozze private"}
            </button>
          </div>
        ) : null}
        {feedback ? (
          <p role={feedback.status === "saved" ? "status" : "alert"} data-testid="ssp1d-csv-result"
            className={"rounded-xl border px-4 py-3 text-xs leading-6 " +
              (feedback.status === "saved" ? "border-[#bfdbc6] bg-[#eaf6ed] text-[#215738]" : "border-[#e8d5b9] bg-[#fff9ee] text-[#795320]")}>
            {feedback.message}
          </p>
        ) : null}
        <p className="border-t border-[#e2eae4] pt-3 text-xs leading-5 text-[#5b7061]">
          Il pilota Stock+ non modifica la rivendicazione gratuita, non concede accesso a Network PRO
          e non invia automaticamente prezzi, clienti o disponibilità pubbliche.
        </p>
      </div>
    </details>
  );
}
