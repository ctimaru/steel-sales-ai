/** Display-only routing. Never grants ownership or authorizes a write. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type IdentityJourneyState = "source" | "request" | "review" | "manage"
  | "admin_required" | "unavailable" | "other";

export function resolveCompanyIdentityJourney(input: {
  provisional: boolean;
  isWorkspaceAdmin: boolean;
  claimedStatus: string;
  companyId: string;
  organizationId: string;
  claim: unknown;
}): IdentityJourneyState {
  // A provisional discovery record is not a canonical claim target.
  if (input.provisional) return "source";
  const claimable = ["unclaimed", "revoked"].includes(input.claimedStatus);
  if (!input.isWorkspaceAdmin) return claimable ? "admin_required" : "other";
  if (input.claim === undefined || !UUID.test(input.companyId)
      || !UUID.test(input.organizationId)) return "unavailable";
  if (input.claim !== null) {
    if (typeof input.claim !== "object" || Array.isArray(input.claim)) return "unavailable";
    const own = input.claim as Record<string, unknown>;
    if (own.network_company_id !== input.companyId.toLowerCase()
        || own.organization_id !== input.organizationId.toLowerCase()) return "unavailable";
    if (own.status === "approved") return input.claimedStatus === "claimed" ? "manage" : "unavailable";
    if (own.status === "requested" || own.status === "under_review") return "review";
    if (own.status !== "rejected" && own.status !== "revoked") return "unavailable";
  }
  return claimable ? "request" : "other";
}

/** Only an editable hint from the already-visible company identity; no ID,
 * claim_ref, email, source query token, or ownership claim in the URL. */
export function parseCompanyDataPrefill(input: { company?: unknown; country?: unknown }) {
  const name = typeof input.company === "string" ? input.company.trim() : "";
  const country = typeof input.country === "string" ? input.country.trim().toUpperCase() : "";
  return {
    companyName: name.length >= 2 && name.length <= 255 && !/[\u0000-\u001f\u007f]/.test(name) ? name : "",
    countryCode: /^[A-Z]{2}$/.test(country) ? country : "",
  };
}

export function companyDataRequestHref(company: string, country?: string | null) {
  const hint = parseCompanyDataPrefill({ company, country });
  const params = new URLSearchParams();
  if (hint.companyName) params.set("company", hint.companyName);
  if (hint.countryCode) params.set("country", hint.countryCode);
  return "/company-data" + (params.size ? "?" + params.toString() : "") + "#segnalazione";
}

/** Current v1 queue may omit IDs. Only a complete, distinct pair from the
 * permission-gated response can be used; never search by similar names. */
export function exactIdentityPair(a: unknown, b: unknown) {
  if (typeof a !== "string" || typeof b !== "string" || !UUID.test(a) || !UUID.test(b)
      || a.toLowerCase() === b.toLowerCase()) return null;
  return { a: a.toLowerCase(), b: b.toLowerCase() };
}

export function receivedCompanyDataRequestId(value: unknown): string | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const receipt = value as Record<string, unknown>;
  return receipt.ok === true && receipt.status === "received"
    && typeof receipt.request_id === "string" && UUID.test(receipt.request_id)
    ? receipt.request_id : null;
}
