/** EXPERT1 — domain rules for private expert price requests. Human decisions stay with the expert. */

export const EXPERT1_STATUSES = ["new", "in_progress", "waiting_info", "answered", "closed"] as const;
export type Expert1Status = (typeof EXPERT1_STATUSES)[number];

export const EXPERT1_STATUS_LABEL: Record<Expert1Status, { it: string; en: string }> = {
  new: { it: "Nuova", en: "New" },
  in_progress: { it: "In lavorazione", en: "In progress" },
  waiting_info: { it: "In attesa di informazioni", en: "Waiting for information" },
  answered: { it: "Risposta inviata", en: "Response sent" },
  closed: { it: "Chiusa", en: "Closed" },
};

export const EXPERT1_DISCLAIMER = {
  it: "Indicazione orientativa dell’esperto. Prezzo definitivo, disponibilità e tempi sono da confermare con il fornitore.",
  en: "Indicative expert guidance. Final price, availability and lead times must be confirmed with the supplier.",
};

export const EXPERT1_PRIVACY_NOTICE = {
  it: "La richiesta arriva agli esperti autorizzati di Smart Steel Sales. Nessun fornitore verrà contattato.",
  en: "The request goes to authorized Smart Steel Sales experts. No supplier will be contacted.",
};

export type Expert1Locale = "it" | "en";
export type Expert1QuantityUnit = "kg" | "t" | "m" | "bars" | "pcs";
export type Expert1PriceUnit = "eur_t" | "eur_m";
export type Expert1ValuationKind = "point" | "range" | "deepen";

export type Expert1LineInput = {
  product_description: string;
  geometry?: string;
  dimensions?: string;
  thickness?: string;
  standard_code?: string;
  grade_code?: string;
  finish_code?: string;
  length_m?: string;
  quantity: string;
  quantity_unit: Expert1QuantityUnit | "";
  weight_kg_m?: string;
  destination_mode?: "delivery" | "pickup";
  destination_place?: string;
  needed_by?: string;
  purpose?: string;
  notes?: string;
  source_line_id?: string;
  ambiguities?: string[];
};

export type Expert1ResponseLineInput = {
  request_line_id: string;
  valuation_kind: Expert1ValuationKind;
  price_min?: string;
  price_max?: string;
  price_unit?: Expert1PriceUnit | "";
  yield_place?: string;
  transport_term?: "included" | "excluded" | "tbd" | "";
  vat_treatment?: "excluded" | "included" | "tbd" | "";
  valuation_date?: string;
  valid_until?: string;
  availability_note?: string;
  comment?: string;
  deepen_reason?: string;
};

export type Expert1RecommendationInput = {
  request_line_id?: string;
  network_company_id?: string;
  company_name_snapshot?: string;
  motivation: string;
  commercial_relationship?: string;
  general_channel_note?: string;
};

const SCALE = BigInt(10000);

export function parseDecimal(raw: string | number | null | undefined): bigint | null {
  if (raw === null || raw === undefined || raw === "") return null;
  const text = String(raw).trim().replace(",", ".");
  if (!/^-?\d+(?:\.\d{1,6})?$/.test(text)) return null;
  const negative = text.startsWith("-");
  const [whole, frac = ""] = (negative ? text.slice(1) : text).split(".");
  const scaled = BigInt(whole) * SCALE + BigInt((frac + "0000").slice(0, 4));
  return negative ? BigInt(-1) * scaled : scaled;
}

export function formatDecimal(value: bigint | null, digits = 2): string | null {
  if (value === null) return null;
  const negative = value < BigInt(0);
  const abs = negative ? BigInt(-1) * value : value;
  const whole = abs / SCALE;
  const frac = (abs % SCALE).toString().padStart(4, "0").slice(0, digits);
  return `${negative ? "-" : ""}${whole.toString()}${digits > 0 ? "." + frac : ""}`;
}

function mul(a: bigint, b: bigint): bigint {
  return (a * b) / SCALE;
}
function div(a: bigint, b: bigint): bigint | null {
  if (b === BigInt(0)) return null;
  return (a * SCALE) / b;
}

export function lineWeightKg(line: {
  quantity: string | number;
  quantity_unit: string;
  length_m?: string | number | null;
  weight_kg_m?: string | number | null;
}): { kg: bigint | null; note: string | null } {
  const qty = parseDecimal(line.quantity);
  if (qty === null || qty <= BigInt(0)) return { kg: null, note: "Quantità assente" };
  if (line.quantity_unit === "kg") return { kg: qty, note: "Quantità già in kg" };
  if (line.quantity_unit === "t") return { kg: mul(qty, parseDecimal("1000")!), note: "Conversione t → kg (×1000)" };
  const kgm = parseDecimal(line.weight_kg_m ?? null);
  if (kgm === null || kgm <= BigInt(0)) return { kg: null, note: "Peso kg/m assente: importo non calcolabile" };
  if (line.quantity_unit === "m") {
    return { kg: mul(qty, kgm), note: "Metri × kg/m teorico" };
  }
  if (line.quantity_unit === "bars") {
    const length = parseDecimal(line.length_m ?? null);
    if (length === null || length <= BigInt(0)) return { kg: null, note: "Lunghezza barra assente: peso non calcolabile" };
    return { kg: mul(mul(qty, length), kgm), note: "Barre × lunghezza × kg/m teorico" };
  }
  return { kg: null, note: "Unità non convertibile in peso" };
}

export function lineAmount(input: {
  quantity: string | number;
  quantity_unit: string;
  length_m?: string | number | null;
  weight_kg_m?: string | number | null;
  price: string | number | null | undefined;
  price_unit: string | null | undefined;
}): { amount: string | null; weightKg: string | null; conversion: string | null } {
  const price = parseDecimal(input.price ?? null);
  if (price === null || price <= BigInt(0)) {
    return { amount: null, weightKg: null, conversion: "Prezzo assente: nessun importo" };
  }
  if (input.price_unit === "eur_t") {
    const weight = lineWeightKg(input);
    if (weight.kg === null) return { amount: null, weightKg: null, conversion: weight.note };
    const tonnes = div(weight.kg, parseDecimal("1000")!);
    if (tonnes === null) return { amount: null, weightKg: formatDecimal(weight.kg, 3), conversion: weight.note };
    return {
      amount: formatDecimal(mul(tonnes, price), 2),
      weightKg: formatDecimal(weight.kg, 3),
      conversion: `${weight.note}; importo = t × €/t`,
    };
  }
  if (input.price_unit === "eur_m") {
    const qty = parseDecimal(input.quantity);
    if (qty === null) return { amount: null, weightKg: null, conversion: "Quantità assente" };
    if (input.quantity_unit === "m") {
      return { amount: formatDecimal(mul(qty, price), 2), weightKg: formatDecimal(lineWeightKg(input).kg, 3), conversion: "Metri × €/m" };
    }
    if (input.quantity_unit === "bars") {
      const length = parseDecimal(input.length_m ?? null);
      if (length === null) return { amount: null, weightKg: null, conversion: "Lunghezza barra assente" };
      return {
        amount: formatDecimal(mul(mul(qty, length), price), 2),
        weightKg: formatDecimal(lineWeightKg(input).kg, 3),
        conversion: "Barre × lunghezza × €/m",
      };
    }
    const kgm = parseDecimal(input.weight_kg_m ?? null);
    const weight = lineWeightKg(input);
    if (kgm === null || weight.kg === null) {
      return { amount: null, weightKg: formatDecimal(weight.kg, 3), conversion: "Conversione €/m richiede kg/m e peso" };
    }
    const meters = div(weight.kg, kgm);
    if (meters === null) return { amount: null, weightKg: formatDecimal(weight.kg, 3), conversion: "kg/m non valido" };
    return {
      amount: formatDecimal(mul(meters, price), 2),
      weightKg: formatDecimal(weight.kg, 3),
      conversion: "Peso → metri tramite kg/m, poi × €/m",
    };
  }
  return { amount: null, weightKg: null, conversion: "Unità di prezzo assente" };
}

export function detectAmbiguities(line: Expert1LineInput): string[] {
  const issues: string[] = [];
  if (!line.product_description.trim()) issues.push("Prodotto non identificabile");
  if (!line.standard_code?.trim()) issues.push("Norma mancante");
  if (!line.grade_code?.trim()) issues.push("Qualità mancante");
  if (!line.dimensions?.trim() && !line.geometry?.trim()) issues.push("Geometria o dimensioni mancanti");
  if (!line.thickness?.trim()) issues.push("Spessore mancante");
  if (line.quantity_unit === "bars" && !line.length_m?.trim()) issues.push("Lunghezza barra mancante");
  return issues;
}

export function validateRequestDraft(input: {
  destination_place: string;
  destination_mode: string;
  lines: Expert1LineInput[];
}): string[] {
  const errors: string[] = [];
  if (!["delivery", "pickup"].includes(input.destination_mode)) errors.push("Indica consegna o ritiro");
  if (input.destination_place.trim().length < 2) errors.push("Zona di consegna o ritiro obbligatoria");
  if (!input.lines.length) errors.push("Seleziona almeno una riga");
  input.lines.forEach((line, index) => {
    if (line.product_description.trim().length < 2) errors.push(`Riga ${index + 1}: prodotto identificabile obbligatorio`);
    const qty = Number(String(line.quantity).replace(",", "."));
    if (!Number.isFinite(qty) || qty <= 0) errors.push(`Riga ${index + 1}: quantità positiva obbligatoria`);
    if (!["kg", "t", "m", "bars", "pcs"].includes(line.quantity_unit)) errors.push(`Riga ${index + 1}: unità obbligatoria`);
  });
  return errors;
}

export function validateResponseDraft(input: {
  lines: Expert1ResponseLineInput[];
  recommendations: Expert1RecommendationInput[];
  today?: string;
}): string[] {
  const errors: string[] = [];
  const today = input.today ?? new Date().toISOString().slice(0, 10);
  if (!input.lines.length) errors.push("Valuta almeno una riga");
  for (const line of input.lines) {
    if (line.valuation_kind === "deepen") {
      if (!line.deepen_reason?.trim()) errors.push("Motivazione obbligatoria per «Da approfondire»");
      if (line.price_min || line.price_max) errors.push("«Da approfondire» non può contenere un prezzo");
      continue;
    }
    const min = Number(String(line.price_min ?? "").replace(",", "."));
    const max = Number(String(line.price_max ?? line.price_min ?? "").replace(",", "."));
    if (!Number.isFinite(min) || min <= 0) errors.push("Prezzo positivo obbligatorio");
    if (line.valuation_kind === "range") {
      if (!Number.isFinite(max) || max <= 0) errors.push("Estremo superiore obbligatorio");
      if (max < min) errors.push("Intervallo invertito");
    }
    if (!line.price_unit) errors.push("Unità €/t o €/m obbligatoria");
    if (line.valid_until && line.valid_until < today) errors.push("Scadenza già trascorsa");
  }
  const byLine = new Map<string, number>();
  for (const rec of input.recommendations) {
    if (!rec.motivation.trim()) errors.push("Ogni azienda consigliata richiede una motivazione");
    if (!rec.network_company_id && !rec.general_channel_note?.trim()) {
      errors.push("Indica un profilo Network oppure un canale generale");
    }
    const key = rec.request_line_id || "_group";
    byLine.set(key, (byLine.get(key) ?? 0) + (rec.network_company_id ? 1 : 0));
  }
  for (const count of byLine.values()) {
    if (count > 3) errors.push("Massimo tre aziende per riga o gruppo");
  }
  return errors;
}

export function previewHash(payload: unknown): string {
  const json = JSON.stringify(payload);
  let hash = 2166136261;
  for (let i = 0; i < json.length; i += 1) {
    hash ^= json.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

export function compatibleSubtotal(
  rows: Array<{ amount_min: string | null; amount_max: string | null; transport_term?: string | null; vat_treatment?: string | null; price_unit?: string | null }>,
): { min: string | null; max: string | null; covered: number; total: number; blocked: string | null } {
  const valued = rows.filter((row) => row.amount_min);
  if (!valued.length) return { min: null, max: null, covered: 0, total: rows.length, blocked: null };
  const transports = new Set(valued.map((row) => row.transport_term || "tbd"));
  const vats = new Set(valued.map((row) => row.vat_treatment || "tbd"));
  if (transports.size > 1 || vats.size > 1) {
    return { min: null, max: null, covered: valued.length, total: rows.length, blocked: "Condizioni incompatibili: nessun totale unico" };
  }
  let min = BigInt(0);
  let max = BigInt(0);
  for (const row of valued) {
    const a = parseDecimal(row.amount_min);
    const b = parseDecimal(row.amount_max ?? row.amount_min);
    if (a === null || b === null) {
      return { min: null, max: null, covered: valued.length, total: rows.length, blocked: "Importo incompleto" };
    }
    min += a;
    max += b;
  }
  return { min: formatDecimal(min, 2), max: formatDecimal(max, 2), covered: valued.length, total: rows.length, blocked: null };
}

export function statusLabel(status: string, locale: Expert1Locale = "it") {
  return EXPERT1_STATUS_LABEL[status as Expert1Status]?.[locale] ?? status;
}

export function isExpired(validUntil: string | null | undefined, today = new Date().toISOString().slice(0, 10)) {
  return Boolean(validUntil && validUntil < today);
}
