"use client";

import { track } from "@vercel/analytics";
import { trackConsentedGa4FunnelEvent } from "@/lib/seo-growth1c-ga4-funnel.client";
import type { InternationalRfqEventName } from "@/lib/international-rfq-funnel";
import type { ProfilePlanEventName } from "@/lib/smart-steel-profile-intent";

export type ProductAnalyticsEventName = ProfilePlanEventName | InternationalRfqEventName
  | "calc_funnel_bill_line_added"
  | "calc_funnel_rfq_create_click"
  | "calc_funnel_guest_handoff"
  | "calc_funnel_registration_click"
  | "calc_funnel_login_click"
  | "calc_funnel_rfq_created"
  | "school_funnel_content_view"
  | "school_funnel_calculator_click"
  | "school_funnel_calculator_open"
  | "school_funnel_distinta_click"
  | "school_funnel_bill_line_added"
  | "school_funnel_rfq_create_click"
  | "school_funnel_guest_handoff"
  | "school_funnel_registration_click"
  | "school_funnel_login_click"
  | "school_funnel_rfq_created"
  | "company_search"
  | "company_claim_start"
  | "company_pilot_invite_click"
  | "network_activation_registration_click"
  | "weight_calculation"
  | "rfq_calculator_line_added"
  | "rfq_bill_copied"
  | "bd17_cta_control_view"
  | "bd17_cta_control_click"
  | "bd17_cta_clarity_view"
  | "bd17_cta_clarity_click";

export function trackProductEvent(
  name: ProductAnalyticsEventName,
  properties?: Record<string, string | number | boolean>,
) {
  trackConsentedGa4FunnelEvent(name, properties);
  try {
    track(name, properties);
  } catch (error) {
    if (process.env.NODE_ENV !== "production") {
      console.warn("Product analytics event unavailable:", name, error);
    }
  }
}
