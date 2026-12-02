/** AGENTS1.C3.B1: pure pricing contract, not authorization or persistence. */
export type ServiceUnit = "piece" | "lot" | "hour" | "meter";
export type ServiceSource = { snapshotId: string; lineIds: readonly string[] };
export type ServiceLine = {
  id: string; kind: "operation" | "setup"; capabilityKey: string;
  description: string; unit: ServiceUnit; quantity: string;
  sourceLineIds: readonly string[];
};
// Processor sees only the explicitly released service scope, not private source IDs.
export type ServicePriceLine = Omit<ServiceLine, "sourceLineIds">;
export type ServiceRequest = {
  sourceSnapshotId: string; materialOwnership: "customer_supplied";
  lines: readonly ServiceLine[];
};
export type ServiceResponse =
  | { lineId: string; status: "quoted"; unit: ServiceUnit; quantity: string; rateEur: string }
  | { lineId: string; status: "not_available" };
export type ServiceOffer = { currency: "EUR"; responses: readonly ServiceResponse[] };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const units = new Set(["piece", "lot", "hour", "meter"]);
function requireValid(condition: unknown, message: string): asserts condition {
  if (!condition) throw new RangeError(message);
}
function fixed(value: string, digits: number): bigint {
  requireValid(typeof value === "string" && /^\d{1,9}(?:[.,]\d{1,4})?$/.test(value), "Invalid decimal");
  const [whole, fraction = ""] = value.replace(",", ".").split(".");
  requireValid(fraction.length <= digits, "Excess decimal precision");
  return BigInt(whole) * BigInt(10) ** BigInt(digits) + BigInt(fraction.padEnd(digits, "0"));
}
function quantity(value: string, unit: ServiceUnit): bigint {
  const scaled = fixed(value, 3);
  requireValid(scaled > BigInt(0) && (!(unit === "piece" || unit === "lot") || scaled % BigInt(1000) === BigInt(0)), "Invalid service quantity");
  return scaled;
}
function cents(value: bigint): number {
  requireValid(value >= BigInt(0) && value <= BigInt(Number.MAX_SAFE_INTEGER), "Amount exceeds safe cents");
  return Number(value);
}
function validId(id: string) { return typeof id === "string" && uuid.test(id); }
export function priceServiceOffer(source: ServiceSource, request: ServiceRequest, offer: ServiceOffer) {
  requireValid(validId(source.snapshotId) && source.snapshotId === request.sourceSnapshotId, "Wrong source snapshot");
  requireValid(request.materialOwnership === "customer_supplied", "Unsupported material ownership");
  requireValid(offer.currency === "EUR", "Unsupported currency");
  const sourceIds = new Set(source.lineIds);
  requireValid(sourceIds.size > 0 && sourceIds.size === source.lineIds.length && source.lineIds.every(validId), "Invalid source lines");
  requireValid(request.lines.length > 0 && request.lines.length <= 200, "Invalid request size");
  for (const line of request.lines) {
    requireValid(line.sourceLineIds.length > 0 && new Set(line.sourceLineIds).size === line.sourceLineIds.length && line.sourceLineIds.every(id => sourceIds.has(id)), "Service must reference lines of the source snapshot");
  }
  return priceServiceRows(request.lines, offer);
}

/** Price only the authorized released scope; caller and SQL still enforce authorization. */
export function priceServiceRows(requestLines: readonly ServicePriceLine[], offer: ServiceOffer) {
  requireValid(offer.currency === "EUR", "Unsupported currency");
  requireValid(requestLines.length > 0 && requestLines.length <= 200, "Invalid request size");
  requireValid(offer.responses.length === requestLines.length, "Every service line needs an explicit response");
  const seen = new Set<string>();
  const responses = new Map(offer.responses.map(r => [r.lineId, r]));
  requireValid(responses.size === offer.responses.length, "Duplicate response");
  let subtotal = BigInt(0);
  let covered = 0;
  const lines = requestLines.map(line => {
    requireValid(validId(line.id) && !seen.has(line.id), "Invalid or duplicate service line");
    seen.add(line.id);
    requireValid((line.kind === "operation" || line.kind === "setup") && units.has(line.unit), "Unsupported service kind or unit");
    requireValid(line.kind !== "setup" || line.unit === "lot", "Setup must be priced per lot");
    requireValid(typeof line.capabilityKey === "string" && /^[a-z][a-z0-9_]{0,63}$/.test(line.capabilityKey), "Invalid capability key");
    requireValid(typeof line.description === "string" && line.description.trim().length > 0 && line.description.length <= 1000, "Invalid service description");
    const requested = quantity(line.quantity, line.unit);
    const response = responses.get(line.id);
    requireValid(response, "Missing service response");
    if (response.status === "not_available") {
      requireValid(!("rateEur" in response) && !("quantity" in response) && !("unit" in response), "Unavailable line must not contain a price");
      return { lineId: line.id, unit: line.unit, coverage: "none" as const, amountCents: null };
    }
    requireValid(response.status === "quoted" && response.unit === line.unit, "Wrong service response unit");
    const offered = quantity(response.quantity, line.unit);
    requireValid(offered <= requested, "Offered quantity exceeds requested scope");
    const rate = fixed(response.rateEur, 4); // explicit zero is allowed; blank is not
    // quantity (10^3) x EUR rate (10^4), converted to cents, half-up per line.
    const amount = (offered * rate + BigInt(50000)) / BigInt(100000);
    subtotal += amount;
    const full = offered === requested;
    if (full) covered++;
    return { lineId: line.id, unit: line.unit, coverage: full ? "full" as const : "partial" as const, amountCents: cents(amount) };
  });
  return { currency: "EUR" as const, lines, coveredLines: covered, requestedLines: lines.length,
    quotedSubtotalCents: cents(subtotal), fullServiceTotalCents: covered === lines.length ? cents(subtotal) : null };
}
/** Only an explicit, complete material cost and complete service total may be combined. */
export function combinedJobCost(materialCents: number | null, serviceCents: number | null): number | null {
  for (const value of [materialCents, serviceCents]) {
    requireValid(value === null || (Number.isSafeInteger(value) && value >= 0), "Invalid monetary total");
  }
  return materialCents === null || serviceCents === null ? null : cents(BigInt(materialCents) + BigInt(serviceCents));
}
