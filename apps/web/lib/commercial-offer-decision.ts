/** AGENTS1.C.4.B: read-only advisory facts. The caller must enforce tenant/RPC access.
 * No IO, model calls, writes or award authorization. Compare only explicitly scoped data.
 */
import { combinedJobCost, priceServiceOffer, type ServiceOffer, type ServicePriceLine } from "./industrial-service-quote.ts";

export type Numeric = number | string | null;
export type MaterialDecisionScope = Readonly<{
  rfqId: string; snapshotId: string; campaignStatus: string;
  sourceLineIds: readonly string[];
  suppliers: readonly Readonly<{ id: string; status: string }>[];
}>;
export type MaterialQuoteInput = Readonly<{
  supplier_id: string; supplier_name: string | null; quote_id: string;
  revision_no: number; quote_status: string; latest_quote_status: string;
  latest_revision_no: number; revision_in_progress: boolean; submitted_at: string | null;
  incoterm: string | null; payment_terms: string | null; validity_until: string | null;
  lead_time_days: number | null; delivery_date: string | null; moq_tonnes: Numeric;
  quoted_lines: number; fully_covered_lines: number; unavailable_lines: number; total_lines: number;
  line_coverage_pct: Numeric; tonne_coverage_pct: Numeric; comparable_offer_eur: Numeric;
  full_request_total_eur: Numeric;
}>;
export type MaterialLineQuoteInput = Readonly<{
  supplier_id: string; quote_id: string; revision_no: number; revision_in_progress: boolean;
  response_status: string; normalized_eur_t: Numeric; normalized_eur_m: Numeric;
  line_offer_total_eur: Numeric; offered_quantity: Numeric; offered_quantity_mode: string | null;
  offered_tonnes: Numeric; quantity_coverage_pct: Numeric; is_full_line_coverage: boolean;
  moq_tonnes: Numeric; lead_time_days: number | null; delivery_date: string | null;
}>;
export type MaterialComparisonInput = Readonly<{
  rfq_id: string; target: Readonly<{ total_eur: Numeric }>;
  split_benchmark: Readonly<{ covered_lines: number; total_lines: number; total_eur: Numeric }>;
  suppliers: readonly MaterialQuoteInput[];
  lines: readonly Readonly<{ line_id: string; quantity: Numeric; line_tonnes: Numeric;
    target_total_eur: Numeric; target_eur_t: Numeric; quotes: readonly MaterialLineQuoteInput[] }>[];
}>;
export type ServiceRevisionInput = Readonly<{
  id: string; revisionNo: number; submittedAt: string; offer: ServiceOffer;
  fullServiceTotalCents: number | null; quotedSubtotalCents: number; coveredLines: number; requestedLines: number;
}>;
export type ServiceComparisonInput = Readonly<{
  id: string; sourceSnapshotId: string; status: "draft" | "released";
  lines: readonly (ServicePriceLine & { readonly materials: readonly Readonly<{ sourceLineId?: string }>[] })[];
  recipients: readonly Readonly<{ id: string; companyId: string; companyName?: string; revoked: boolean;
    revisions: readonly ServiceRevisionInput[] }>[];
}>;
export type ServiceSelection = Readonly<{ requestId: string; archived: boolean; detail: ServiceComparisonInput | null }>;
export type Coverage = "full" | "partial" | "none" | "unknown";
export type Lifecycle = "current" | "revision_pending" | "historical" | "declined" | "revoked" | "invalid";
export type Reason = "partial_coverage" | "no_coverage" | "missing_price" | "invalid_data" | "missing_response" |
  "expired" | "validity_unknown" | "revision_pending" | "historical" | "declined" | "revoked" |
  "lead_unknown" | "delivery_date_past" | "terms_missing" | "moq_unknown" | "moq_unmet" | "target_incomplete" | "service_terms_unavailable";
export type LineFact = Readonly<{
  id: string; sourceLineIds: readonly string[]; coverage: Coverage;
  amountCents: number | null; normalizedEurT: Numeric; normalizedEurM: Numeric;
}>;
export type OfferFact = Readonly<{
  kind: "material" | "service"; rfqId: string; snapshotId: string; requestId: string | null;
  supplierId: string; recipientId: string | null; supplierName: string | null; quoteId: string; revisionNo: number;
  submittedAt: string | null; lifecycle: Lifecycle; validity: "current" | "expired" | "unknown";
  validityUntil: string | null; coverage: Coverage; fullLines: number; requestedLines: number;
  coveragePct: number | null; coverageBasis: "tonnes" | "complete_operations";
  subtotalCents: number | null; fullTotalCents: number | null;
  /** Original RFQH5 precision; cents use RFQH7 half-up per line, not aggregate rounding. */
  sourceFullEur: Numeric; sourceSubtotalEur: Numeric; targetDeltaCents: number | null;
  leadDays: number | null; deliveryDate: string | null; timing: "complete" | "partial" | "unknown";
  incoterm: string | null; paymentTerms: string | null; moq: "met" | "unmet" | "unknown";
  advisory: "candidate" | "conditional" | "excluded"; reasons: readonly Reason[]; lines: readonly LineFact[];
}>;
export type RankedOffer = Readonly<{ quoteId: string; revisionNo: number; rank: number }>;
export type Rankings = Readonly<{
  netPriceBenchmark: readonly RankedOffer[]; currentNetPrice: readonly RankedOffer[];
  leadDays: readonly RankedOffer[]; deliveryDate: readonly RankedOffer[]; coverage: readonly RankedOffer[];
}>;
export type DecisionSide = Readonly<{ status: "ready" | "empty" | "unavailable" | "scope_mismatch" | "invalid_data";
  offers: readonly OfferFact[]; rankings: Rankings;
  termsComparison: "not_applicable" | "unknown" | "different" | "same_declared" }>;
export type OfferDecision = Readonly<{ rfqId: string; snapshotId: string; asOfDate: string;
  serviceRequestId: string | null; material: DecisionSide; service: DecisionSide;
  targetCents: number | null; splitBenchmark: Readonly<{ totalCents: number; theoretical: true; unfiltered: true }> | null }>;
export type CombinedSelection = Readonly<{ rfqId: string; snapshotId: string; materialQuoteId: string; materialRevisionNo: number;
  serviceRequestId: string; serviceQuoteId: string; serviceRevisionNo: number; confirmsServiceScope: boolean }>;
export type CombinedDecision = Readonly<{ status: "conditional" | "unavailable"; materialCents: number | null;
  serviceCents: number | null; totalCents: number | null; reason: "scope_not_confirmed" | "selection_unavailable" | "incomplete_or_inactive" | "unsafe_total" | "net_only";
  excludes: readonly ["vat", "freight", "other_charges"]; completeDelivery: null }>;

// RFQH5 numeric products can have more than 18 fractional digits before money rounding.
const DECIMAL_PLACES = 30;
const SCALE = BigInt(10) ** BigInt(DECIMAL_PLACES);
const ZERO = BigInt(0);
const uuid = (x: unknown): x is string => typeof x === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
const uniqueIds = (ids: readonly string[]) => ids.every(uuid) && new Set(ids).size === ids.length;
const integer = (x: unknown, min = 0): x is number => typeof x === "number" && Number.isSafeInteger(x) && x >= min;
const validDay = (x: unknown): x is string => typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x) && Number.isFinite(Date.parse(x + "T00:00:00Z")) && new Date(x + "T00:00:00Z").toISOString().slice(0, 10) === x;
const validTimestamp = (x: unknown): x is string => typeof x === "string" && /^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(x) && validDay(x.slice(0, 10)) && Number.isFinite(Date.parse(x));
const nonblank = (x: unknown): string | null => typeof x === "string" && x.trim().length > 0 ? x.trim() : null;
const dayCount = (x: unknown): number | null => integer(x) && x <= 3650 ? x : null;
const stable = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
function sameIds(a: readonly string[], b: readonly string[]) { return uniqueIds(a) && uniqueIds(b) && a.length === b.length && a.every(x => b.includes(x)); }

/** Parse canonical PostgreSQL numeric JSON (including number exponent notation) without float money math. */
function decimal(x: unknown): bigint | null {
  if (typeof x !== "string" && typeof x !== "number") return null;
  if (typeof x === "number" && (!Number.isFinite(x) || x < 0 || x > Number.MAX_SAFE_INTEGER / 100)) return null;
  const match = /^(\d{1,24})(?:\.(\d{1,38}))?(?:[eE]([+-]?\d{1,2}))?$/.exec(String(x));
  if (!match || (typeof x === "string" && match[3] !== undefined)) return null;
  const fraction = match[2] ?? "";
  const shift = DECIMAL_PLACES - fraction.length + Number(match[3] ?? 0);
  if (Math.abs(shift) > 60) return null;
  let value = BigInt(match[1] + fraction);
  if (shift >= 0) return value * BigInt(10) ** BigInt(shift);
  const divisor = BigInt(10) ** BigInt(-shift);
  return value % divisor === ZERO ? value / divisor : null;
}
const positive = (x: unknown) => { const v = decimal(x); return v !== null && v > ZERO ? v : null; };
function cents(raw: bigint | null): number | null {
  if (raw === null || raw < ZERO) return null;
  const result = (raw * BigInt(100) + SCALE / BigInt(2)) / SCALE;
  return result <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(result) : null;
}
function sumCents(values: readonly number[]): number | null {
  const sum = values.reduce((a, b) => a + BigInt(b), ZERO);
  return sum <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(sum) : null;
}
// Eight decimal places, integer division: stable ties and exact 100/75/50 percent.
const percent = (part: bigint, whole: bigint) => whole > ZERO ? Number((part * BigInt(10000000000) + whole / BigInt(2)) / whole) / 100000000 : null;
function agreesPct(raw: Numeric, expected: number | null) {
  const n = decimal(raw); if (n === null || expected === null || n > SCALE * BigInt(100)) return false;
  return Math.abs(Number(n) / Number(SCALE) - expected) <= 0.00001;
}
function ranks(offers: readonly OfferFact[], value: (o: OfferFact) => number | string | null, descending = false): RankedOffer[] {
  const rows = offers.flatMap(offer => { const v = value(offer); return v === null ? [] : [{ offer, v }]; });
  rows.sort((a, b) => (a.v < b.v ? -1 : a.v > b.v ? 1 : 0) * (descending ? -1 : 1) || stable(a.offer.quoteId, b.offer.quoteId));
  let rank = 0; let previous: number | string | null = null;
  return rows.map(({ offer, v }) => { if (v !== previous) rank++; previous = v; return { quoteId: offer.quoteId, revisionNo: offer.revisionNo, rank }; });
}
const active = (o: OfferFact) => o.lifecycle === "current" && o.validity !== "expired" && !o.reasons.includes("invalid_data");
const benchmark = (o: OfferFact) => active(o) && o.coverage === "full" && o.fullTotalCents !== null;
const current = (o: OfferFact) => benchmark(o) && o.validity === "current" && o.moq !== "unmet";
function side(status: DecisionSide["status"], offers: readonly OfferFact[] = []): DecisionSide {
  const complete = offers.filter(benchmark);
  const termsComparison: DecisionSide["termsComparison"] = complete.length < 2 ? "not_applicable" :
    complete.some(o => o.incoterm === null || o.paymentTerms === null) ? "unknown" :
    complete.every(o => o.incoterm === complete[0].incoterm && o.paymentTerms === complete[0].paymentTerms) ? "same_declared" : "different";
  return { status, offers, termsComparison, rankings: {
    netPriceBenchmark: ranks(offers, o => benchmark(o) ? o.fullTotalCents : null),
    currentNetPrice: ranks(offers, o => current(o) ? o.fullTotalCents : null),
    leadDays: ranks(offers, o => current(o) && !o.reasons.includes("delivery_date_past") ? o.leadDays : null),
    deliveryDate: ranks(offers, o => current(o) && !o.reasons.includes("delivery_date_past") ? o.deliveryDate : null),
    coverage: ranks(offers, o => active(o) && o.coveragePct !== null && o.coveragePct > 0 ? o.coveragePct : null, true),
  } };
}
function advisory(o: Pick<OfferFact, "lifecycle" | "validity" | "coverage" | "fullTotalCents" | "timing" | "moq" | "reasons">): OfferFact["advisory"] {
  if (!["current", "revision_pending"].includes(o.lifecycle) || o.validity === "expired" || o.reasons.includes("invalid_data") || o.coverage === "none" || o.coverage === "unknown" || o.moq === "unmet") return "excluded";
  if (o.lifecycle !== "current" || o.validity !== "current" || o.coverage !== "full" || o.fullTotalCents === null || o.timing !== "complete" || o.moq !== "met" || (o.reasons.includes("terms_missing") || o.reasons.includes("delivery_date_past"))) return "conditional";
  return "candidate"; // Advisory only, never order readiness.
}
function targetTotal(data: MaterialComparisonInput): number | null {
  if (!data.lines.length) return null;
  const raw = data.lines.map(l => positive(l.target_total_eur));
  if (raw.some(x => x === null) || data.lines.some(l => positive(l.target_eur_t) === null)) return null;
  const amounts = raw.map(cents);
  const aggregate = cents(positive(data.target.total_eur));
  if (aggregate === null || amounts.some(x => x === null) || cents(raw.reduce<bigint>((a, v) => a + (v ?? ZERO), ZERO)) !== aggregate) return null;
  return sumCents(amounts as number[]);
}
function materialLifecycle(s: MaterialQuoteInput, status: string, campaign: string): Lifecycle {
  if (status === "declined" || s.latest_quote_status === "declined") return "declined";
  if (!["launched", "collecting"].includes(campaign)) return "historical";
  if (status !== "responded") return "historical";
  if (s.revision_in_progress && s.latest_quote_status === "draft" && s.latest_revision_no > s.revision_no) return "revision_pending";
  return s.quote_status === "submitted" && s.latest_quote_status === "submitted" && s.revision_no === s.latest_revision_no ? "current" : "historical";
}
function materialFact(scope: MaterialDecisionScope, data: MaterialComparisonInput, s: MaterialQuoteInput, supplierStatus: string, asOfDate: string, target: number | null): OfferFact {
  const reasons = new Set<Reason>(); const invalid = () => reasons.add("invalid_data");
  let lifecycle = materialLifecycle(s, supplierStatus, scope.campaignStatus);
  if (lifecycle !== "current") reasons.add(lifecycle === "revision_pending" ? "revision_pending" : lifecycle === "declined" ? "declined" : "historical");
  if (!integer(s.revision_no, 1) || !integer(s.latest_revision_no, 1) || s.latest_revision_no < s.revision_no ||
    !["submitted", "superseded"].includes(s.quote_status) || !["submitted", "superseded", "draft", "declined"].includes(s.latest_quote_status) ||
    typeof s.revision_in_progress !== "boolean" || s.revision_in_progress !== (s.latest_quote_status === "draft" && s.latest_revision_no > s.revision_no) ||
    (s.latest_revision_no === s.revision_no && s.latest_quote_status !== s.quote_status) || !validTimestamp(s.submitted_at)) invalid();
  let validity: OfferFact["validity"] = "unknown";
  const validityUntil = validDay(s.validity_until) ? s.validity_until : null;
  if (validityUntil !== null) validity = validityUntil < asOfDate ? "expired" : "current";
  else if (s.validity_until !== null) invalid();
  if (validity !== "current") reasons.add(validity === "expired" ? "expired" : "validity_unknown");
  const incoterm = nonblank(s.incoterm), paymentTerms = nonblank(s.payment_terms);
  if (!incoterm || !paymentTerms) reasons.add("terms_missing");
  const headerLead = dayCount(s.lead_time_days), headerDate = validDay(s.delivery_date) ? s.delivery_date : null;
  if (s.lead_time_days !== null && headerLead === null || s.delivery_date !== null && headerDate === null) invalid();
  let fullLines = 0, quoted = 0, unavailable = 0, totalTonnes = ZERO, coveredTonnes = ZERO, rawSubtotal = ZERO;
  let priceMissing = false, coverageUnknown = false, unmetMoq = false, knownMoq = s.moq_tonnes !== null;
  const lineAmounts: number[] = [], days: (number | null)[] = [], dates: (string | null)[] = [];
  const lines: LineFact[] = data.lines.map(l => {
    const requested = positive(l.line_tonnes), q = l.quotes.find(x => x.supplier_id === s.supplier_id);
    const base: LineFact = { id: l.line_id, sourceLineIds: [l.line_id], coverage: "unknown", amountCents: null, normalizedEurT: null, normalizedEurM: null };
    if (requested === null || positive(l.quantity) === null) { invalid(); coverageUnknown = true; return base; }
    totalTonnes += requested;
    if (!q) { reasons.add("missing_response"); coverageUnknown = true; priceMissing = true; return base; }
    if (q.response_status === "not_available") {
      unavailable++; if (q.is_full_line_coverage !== false || decimal(q.offered_tonnes) !== ZERO || !agreesPct(q.quantity_coverage_pct, 0) || q.line_offer_total_eur !== null || q.normalized_eur_t !== null || q.normalized_eur_m !== null) invalid();
      return { ...base, coverage: "none" };
    }
    if (q.response_status !== "quoted") { invalid(); coverageUnknown = true; priceMissing = true; return base; }
    quoted++;
    const offered = positive(q.offered_tonnes);
    if (offered === null || (q.offered_quantity === null && offered !== requested) || (q.offered_quantity !== null && (positive(q.offered_quantity) === null || !["tonnes", "meters", "bars"].includes(q.offered_quantity_mode ?? "")))) { invalid(); coverageUnknown = true; priceMissing = true; return base; }
    const covered = offered < requested ? offered : requested;
    const full = offered >= requested;
    if (q.is_full_line_coverage !== full || !agreesPct(q.quantity_coverage_pct, percent(covered, requested))) { invalid(); coverageUnknown = true; }
    coveredTonnes += covered; if (full) fullLines++;
    if (q.moq_tonnes !== null) { const minimum = decimal(q.moq_tonnes); if (minimum === null) invalid(); else if (minimum > covered) unmetMoq = true; }
    else knownMoq = false;
    const raw = positive(q.line_offer_total_eur);
    const amount = cents(raw);
    const priced = positive(q.normalized_eur_t) !== null && positive(q.normalized_eur_m) !== null && raw !== null && amount !== null;
    if (!priced) { priceMissing = true; reasons.add("missing_price"); }
    else { rawSubtotal += raw; lineAmounts.push(amount); }
    const lead = q.lead_time_days === null ? headerLead : dayCount(q.lead_time_days);
    const date = q.delivery_date === null ? headerDate : validDay(q.delivery_date) ? q.delivery_date : null;
    if (q.lead_time_days !== null && lead === null || q.delivery_date !== null && date === null) invalid();
    if (date !== null && date < asOfDate) reasons.add("delivery_date_past");
    days.push(lead); dates.push(date !== null && date >= asOfDate ? date : null);
    return { ...base, coverage: full ? "full" : "partial", amountCents: priced ? amount : null, normalizedEurT: priced ? q.normalized_eur_t : null, normalizedEurM: priced ? q.normalized_eur_m : null };
  });
  const headerMoq = s.moq_tonnes === null ? null : decimal(s.moq_tonnes);
  if (s.moq_tonnes !== null && headerMoq === null) invalid();
  if (headerMoq !== null && headerMoq > coveredTonnes) unmetMoq = true;
  const moq: OfferFact["moq"] = unmetMoq ? "unmet" : knownMoq ? "met" : "unknown";
  if (moq !== "met") reasons.add(moq === "unmet" ? "moq_unmet" : "moq_unknown");
  const massPct = percent(coveredTonnes, totalTonnes);
  if (s.total_lines !== data.lines.length || s.quoted_lines !== quoted || s.unavailable_lines !== unavailable || s.fully_covered_lines !== fullLines ||
    !agreesPct(s.line_coverage_pct, fullLines / data.lines.length * 100) || !agreesPct(s.tonne_coverage_pct, massPct)) invalid();
  const coverage: Coverage = coverageUnknown ? "unknown" : fullLines === data.lines.length ? "full" : coveredTonnes > ZERO ? "partial" : "none";
  if (coverage === "partial" || coverage === "none") reasons.add(coverage === "partial" ? "partial_coverage" : "no_coverage");
  const aggregate = cents(decimal(s.comparable_offer_eur));
  if (!priceMissing && (aggregate === null || aggregate !== cents(rawSubtotal))) invalid();
  const subtotalCents = !priceMissing && quoted > 0 ? sumCents(lineAmounts) : null;
  if (subtotalCents === null && quoted > 0) reasons.add("missing_price");
  const fullAggregate = cents(decimal(s.full_request_total_eur));
  if (coverage === "full" && !priceMissing && (fullAggregate === null || fullAggregate !== cents(rawSubtotal))) invalid();
  if (coverage !== "full" && s.full_request_total_eur !== null) invalid();
  const fullTotal = coverage === "full" && !priceMissing && !reasons.has("invalid_data") ? subtotalCents : null;
  const leadDays = coverage === "full" && days.length === data.lines.length && days.every(v => v !== null) ? Math.max(...days as number[]) : null;
  const deliveryDate = coverage === "full" && dates.length === data.lines.length && dates.every(v => v !== null) ? [...dates as string[]].sort(stable).at(-1) ?? null : null;
  const timing = leadDays !== null || deliveryDate !== null ? "complete" : days.some(v => v !== null) || dates.some(v => v !== null) ? "partial" : "unknown";
  if (timing !== "complete") reasons.add("lead_unknown");
  if (target === null) reasons.add("target_incomplete");
  if (reasons.has("invalid_data")) lifecycle = "invalid";
  const fact: Omit<OfferFact, "advisory"> = { kind: "material", rfqId: scope.rfqId, snapshotId: scope.snapshotId, requestId: null,
    supplierId: s.supplier_id, recipientId: null, supplierName: nonblank(s.supplier_name), quoteId: s.quote_id, revisionNo: s.revision_no,
    submittedAt: validTimestamp(s.submitted_at) ? s.submitted_at : null, lifecycle, validity, validityUntil, coverage, fullLines, requestedLines: data.lines.length,
    coveragePct: coverageUnknown || lifecycle === "invalid" ? null : massPct, coverageBasis: "tonnes",
    subtotalCents: lifecycle === "invalid" ? null : subtotalCents, fullTotalCents: fullTotal,
    sourceFullEur: fullTotal === null ? null : s.full_request_total_eur, sourceSubtotalEur: lifecycle === "invalid" || subtotalCents === null ? null : s.comparable_offer_eur,
    targetDeltaCents: fullTotal !== null && target !== null ? fullTotal - target : null,
    leadDays: lifecycle === "invalid" ? null : leadDays, deliveryDate: lifecycle === "invalid" ? null : deliveryDate, timing,
    incoterm, paymentTerms, moq, reasons: [...reasons], lines };
  return { ...fact, advisory: advisory(fact) };
}

function materialSide(scope: MaterialDecisionScope, data: MaterialComparisonInput | null, asOfDate: string) {
  const fail = (status: DecisionSide["status"]) => ({ decision: side(status), target: null, split: null });
  if (!data) return fail("unavailable");
  if (data.rfq_id !== scope.rfqId || !sameIds(data.lines.map(l => l.line_id), scope.sourceLineIds)) return fail("scope_mismatch");
  if (!uniqueIds(data.suppliers.map(s => s.supplier_id)) || !uniqueIds(data.suppliers.map(s => s.quote_id))) return fail("invalid_data");
  const known = new Map(scope.suppliers.map(s => [s.id, s.status]));
  const quotes = new Map(data.suppliers.map(s => [s.supplier_id, s]));
  if (data.suppliers.some(s => !known.has(s.supplier_id))) return fail("scope_mismatch");
  for (const l of data.lines) {
    if (!uniqueIds(l.quotes.map(q => q.supplier_id))) return fail("invalid_data");
    for (const q of l.quotes) {
      const s = quotes.get(q.supplier_id);
      if (!s || q.quote_id !== s.quote_id || q.revision_no !== s.revision_no || q.revision_in_progress !== s.revision_in_progress) return fail("scope_mismatch");
    }
  }
  const target = targetTotal(data);
  const splitCents = cents(decimal(data.split_benchmark.total_eur));
  const split = data.split_benchmark.total_lines === data.lines.length && data.split_benchmark.covered_lines === data.lines.length && splitCents !== null && splitCents > 0 ? { totalCents: splitCents, theoretical: true as const, unfiltered: true as const } : null;
  return { decision: side(data.suppliers.length ? "ready" : "empty", data.suppliers.map(s => materialFact(scope, data, s, known.get(s.supplier_id)!, asOfDate, target)).sort((a,b) => stable(a.quoteId,b.quoteId))), target, split };
}
function serviceSide(scope: MaterialDecisionScope, selection: ServiceSelection | null): DecisionSide {
  if (!selection || !selection.detail) return side("unavailable");
  const d = selection.detail;
  if (selection.requestId !== d.id || !uuid(d.id) || d.sourceSnapshotId !== scope.snapshotId) return side("scope_mismatch");
  if (d.status !== "released") return side(d.status === "draft" ? "empty" : "invalid_data");
  if (typeof selection.archived !== "boolean" || !uniqueIds(d.lines.map(l => l.id)) || !d.lines.length || !uniqueIds(d.recipients.map(r => r.id)) || !uniqueIds(d.recipients.map(r => r.companyId))) return side("invalid_data");
  const requestLines = d.lines.map(({ materials, ...l }) => ({ ...l, sourceLineIds: materials.map(m => m.sourceLineId ?? "") }));
  if (requestLines.some(l => !l.sourceLineIds.length || !uniqueIds(l.sourceLineIds) || l.sourceLineIds.some(id => !scope.sourceLineIds.includes(id)))) return side("scope_mismatch");
  if (!uniqueIds(d.recipients.flatMap(r => r.revisions.map(v => v.id))) || d.recipients.some(r => typeof r.revoked !== "boolean" || !r.revisions.every(v => integer(v.revisionNo, 1)) || new Set(r.revisions.map(v => v.revisionNo)).size !== r.revisions.length)) return side("invalid_data");
  const offers: OfferFact[] = [];
  for (const r of d.recipients) {
    const latest = Math.max(0, ...r.revisions.map(v => v.revisionNo));
    for (const v of r.revisions) {
      const reasons = new Set<Reason>(["validity_unknown", "lead_unknown", "service_terms_unavailable", "terms_missing", "moq_unknown"]);
      let lifecycle: Lifecycle = r.revoked ? "revoked" : selection.archived || v.revisionNo !== latest ? "historical" : "current";
      if (lifecycle !== "current") reasons.add(lifecycle === "revoked" ? "revoked" : "historical");
      let priced: ReturnType<typeof priceServiceOffer> | null = null;
      try {
        priced = priceServiceOffer({ snapshotId: scope.snapshotId, lineIds: scope.sourceLineIds }, { sourceSnapshotId: d.sourceSnapshotId, materialOwnership: "customer_supplied", lines: requestLines }, v.offer);
        if (priced.fullServiceTotalCents !== v.fullServiceTotalCents || priced.quotedSubtotalCents !== v.quotedSubtotalCents || priced.coveredLines !== v.coveredLines || priced.requestedLines !== v.requestedLines || !validTimestamp(v.submittedAt)) priced = null;
      } catch { priced = null; }
      if (!priced) { reasons.add("invalid_data"); lifecycle = "invalid"; }
      const coverage: Coverage = !priced ? "unknown" : priced.fullServiceTotalCents !== null ? "full" : priced.lines.some(l => l.coverage !== "none") ? "partial" : "none";
      if (coverage === "partial" || coverage === "none") reasons.add(coverage === "partial" ? "partial_coverage" : "no_coverage");
      const fact: Omit<OfferFact,"advisory"> = { kind: "service", rfqId: scope.rfqId, snapshotId: scope.snapshotId, requestId: d.id, supplierId: r.companyId, recipientId: r.id,
        supplierName: nonblank(r.companyName), quoteId: v.id, revisionNo: v.revisionNo, submittedAt: validTimestamp(v.submittedAt) ? v.submittedAt : null, lifecycle,
        validity: "unknown", validityUntil: null, coverage, fullLines: priced?.coveredLines ?? 0, requestedLines: d.lines.length,
        coveragePct: priced ? priced.coveredLines / priced.requestedLines * 100 : null, coverageBasis: "complete_operations",
        subtotalCents: priced && coverage !== "none" ? priced.quotedSubtotalCents : null, fullTotalCents: priced?.fullServiceTotalCents ?? null,
        sourceFullEur: null, sourceSubtotalEur: null, targetDeltaCents: null, leadDays: null, deliveryDate: null, timing: "unknown", incoterm: null, paymentTerms: null, moq: "unknown", reasons: [...reasons],
        lines: priced?.lines.map(l => ({ id: l.lineId, sourceLineIds: requestLines.find(x => x.id === l.lineId)!.sourceLineIds, coverage: l.coverage, amountCents: l.amountCents, normalizedEurT: null, normalizedEurM: null })) ?? [] };
      offers.push({ ...fact, advisory: advisory(fact) });
    }
  }
  return side(offers.length ? "ready" : "empty", offers.sort((a,b) => stable(a.quoteId,b.quoteId)));
}

export function buildOfferDecision(scope: MaterialDecisionScope, data: MaterialComparisonInput | null, selection: ServiceSelection | null, asOfDate: string): OfferDecision {
  const base = { rfqId: scope.rfqId, snapshotId: scope.snapshotId, asOfDate, serviceRequestId: selection?.requestId ?? null };
  if (!uuid(scope.rfqId) || !uuid(scope.snapshotId) || !Array.isArray(scope.sourceLineIds) || !scope.sourceLineIds.length || !uniqueIds(scope.sourceLineIds) || !Array.isArray(scope.suppliers) || !scope.suppliers.every(s => s && typeof s.status === "string") || !uniqueIds(scope.suppliers.map(s => s.id)) || !validDay(asOfDate)) return { ...base, material: side("invalid_data"), service: side("invalid_data"), targetCents: null, splitBenchmark: null };
  // Malformed historical RPC payloads must not crash or expose a mismatched scope.
  let m: ReturnType<typeof materialSide>;
  try { m = materialSide(scope, data, asOfDate); } catch { m = { decision: side("invalid_data"), target: null, split: null }; }
  let service: DecisionSide;
  try { service = serviceSide(scope, selection); } catch { service = side("invalid_data"); }
  return { ...base, material: m.decision, service, targetCents: m.target, splitBenchmark: m.split };
}

/** Explicit selection only. This is a conditional NET quote sum, not an award or landed cost. */
export function combineSelectedOffers(decision: OfferDecision, selection: CombinedSelection): CombinedDecision {
  const base = { excludes: ["vat", "freight", "other_charges"] as const, completeDelivery: null };
  const no = (reason: CombinedDecision["reason"]): CombinedDecision => ({ ...base, status: "unavailable", materialCents: null, serviceCents: null, totalCents: null, reason });
  if (selection.confirmsServiceScope !== true) return no("scope_not_confirmed");
  if (selection.rfqId !== decision.rfqId || selection.snapshotId !== decision.snapshotId || selection.serviceRequestId !== decision.serviceRequestId || decision.material.status !== "ready" || decision.service.status !== "ready") return no("selection_unavailable");
  const m = decision.material.offers.find(o => o.quoteId === selection.materialQuoteId && o.revisionNo === selection.materialRevisionNo);
  const s = decision.service.offers.find(o => o.quoteId === selection.serviceQuoteId && o.revisionNo === selection.serviceRevisionNo);
  if (!m || !s || m.kind !== "material" || s.kind !== "service" || m.requestId !== null || s.requestId !== selection.serviceRequestId || m.snapshotId !== s.snapshotId || m.snapshotId !== decision.snapshotId || m.rfqId !== decision.rfqId || s.rfqId !== decision.rfqId) return no("selection_unavailable");
  if (!benchmark(m) || !benchmark(s) || m.moq === "unmet") return no("incomplete_or_inactive");
  try { const total = combinedJobCost(m.fullTotalCents, s.fullTotalCents); return { ...base, status: "conditional", materialCents: m.fullTotalCents, serviceCents: s.fullTotalCents, totalCents: total, reason: "net_only" }; }
  catch { return no("unsafe_total"); }
}
