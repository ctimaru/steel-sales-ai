import type { DecisionSide } from "./commercial-offer-decision.ts";
import { offerKey, offerLabel } from "./commercial-offer-view.ts";

/** Select only a visible linked campaign. Several Distinte require a deliberate choice. */
export function selectLinkedComparison<T extends { campaign_id: string }>(
  links: readonly T[], requested: unknown,
): T | null {
  if (requested === undefined) return links.length === 1 ? links[0] : null;
  if (typeof requested !== "string") return null;
  return links.find(link => link.campaign_id === requested) ?? null;
}

/** Present the existing ranking, never synthesize a landed cost or a tie-breaker. */
export function summarizeLinkedComparison(side: DecisionSide | undefined) {
  if (!side || (side.status !== "ready" && side.status !== "empty")) return { state:"unavailable" as const };
  const received = side.offers.filter(o => o.lifecycle === "current" || o.lifecycle === "revision_pending").length;
  if (!received) return { state:"empty" as const };
  const bestKeys = new Set(side.rankings.currentNetPrice.filter(r => r.rank === 1).map(offerKey));
  const top = side.offers.filter(o => bestKeys.has(offerKey(o)));
  const comparable = side.rankings.currentNetPrice.length;
  const best = top.length === 1 && comparable >= 2 && side.termsComparison === "same_declared" &&
    top[0].advisory === "candidate" && top[0].fullTotalCents !== null
    ? { supplier:offerLabel(top[0]), netCents:top[0].fullTotalCents }
    : null;
  const reason = best ? null : comparable < 2 ? "few" :
    side.termsComparison !== "same_declared" ? "terms" : top.length > 1 ? "tie" : "conditions";
  return { state:"ready" as const, received, comparable, best, reason };
}
