/** COMPANY-UX2.D.3 — client/server-neutral stock import contract.
 * No inferred stock, conversion of measurement units or automatic publication.
 */
export const STOCK_IMPORT_MAX_BYTES = 2 * 1024 * 1024;
export const STOCK_IMPORT_MAX_ROWS = 500;
export const STOCK_IMPORT_BATCH_ROWS = 50;
export const STOCK_IMPORT_MAX_COLUMNS = 32;

export const stockImportFields = [
  "kind", "product_name", "quantity", "unit", "standard", "grade",
  "dimensions", "location", "available_on",
] as const;
export type StockImportField = (typeof stockImportFields)[number];
export type StockImportMapping = Partial<Record<StockImportField, number>>;
export type StockImportKind = "stock" | "incoming" | "production";
export type StockImportUnit = "t" | "kg" | "m" | "bars" | "pcs";
export type StockImportNumberLocale = "it" | "en";

export type StockImportDraft = {
  kind: StockImportKind;
  product_name: string;
  quantity: number;
  unit: StockImportUnit;
  standard: string | null;
  grade: string | null;
  dimensions: string | null;
  location: string | null;
  available_on: string | null;
};
export type StockImportPreviewRow = {
  line: number;
  state: "ready" | "duplicate" | "error";
  description: string;
  message: string;
  draft: StockImportDraft | null;
};
export type StockImportPreview = {
  rows: StockImportPreviewRow[];
  ready: StockImportDraft[];
  invalid: number;
  duplicate: number;
};
export const stockImportFieldLabels: Record<StockImportField, string> = {
  kind: "Tipo", product_name: "Prodotto", quantity: "Quantità", unit: "Unità",
  standard: "Norma", grade: "Grado", dimensions: "Dimensioni",
  location: "Località / magazzino", available_on: "Data prevista",
};

function normalize(text: unknown): string {
  return String(text ?? "").trim().replace(/\s+/g, " ");
}
function keyText(text: unknown) {
  return normalize(text).toLocaleLowerCase("it-IT");
}
function normalizedColumn(text: string) {
  return text.toLocaleLowerCase("it-IT")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
}
const aliases: Record<StockImportField, string[]> = {
  kind: ["tipo", "tipologia", "tipo disponibilita", "tipo stock", "kind", "status"],
  product_name: ["prodotto", "descrizione", "descrizione prodotto", "nome prodotto", "materiale", "product", "product name", "article", "articolo"],
  quantity: ["quantita", "qta", "qty", "quantity", "peso", "disponibilita"],
  unit: ["unita", "unita misura", "um", "u m", "unit", "unit of measure", "uom"],
  standard: ["norma", "normativa", "standard", "norm"],
  grade: ["grado", "qualita", "acciaio", "grade", "steel grade"],
  dimensions: ["dimensioni", "dimensione", "misura", "formato", "dimensions", "size"],
  location: ["magazzino", "localita", "sede", "deposito", "location", "warehouse"],
  available_on: ["data", "data prevista", "arrivo previsto", "available on", "availability date", "eta", "delivery date"],
};

export function suggestStockImportMapping(headers: readonly string[]): StockImportMapping {
  const claimed = new Set<number>();
  const mapping: StockImportMapping = {};
  for (const field of stockImportFields) {
    const index = headers.findIndex((header, i) =>
      !claimed.has(i) && aliases[field].includes(normalizedColumn(header)));
    if (index >= 0) { mapping[field] = index; claimed.add(index); }
  }
  return mapping;
}

function guessDelimiter(text: string): string {
  let quoted = false; const counts: Record<string, number> = { ";": 0, ",": 0, "\t": 0 };
  for (let i = 0; i < Math.min(text.length, 10000); i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') { i++; continue; }
      quoted = !quoted;
    } else if (!quoted && (c === "\n" || c === "\r")) break;
    else if (!quoted && Object.hasOwn(counts, c)) counts[c]++;
  }
  const picked = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  return picked && picked[1] > 0 ? picked[0] : ";";
}

/** UTF-8 CSV with RFC4180 quoted fields; semicolon, comma and tab separators. */
export function parseStockImportCsv(input: string): string[][] {
  if (input.length > STOCK_IMPORT_MAX_BYTES) throw new Error("Il file supera il limite di 2 MB.");
  const text = input.replace(/^\uFEFF/, "");
  const delimiter = guessDelimiter(text);
  const rows: string[][] = []; let row: string[] = []; let cell = "";
  let inQuotes = false; let quoteClosed = false;
  function flush() {
    row.push(cell);
    if (row.length > STOCK_IMPORT_MAX_COLUMNS) throw new Error("Il file contiene troppe colonne (massimo 32).");
    cell = ""; quoteClosed = false;
  }
  function finish() {
    flush();
    if (row.some((value) => value.trim())) rows.push(row);
    if (rows.length > STOCK_IMPORT_MAX_ROWS + 1) throw new Error("Il file contiene più di 500 righe di dati.");
    row = [];
  }
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') { inQuotes = false; quoteClosed = true; }
      else cell += c;
    } else if (c === delimiter) flush();
    else if (c === "\n" || c === "\r") {
      finish();
      if (c === "\r" && text[i + 1] === "\n") i++;
    } else if (c === '"' && cell.length === 0 && !quoteClosed) inQuotes = true;
    else if (quoteClosed) throw new Error("Virgolette CSV non valide.");
    else cell += c;
  }
  if (inQuotes) throw new Error("Il file CSV contiene virgolette non chiuse.");
  if (cell.length || row.length) finish();
  if (rows.length < 2) throw new Error("Il file deve contenere intestazioni e almeno una riga di dati.");
  return rows;
}

/** Never execute spreadsheet formulas or infer units from Excel formatting. */
export function normalizeStockImportSheet(values: unknown): string[][] {
  if (!Array.isArray(values)) throw new Error("Il foglio Excel non è valido.");
  if (values.length > STOCK_IMPORT_MAX_ROWS + 1) throw new Error("Il foglio Excel supera le 500 righe.");
  const rows = values.map((raw) => {
    if (!Array.isArray(raw) || raw.length > STOCK_IMPORT_MAX_COLUMNS) throw new Error("Il foglio ha troppe colonne.");
    return raw.map((cell) => {
      if (cell instanceof Date) return Number.isNaN(cell.getTime()) ? "" : cell.toISOString().slice(0, 10);
      if (cell === null || cell === undefined) return "";
      if (typeof cell !== "string" && typeof cell !== "number") throw new Error("Cella Excel non supportata.");
      return String(cell);
    });
  }).filter((row) => row.some((value) => value.trim()));
  if (rows.length < 2) throw new Error("Il foglio deve contenere intestazioni e righe di dati.");
  return rows;
}

function parseQuantity(raw: string, locale: StockImportNumberLocale = "it"): number | null {
  let value = normalize(raw).replace(/\u00a0/g, "").replace(/ /g, "");
  if (!/^\d[\d.,]*$/.test(value)) return null;
  const decimal = locale === "it" ? "," : ".";
  const grouping = locale === "it" ? "." : ",";
  const groups = (text: string) => {
    const parts = text.split(grouping);
    return parts.length > 1 && /^[1-9]\d{0,2}$/.test(parts[0]) &&
      parts.slice(1).every((part) => /^\d{3}$/.test(part));
  };
  if (value.includes(".") && value.includes(",")) {
    const split = value.split(decimal);
    if (split.length !== 2 || !groups(split[0]) || !/^\d{1,3}$/.test(split[1])) return null;
    value = split[0].split(grouping).join("") + "." + split[1];
  } else if (value.includes(grouping)) {
    if (groups(value)) value = value.split(grouping).join("");
    else if (value.split(grouping).length === 2) value = value.replace(grouping, ".");
    else return null;
  } else if (value.includes(decimal)) {
    if (value.split(decimal).length > 2) return null;
    value = value.replace(decimal, ".");
  }
  if (!/^\d+(?:\.\d{1,3})?$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 && parsed <= 1000000000 ? parsed : null;
}
function parseUnit(raw: string): StockImportUnit | null {
  const value = normalizedColumn(raw);
  const synonyms: Record<StockImportUnit, string[]> = {
    t: ["t", "ton", "tons", "tonnellate", "tonnellata"],
    kg: ["kg", "kilogrammi", "kilograms"],
    m: ["m", "metri", "metri lineari", "meters"],
    bars: ["bars", "barre", "barra", "bar"],
    pcs: ["pcs", "pz", "pezzi", "pezzo", "pieces"],
  };
  return (Object.keys(synonyms) as StockImportUnit[]).find((key) => synonyms[key].includes(value)) ?? null;
}
function parseKind(raw: string): StockImportKind | null {
  const value = normalizedColumn(raw);
  if (["stock", "magazzino", "giacenza", "a magazzino"].includes(value)) return "stock";
  if (["incoming", "arrivo", "arrivi", "in arrivo"].includes(value)) return "incoming";
  if (["production", "produzione", "produzione programmata", "in produzione"].includes(value)) return "production";
  return null;
}
function isoDate(raw: string): string | null {
  const text = normalize(raw);
  if (!text) return null;
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  const italian = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
  const value = iso ? text : italian ? italian[3] + "-" + italian[2] + "-" + italian[1] : "";
  if (!value) return null;
  const [year, month, day] = value.split("-").map(Number);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return year >= 1 && month >= 1 && month <= 12 && day >= 1 && day <= days[month - 1] ? value : null;
}
function optional(raw: string, limit: number): string | null {
  const value = normalize(raw);
  return value && value.length <= limit ? value : null;
}
function duplicateKey(item: StockImportDraft) {
  return [item.kind, item.product_name, item.standard, item.grade,
    item.dimensions, item.unit, item.location, item.available_on].map(keyText).join("|");
}

export function previewStockImport(
  table: readonly string[][],
  mapping: StockImportMapping,
  defaultKind: StockImportKind,
  numberLocale: StockImportNumberLocale = "it",
): StockImportPreview {
  if (table.length < 2 || table.length - 1 > STOCK_IMPORT_MAX_ROWS) {
    throw new Error("Il file deve contenere da 1 a 500 righe.");
  }
  for (const field of ["product_name", "quantity", "unit"] as const) {
    if (mapping[field] === undefined || mapping[field]! < 0 ||
      mapping[field]! >= table[0].length) throw new Error("Associa le colonne Prodotto, Quantità e Unità.");
  }
  const selected = Object.values(mapping).filter((x): x is number => x !== undefined && x >= 0);
  if (new Set(selected).size !== selected.length) throw new Error("Ogni colonna del file può essere associata a un solo campo.");
  if (selected.some((index) => !Number.isInteger(index) || index >= table[0].length)) {
    throw new Error("Una colonna associata non esiste nel file.");
  }
  const seen = new Set<string>();
  const rows = table.slice(1).map((cells, i): StockImportPreviewRow => {
    const cell = (field: StockImportField) => {
      const col = mapping[field];
      return col === undefined || col < 0 ? "" : normalize(cells[col] ?? "");
    };
    const product = cell("product_name");
    const quantity = parseQuantity(cell("quantity"), numberLocale);
    const unit = parseUnit(cell("unit"));
    const kind = mapping.kind === undefined ? defaultKind : parseKind(cell("kind"));
    const errors: string[] = [];
    if (!kind) errors.push("tipo sconosciuto");
    if (product.length < 2 || product.length > 180) errors.push("prodotto (2–180 caratteri)");
    if (quantity === null) errors.push("quantità non valida (max 3 decimali)");
    if (!unit) errors.push("unità non valida");
    const optionalFields = [
      ["standard", 90], ["grade", 90], ["dimensions", 160], ["location", 180],
    ] as const;
    for (const [field, max] of optionalFields) {
      if (cell(field).length > max) errors.push(stockImportFieldLabels[field] + " troppo lungo");
    }
    const dateText = cell("available_on");
    const date = kind === "stock" ? null : isoDate(dateText);
    if (kind !== "stock" && dateText && !date) errors.push("data non valida");
    if (errors.length || !kind || !unit || quantity === null) {
      return { line: i + 2, state: "error", description: product, message: errors.join("; "), draft: null };
    }
    const draft: StockImportDraft = {
      kind, product_name: product, quantity, unit,
      standard: optional(cell("standard"), 90),
      grade: optional(cell("grade"), 90),
      dimensions: optional(cell("dimensions"), 160),
      location: optional(cell("location"), 180),
      available_on: date,
    };
    const key = duplicateKey(draft);
    if (seen.has(key)) return {
      line: i + 2, state: "duplicate", description: product,
      message: "Duplicato nel file: riga ignorata. Correggi o unifica i record se le quantità sono diverse.", draft: null,
    };
    seen.add(key);
    return { line: i + 2, state: "ready", description: product, message: "Bozza privata", draft };
  });
  return { rows, ready: rows.flatMap((row) => row.draft ? [row.draft] : []),
    invalid: rows.filter((row) => row.state === "error").length,
    duplicate: rows.filter((row) => row.state === "duplicate").length };
}

/** Strict server payload guard: never accept item IDs, published statuses or extra fields. */
export function validStockImportDraft(value: unknown): value is StockImportDraft {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  const keys = ["kind","product_name","quantity","unit","standard","grade","dimensions","location","available_on"];
  if (Object.keys(row).length !== keys.length || Object.keys(row).some((key) => !keys.includes(key))) return false;
  const kind = typeof row.kind === "string" ? parseKind(row.kind) : null;
  const unit = typeof row.unit === "string" ? parseUnit(row.unit) : null;
  if (kind !== row.kind || unit !== row.unit ||
      typeof row.product_name !== "string" || normalize(row.product_name) !== row.product_name ||
      row.product_name.length < 2 || row.product_name.length > 180 ||
      typeof row.quantity !== "number" || !Number.isFinite(row.quantity) ||
      row.quantity <= 0 || row.quantity > 1000000000 ||
      !/^\d+(?:\.\d{1,3})?$/.test(String(row.quantity))) return false;
  for (const [field, max] of [["standard",90],["grade",90],["dimensions",160],["location",180]] as const) {
    const v = row[field];
    if (v !== null && (typeof v !== "string" || normalize(v) !== v || v.length > max)) return false;
  }
  if (row.available_on !== null &&
    (typeof row.available_on !== "string" || isoDate(row.available_on) !== row.available_on)) return false;
  if (row.kind === "stock" && row.available_on !== null) return false;
  return true;
}
