import type { SmartSteelProfileRole } from "@/lib/smart-steel-profile-plans";

/** Finite industrial role labels. A visitor's selection is NOT a verified company role. */
export const PROFILE_PLAN_ROLE_KEYS = [
  "end_user",
  "processor_service_provider",
  "trader_distributor",
  "producer",
] as const satisfies readonly SmartSteelProfileRole[];

export const PROFILE_PLAN_STAGES = [
  "role_select",
  "interest",
  "free_claim_cta",
  "search",
  "claim_start",
] as const;

export type ProfilePlanStage = (typeof PROFILE_PLAN_STAGES)[number];
export type ProfilePlanEventName =
  | "ssp1c_plan_view"
  | `ssp1c_${ProfilePlanStage}_${SmartSteelProfileRole}`;

/**
 * Encode each aggregate event in its name: the existing Vercel collector
 * groups by eventName, not by custom properties.
 * No company, visitor, session, VAT or claim ID is ever encoded.
 */
export function profilePlanEventName(
  stage: ProfilePlanStage,
  role: SmartSteelProfileRole,
): ProfilePlanEventName {
  if (
    !(PROFILE_PLAN_STAGES as readonly string[]).includes(stage) ||
    !(PROFILE_PLAN_ROLE_KEYS as readonly string[]).includes(role)
  ) {
    throw new Error("profile_plan_event_not_allowlisted");
  }
  return `ssp1c_${stage}_${role}`;
}
