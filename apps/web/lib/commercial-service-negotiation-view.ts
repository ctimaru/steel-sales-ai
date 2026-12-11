/** C.5.C2: minimal private Buyer projection. Never send or persist a proposal.
 * Reuse the authorized C.4 selection and canonical service pricing contract.
 */
import type { OfferDecision, OfferFact, ServiceComparisonInput, ServiceSelection, MaterialDecisionScope } from "./commercial-offer-decision.ts";
import type { ServiceOffer, ServiceResponse } from "./industrial-service-quote.ts";
import type { CommercialOfferView } from "./commercial-offer-view.ts";
import { offerKey } from "./commercial-offer-view.ts";
import { analyzeNegotiation, negotiationReference, simulateServiceTargets, type NegotiationObjective, type ServiceTarget } from "./commercial-negotiation-engine.ts";
export type ServiceNegotiationBasis=Readonly<{sourceLineIds:readonly string[];detail:ServiceComparisonInput}>;

export function projectServiceNegotiationBasis(scope:MaterialDecisionScope,decision:OfferDecision,selection:ServiceSelection):ServiceNegotiationBasis|null {
  const d=selection.detail;
  if(!d||selection.archived||decision.service.status!=="ready"||selection.requestId!==d.id||decision.serviceRequestId!==d.id||d.status!=="released"||
    decision.rfqId!==scope.rfqId||decision.snapshotId!==scope.snapshotId||d.sourceSnapshotId!==scope.snapshotId)return null;
  const recipients:ServiceComparisonInput["recipients"][number][]=[];
  for(const recipient of d.recipients){
    if(recipient.revoked||!recipient.revisions.length)continue;
    const latest=Math.max(...recipient.revisions.map(revision=>revision.revisionNo));
    const matches=recipient.revisions.filter(revision=>revision.revisionNo===latest);
    if(matches.length!==1)continue;
    const revision=matches[0];
    const valid=decision.service.offers.filter(o=>o.kind==="service"&&o.rfqId===scope.rfqId&&o.snapshotId===scope.snapshotId&&o.requestId===d.id&&o.recipientId===recipient.id&&o.supplierId===recipient.companyId&&o.quoteId===revision.id&&o.revisionNo===latest&&o.lifecycle==="current"&&o.coverage==="full"&&!o.reasons.includes("invalid_data"));
    if(valid.length!==1||valid[0].fullTotalCents===null||revision.fullServiceTotalCents!==valid[0].fullTotalCents)continue;
    const offer:ServiceOffer={currency:"EUR",responses:revision.offer.responses.map((response):ServiceResponse=>response.status==="quoted"?
      {lineId:response.lineId,status:"quoted",unit:response.unit,quantity:response.quantity,rateEur:response.rateEur}:{lineId:response.lineId,status:"not_available"})};
    recipients.push({id:recipient.id,companyId:recipient.companyId,revoked:false,revisions:[{id:revision.id,revisionNo:revision.revisionNo,submittedAt:revision.submittedAt,offer,fullServiceTotalCents:revision.fullServiceTotalCents,quotedSubtotalCents:revision.quotedSubtotalCents,coveredLines:revision.coveredLines,requestedLines:revision.requestedLines}]});
  }
  if(!recipients.length)return null;
  return {sourceLineIds:[...scope.sourceLineIds],detail:{id:d.id,sourceSnapshotId:d.sourceSnapshotId,status:"released",
    lines:d.lines.map(({id,kind,capabilityKey,description,unit,quantity,materials})=>({id,kind,capabilityKey,description,unit,quantity,materials:materials.map(({sourceLineId})=>({sourceLineId}))})),recipients}};
}
export function serviceNegotiationOffers(view:CommercialOfferView):readonly OfferFact[]{
  const d=view.decision;
  if(!d||view.serviceState!=="selected"||!view.selectedRequestId||view.selectedRequestId!==d.serviceRequestId||d.service.status!=="ready")return [];
  return d.service.offers.filter(o=>o.kind==="service"&&o.rfqId===d.rfqId&&o.snapshotId===d.snapshotId&&o.requestId===view.selectedRequestId&&o.lifecycle==="current"&&!o.reasons.includes("invalid_data"));
}
export function selectedServiceNegotiationOffer(view:CommercialOfferView,key:string){
  if(!key)return null;
  const matches=serviceNegotiationOffers(view).filter(o=>offerKey(o)===key);
  return matches.length===1?matches[0]:null;
}
function serviceSelection(view:CommercialOfferView,key:string){
  const offer=selectedServiceNegotiationOffer(view,key),decision=view.decision,basis=view.negotiationServiceBasis;
  if(!offer||!decision||!basis||basis.detail.id!==view.selectedRequestId||basis.detail.sourceSnapshotId!==decision.snapshotId||offer.coverage!=="full")return null;
  const recipients=basis.detail.recipients.filter(r=>r.id===offer.recipientId&&r.companyId===offer.supplierId&&!r.revoked);
  if(recipients.length!==1)return null;
  const revisions=recipients[0].revisions;
  const matches=revisions.filter(revision=>revision.id===offer.quoteId&&revision.revisionNo===offer.revisionNo);
  if(matches.length!==1||revisions.length!==1)return null;
  return {offer,decision,basis,revision:matches[0]};
}
export function serviceNegotiationRows(view:CommercialOfferView,key:string):readonly Extract<ServiceResponse,{status:"quoted"}>[]{
  const selected=serviceSelection(view,key);
  if(!selected)return [];
  const rows=selected.revision.offer.responses;
  return selected.basis.detail.lines.flatMap(line=>{
    const row=rows.find(response=>response.lineId===line.id);
    return row?.status==="quoted"&&row.unit===line.unit?[row]:[];
  });
}
export function privateServiceAnalysis(view:CommercialOfferView,key:string,objective:NegotiationObjective){
  const offer=selectedServiceNegotiationOffer(view,key),d=view.decision;
  return offer&&d?analyzeNegotiation(d,negotiationReference(d,offer),objective):null;
}
export function privateServiceScenario(view:CommercialOfferView,key:string,targets:readonly ServiceTarget[]){
  const s=serviceSelection(view,key);
  return s?simulateServiceTargets(s.decision,negotiationReference(s.decision,s.offer),s.basis.sourceLineIds,s.basis.detail,targets):null;
}
export function serviceScenarioAvailability(view:CommercialOfferView,key:string){
  const row=serviceNegotiationRows(view,key)[0];
  return row?privateServiceScenario(view,key,[{lineId:row.lineId,unit:row.unit,rateEur:row.rateEur}]):null;
}
