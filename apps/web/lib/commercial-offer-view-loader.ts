/** Read orchestration for the canonical authenticated RFQ page. No write APIs. */
import { buildOfferDecision, type MaterialComparisonInput, type MaterialDecisionScope, type ServiceSelection, type ServiceComparisonInput } from "./commercial-offer-decision.ts";
import { decisionDay, selectedReleasedRequest, type CommercialOfferView, type DecisionLineLabel, type ServiceRequestOption } from "./commercial-offer-view.ts";

import type { MaterialBasis } from "./commercial-negotiation-engine.ts";
import { projectServiceNegotiationBasis } from "./commercial-service-negotiation-view.ts";

export type OfferViewInput = Readonly<{
  scope: MaterialDecisionScope;
  authUserId: string | null;
  viewerUserId: string;
  viewerOrganizationId: string;
  campaignOwnerUserId: string;
  campaignOrganizationId: string;
  sourceAvailable: boolean;
  comparison: MaterialComparisonInput | null;
  materialLines: readonly DecisionLineLabel[];
  materialBasisLines?: MaterialBasis["lines"];
  requestedService: unknown;
  servicePreview: boolean;
  now: Date;
}>;
type ServiceWorkspaceInput = Readonly<{ archived:boolean; requests:readonly (ServiceRequestOption & {status:"draft"|"released"})[]; detail:(Omit<ServiceComparisonInput,"lines"> & {lines:readonly (ServiceComparisonInput["lines"][number] & {position:number})[]}) | null }>;
export type ReadBuyerServices = (snapshotId: string, requestId: string | null) => Promise<ServiceWorkspaceInput>;
const released = (workspace: ServiceWorkspaceInput): ServiceRequestOption[] => workspace.requests.filter(r => r.status === "released").map(({id,createdAt,lineCount}) => ({id,createdAt,lineCount}));
const unit = { piece:"pezzi", lot:"lotti", hour:"ore", meter:"m" } as const;

/** Scope and viewer are derived from existing server-side auth/RLS reads, never from a client payload. */
export async function loadCommercialOfferView(input: OfferViewInput, readServices: ReadBuyerServices): Promise<CommercialOfferView> {
  const { scope } = input;
  const base: CommercialOfferView = { decision:null, evaluatedAt:input.now.toISOString(), serviceState:input.servicePreview?"unavailable":"disabled", serviceRequests:[], selectedRequestId:null, materialLines:[], serviceLines:[], negotiationMaterialBasis:null, negotiationServiceBasis:null };
  if (!input.sourceAvailable || !input.authUserId || input.authUserId !== input.viewerUserId || input.campaignOwnerUserId !== input.viewerUserId || input.campaignOrganizationId !== input.viewerOrganizationId || !scope.sourceLineIds.length) return base;
  const material = buildOfferDecision(scope,input.comparison,null,decisionDay(input.now));
  const materialLines = material.material.status === "scope_mismatch" || material.material.status === "invalid_data" ? [] : input.materialLines;
  const sourceRows = input.materialBasisLines;
  // Project only canonical source rows after the existing access checks.
  const sourceMatches = material.material.status === "ready" && sourceRows &&
    sourceRows.length === scope.sourceLineIds.length &&
    new Set(sourceRows.map(row=>row.id)).size === sourceRows.length &&
    sourceRows.every(row=>scope.sourceLineIds.includes(row.id));
  const negotiationMaterialBasis: MaterialBasis | null = sourceMatches && sourceRows ? {
    rfqId:scope.rfqId, snapshotId:scope.snapshotId,
    lines:sourceRows.map(({id,lineTonnes,weightKgM})=>({id,lineTonnes,weightKgM})),
  } : null;
  const result = {...base,decision:material,materialLines,negotiationMaterialBasis};
  if (!input.servicePreview || material.material.status === "scope_mismatch" || material.material.status === "invalid_data") return result;
  let requests: ServiceRequestOption[] = [];
  let selection: ServiceSelection | null = null;
  let serviceLines: DecisionLineLabel[] = [];
  try {
    // Passing null deliberately prevents the existing reader from defaulting to its first request.
    const index = await readServices(scope.snapshotId,null);
    requests = released(index);
    const requestId = selectedReleasedRequest(input.requestedService,requests);
    if (!requestId) {
      const explicit = input.requestedService !== undefined && input.requestedService !== null && input.requestedService !== "";
      return {...result,serviceRequests:requests,serviceState:explicit?"unavailable":requests.length?"choose":"empty"};
    }
    const workspace = await readServices(scope.snapshotId,requestId);
    requests = released(workspace);
    const detail = workspace.detail;
    if (!selectedReleasedRequest(requestId,requests) || !detail || detail.id !== requestId || detail.sourceSnapshotId !== scope.snapshotId || detail.status !== "released") return {...result,serviceRequests:requests,serviceState:"unavailable"};
    selection = {requestId,archived:workspace.archived,detail};
    serviceLines = detail.lines.map(l=>({id:l.id,title:l.position+". "+l.description,detail:l.quantity+" "+unit[l.unit]}));
  } catch { return {...result,serviceRequests:requests,serviceState:"unavailable"}; }
  const decision = buildOfferDecision(scope,input.comparison,selection,decisionDay(input.now));
  if (decision.service.status !== "ready" && decision.service.status !== "empty") return {...result,serviceRequests:requests,serviceState:"unavailable"};
  return {...result,decision,serviceState:"selected",serviceRequests:requests,selectedRequestId:selection.requestId,serviceLines,negotiationServiceBasis:projectServiceNegotiationBasis(scope,decision,selection)};
}
