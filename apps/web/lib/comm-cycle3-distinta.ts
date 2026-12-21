import type { BuyerDistintaDraftLine } from "./buyer-distinta.ts";

type Family = "round_tube" | "square_tube" | "rectangular_tube";
type Standard = "EN 10219" | "EN 10210";
type SourceLine = {
  id: unknown; requested_quantity: unknown; quantity_unit: unknown;
  requested_standard: unknown; requested_grade: unknown; canonical_product_key: unknown;
};
type MassCalculator = (family: Family, standard: Standard, a: number, b: number, thickness: number) => number | null;
export const CUSTOMER_RFQ_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const positive = (v: unknown): number | null => {
  if (typeof v !== "number" && (typeof v !== "string" || !/^\d+(?:\.\d+)?$/.test(v))) return null;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};
const canonicalStandard = (v: unknown): Standard | null => {
  if (typeof v !== "string") return null;
  const s = v.trim().toUpperCase().replace(/\s/g, "");
  return s === "EN10219" ? "EN 10219" : s === "EN10210" ? "EN 10210" : null;
};
const canonicalGrade = (v: unknown): string => {
  const s = typeof v === "string" ? v.trim().toUpperCase() : "";
  return /^S(?:235|275|355|420|460)(?:JR|J0|J2|K2|N|NL|M|ML)?H?$/.test(s) ? s : "";
};
const hasSpec = (v: unknown) => typeof v === "string" && v.trim() !== "" && v.trim() !== "_";

function mapLine(row: SourceLine, mass: MassCalculator): BuyerDistintaDraftLine | null {
  if (typeof row.id !== "string" || !CUSTOMER_RFQ_UUID.test(row.id)) return null;
  const key = row.canonical_product_key;
  if (typeof key !== "string" || key.length > 300 || !key.startsWith("tube:v1|")) return null;
  const parts = new Map<string, string>();
  for (const part of key.split("|").slice(1)) {
    const [name, value, ...extra] = part.split("=");
    if (!name || value === undefined || extra.length || parts.has(name)) return null;
    parts.set(name, value);
  }
  const family = parts.get("family");
  if (family !== "round_tube" && family !== "square_tube" && family !== "rectangular_tube") return null;
  const geom = parts.get("geom") ?? "";
  const dims = family === "round_tube" ? /^od:(\d+(?:\.\d+)?)$/.exec(geom)?.slice(1)
    : /^(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)$/.exec(geom)?.slice(1);
  if (!dims) return null;
  const a = positive(dims[0]), b = family === "round_tube" ? a : positive(dims[1]);
  const thickRaw = parts.get("t") ?? "", thick = positive(thickRaw);
  if (a === null || b === null || thick === null || thick * 2 >= Math.min(a,b) ||
      (family === "square_tube" && a !== b)) return null;
  const sourceStandard = canonicalStandard(row.requested_standard), keyStandard = canonicalStandard(parts.get("standard"));
  if ((hasSpec(row.requested_standard) && !sourceStandard) || (hasSpec(parts.get("standard")) && !keyStandard) ||
      (sourceStandard && keyStandard && sourceStandard !== keyStandard)) return null;
  const standard = sourceStandard ?? keyStandard;
  const sourceGrade = canonicalGrade(row.requested_grade), keyGrade = canonicalGrade(parts.get("grade"));
  if ((hasSpec(row.requested_grade) && !sourceGrade) || (hasSpec(parts.get("grade")) && !keyGrade) ||
      (sourceGrade && keyGrade && sourceGrade !== keyGrade)) return null;
  const grade = sourceGrade || keyGrade;
  // Never reinterpret a missing quantity or generic unit as metres/tonnes.
  const quantity = positive(row.requested_quantity);
  const unit = typeof row.quantity_unit === "string" ? row.quantity_unit.trim().toLowerCase() : "";
  const quantityMode = ["m","metri","metres","meters"].includes(unit) ? "meters"
    : ["t","ton","tonnes","tonnellate"].includes(unit) ? "tonnes"
    : ["pz","pcs","pezzi","barre","bars"].includes(unit) ? "bars" : null;
  if (quantity === null || quantityMode === null || (quantityMode === "bars" && !Number.isInteger(quantity))) return null;
  // Without an explicit standard, do not choose a mass model for the customer.
  const kgM = standard ? mass(family, standard, a, b, thick) : null;
  const description = (family === "round_tube" ? "Tubo tondo Ø " + dims[0]
    : (family === "square_tube" ? "Tubo quadro " : "Tubo rettangolare ") + dims.join(" × ")) + " × " + thickRaw + " mm";
  return {
    id: row.id, description, standard: standard ?? "", grade, finish: "",
    quantityMode, quantity: String(quantity), barLengthM: "",
    weightKgM: kgM !== null && Number.isFinite(kgM) && kgM > 0 ? String(Math.round(kgM * 1000) / 1000) : "",
    targetEurT: "", note: "",
  };
}

/** All-or-nothing snapshot: no lost lines, guessed units, raw customer text, price or private notes. */
export function customerRfqToDistinta(rows: readonly SourceLine[], mass: MassCalculator):
  { ok: true; lines: BuyerDistintaDraftLine[] } | { ok: false; issue: string } {
  if (!rows.length || rows.length > 500) return { ok:false, issue:"La richiesta non contiene da 1 a 500 righe." };
  const lines: BuyerDistintaDraftLine[] = [];
  const seen = new Set<string>();
  for (let i=0; i<rows.length; i++) {
    const line = mapLine(rows[i], mass);
    if (!line || seen.has(line.id)) return { ok:false, issue:"La riga " + (i+1) + " non ha una specifica tubolare, norma o quantità univoca. Completa la Distinta manualmente dalla richiesta originale; nessuna riga è stata importata." };
    seen.add(line.id);
    lines.push(line);
  }
  return { ok:true, lines };
}
