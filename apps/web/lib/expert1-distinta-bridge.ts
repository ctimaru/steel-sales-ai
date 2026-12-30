import type { BuyerDistintaDraftLine } from "@/lib/buyer-distinta";
import type { Expert1LineInput, Expert1Locale } from "@/lib/expert1-price-request";

const UNIT: Record<string, Expert1LineInput["quantity_unit"]> = {
  tonnes: "t",
  meters: "m",
  bars: "bars",
};

export function mapSavedDistintaLineToExpert(line: {
  id: string;
  description?: string | null;
  standard_code?: string | null;
  grade_code?: string | null;
  finish_code?: string | null;
  quantity_mode?: string | null;
  quantity?: unknown;
  bar_length_m?: unknown;
  weight_kg_m?: unknown;
}): Expert1LineInput {
  const mode = String(line.quantity_mode ?? "");
  return {
    product_description: String(line.description ?? "").trim(),
    dimensions: String(line.description ?? "").trim(),
    standard_code: String(line.standard_code ?? ""),
    grade_code: String(line.grade_code ?? ""),
    finish_code: String(line.finish_code ?? ""),
    quantity: String(line.quantity ?? ""),
    quantity_unit: UNIT[mode] ?? "",
    length_m: line.bar_length_m == null ? "" : String(line.bar_length_m),
    weight_kg_m: line.weight_kg_m == null ? "" : String(line.weight_kg_m),
    source_line_id: String(line.id),
  };
}

export function mapDraftLineToExpert(line: BuyerDistintaDraftLine): Expert1LineInput {
  return {
    product_description: line.description.trim(),
    dimensions: line.description.trim(),
    standard_code: line.standard,
    grade_code: line.grade,
    finish_code: line.finish,
    quantity: line.quantity,
    quantity_unit: UNIT[line.quantityMode] ?? "",
    length_m: line.barLengthM,
    weight_kg_m: line.weightKgM,
    source_line_id: line.id,
  };
}

function norm(value: unknown): string {
  return String(value ?? "").trim().replace(",", ".");
}

export function expertLineFingerprint(line: {
  product_description?: unknown;
  standard_code?: unknown;
  grade_code?: unknown;
  finish_code?: unknown;
  quantity?: unknown;
  quantity_unit?: unknown;
  length_m?: unknown;
  weight_kg_m?: unknown;
  description?: unknown;
  standard?: unknown;
  grade?: unknown;
  finish?: unknown;
  quantity_mode?: unknown;
  bar_length_m?: unknown;
}): string {
  const description = norm(line.product_description ?? line.description);
  const standard = norm(line.standard_code ?? line.standard);
  const grade = norm(line.grade_code ?? line.grade);
  const finish = norm(line.finish_code ?? line.finish);
  const quantity = norm(line.quantity);
  const unit = norm(line.quantity_unit ?? UNIT[String(line.quantity_mode ?? "")] ?? "");
  const length = norm(line.length_m ?? line.bar_length_m);
  const kgm = norm(line.weight_kg_m);
  return [description, standard, grade, finish, quantity, unit, length, kgm].join("\u001f");
}

export function isExpertValuationStale(
  current: Parameters<typeof expertLineFingerprint>[0],
  submitted: Parameters<typeof expertLineFingerprint>[0] | null | undefined,
): boolean {
  if (!submitted) return false;
  return expertLineFingerprint(current) !== expertLineFingerprint(submitted);
}

export function expertValuationCopy(locale: Expert1Locale) {
  const it = locale === "it";
  return {
    ask: it ? "Chiedi una valutazione" : "Ask for a valuation",
    history: it ? "Storico valutazioni" : "Valuation history",
    indicative: it ? "Valutazione indicativa dell’esperto — non è un’offerta commerciale." : "Indicative expert valuation — not a commercial offer.",
    stale: it
      ? "L’articolo è cambiato dopo questa valutazione: l’indicazione precedente potrebbe non essere più applicabile."
      : "This item changed after the valuation: the previous indication may no longer apply.",
    bindingOffer: it ? "Offerta del fornitore" : "Supplier offer",
    expertPrice: it ? "Prezzo indicativo" : "Indicative price",
    missingPlace: it ? "Indica zona di consegna o ritiro." : "Enter a delivery or pickup area.",
  };
}
