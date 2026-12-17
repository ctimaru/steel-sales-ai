"use client";

import {
  ANALYTICS_CONSENT_STORAGE_KEY,
  analyticsConsentRecordIsCurrent,
  parseAnalyticsConsentRecord,
} from "@/lib/analytics-consent";
import { companyAcquisitionChannel } from "@/lib/company-acquisition-channel";
import { trackProductEvent } from "@/lib/product-analytics-events.client";
import {
  PROFILE_PLAN_ROLE_KEYS,
  profilePlanEventName,
  type ProfilePlanStage,
} from "@/lib/smart-steel-profile-intent";
import type { SmartSteelProfileRole } from "@/lib/smart-steel-profile-plans";

/**
 * In-memory referral, scoped to this page load and at most 15 minutes.
 * No cookie, URL parameter, session/local storage or personal identifier.
 * A CTA click means free-claim intent, NOT an application or paid conversion.
 */
const REFERRAL_TTL_MS = 15 * 60 * 1000;
let lastFreeClaimCta: { role: SmartSteelProfileRole; at: number } | null = null;

function isCompanyLanding() {
  return typeof window !== "undefined" && window.location.pathname === "/azienda";
}

export function profilePlanAnalyticsConsentGranted(): boolean {
  if (!isCompanyLanding()) return false;
  try {
    const record = parseAnalyticsConsentRecord(
      window.localStorage.getItem(ANALYTICS_CONSENT_STORAGE_KEY),
    );
    return record?.decision === "granted" && analyticsConsentRecordIsCurrent(record);
  } catch {
    // Local storage may be blocked. Never interfere with company search/claim.
    return false;
  }
}

function trackProfilePlanStage(stage: ProfilePlanStage, role: SmartSteelProfileRole, result?: "ok" | "not_found") {
  if (!profilePlanAnalyticsConsentGranted()) return false;
  try {
    const event = profilePlanEventName(stage, role);
    trackProductEvent(event, {
      channel: companyAcquisitionChannel(window.location.search),
      ...(result ? { result } : {}),
    });
    return true;
  } catch {
    return false;
  }
}

/** Real viewport exposure. Do not record auto-selected role as interest. */
export function trackProfilePlanView(): boolean {
  if (!profilePlanAnalyticsConsentGranted()) return false;
  trackProductEvent("ssp1c_plan_view", {
    channel: companyAcquisitionChannel(window.location.search),
  });
  return true;
}

export function trackProfilePlanRoleSelection(role: SmartSteelProfileRole): boolean {
  return trackProfilePlanStage("role_select", role);
}

/** Opens only a mailto draft; a click is not an email sent or a purchase. */
export function trackProfilePlanInterest(role: SmartSteelProfileRole): boolean {
  return trackProfilePlanStage("interest", role);
}

export function noteProfilePlanFreeClaimCta(role: SmartSteelProfileRole): boolean {
  if (!isCompanyLanding() || !(PROFILE_PLAN_ROLE_KEYS as readonly string[]).includes(role)) return false;
  lastFreeClaimCta = { role, at: Date.now() };
  return trackProfilePlanStage("free_claim_cta", role);
}

function activeFreeClaimReferral(): SmartSteelProfileRole | null {
  if (!isCompanyLanding() || !lastFreeClaimCta) return null;
  if (Date.now() - lastFreeClaimCta.at > REFERRAL_TTL_MS) {
    lastFreeClaimCta = null;
    return null;
  }
  return lastFreeClaimCta.role;
}

export function trackProfilePlanSearch(result: "ok" | "not_found"): boolean {
  const role = activeFreeClaimReferral();
  return role ? trackProfilePlanStage("search", role, result) : false;
}

export function trackProfilePlanClaimStart(): boolean {
  const role = activeFreeClaimReferral();
  return role ? trackProfilePlanStage("claim_start", role) : false;
}
