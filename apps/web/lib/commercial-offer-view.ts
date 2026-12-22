/** Shared, presentation-only facts for the Buyer summary and comparison panel. */
import { combineSelectedOffers, type DecisionSide, type OfferDecision, type OfferFact, type Rankings } from "./commercial-offer-decision.ts";

export type OfferObjective = "price" | "days" | "date" | "coverage";
export type ServiceRequestOption = Readonly<{ id: string; createdAt: string; lineCount: number }>;
export type DecisionLineLabel = Readonly<{ id: string; title: string; detail: string }>;
import type { MaterialBasis } from "./commercial-negotiation-engine.ts";
import type { ServiceNegotiationBasis } from "./commercial-service-negotiation-view.ts";

export type CommercialOfferView = Readonly<{
  decision: OfferDecision | null;
  evaluatedAt: string;
  serviceState: "disabled" | "unavailable" | "choose" | "empty" | "selected";
  serviceRequests: readonly ServiceRequestOption[];
  selectedRequestId: string | null;
  materialLines: readonly DecisionLineLabel[];
  negotiationMaterialBasis?: MaterialBasis | null;
  negotiationServiceBasis?: ServiceNegotiationBasis | null;
  serviceLines: readonly DecisionLineLabel[];
}>;
export const offerKey = (o: Pick<OfferFact, "quoteId" | "revisionNo">) => o.quoteId + ":" + o.revisionNo;
export function decisionDay(now: Date): string { return now.toISOString().slice(0, 10); }
export function selectedReleasedRequest(value: unknown, requests: readonly ServiceRequestOption[]): string | null {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value) && requests.some(r => r.id === value) ? value : null;
}
export function offerLabel(o: OfferFact): string {
  return o.supplierName || (o.kind === "material" ? "Fornitore" : "Terzista") + " " + o.supplierId.slice(-6);
}
export function formatOfferMoney(cents: number | null): string {
  if (cents === null || !Number.isSafeInteger(cents)) return "Non disponibile";
  const n = BigInt(cents), absolute = n < BigInt(0) ? -n : n;
  return (n < BigInt(0) ? "-" : "") + new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0 }).format(absolute / BigInt(100)) + "," + String(absolute % BigInt(100)).padStart(2,"0") + " EUR";
}
export function rankBasis(side: DecisionSide, objective: OfferObjective): keyof Rankings {
  if (objective === "days") return "leadDays";
  if (objective === "date") return "deliveryDate";
  if (objective === "coverage") return "coverage";
  return side.rankings.currentNetPrice.length ? "currentNetPrice" : "netPriceBenchmark";
}
export function orderedOffers(side: DecisionSide, objective: OfferObjective) {
  const basis = rankBasis(side, objective);
  const ranks = new Map(side.rankings[basis].map(r => [offerKey(r), r.rank]));
  const benchmark = new Map(side.rankings.netPriceBenchmark.map(r => [offerKey(r), r.rank]));
  const order = (o: OfferFact) => ranks.get(offerKey(o)) ?? Number.MAX_SAFE_INTEGER;
  const secondary = (o: OfferFact) => objective === "price" ? benchmark.get(offerKey(o)) ?? Number.MAX_SAFE_INTEGER : Number.MAX_SAFE_INTEGER;
  const state = (o: OfferFact) => o.advisory === "excluded" ? 2 : o.advisory === "conditional" ? 1 : 0;
  return [...side.offers].sort((a,b) => order(a)-order(b) || secondary(a)-secondary(b) || state(a)-state(b) || (offerKey(a)<offerKey(b)?-1:offerKey(a)>offerKey(b)?1:0)).map(offer => ({offer, rank:ranks.get(offerKey(offer)) ?? null, basis}));
}
/** Active complete quoted amounts only; MOQ and other conditions stay explicit. */
export function combinationOptions(side: DecisionSide): OfferFact[] {
  if (side.status !== "ready") return [];
  const keys = new Set(side.rankings.netPriceBenchmark.map(offerKey));
  return orderedOffers(side,"price").map(r => r.offer).filter(o => keys.has(offerKey(o)) && o.moq !== "unmet" && o.fullTotalCents !== null);
}
export function selectedCombination(view: CommercialOfferView, materialKey: string, serviceKey: string, confirmed: boolean) {
  const d = view.decision;
  if (!d || view.serviceState !== "selected" || !view.selectedRequestId || view.selectedRequestId !== d.serviceRequestId) return null;
  const m = combinationOptions(d.material).find(o => offerKey(o) === materialKey);
  const s = combinationOptions(d.service).find(o => offerKey(o) === serviceKey);
  if (!m || !s) return null;
  return combineSelectedOffers(d,{rfqId:d.rfqId,snapshotId:d.snapshotId,serviceRequestId:view.selectedRequestId,materialQuoteId:m.quoteId,materialRevisionNo:m.revisionNo,serviceQuoteId:s.quoteId,serviceRevisionNo:s.revisionNo,confirmsServiceScope:confirmed});
}
/** Small article preview: same facts as the expanded rows, no separate ranking. */
export function summaryLinePrices(view: CommercialOfferView) {
  const side = view.decision?.material;
  if (!side || side.status !== "ready") return [];
  return view.materialLines.slice(0,3).map(label => {
    const prices = orderedOffers(side,"price").flatMap(({offer:o}) => {
      const l = o.lines.find(l => l.id === label.id);
      return o.lifecycle === "current" && o.validity !== "expired" && l && (l.coverage === "full" || l.coverage === "partial") && l.amountCents !== null && l.normalizedEurT !== null ? [{key:offerKey(o),name:offerLabel(o),eurT:l.normalizedEurT,coverage:l.coverage,validity:o.validity}] : [];
    });
    return { label, prices:prices.slice(0,3), remaining:Math.max(0,prices.length-3) };
  });
}
