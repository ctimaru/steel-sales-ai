/**
 * COMPANY-CLAIM1.B: campaign attribution uses a finite public vocabulary only.
 * Never send names, VAT numbers, claim references or arbitrary UTM strings to analytics.
 */
export type CompanyAcquisitionChannel =
  | "direct"
  | "linkedin"
  | "google"
  | "email"
  | "partner"
  | "other";

const CHANNELS: ReadonlySet<string> = new Set(["linkedin", "google", "email", "partner"]);

export function companyAcquisitionChannel(search: string): CompanyAcquisitionChannel {
  try {
    const source = new URLSearchParams(search).get("utm_source")?.trim().toLowerCase();
    if (!source) return "direct";
    return CHANNELS.has(source) ? source as CompanyAcquisitionChannel : "other";
  } catch {
    return "other";
  }
}
