import { authorizeAgentTool, type AgentScope } from "./super-ai1-agent-core";
import type { EvidenceBatch, TubeRequest } from "./super-ai1-industrial-evidence";
import type { ReasoningAuthority } from "./super-ai1-industrial-reasoning";
import { reasonMultiItemPurchase, type MultiItemResult } from "./super-ai1-multi-item-reasoning";
import { checkKnowledgeScope, retrieveIndustrialKnowledgeForSpec, type KnowledgeReaders, type CatalogLink } from "./super-ai1-knowledge-retrieval";

export const INTEGRATED_COVERAGE_CONTRACT = "super-ai1-integrated-supplier-coverage/v1";
const MISSION_MS = 20000;
const READER_MS = 5000;
type ScopeStatus = "ready" | "locked" | "unavailable";
type Lookup = { spec: TubeRequest; country: string; status: "unavailable" } |
  { spec: TubeRequest; country: string; status: "ready"; page: number; limit: number;
    totalDirectoryCandidates: number; observedCompanies: number; hasMore: boolean;
    mode: "italy_documented_filters" | "europe_directory_page"; claimsAtLimit: boolean;
    catalogStatus: "ready" | "not_supported"; catalogsAtLimit: boolean; catalogs: CatalogLink[];
    jointEvidenceStatus: "not_connected" };
type Assessment = { companyId: string; status: "all_lines_exact_documented" | "all_lines_exact_or_range" |
  "all_lines_candidate_evidence" | "partial_evidence" | "no_matching_evidence" | "conflicting";
  supportedOriginalLines: number; requestedOriginalLines: number; availabilityConfirmed: false };
export type IntegratedCoverageResult = {
  contract: typeof INTEGRATED_COVERAGE_CONTRACT;
  status: MultiItemResult["status"];
  reason: "review" | "invalid_input" | "authority_denied" | "authority_unavailable" | "reasoning_unavailable";
  reasoning: MultiItemResult | null; lookups: Lookup[]; assessments: Assessment[];
  coverageBasis: "observed_authorized_first_pages"; allSuppliersExhausted: false;
  availabilityConfirmed: false; dispatchAuthorized: false; purchaseAuthorized: false; trainingAuthorized: false;
};
const empty = (status: IntegratedCoverageResult["status"], reason: IntegratedCoverageResult["reason"]): IntegratedCoverageResult =>
  ({ contract: INTEGRATED_COVERAGE_CONTRACT, status, reason, reasoning: null, lookups: [], assessments: [],
    coverageBasis: "observed_authorized_first_pages", allSuppliersExhausted: false, availabilityConfirmed: false,
    dispatchAuthorized: false, purchaseAuthorized: false, trainingAuthorized: false });
const scopeEqual = (a: AgentScope, b: AgentScope) => a.organizationId === b.organizationId && a.userId === b.userId;
const copySpec = (q: TubeRequest): TubeRequest => ({ standard: q.standard, grade: q.grade, shape: q.shape, mm: [...q.mm] });
const countryOk = (c: unknown): c is string => typeof c === "string" && /^[A-Z]{2}$/.test(c) && c !== "US";
const countriesOk = (a: ReasoningAuthority, c: string) => Array.isArray(a.allowedCountries) &&
  a.allowedCountries.length <= 50 && a.allowedCountries.every(countryOk) && a.allowedCountries.includes(c);

function assess(result: MultiItemResult): Assessment[] {
  const count = result.items.length;
  return result.supplierCoverage.map(c => {
    const exact = c.exactLineIds.length, range = c.rangeLineIds.length, atomic = c.candidateLineIds.length;
    const support = exact + range + atomic;
    const status: Assessment["status"] = c.conflictingLineIds.length > 0 ? "conflicting" :
      c.name !== null && count > 0 && exact === count ? "all_lines_exact_documented" :
      c.name !== null && count > 0 && exact + range === count ? "all_lines_exact_or_range" :
      c.name !== null && count > 0 && support === count ? "all_lines_candidate_evidence" :
      support > 0 ? "partial_evidence" : "no_matching_evidence";
    return { companyId: c.companyId, status, supportedOriginalLines: support, requestedOriginalLines: count, availabilityConfirmed: false };
  });
}

/** D.3.A read-only composition. The caller must be trusted server code; the
 * authority provider is NOT a client/model assertion or a mandate issuer.
 * B.2 derives actual tenant/user and producer PRO rights independently.
 * First page per distinct D.2 tuple; never reset mission capacity. Atomic
 * observations and official links are NOT governed joint catalog evidence.
 * No cache across invocations, external requests, writer or paid inference.
 */
export async function integrateSupplierCoverage(input: unknown, readAuthority: () => ReasoningAuthority, readers: KnowledgeReaders): Promise<IntegratedCoverageResult> {
  const deadline = Date.now() + MISSION_MS;
  let denied = false, uncertain = false;
  try {
    const requestedCountry = input && typeof input === "object" && !Array.isArray(input) ? (input as Record<string, unknown>).country : null;
    if (!countryOk(requestedCountry) || !readers.isCountry(requestedCountry)) return empty("needs_clarification", "invalid_input");
    const country: string = requestedCountry;
    const initial = readAuthority();
    if (!countriesOk(initial, country) ||
        !authorizeAgentTool("propose_distinta", initial.authority, initial.mandate, 0) ||
        !authorizeAgentTool("find_industrial_evidence", initial.authority, initial.mandate, 1)) return empty("blocked", "authority_denied");
    const scope: AgentScope = { organizationId: initial.authority.organizationId, userId: initial.authority.userId };
    const mandateId = initial.mandate.id;
    const initialSteps = initial.authority.remainingSteps, initialMax = initial.mandate.maxSteps;
    const initialExpiry = initial.mandate.expiresAtMs;
    let last = initial.authority.nowMs, reads = 0;
    function guard(): ReasoningAuthority {
      let a: ReasoningAuthority;
      try { a = readAuthority(); } catch { uncertain = true; throw new Error("authority_unavailable"); }
      if (!scopeEqual(scope, a.authority) || a.mandate.id !== mandateId || a.authority.nowMs < last ||
          !countriesOk(a, country) || !authorizeAgentTool("propose_distinta", a.authority, a.mandate, 0) ||
          !authorizeAgentTool("find_industrial_evidence", a.authority, a.mandate, Math.max(1, reads)) ||
          a.authority.nowMs >= initialExpiry || Math.max(1, reads) >= Math.min(initialMax, initialSteps)) {
        denied = true; throw new Error("authority_denied");
      }
      last = a.authority.nowMs;
      return { authority: { ...a.authority, allowedTools: [...a.authority.allowedTools], remainingSteps: Math.min(initialSteps, a.authority.remainingSteps) },
        mandate: { ...a.mandate, allowedTools: [...a.mandate.allowedTools], maxSteps: Math.min(initialMax, a.mandate.maxSteps),
          expiresAtMs: Math.min(initialExpiry, a.mandate.expiresAtMs) }, allowedCountries: [country] };
    }
    // Bound waiting for each existing read, and the entire mission. An already
    // issued read may settle later; it cannot start another read after expiry.
    async function bounded<T>(fn: () => Promise<T>): Promise<T> {
      if (denied || uncertain) throw new Error("scope_not_ready");
      guard();
      const ms = Math.min(READER_MS, deadline - Date.now());
      if (ms <= 0) throw new Error("reader_deadline");
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const value = await Promise.race([fn(), new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error("reader_deadline")), ms);
        })]);
        guard();
        if (Date.now() >= deadline) throw new Error("reader_deadline");
        return value;
      } finally { if (timer !== undefined) clearTimeout(timer); }
    }
    const scoped: KnowledgeReaders = {
      isCountry: readers.isCountry,
      readScope: async () => {
        try {
          const s = await bounded(() => readers.readScope());
          if (s.status === "ready" && !scopeEqual(scope, s.scope)) { denied = true; return { status: "locked" }; }
          if (s.status === "locked") denied = true;
          if (s.status === "unavailable") uncertain = true;
          return s;
        } catch { if (!denied) uncertain = true; return { status: denied ? "locked" : "unavailable" }; }
      },
      readAccess: async org => {
        if (org !== scope.organizationId) { denied = true; return null; }
        try {
          const a = await bounded(() => readers.readAccess(org));
          const grant = country === "IT" ? a?.modules?.producers?.italy : a?.modules?.producers?.europe;
          if (grant === false) denied = true;
          else if (grant !== true) uncertain = true;
          return a;
        } catch { if (!denied) uncertain = true; return null; }
      },
      readDirectory: (org,c,p,q) => {
        if (org !== scope.organizationId || c !== country || p !== 1) { denied = true; throw new Error("scope_denied"); }
        return bounded(() => readers.readDirectory(org,c,p,q));
      },
      readClaims: (org,ids,c) => {
        if (org !== scope.organizationId || c !== country) { denied = true; throw new Error("scope_denied"); }
        return bounded(() => readers.readClaims(org,ids,c));
      },
      readCatalogs: (org,ids) => {
        if (org !== scope.organizationId || country !== "IT") { denied = true; throw new Error("scope_denied"); }
        return bounded(() => readers.readCatalogs(org,ids));
      },
    };
    const check = async (): Promise<ScopeStatus> => checkKnowledgeScope(scope, country, scoped);
    const stop = (status: ScopeStatus): IntegratedCoverageResult =>
      denied || status === "locked" ? empty("blocked", "authority_denied") : empty("unavailable", "authority_unavailable");
    const before = await check();
    if (before !== "ready" || denied || uncertain) return stop(before);
    const lookups: Lookup[] = [];
    const reasoning = await reasonMultiItemPurchase(input, {
      readAuthority: guard,
      readEvidence: async query => {
        if (!scopeEqual(scope, query.scope) || query.country !== country) { denied = true; throw new Error("scope_denied"); }
        reads++;
        guard();
        const q = copySpec(query.spec);
        const found = await retrieveIndustrialKnowledgeForSpec(q, country, 1, scoped, () => guard().authority.nowMs, scope);
        guard();
        const bad = (status: "locked" | "unavailable"): EvidenceBatch =>
          ({ ...scope, country, directory: { status, data: null }, claims: null, joint: [] });
        if (denied || found.status === "locked") { denied = true; return bad("locked"); }
        if (found.status !== "ready" || uncertain) {
          lookups.push({ spec: q, country, status: "unavailable" });
          return bad("unavailable");
        }
        // B.2 validates the entire page, including candidate IDs and atomic
        // observations. Every directory candidate appears in its matches.
        // Re-run B.1 in D.2 using those validated fields; NEVER fabricate a joint.
        lookups.push({ spec: q, country, status: "ready", page: found.page, limit: found.limit,
          totalDirectoryCandidates: found.totalDirectoryCandidates, observedCompanies: found.matches.length,
          hasMore: found.hasMore, mode: found.mode, claimsAtLimit: found.claimsAtLimit,
          catalogStatus: found.catalogStatus, catalogsAtLimit: found.catalogsAtLimit, catalogs: found.catalogs,
          jointEvidenceStatus: "not_connected" });
        return { ...scope, country, directory: { status: "ready", data: { module: "producers", country,
          items: found.matches.map(m => ({ id: m.companyId, name: m.name, countryCode: country })) } },
          claims: found.observations, joint: [] };
      },
    });
    if (denied || reasoning.status === "blocked") return empty("blocked", "authority_denied");
    if (uncertain) return empty("unavailable", "authority_unavailable");
    if (reasoning.status === "unavailable") return empty("unavailable", "reasoning_unavailable");
    const after = await check();
    if (after !== "ready" || denied || uncertain) return stop(after);
    guard();
    return { ...empty(reasoning.status, reasoning.status === "needs_clarification" ? "invalid_input" : "review"),
      reasoning, lookups, assessments: assess(reasoning) };
  } catch {
    return denied ? empty("blocked", "authority_denied") :
      empty("unavailable", uncertain ? "authority_unavailable" : "reasoning_unavailable");
  }
}
