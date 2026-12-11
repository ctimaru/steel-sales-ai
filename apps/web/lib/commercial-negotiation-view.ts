/** C.5.C1: presentation helpers for the already-authorized Buyer view. */
import type { CommercialOfferView } from "./commercial-offer-view.ts";
import { offerKey } from "./commercial-offer-view.ts";
import { analyzeNegotiation, negotiationReference, simulateMaterialTargets, type MaterialTarget, type NegotiationObjective } from "./commercial-negotiation-engine.ts";
export function selectedNegotiationOffer(view: CommercialOfferView, supplierId: string | null) {
  const d=view.decision;
  if(!supplierId||!d||d.material.status!=="ready")return null;
  const rows=d.material.offers.filter(o=>o.kind==="material"&&o.rfqId===d.rfqId&&o.snapshotId===d.snapshotId&&o.supplierId===supplierId);
  return rows.length===1?rows[0]:null;
}
export function negotiationViewKey(view: CommercialOfferView,supplierId:string|null) {
  const o=selectedNegotiationOffer(view,supplierId);
  return JSON.stringify([view.decision?.rfqId??null,view.decision?.snapshotId??null,view.evaluatedAt,view.selectedRequestId,view.serviceState,view.decision?.service.offers.map(s=>[offerKey(s),s.lifecycle,s.coverage]),supplierId,o?offerKey(o):null]);
}
export function privateNegotiationAnalysis(view:CommercialOfferView,supplierId:string|null,objective:NegotiationObjective) {
  const o=selectedNegotiationOffer(view,supplierId),d=view.decision;
  return o&&d?analyzeNegotiation(d,negotiationReference(d,o),objective):null;
}
export function privateMaterialScenario(view:CommercialOfferView,supplierId:string|null,targets:readonly MaterialTarget[]) {
  const o=selectedNegotiationOffer(view,supplierId),d=view.decision,basis=view.negotiationMaterialBasis;
  return o&&d&&basis?simulateMaterialTargets(d,negotiationReference(d,o),basis,targets):null;
}
/** Probe the original rate, not a suggested discount, to verify source parity before editing. */
export function materialScenarioAvailability(view:CommercialOfferView,supplierId:string|null) {
  const o=selectedNegotiationOffer(view,supplierId),first=o?.lines[0];
  if(!first||first.normalizedEurT===null)return null;
  return privateMaterialScenario(view,supplierId,[{lineId:first.id,basis:"eur_t",value:String(first.normalizedEurT)}]);
}
