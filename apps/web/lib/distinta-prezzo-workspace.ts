import {
  calculateBuyerDistintaLine,
  calculateBuyerDistintaTotals,
  type BuyerDistintaDraftLine,
} from "./buyer-distinta";

/** Shared Distinta + price state. Calculations reuse the canonical mass/total
 * helpers. Quotes never invent market rates, availability or terms. */
export const DISTINTA_PREZZO_CONTRACT = "distinta-prezzo-workspace/v1";

export type DistintaPriceKind =
  | "user_stated"
  | "documented_offer"
  | "purchase_target"
  | "selling_price";

export type DistintaPriceUnit = "eur_t" | "eur_m" | "eur_piece";
export type KnownTerm = "included" | "excluded" | "unknown";

export type DistintaPriceQuote = {
  id: string;
  kind: DistintaPriceKind;
  amount: number;
  unit: DistintaPriceUnit;
  currency: "EUR";
  vat: KnownTerm;
  transport: KnownTerm;
  validity: string | null;
  specFingerprint: string;
  source: "user_message" | "distinta_target" | "documented_offer";
  label: string | null;
};

export type DistintaPriceSpend = {
  kind: DistintaPriceKind;
  quoteId: string;
  specFingerprint: string;
  appliesToCurrent: boolean;
  unitEurT: number | null;
  unitEurM: number | null;
  unitEurPiece: number | null;
  totalEur: number | null;
  tonnes: number | null;
  meters: number | null;
  missing: string[];
};

export type ProjectedPriceWorkspace = {
  contract: typeof DISTINTA_PREZZO_CONTRACT;
  quotes: DistintaPriceQuote[];
  current: DistintaPriceSpend[];
  stale: DistintaPriceSpend[];
  billTargetTotalEur: number | null;
  billTonnes: number | null;
  billMeters: number | null;
  complete: boolean;
};

const LIMITS = { eur_t: 1_000_000, eur_m: 10_000, eur_piece: 1_000_000 } as const;

export function materialFingerprint(line: BuyerDistintaDraftLine): string {
  return [
    line.description.trim(),
    line.standard.trim().toUpperCase(),
    line.grade.trim().toUpperCase(),
    line.finish.trim(),
  ].join("\u001f");
}

/** Quantity is excluded so a count change updates totals without changing identity.
 * Thickness and description live in `description`, so a geometry edit changes this. */
export function billFingerprint(lines: readonly BuyerDistintaDraftLine[]): string {
  return [...new Set(lines.map(materialFingerprint))].sort().join("\u001e");
}

function linesForQuote(
  quote: DistintaPriceQuote,
  lines: readonly BuyerDistintaDraftLine[],
  byFingerprint: Map<string, BuyerDistintaDraftLine[]>,
): readonly BuyerDistintaDraftLine[] {
  if (quote.kind === "documented_offer") {
    const bill = billFingerprint(lines);
    if (quote.specFingerprint === bill) return lines;
    return byFingerprint.get(quote.specFingerprint) ?? [];
  }
  if (quote.source === "distinta_target") {
    return byFingerprint.get(quote.specFingerprint) ?? [];
  }
  return lines;
}

export function parsePriceAmount(raw: string): number | null {
  const s = raw.trim().replace(/\s/g, "").replace(",", ".");
  if (!/^\d{1,6}(?:\.\d{1,2})?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function makePriceQuote(input: {
  id: string;
  kind: DistintaPriceKind;
  amount: number;
  unit: DistintaPriceUnit;
  specFingerprint: string;
  source?: DistintaPriceQuote["source"];
  vat?: KnownTerm;
  transport?: KnownTerm;
  validity?: string | null;
  label?: string | null;
}): DistintaPriceQuote | null {
  if (!input.id || input.id.length > 80) return null;
  if (!(input.amount > 0) || input.amount > LIMITS[input.unit]) return null;
  if (!input.specFingerprint) return null;
  return {
    id: input.id,
    kind: input.kind,
    amount: input.amount,
    unit: input.unit,
    currency: "EUR",
    vat: input.vat ?? "unknown",
    transport: input.transport ?? "unknown",
    validity: input.validity ?? null,
    specFingerprint: input.specFingerprint,
    source: input.source ?? "user_message",
    label: input.label ?? null,
  };
}

function missingTerms(quote: DistintaPriceQuote): string[] {
  const missing: string[] = [];
  if (quote.vat === "unknown") missing.push("iva");
  if (quote.transport === "unknown") missing.push("trasporto");
  if (!quote.validity) missing.push("validita");
  return missing;
}

function spendOnLines(
  quote: DistintaPriceQuote,
  lines: readonly BuyerDistintaDraftLine[],
  appliesToCurrent: boolean,
): DistintaPriceSpend {
  const missing = missingTerms(quote);
  const empty: DistintaPriceSpend = {
    kind: quote.kind,
    quoteId: quote.id,
    specFingerprint: quote.specFingerprint,
    appliesToCurrent,
    unitEurT: null,
    unitEurM: null,
    unitEurPiece: null,
    totalEur: null,
    tonnes: null,
    meters: null,
    missing,
  };
  if (!appliesToCurrent || !lines.length) return empty;
  let unitEurT: number | null = quote.unit === "eur_t" ? quote.amount : null;
  let unitEurM: number | null = quote.unit === "eur_m" ? quote.amount : null;
  let unitEurPiece: number | null = quote.unit === "eur_piece" ? quote.amount : null;
  let total = 0;
  let tonnes = 0;
  let meters = 0;
  let priced = 0;
  for (const line of lines) {
    const rate =
      quote.unit === "eur_t"
        ? String(quote.amount)
        : "";
    const calc = calculateBuyerDistintaLine({
      ...line,
      targetEurT: rate,
    });
    if (calc.tonnes === null || calc.meters === null) return { ...empty, missing: [...missing, "quantita"] };
    tonnes += calc.tonnes;
    meters += calc.meters;
    if (quote.unit === "eur_t") {
      if (calc.targetTotalEur === null || calc.targetEurM === null) return { ...empty, missing: [...missing, "conversione"] };
      total += calc.targetTotalEur;
      unitEurM = calc.targetEurM;
      if (calc.quantityMode === "bars" && calc.barLengthM !== null) {
        unitEurPiece = calc.targetEurM * calc.barLengthM;
      }
      priced++;
    } else if (quote.unit === "eur_m") {
      total += calc.meters * quote.amount;
      if (calc.tonnes > 0) unitEurT = (calc.meters * quote.amount) / calc.tonnes;
      if (calc.quantityMode === "bars" && calc.barLengthM !== null) {
        unitEurPiece = quote.amount * calc.barLengthM;
      }
      priced++;
    } else {
      if (calc.quantityMode !== "bars" || calc.quantity === null) {
        return { ...empty, missing: [...missing, "unita_pezzo"] };
      }
      total += calc.quantity * quote.amount;
      if (calc.tonnes > 0) unitEurT = (calc.quantity * quote.amount) / calc.tonnes;
      if (calc.meters > 0) unitEurM = (calc.quantity * quote.amount) / calc.meters;
      priced++;
    }
  }
  if (!priced) return empty;
  return {
    kind: quote.kind,
    quoteId: quote.id,
    specFingerprint: quote.specFingerprint,
    appliesToCurrent: true,
    unitEurT,
    unitEurM,
    unitEurPiece,
    totalEur: total,
    tonnes,
    meters,
    missing,
  };
}

export function targetsFromBill(lines: readonly BuyerDistintaDraftLine[]): DistintaPriceQuote[] {
  const quotes: DistintaPriceQuote[] = [];
  for (const line of lines) {
    const calc = calculateBuyerDistintaLine(line);
    if (calc.targetEurT === null) continue;
    const quote = makePriceQuote({
      id: "target:" + line.id,
      kind: "purchase_target",
      amount: calc.targetEurT,
      unit: "eur_t",
      specFingerprint: materialFingerprint(line),
      source: "distinta_target",
      label: line.description.trim() || line.id,
    });
    if (quote) quotes.push(quote);
  }
  return quotes;
}

export function attachPriceQuote(
  quotes: readonly DistintaPriceQuote[],
  next: DistintaPriceQuote,
): DistintaPriceQuote[] {
  const rateKey = [next.kind, next.unit, next.source].join("\u001f");
  const exactKey = [next.kind, next.unit, next.amount, next.specFingerprint, next.source].join("\u001f");
  const kept = quotes.filter((q) => {
    if (next.kind !== "documented_offer" && next.source !== "distinta_target") {
      return [q.kind, q.unit, q.source].join("\u001f") !== rateKey;
    }
    return [q.kind, q.unit, q.amount, q.specFingerprint, q.source].join("\u001f") !== exactKey;
  });
  return [...kept, next];
}

export function projectPriceWorkspace(
  lines: readonly BuyerDistintaDraftLine[],
  quotes: readonly DistintaPriceQuote[],
): ProjectedPriceWorkspace {
  const calculated = lines.map(calculateBuyerDistintaLine);
  const totals = calculateBuyerDistintaTotals(calculated);
  const complete =
    calculated.length > 0 &&
    calculated.every((line) => line.complete && line.meters !== null && line.tonnes !== null);
  const byFingerprint = new Map<string, BuyerDistintaDraftLine[]>();
  for (const line of lines) {
    const fp = materialFingerprint(line);
    const bucket = byFingerprint.get(fp) ?? [];
    bucket.push(line);
    byFingerprint.set(fp, bucket);
  }
  const merged = [...quotes];
  for (const target of targetsFromBill(lines)) {
    const exists = merged.some(
      (q) => q.kind === "purchase_target" && q.specFingerprint === target.specFingerprint && q.source === "distinta_target",
    );
    if (!exists) merged.push(target);
  }
  const current: DistintaPriceSpend[] = [];
  const stale: DistintaPriceSpend[] = [];
  for (const quote of merged) {
    const matched = linesForQuote(quote, lines, byFingerprint);
    const spend = spendOnLines(quote, matched, matched.length > 0);
    if (spend.appliesToCurrent) current.push(spend);
    else stale.push(spend);
  }
  return {
    contract: DISTINTA_PREZZO_CONTRACT,
    quotes: merged,
    current,
    stale,
    billTargetTotalEur: totals.targetTotalEur,
    billTonnes: complete ? totals.totalTonnes : null,
    billMeters: complete ? totals.totalMeters : null,
    complete,
  };
}

/** Markup is cost × (1 + %). Margin is cost / (1 − %). They are not interchangeable. */
export function sellingFromMarkup(costEurT: number, percent: number): number | null {
  if (!(costEurT > 0) || !(percent > 0) || percent > 1000) return null;
  const sell = costEurT * (1 + percent / 100);
  return Number.isFinite(sell) && sell > costEurT ? Number(sell.toFixed(2)) : null;
}

export function sellingFromMargin(costEurT: number, percent: number): number | null {
  if (!(costEurT > 0) || !(percent > 0) || percent >= 100) return null;
  const sell = costEurT / (1 - percent / 100);
  return Number.isFinite(sell) && sell > costEurT ? Number(sell.toFixed(2)) : null;
}

export function comparePriceQuotes(
  left: DistintaPriceSpend,
  right: DistintaPriceSpend,
): {
  comparable: boolean;
  sameSpec: boolean;
  missing: string[];
  deltaTotalEur: number | null;
  deltaEurT: number | null;
} {
  const missing = [...new Set([...left.missing, ...right.missing])];
  const sameSpec = left.specFingerprint === right.specFingerprint;
  const bothCurrent = left.appliesToCurrent && right.appliesToCurrent;
  const comparable =
    sameSpec &&
    bothCurrent &&
    left.totalEur !== null &&
    right.totalEur !== null &&
    left.unitEurT !== null &&
    right.unitEurT !== null;
  return {
    comparable,
    sameSpec,
    missing,
    deltaTotalEur: comparable && left.totalEur !== null && right.totalEur !== null
      ? right.totalEur - left.totalEur
      : null,
    deltaEurT: comparable && left.unitEurT !== null && right.unitEurT !== null
      ? right.unitEurT - left.unitEurT
      : null,
  };
}

export function formatMoney(value: number | null, locale: "it" | "en" = "it"): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return new Intl.NumberFormat(locale === "it" ? "it-IT" : "en-GB", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function kindLabel(kind: DistintaPriceKind, locale: "it" | "en" = "it"): string {
  const it = locale === "it";
  if (kind === "user_stated") return it ? "Prezzo indicato dall’utente" : "User-stated price";
  if (kind === "documented_offer") return it ? "Offerta documentata" : "Documented offer";
  if (kind === "purchase_target") return it ? "Target di acquisto" : "Purchase target";
  return it ? "Prezzo di vendita" : "Selling price";
}
