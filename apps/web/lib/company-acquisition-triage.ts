/**
 * CLAIM1.B.2: presentation-only priority, never an authorization or verification decision.
 * Network identity evidence must be verified by the existing registration/claim governance.
 */
export type RegistrationTriageInput = {
  matched_network_company_id: string | null;
  identity_state: string;
  blocking_candidate_count: number;
  possible_match_count: number;
  application_status: string;
  age_hours: number;
};

export type ClaimTriageInput = {
  proof_status: string;
  requested_at: string;
};

export function registrationNetworkSignal(item: RegistrationTriageInput):
  "linked" | "possible" | "unmatched" {
  if (item.matched_network_company_id) return "linked";
  if (
    item.identity_state === "candidate" ||
    item.identity_state === "shared_domain" ||
    item.identity_state === "controlled_conflict" ||
    item.blocking_candidate_count > 0 ||
    item.possible_match_count > 0
  ) return "possible";
  return "unmatched";
}

export function registrationTriagePriority(item: RegistrationTriageInput): number {
  const identity = registrationNetworkSignal(item);
  const identityScore = identity === "linked" ? 100 : identity === "possible" ? 60 : 0;
  const actionScore = item.application_status === "pending_review" ? 25
    : item.application_status === "approved" ? 20
    : item.application_status === "needs_information" ? 10 : 0;
  const ageScore = Number.isFinite(item.age_hours) && item.age_hours >= 24 ? 10 : 0;
  return identityScore + actionScore + ageScore;
}

export function claimTriagePriority(item: ClaimTriageInput, now = Date.now()): number {
  const requested = Date.parse(item.requested_at);
  const overdue = Number.isFinite(requested) && requested <= now && now - requested >= 86_400_000;
  return (item.proof_status === "verified" ? 30 : 20) + (overdue ? 10 : 0);
}
