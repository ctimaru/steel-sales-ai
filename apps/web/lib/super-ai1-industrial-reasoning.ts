import { authorizeAgentTool, type AgentAuthority, type AgentMandate, type AgentScope } from "./super-ai1-agent-core";
import { matchIndustrialEvidence, parseIndustrialTubeRequest, type EvidenceBatch, type EvidenceResult, type TubeRequest } from "./super-ai1-industrial-evidence";
import { calculateTubeSection } from "./international-tube-mass";
import { calculateBuyerDistintaLine, type BuyerQuantityMode } from "./buyer-distinta";

/**
 * D.1: single-material deterministic procurement reasoning.
 * No browser/model authority, database, network client, storage or commercial
 * write. A TRUSTED server caller must supply current canonical session,
 * mandate, country entitlement and an independently authorized, time-bounded
 * evidence reader. These injected contracts are not actual Auth or RLS.
 * Do not mount this function as a public endpoint or connect arbitrary JSON
 * evidence to it. No exact claim may be synthesized from atomic observations.
 */
export const INDUSTRIAL_REASONING_CONTRACT = "super-ai1-industrial-reasoning/v1";
export type ReasoningRequest = {
  country: string;
  spec: TubeRequest;
  quantity: { unit: BuyerQuantityMode; value: number };
  barLengthM: number | null;
  targetEurT: number | null;
};
type Issue = "invalid_request" | "unsupported_country" | "standard_required" |
  "grade_required" | "geometry_required" | "quantity_required" |
  "bar_length_required" | "invalid_bar_length" | "invalid_target" |
  "unsupported_section" | "authority_denied" | "authority_changed" |
  "evidence_scope_denied" | "evidence_locked" | "evidence_unavailable";
type Step = "review_theoretical_quantity" | "verify_exact_source_and_availability" |
  "verify_exact_tuple_with_range_supplier" | "seek_joint_evidence" |
  "exclude_conflicting_evidence" | "expand_authorized_search" |
  "resolve_evidence_access" | "verify_delivery_certification_and_terms" |
  "buyer_target_not_supplier_offer";
type Estimate = {
  basis: "canonical_theoretical_section";
  densityKgM3: number;
  standardFamily: "EN 10219" | "EN 10210";
  weightKgM: number;
  meters: number;
  tonnes: number;
  bars: number | null;
  barLengthM: number | null;
  targetEurT: number | null;
  targetEurM: number | null;
  targetTotalEur: number | null;
  priceBasis: "buyer_target_excludes_unstated_charges" | "not_provided";
  deliveredMassConfirmed: false;
  conformityConfirmed: false;
};
type EvidenceReview = {
  coverage: "single_country_single_page";
  country: string;
  matches: EvidenceResult["matches"];
  sources: EvidenceResult["sources"];
  counts: { exact: number; range: number; atomicCandidate: number; undocumented: number; conflicting: number };
  availabilityConfirmed: false;
  allSuppliersExhausted: false;
};
export type ReasoningResult = {
  contract: typeof INDUSTRIAL_REASONING_CONTRACT;
  status: "ready_for_review" | "estimate_only" | "needs_clarification" | "blocked" | "unavailable";
  issues: Issue[];
  request: ReasoningRequest | null;
  estimate: Estimate | null;
  evidence: EvidenceReview | null;
  nextSteps: Step[];
  humanReviewRequired: true;
  dispatchAuthorized: false;
  purchaseAuthorized: false;
  trainingAuthorized: false;
};
export type ReasoningAuthority = {
  authority: AgentAuthority;
  mandate: AgentMandate;
  // Only from actual server-side producer entitlement and country registry.
  allowedCountries: readonly string[];
};
export type ReasoningRuntime = {
  readAuthority: () => ReasoningAuthority;
  // Return at most one canonical scoped directory page. Reader must enforce
  // its own access, source rights, timeouts and freshness on each read.
  readEvidence: (query: { scope: AgentScope; country: string; spec: TubeRequest }) => Promise<EvidenceBatch>;
};
type Parsed = { ok: true; request: ReasoningRequest } | { ok: false; issues: Issue[] };
const limits = { bars: 1000000, meters: 10000000, tonnes: 100000 } as const;
const tools = ["propose_distinta", "find_industrial_evidence"] as const;
const isRecord = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const only = (x: Record<string, unknown>, keys: readonly string[]) => Object.keys(x).every(k => keys.includes(k));
const positive = (x: unknown, max: number, precision: number): x is number =>
  typeof x === "number" && Number.isFinite(x) && x > 0 && x <= max &&
  new RegExp("^\\d+(?:\\.\\d{1," + precision + "})?$").test(String(x));
const countryOk = (x: unknown): x is string => typeof x === "string" && /^[A-Z]{2}$/.test(x) && x !== "US";
const sameScope = (a: AgentScope, b: AgentScope) => a.organizationId === b.organizationId && a.userId === b.userId;
const cloneSpec = (s: TubeRequest): TubeRequest => ({ standard: s.standard, grade: s.grade, shape: s.shape, mm: [...s.mm] });

/** Structured request only. Natural-language and multiple items require the
 * next D.2 normalization layer; don't guess quantities or grade suffixes.
 * RHS width/height order is canonicalized exactly as B.1; no substitution.
 */
export function parseReasoningRequest(input: unknown): Parsed {
  const fail = (...issues: Issue[]): Parsed => ({ ok: false, issues });
  if (!isRecord(input) || !only(input, ["country", "spec", "quantity", "barLengthM", "targetEurT"])) return fail("invalid_request");
  const issues: Issue[] = [];
  if (!countryOk(input.country)) issues.push("unsupported_country");
  const s = input.spec;
  if (!isRecord(s) || !only(s, ["standard", "grade", "shape", "mm"])) return fail(...issues, "geometry_required");
  const standard = typeof s.standard === "string" && s.standard.length <= 20 ? s.standard.trim().toUpperCase().replace(/^EN\s*/, "EN ") : "";
  const grade = typeof s.grade === "string" && s.grade.length <= 20 ? s.grade.trim().toUpperCase() : "";
  if (!/^EN 102(?:10|19)(?:-[12])?$/.test(standard)) issues.push("standard_required");
  // A bare strength class is not a fully specified procurement grade.
  if (!/^S(?:235|275|355|420|460)(?:JRH|J0H|J2H|K2H|NH|NLH|MH|MLH)$/.test(grade)) issues.push("grade_required");
  const shape = s.shape;
  const mm = s.mm;
  let spec: TubeRequest | null = null;
  if ((shape === "RHS" || shape === "SHS" || shape === "CHS") &&
      Array.isArray(mm) && mm.length === (shape === "CHS" ? 2 : 3) &&
      Array.from(mm).every(n => positive(n, 10000, 3))) {
    // Reuse B.1 tuple parser and canonical validation, not an alternative
    // geometry or grade equivalence table.
    spec = parseIndustrialTubeRequest((shape === "CHS" ? "Ø" : "") + mm.join("x") + " " + grade + " " + standard);
    if (spec?.shape !== shape) spec = null;
  }
  if (!spec) issues.push("geometry_required");
  const q = input.quantity;
  let quantity: ReasoningRequest["quantity"] | null = null;
  if (isRecord(q) && only(q, ["unit", "value"]) &&
      (q.unit === "bars" || q.unit === "meters" || q.unit === "tonnes") &&
      positive(q.value, limits[q.unit], 3) && (q.unit !== "bars" || Number.isSafeInteger(q.value))) {
    quantity = { unit: q.unit, value: q.value };
  } else issues.push("quantity_required");
  const length = input.barLengthM;
  let barLengthM: number | null = null;
  if (length === undefined || length === null) {
    if (quantity?.unit === "bars") issues.push("bar_length_required");
  } else if (positive(length, 100, 3)) barLengthM = length;
  else issues.push("invalid_bar_length");
  const target = input.targetEurT;
  let targetEurT: number | null = null;
  if (target !== undefined && target !== null) {
    if (positive(target, 1000000, 2)) targetEurT = target;
    else issues.push("invalid_target");
  }
  if (issues.length || !spec || !quantity || !countryOk(input.country)) return fail(...issues);
  return { ok: true, request: { country: input.country, spec, quantity, barLengthM, targetEurT } };
}

/** Internal deterministic calculator, only for a successfully parsed request. */
export function estimateRequest(q: ReasoningRequest): Estimate | null {
  const { spec } = q;
  const t = spec.mm[spec.mm.length - 1];
  const standardFamily = spec.standard.startsWith("EN 10210") ? "EN 10210" : "EN 10219";
  // A part suffix stays in the requested specification. Family is a mass
  // convention only; it is not permission to match another standard part.
  const section = calculateTubeSection({
    shape: spec.shape === "CHS" ? "round" : spec.shape === "SHS" ? "square" : "rectangular",
    standard: standardFamily === "EN 10210" ? "en10210" : "en10219",
    outerDiameterMm: spec.shape === "CHS" ? spec.mm[0] : undefined,
    widthMm: spec.shape === "CHS" ? undefined : spec.mm[0],
    heightMm: spec.shape === "RHS" ? spec.mm[1] : undefined,
    thicknessMm: t,
  });
  if (!section.ok) return null;
  if (spec.shape !== "CHS") {
    const narrow = Math.min(spec.mm[0], spec.mm[1]);
    // Nominal radii must fit inside the actual outer/inner width.
    if (section.outerRadiusMm === null || section.innerRadiusMm === null ||
        2 * section.outerRadiusMm > narrow || 2 * section.innerRadiusMm > narrow - 2 * t) return null;
  }
  const line = calculateBuyerDistintaLine({
    id: "d1-preview", description: spec.shape + " " + spec.mm.join(" x ") + " mm",
    standard: spec.standard, grade: spec.grade, finish: "", note: "",
    quantityMode: q.quantity.unit, quantity: String(q.quantity.value),
    barLengthM: q.barLengthM === null ? "" : String(q.barLengthM),
    // Preserve unrounded canonical mass for commercial conversions.
    weightKgM: String(section.weightKgM), targetEurT: q.targetEurT === null ? "" : String(q.targetEurT),
  });
  const { meters, tonnes } = line;
  if (!line.complete || meters === null || tonnes === null ||
      ![meters, tonnes, section.weightKgM].every(n => Number.isFinite(n) && n > 0) ||
      meters > limits.meters || tonnes > limits.tonnes ||
      (q.targetEurT !== null && (line.targetEurM === null || line.targetTotalEur === null ||
      !Number.isFinite(line.targetEurM) || !Number.isFinite(line.targetTotalEur)))) return null;
  return {
    basis: "canonical_theoretical_section", standardFamily, densityKgM3: section.densityKgM3,
    weightKgM: section.weightKgM, meters, tonnes,
    bars: q.quantity.unit === "bars" ? q.quantity.value : null, barLengthM: q.barLengthM,
    targetEurT: q.targetEurT, targetEurM: line.targetEurM, targetTotalEur: line.targetTotalEur,
    priceBasis: q.targetEurT === null ? "not_provided" : "buyer_target_excludes_unstated_charges",
    deliveredMassConfirmed: false, conformityConfirmed: false,
  };
}
function empty(status: ReasoningResult["status"], issues: Issue[]): ReasoningResult {
  return { contract: INDUSTRIAL_REASONING_CONTRACT, status, issues, request: null, estimate: null,
    evidence: null, nextSteps: [], humanReviewRequired: true, dispatchAuthorized: false,
    purchaseAuthorized: false, trainingAuthorized: false };
}
function permitted(a: ReasoningAuthority, country: string): boolean {
  return Array.isArray(a.allowedCountries) && a.allowedCountries.length <= 50 &&
    a.allowedCountries.every(countryOk) && a.allowedCountries.includes(country) &&
    tools.every((tool, i) => authorizeAgentTool(tool, a.authority, a.mandate, i));
}
/** Internal presentation projection, only after scoped evidence validation. */
export function assemble(q: ReasoningRequest, estimate: Estimate, result: EvidenceResult | null): ReasoningResult {
  const r = empty("estimate_only", result ? [] : ["evidence_unavailable"]);
  r.request = q;
  r.estimate = estimate;
  r.nextSteps = ["review_theoretical_quantity"];
  if (!result) r.nextSteps.push("resolve_evidence_access");
  else {
    const counts = { exact: 0, range: 0, atomicCandidate: 0, undocumented: 0, conflicting: 0 };
    for (const m of result.matches) {
      if (m.level === "exact_documented") counts.exact++;
      else if (m.level === "range_compatible") counts.range++;
      else if (m.level === "conflicting") counts.conflicting++;
      else if (m.reason === "atomic_only") counts.atomicCandidate++;
      else counts.undocumented++;
    }
    r.status = counts.exact + counts.range + counts.atomicCandidate ? "ready_for_review" : "estimate_only";
    r.evidence = { coverage: "single_country_single_page", country: q.country, matches: result.matches,
      sources: result.sources, counts, availabilityConfirmed: false, allSuppliersExhausted: false };
    if (counts.exact) r.nextSteps.push("verify_exact_source_and_availability");
    if (counts.range) r.nextSteps.push("verify_exact_tuple_with_range_supplier");
    if (counts.atomicCandidate) r.nextSteps.push("seek_joint_evidence");
    if (counts.conflicting) r.nextSteps.push("exclude_conflicting_evidence");
    if (!counts.exact || counts.undocumented) r.nextSteps.push("expand_authorized_search");
  }
  r.nextSteps.push("verify_delivery_certification_and_terms");
  if (q.targetEurT !== null) r.nextSteps.push("buyer_target_not_supplier_offer");
  return r;
}

/** One calculation + one evidence read, with revalidation before/after each.
 * An unauthorized/changed mandate never releases even partial results.
 * Unavailable evidence is not "no supplier"; no automatic substitution,
 * ranking by fabricated commercial facts, Distinta insert, RFQ or order.
 */
export async function reasonIndustrialPurchase(input: unknown, runtime: ReasoningRuntime): Promise<ReasoningResult> {
  try {
    const parsed = parseReasoningRequest(input);
    if (!parsed.ok) return empty("needs_clarification", parsed.issues);
    const q = parsed.request;
    const initial = runtime.readAuthority();
    if (!permitted(initial, q.country)) return empty("blocked", ["authority_denied"]);
    const scope = { organizationId: initial.authority.organizationId, userId: initial.authority.userId };
    const mandateId = initial.mandate.id;
    let last = initial.authority.nowMs;
    const guard = (): number | null => {
      const current = runtime.readAuthority();
      if (!sameScope(scope, current.authority) || current.mandate.id !== mandateId ||
          current.authority.nowMs < last || !permitted(current, q.country)) return null;
      last = current.authority.nowMs;
      return last;
    };
    if (guard() === null) return empty("blocked", ["authority_changed"]);
    const estimate = estimateRequest(q);
    if (guard() === null) return empty("blocked", ["authority_changed"]);
    if (!estimate) return empty("needs_clarification", ["unsupported_section"]);
    let batch: EvidenceBatch;
    try {
      batch = await runtime.readEvidence({ scope: { ...scope }, country: q.country, spec: cloneSpec(q.spec) });
    } catch {
      return guard() === null ? empty("blocked", ["authority_changed"]) : assemble(q, estimate, null);
    }
    const now = guard();
    if (now === null) return empty("blocked", ["authority_changed"]);
    if (!batch || !sameScope(scope, batch) || batch.country !== q.country)
      return empty("blocked", ["evidence_scope_denied"]);
    const matched = matchIndustrialEvidence(q.spec, scope, batch, now);
    if (guard() === null) return empty("blocked", ["authority_changed"]);
    if (matched.status === "locked") return empty("blocked", ["evidence_locked"]);
    if (matched.status !== "ready") return assemble(q, estimate, null);
    return assemble(q, estimate, matched);
  } catch {
    // Malformed authority/input, clock, reader or matcher cannot release data.
    return empty("unavailable", ["evidence_unavailable"]);
  }
}
