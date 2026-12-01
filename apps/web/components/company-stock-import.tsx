"use client";

import { useMemo, useRef, useState } from "react";
import { saveCompanyStockImport } from "@/app/(workspace)/network/actions";
import {
  STOCK_IMPORT_BATCH_ROWS,
  STOCK_IMPORT_MAX_BYTES,
  normalizeStockImportSheet,
  parseStockImportCsv,
  previewStockImport,
  stockImportFieldLabels,
  stockImportFields,
  suggestStockImportMapping,
  type StockImportField,
  type StockImportKind,
  type StockImportMapping,
  type StockImportPreview,
  type StockImportNumberLocale,
} from "@/lib/company-stock-import";

const inputClass = "mt-1 min-h-11 w-full min-w-0 rounded-lg border border-[#ceddd3] bg-white px-2.5 py-2 text-xs text-[#263e33] outline-none focus:border-[#1a7651] focus:ring-2 focus:ring-[#e5efeb] sm:min-h-9";
const labelClass = "block min-w-0 text-xs font-medium text-[#52665a]";
const actionClass = "inline-flex min-h-11 items-center justify-center rounded-lg border px-3 py-2 text-xs font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1a5144] disabled:cursor-not-allowed disabled:opacity-45 sm:min-h-9";
const secondaryClass = actionClass + " border-[#cddbd2] bg-white text-[#175640] hover:bg-[#f3f7f4]";
const primaryClass = actionClass + " border-[#1a5144] bg-[#1a5144] text-white hover:bg-[#226657]";
const mandatoryFields = ["product_name", "quantity", "unit"] as const;

export function CompanyStockImport({ companyId, onSaved, onCancel }: {
  companyId: string;
  onSaved: (message: string) => void;
  onCancel: () => void;
}) {
  const [fileName, setFileName] = useState("");
  const [table, setTable] = useState<string[][] | null>(null);
  const [mapping, setMapping] = useState<StockImportMapping>({});
  const [defaultKind, setDefaultKind] = useState<StockImportKind>("stock");
  const [numberLocale, setNumberLocale] = useState<StockImportNumberLocale>("it");
  const [fileError, setFileError] = useState("");
  const [acknowledged, setAcknowledged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [resultMessage, setResultMessage] = useState("");
  const saving = useRef(false);
  const statusRef = useRef<HTMLDivElement>(null);

  const preview = useMemo((): { value: StockImportPreview | null; error: string } => {
    if (!table) return { value: null, error: "" };
    try {
      return { value: previewStockImport(table, mapping, defaultKind, numberLocale), error: "" };
    } catch (error) {
      return { value: null, error: error instanceof Error ? error.message : "Impossibile leggere l'anteprima." };
    }
  }, [table, mapping, defaultKind, numberLocale]);

  async function handleFile(file: File | undefined) {
    if (!file || saving.current) return;
    setFileName(file.name);
    setTable(null);
    setMapping({});
    setAcknowledged(false);
    setResultMessage("");
    setProgress(0);
    if (file.size === 0 || file.size > STOCK_IMPORT_MAX_BYTES) {
      setFileError("Il file deve essere non vuoto e non superare 2 MB.");
      return;
    }
    const csv = /\.csv$/i.test(file.name);
    const xlsx = /\.xlsx$/i.test(file.name);
    setNumberLocale(xlsx ? "en" : "it"); // Native XLSX numbers use a dot; CSV defaults to Italian notation.
    if (!csv && !xlsx) {
      setFileError("Seleziona un file .csv o .xlsx. I vecchi .xls non sono supportati.");
      return;
    }
    setFileError("");
    try {
      const rows = csv
        ? parseStockImportCsv(await file.text())
        : normalizeStockImportSheet(await (async () => {
          const { readSheet } = await import("read-excel-file/browser");
          return readSheet(file);
        })());
      setTable(rows);
      setMapping(suggestStockImportMapping(rows[0]));
    } catch (error) {
      setFileError(error instanceof Error ? error.message : "Impossibile leggere il file.");
    }
  }
  function setAckowledgement(value: boolean) {
    setAcknowledged(value);
  }
  function updateMapping(field: StockImportField, value: string) {
    setMapping((old) => ({ ...old, [field]: value === "" ? undefined : Number(value) }));
    setAcknowledged(false);
    setResultMessage("");
  }

  async function confirmImport() {
    if (!preview.value || !preview.value.ready.length || !acknowledged || saving.current) return;
    saving.current = true;
    setBusy(true);
    setProgress(0);
    setResultMessage("");
    let created = 0, skipped = 0;
    const rows = preview.value.ready;
    try {
      for (let offset = 0; offset < rows.length; offset += STOCK_IMPORT_BATCH_ROWS) {
        const batch = rows.slice(offset, offset + STOCK_IMPORT_BATCH_ROWS);
        const outcome = await saveCompanyStockImport(companyId, batch);
        if (outcome.status !== "saved") {
          setResultMessage(
            "Importazione interrotta al lotto " + (Math.floor(offset / STOCK_IMPORT_BATCH_ROWS) + 1) +
            ". " + outcome.message + " Confermate fino a ora: " + created +
            " " + (created === 1 ? "bozza privata" : "bozze private") + ". Prima di riprovare controlla le disponibilità aggiornate."
          );
          setAcknowledged(false);
          statusRef.current?.focus();
          return;
        }
        created += outcome.created;
        skipped += outcome.skipped;
        setProgress(Math.min(offset + batch.length, rows.length));
      }
      const message = "Importazione conclusa: " + created + " " +
        (created === 1 ? "bozza privata creata" : "bozze private create") + ", " + skipped + " " +
        (skipped === 1 ? "duplicato già presente ignorato" : "duplicati già presenti ignorati") +
        ". Nessuna posizione pubblicata.";
      setResultMessage(message);
      setAcknowledged(false);
      setTable(null);
      setFileName("");
      onSaved(message);
    } catch {
      setResultMessage("Esito non confermato. Alcuni lotti potrebbero essere stati salvati: controlla lo Stock prima di riprovare. I duplicati verranno ignorati.");
      setAcknowledged(false);
      statusRef.current?.focus();
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  const count = preview.value?.ready.length ?? 0;
  return (
    <section data-testid="stock-import-panel" aria-label="Importazione disponibilità" className="min-w-0 space-y-3 rounded-xl border border-[#b8cfc0] bg-[#f7faf8] p-3 sm:p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-[#173f35]">Importa disponibilità da CSV / Excel</h3>
          <p className="mt-1 text-xs leading-5 text-[#52665a]">Massimo 500 righe, file fino a 2 MB. Excel: primo foglio .xlsx. Il file viene letto localmente: solo le righe confermate arrivano al database.</p>
        </div>
        <button type="button" onClick={onCancel} disabled={busy} className={secondaryClass}>Chiudi</button>
      </div>
      <label className={labelClass}>Seleziona un file CSV o Excel
        <input data-testid="stock-import-file" type="file" accept=".csv,text/csv,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          disabled={busy} className="mt-1 block w-full min-w-0 rounded-lg border border-[#d1dfd5] bg-white px-2 py-2 text-xs file:mr-3 file:rounded-md file:border-0 file:bg-[#eaf4ed] file:px-2 file:py-1 file:text-xs file:font-semibold file:text-[#175640]"
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            void handleFile(file);
          }} />
      </label>
      {fileName ? <p className="break-all text-[11px] text-[#52665a]">File selezionato: {fileName}</p> : null}
      {fileError ? <p role="alert" data-testid="stock-import-file-error" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{fileError}</p> : null}

      {table ? (
        <div className="space-y-3">
          <div className="rounded-lg border border-[#dde8df] bg-white p-3">
            <h4 className="text-xs font-semibold text-[#264b3a]">Associa le colonne del file</h4>
            <p className="mt-1 text-[11px] leading-5 text-[#64736a]">Prodotto, quantità e unità sono obbligatori. Le colonne aggiuntive sono facoltative: non vengono dedotte misure, pesi o disponibilità.</p>
            <div className="mt-3 grid min-w-0 gap-2 sm:grid-cols-3">
              {mandatoryFields.map((field) => (
                <label key={field} className={labelClass}>{stockImportFieldLabels[field]}
                  <select data-testid={"stock-import-map-" + field} value={mapping[field] ?? ""} onChange={(e) => updateMapping(field, e.target.value)} disabled={busy} className={inputClass}>
                    <option value="">Seleziona colonna</option>
                    {table[0].map((header, i) => <option key={i} value={i}>{header || "Colonna " + (i + 1)}</option>)}
                  </select>
                </label>
              ))}
            </div>
            <label className={labelClass + " mt-3 max-w-xs"}>Formato quantità nel file
              <select data-testid="stock-import-number-locale" value={numberLocale} disabled={busy}
                onChange={(e) => { setNumberLocale(e.target.value as StockImportNumberLocale); setAcknowledged(false); setResultMessage(""); }} className={inputClass}>
                <option value="it">Italiano: 1.234,500 = 1234,5</option>
                <option value="en">Internazionale: 1,234.500 = 1234,5</option>
              </select>
            </label>
            <details className="mt-3" data-testid="stock-import-more-columns">
              <summary className="min-h-9 cursor-pointer py-2 text-xs font-semibold text-[#175640]">Altri campi: norma, grado, dimensioni, località, date e tipo</summary>
              <div className="mt-2 grid min-w-0 gap-2 sm:grid-cols-3">
                {stockImportFields.filter((field) => !mandatoryFields.some((m) => m === field)).map((field) => (
                  <label key={field} className={labelClass}>{stockImportFieldLabels[field]}
                    <select value={mapping[field] ?? ""} onChange={(e) => updateMapping(field, e.target.value)} disabled={busy} className={inputClass}>
                      <option value="">Non importare</option>
                      {table[0].map((header, i) => <option key={i} value={i}>{header || "Colonna " + (i + 1)}</option>)}
                    </select>
                  </label>
                ))}
              </div>
            </details>
            {mapping.kind === undefined ? (
              <label className={labelClass + " mt-3 max-w-xs"}>Tipo predefinito se manca la colonna
                <select value={defaultKind} onChange={(e) => { setDefaultKind(e.target.value as StockImportKind); setAcknowledged(false); }} disabled={busy} className={inputClass}>
                  <option value="stock">A magazzino</option>
                  <option value="incoming">In arrivo</option>
                  <option value="production">Produzione programmata</option>
                </select>
              </label>
            ) : null}
          </div>
          {preview.error ? (
            <p role="alert" data-testid="stock-import-mapping-error" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-[#775523]">{preview.error}</p>
          ) : null}
          {preview.value ? (
            <>
              <div data-testid="stock-import-counts" className="flex flex-wrap gap-2 text-xs">
                <span className="rounded-lg bg-[#e6f4ea] px-2 py-1 font-semibold text-[#175640]">{count} {count === 1 ? "riga valida" : "righe valide"}</span>
                <span className="rounded-lg bg-[#fff4e3] px-2 py-1 text-[#806127]">{preview.value.invalid} {preview.value.invalid === 1 ? "riga con errori" : "righe con errori"}</span>
                <span className="rounded-lg bg-[#e9edf0] px-2 py-1 text-[#53636a]">{preview.value.duplicate} {preview.value.duplicate === 1 ? "riga duplicata nel file" : "righe duplicate nel file"}</span>
              </div>
              <div className="max-w-full overflow-x-auto rounded-lg border border-[#d9e3dd] bg-white">
                <table data-testid="stock-import-preview" className="w-full min-w-[380px] text-left text-xs">
                  <thead><tr className="bg-[#f3f7f4] text-[#415c4b]"><th className="px-3 py-2">Riga</th><th className="px-3 py-2">Prodotto</th><th className="px-3 py-2">Quantità letta</th><th className="px-3 py-2">Esito</th></tr></thead>
                  <tbody>{preview.value.rows.slice(0, 15).map((row) => (
                    <tr key={row.line} className="border-t border-[#edf1ed]">
                      <td className="px-3 py-2 tabular-nums">{row.line}</td>
                      <td className="max-w-[200px] break-words px-3 py-2">{row.description || "—"}</td>
                      <td className="whitespace-nowrap px-3 py-2 tabular-nums">{row.draft ? row.draft.quantity.toLocaleString("it-IT", { maximumFractionDigits: 3 }) + " " + row.draft.unit : "—"}</td>
                      <td className={"px-3 py-2 " + (row.state === "error" ? "text-red-700" : row.state === "duplicate" ? "text-amber-800" : "text-[#175640]")}>{row.message}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
              {preview.value.rows.length > 15 ? <p className="text-[11px] text-[#52665a]">Anteprima: prime 15 righe su {preview.value.rows.length}. Il conteggio considera l'intero file.</p> : null}
              {preview.value.invalid > 0 ? (
                <details data-testid="stock-import-errors" className="rounded-lg border border-amber-200 bg-white p-3 text-xs">
                  <summary className="min-h-9 cursor-pointer font-semibold text-amber-900">Esamina {preview.value.invalid} {preview.value.invalid === 1 ? "riga da correggere" : "righe da correggere"} nel file</summary>
                  <ul className="mt-2 space-y-1">
                    {preview.value.rows.filter((row) => row.state === "error").slice(0, 20).map((row) => (
                      <li key={row.line} className="break-words text-[#785c26]">Riga {row.line}: {row.description || "prodotto assente"} — {row.message}</li>
                    ))}
                  </ul>
                  {preview.value.invalid > 20 ? <p className="mt-2 text-[11px] text-[#785c26]">Mostrati 20 errori su {preview.value.invalid}. Correggi il file e ricaricalo per riesaminare tutti.</p> : null}
                </details>
              ) : null}
              <p className="text-xs leading-5 text-[#52665a]">Anche i duplicati già presenti nel database (incluse posizioni non visibili tra le ultime 100) saranno ignorati. Le quantità differenti non sovrascrivono giacenze: usa l'editor per aggiornarle.</p>
              <label className="flex min-w-0 items-start gap-2 text-xs leading-5 text-[#334c3c]">
                <input type="checkbox" checked={acknowledged} disabled={busy || count === 0}
                  onChange={(e) => setAcknowledged(e.target.checked)} className="mt-1 h-4 w-4 shrink-0 accent-[#1a5144]" />
                <span>Confermo di rappresentare l'azienda e di voler salvare <strong>{count} {count === 1 ? "riga valida come bozza privata" : "righe valide come bozze private"}</strong>. {preview.value.invalid + preview.value.duplicate > 0 ? (preview.value.invalid + preview.value.duplicate === 1 ? "Una riga non valida o duplicata sarà esclusa." : (preview.value.invalid + preview.value.duplicate) + " righe non valide o duplicate saranno escluse.") : "Nessuna riga esclusa."} Nessuna pubblicazione automatica.</span>
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <button data-testid="stock-import-confirm" type="button" onClick={() => void confirmImport()} disabled={busy || !acknowledged || count === 0} className={primaryClass}>
                  {busy ? "Importazione in corso…" : "Importa " + count + (count === 1 ? " bozza privata" : " bozze private")}
                </button>
                {busy ? <span role="status" className="text-xs text-[#52665a]">Verificate {progress} / {count} righe, in lotti di 50</span> : null}
              </div>
            </>
          ) : null}
        </div>
      ) : null}
      {resultMessage ? <div ref={statusRef} tabIndex={-1} role="status" data-testid="stock-import-feedback" className="rounded-lg border border-[#b7d3bf] bg-white px-3 py-2 text-xs leading-5 text-[#175640] outline-none">{resultMessage}</div> : null}
    </section>
  );
}
