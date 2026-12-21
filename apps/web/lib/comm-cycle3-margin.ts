import type { OfferFact } from "./commercial-offer-decision.ts";

// Cost is read-only and stays on the server. Client gets only the proposed sell rates.
export function isMarginSource(offer: OfferFact) {
  return offer.kind === "material" && offer.lifecycle === "current" && offer.validity === "current" &&
    offer.advisory === "candidate" && offer.coverage === "full";
}

const SCALE = BigInt(10) ** BigInt(30);
function decimal(raw: unknown) {
  if (typeof raw !== "string" && typeof raw !== "number") return null;
  const text = String(raw);
  if (!/^\d{1,8}(?:\.\d{1,30})?$/.test(text)) return null;
  const [whole, fraction = ""] = text.split(".");
  return BigInt(whole) * SCALE + BigInt(fraction.padEnd(30, "0"));
}

export function sellRateWithMarkup(cost: unknown, mode: unknown, raw: unknown): string | null {
  if ((mode !== "percent" && mode !== "per-tonne") || typeof raw !== "string" ||
      !/^\d{1,6}(?:[.,]\d{1,4})?$/.test(raw.trim())) return null;
  const n = decimal(raw.trim().replace(",","."));
  const c = decimal(cost);
  if (n === null || c === null || n <= BigInt(0) || c <= BigInt(0) || n > SCALE * (mode === "percent" ? BigInt(1000) : BigInt(100000))) return null;
  const total = mode === "percent" ? c * (BigInt(100) * SCALE + n) / (BigInt(100) * SCALE) : c + n;
  const step = SCALE / BigInt(10000);
  const rounded = (total + step / BigInt(2)) / step;
  if (rounded * step <= c || rounded >= BigInt(100000000) * BigInt(10000)) return null;
  return String(rounded / BigInt(10000)) + "," + String(rounded % BigInt(10000)).padStart(4,"0");
}

type Row = { id:string; description:string; standard:string; grade:string; finish:string;
  mode:string; quantity:unknown; kgM:unknown };
function signature(row: Row): string | null {
  // v1 supports only dimensional rows with an unambiguous customer quantity and verified weight.
  if (!row.description || !row.standard || !row.grade || row.finish || !["meters","tonnes"].includes(row.mode)) return null;
  const qty=decimal(row.quantity), kgM=decimal(row.kgM);
  if (qty === null || qty <= BigInt(0) || kgM === null || kgM <= BigInt(0)) return null;
  return [row.description,row.standard,row.grade,row.mode,qty.toString(),kgM.toString()].join("\u001f");
}
export function matchMarginRows(customer: readonly Row[], purchase: readonly Row[]) {
  if (!customer.length || customer.length !== purchase.length || customer.length > 100) return null;
  const bySpec = new Map<string,Row>();
  const purchaseIds = new Set<string>();
  for (const row of purchase) {
    const key=signature(row);
    if (!key || bySpec.has(key) || purchaseIds.has(row.id)) return null;
    bySpec.set(key,row);
    purchaseIds.add(row.id);
  }
  const customerIds = new Set<string>();
  const pairs = [];
  for (const row of customer) {
    const key=signature(row);
    const found=key ? bySpec.get(key) : undefined;
    if (!key || !found || customerIds.has(row.id)) return null;
    customerIds.add(row.id);
    pairs.push({ customerId:row.id, purchaseId:found.id, weight:String(row.kgM).replace(".",",") });
    bySpec.delete(key);
  }
  return pairs;
}
