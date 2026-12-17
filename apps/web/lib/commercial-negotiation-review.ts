/** C.5.D1: PRIVATE preparation only. This is not a server authorization,
 * confirmation token, persisted draft or send payload. No IO, RPC, provider
 * calls, side effects or service negotiation handoff.
 */
import type { CommercialOfferView } from "./commercial-offer-view.ts";
import { selectedNegotiationOffer } from "./commercial-negotiation-view.ts";
import { simulateMaterialTargets, type MaterialTarget, type NegotiationReference } from "./commercial-negotiation-engine.ts";

export type MaterialReviewSelection=Readonly<{
  evaluatedAt:string;
  reference:NegotiationReference;
  targets:readonly MaterialTarget[];
}>;
type ReviewFailure="scope_unavailable"|"revision_unavailable"|"inactive_offer"|
  "incomplete_offer"|"validity_unknown"|"source_mismatch"|"invalid_target"|"unsafe_total"|
  "view_refreshed"|"service_handoff_unavailable";
type RecipientDraft=Readonly<{
  messageType:"counter_target";
  body:string;
  counterTargets:readonly MaterialTarget[];
}>;
export type MaterialNegotiationReview=
  | Readonly<{status:"unavailable";reason:ReviewFailure;sendAllowed:false}>
  | Readonly<{status:"prepared";sendAllowed:false;source:NegotiationReference;evaluatedAt:string;
    buyerOnly:Readonly<{supplierName:string|null;originalCents:number;proposedCents:number;reductionCents:number;reductionBasisPoints:number|null;excludes:readonly ["vat","freight","other_charges"];deliveryConfirmed:false}>;
    recipientDraft:RecipientDraft}>;
const unavailable=(reason:ReviewFailure):MaterialNegotiationReview=>({status:"unavailable",reason,sendAllowed:false});

/** Recompute against the exact currently rendered authorized view, not
 * client-provided totals or a previous scenario result. The subsequent
 * transactional server guard MUST independently revalidate everything.
 */
export function prepareMaterialNegotiationReview(view:CommercialOfferView,activeSupplierId:string|null,selection:MaterialReviewSelection):MaterialNegotiationReview{
  if(selection.reference.kind!=="material")return unavailable("service_handoff_unavailable");
  if(selection.evaluatedAt!==view.evaluatedAt)return unavailable("view_refreshed");
  const decision=view.decision,basis=view.negotiationMaterialBasis,offer=selectedNegotiationOffer(view,activeSupplierId);
  if(!decision||!basis||!offer)return unavailable("scope_unavailable");
  if(selection.reference.supplierId!==offer.supplierId||selection.reference.quoteId!==offer.quoteId||
     selection.reference.revisionNo!==offer.revisionNo)return unavailable("revision_unavailable");
  const scenario=simulateMaterialTargets(decision,selection.reference,basis,selection.targets);
  if(scenario.status!=="hypothetical"||!scenario.source||scenario.originalCents===null||
     scenario.proposedCents===null||scenario.reductionCents===null)return unavailable(scenario.reason??"source_mismatch");
  const counterTargets:MaterialTarget[]=scenario.lines.flatMap(line=>
    line.basis!==null&&line.targetValue!==null?[{lineId:line.lineId,basis:line.basis,value:line.targetValue}]:[]);
  if(!counterTargets.length||counterTargets.length!==selection.targets.length)return unavailable("invalid_target");
  // Only deliberately entered line targets and neutral copy cross this boundary.
  // Never spread scenario, quote, private benchmark or selection into the draft.
  return {status:"prepared",sendAllowed:false,source:scenario.source,evaluatedAt:view.evaluatedAt,
    buyerOnly:{supplierName:offer.supplierName,originalCents:scenario.originalCents,proposedCents:scenario.proposedCents,
      reductionCents:scenario.reductionCents,reductionBasisPoints:scenario.reductionBasisPoints,
      excludes:["vat","freight","other_charges"],deliveryConfirmed:false},
    recipientDraft:{messageType:"counter_target",body:"Ti chiediamo una revisione dell'offerta secondo i target indicati per le righe selezionate.",counterTargets}};
}
