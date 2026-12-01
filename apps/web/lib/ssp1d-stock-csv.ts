import { companyInventoryInput, type CompanyInventoryInput } from "@/lib/company-inventory-workspace";

/** A small, strictly checked pilot format. No workbook parsing or CSV exports. */
export const SSP1D_STOCK_CSV_MAX_BYTES = 32_768;
export const SSP1D_STOCK_CSV_MAX_ROWS = 25;
export const SSP1D_STOCK_CSV_HEADERS = [
  "tipo", "prodotto", "quantita", "unita", "norma", "grado", "dimensioni", "localita", "data_prevista",
] as const;

export type StockCsvCandidate = { line: number; input: CompanyInventoryInput; signature: string };
export type StockCsvResult = { ok: true; rows: StockCsvCandidate[] } | { ok: false; message: string };

export function stockCsvSignature(input: Pick<CompanyInventoryInput,
  "kind" | "productName" | "standard" | "grade" | "dimensions" | "unit" | "location" | "availableOn">): string {
  const clean = (value: string | null) => (value ?? "").normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase("it-IT");
  return [
    input.kind, clean(input.productName), clean(input.standard), clean(input.grade),
    clean(input.dimensions), input.unit, clean(input.location), input.kind === "stock" ? "" : clean(input.availableOn),
  ].join("\u001f");
}

/** RFC4180-style quoting, with either comma or semicolon as separator. */
function csvCells(text: string, separator: "," | ";"): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  let closed = false;
  let rowStarted = false;

  function append() {
    row.push(cell);
    cell = "";
    closed = false;
    rowStarted = true;
  }
  function finish() {
    append();
    rows.push(row);
    row = [];
    rowStarted = false;
  }

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
          closed = true;
        }
      } else {
        if (char === "\r" || char === "\n") throw new Error("Non inserire righe multiple all'interno di una cella CSV.");
        cell += char;
      }
    } else if (char === separator) {
      append();
    } else if (char === "\r" || char === "\n") {
      if (char === "\r" && text[i + 1] === "\n") i++;
      finish();
    } else if (char === '"') {
      if (cell.length || closed) throw new Error("Virgolette CSV non valide: racchiudi l'intera cella tra virgolette.");
      quoted = true;
      rowStarted = true;
    } else {
      if (closed) throw new Error("Caratteri non validi dopo le virgolette CSV.");
      cell += char;
      rowStarted = true;
    }
  }
  if (quoted) throw new Error("Virgolette CSV non chiuse.");
  if (rowStarted || cell.length || row.length) finish();
  return rows;
}

/**
 * Both the browser preview and server action use this parser.
 * No IDs, publication status, provenance or access rights come from the file.
 */
export function parseStockCsvImport(csv: string, companyId: string): StockCsvResult {
  try {
    if (typeof csv !== "string" || new TextEncoder().encode(csv).length > SSP1D_STOCK_CSV_MAX_BYTES) {
      return { ok: false, message: "Il CSV supera 32 KB. Dividi il file in lotti più piccoli." };
    }
    const text = csv.replace(/^\uFEFF/, "");
    if (text.includes("\0")) return { ok: false, message: "Il file contiene caratteri non ammessi." };
    const firstLine = text.split(/\r?\n/, 1)[0]?.trim() ?? "";
    const separator: "," | ";" = firstLine.includes(";") ? ";" : ",";
    const table = csvCells(text, separator);
    if (table.length < 2) return { ok: false, message: "Inserisci l'intestazione e almeno una riga di dati." };
    const header = table[0].map((s) => s.trim().toLocaleLowerCase("it-IT"));
    if (header.length !== SSP1D_STOCK_CSV_HEADERS.length ||
        header.some((name, idx) => name !== SSP1D_STOCK_CSV_HEADERS[idx])) {
      return { ok: false, message: "Intestazione CSV non valida. Usa il modello indicato, con nove colonne nello stesso ordine." };
    }
    const data = table.slice(1).filter((row) => row.some((value) => value.trim()));
    if (data.length > SSP1D_STOCK_CSV_MAX_ROWS || data.length === 0) {
      return { ok: false, message: "Sono consentite da 1 a 25 posizioni per importazione." };
    }
    const seen = new Set<string>();
    const rows: StockCsvCandidate[] = [];
    for (const [index, raw] of data.entries()) {
      if (raw.length !== header.length) {
        return { ok: false, message: "Riga " + (index + 2) + ": numero di colonne errato." };
      }
      if (raw.some((value) => /^[=+@]/.test(value.trim()))) {
        return { ok: false, message: "Riga " + (index + 2) + ": contenuto potenzialmente eseguibile nel foglio di calcolo." };
      }
      const [kind, product, quantity, unit, standard, grade, dimensions, location, date] = raw.map((v) => v.trim());
      const f = new FormData();
      for (const [field, value] of Object.entries({
        network_company_id: companyId, item_id: "", kind, product_name: product, quantity, unit,
        standard, grade, dimensions, location, available_on: date, intent: "draft",
      })) f.set(field, value);
      const validated = companyInventoryInput(f);
      if (!validated.ok) return { ok: false, message: "Riga " + (index + 2) + ": " + validated.message };
      const signature = stockCsvSignature(validated.input);
      if (seen.has(signature)) return {
        ok: false, message: "Riga " + (index + 2) + ": disponibilità duplicata nel file. Correggi il CSV prima di importare.",
      };
      seen.add(signature);
      rows.push({ line: index + 2, input: validated.input, signature });
    }
    return { ok: true, rows };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "Impossibile leggere il CSV." };
  }
}
