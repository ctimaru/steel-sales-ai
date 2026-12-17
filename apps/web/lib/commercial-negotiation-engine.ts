/** AGENTS1.C.5.B: deterministic, private negotiation analysis.
 * Only already-authorized C.4 facts and source snapshot rows. No IO, send,
 * mutation, permissions decision, model calls, award or order.
 */
import type { Numeric, OfferDecision, OfferFact, Reason, ServiceComparisonInput } from "./commercial-offer-decision.ts";
import { priceServiceOffer, type ServiceOffer, type ServiceUnit } from "./industrial-service-quote.ts";

export type NegotiationObjective = "price" | "delivery" | "coverage" | "conditions";
export type NegotiationReference = Readonly<{
  rfqId: string; snapshotId: string; asOfDate: string; kind: "material" | "service";
  requestId: string | null; supplierId: string; recipientId: string | null;
  quoteId: string; revisionNo: number;
}>;
export type NegotiationOpportunity = Readonly<{
  kind: "net_price_gap" | "lead_days_gap" | "delivery_date_gap" | "coverage_gap" | "condition_check";
  sources: readonly NegotiationReference[];
  differenceCents: number | null; differenceDays: number | null;
  selectedDate: string | null; benchmarkDate: string | null;
  lineIds: readonly string[]; reasons: readonly Reason[];
  terms: "same_declared" | "different" | "unknown" | "not_applicable";
  hypothetical: false; // Observed difference, not promised saving or acceptance.
}>;
type Failure = "scope_unavailable" | "revision_unavailable" | "inactive_offer" |
  "incomplete_offer" | "validity_unknown" | "source_mismatch" | "invalid_target" | "unsafe_total";
export type NegotiationAnalysis = Readonly<{
  status: "ready" | "unavailable"; reason: Failure | null; source: NegotiationReference | null;
  objective: NegotiationObjective; opportunities: readonly NegotiationOpportunity[]; privateOnly: true;
}>;
const uuid=(x:unknown):x is string=>typeof x==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
const safeCents=(x:unknown):x is number=>typeof x==="number"&&Number.isSafeInteger(x)&&x>=0;
const sameIds=(a:readonly string[],b:readonly string[])=>a.length>0&&a.length===b.length&&a.every(uuid)&&b.every(uuid)&&new Set(a).size===a.length&&new Set(b).size===b.length&&a.every(x=>b.includes(x));
const sameLines=(a:OfferFact,b:OfferFact)=>sameIds(a.lines.map(l=>l.id),b.lines.map(l=>l.id))&&a.lines.every(l=>sameIds(l.sourceLineIds,b.lines.find(x=>x.id===l.id)!.sourceLineIds));
const B=BigInt,ZERO=B(0),MICRO=B(1000000),LIMIT=B("999999999999999999"),SAFE=B(Number.MAX_SAFE_INTEGER);
const rounded=(n:bigint,d:bigint)=>(n*B(2)+d)/(d*B(2));
const asCents=(n:bigint):number|null=>n>=ZERO&&n<=SAFE?Number(n):null;
const sum=(values:readonly number[]):number|null=>values.every(safeCents)?asCents(values.reduce((n,x)=>n+B(x),ZERO)):null;
const validDay=(v:unknown):v is string=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+"T00:00:00Z"))&&new Date(v+"T00:00:00Z").toISOString().slice(0,10)===v;
export function negotiationReference(d:OfferDecision,o:OfferFact):NegotiationReference {
  return {rfqId:d.rfqId,snapshotId:d.snapshotId,asOfDate:d.asOfDate,kind:o.kind,requestId:o.requestId,supplierId:o.supplierId,recipientId:o.recipientId,quoteId:o.quoteId,revisionNo:o.revisionNo};
}
function scoped(d:OfferDecision,o:OfferFact,k:NegotiationReference["kind"]):boolean {
  return o.kind===k&&o.rfqId===d.rfqId&&o.snapshotId===d.snapshotId&&uuid(o.supplierId)&&uuid(o.quoteId)&&Number.isSafeInteger(o.revisionNo)&&o.revisionNo>0&&
    (k==="material"?o.requestId===null&&o.recipientId===null:uuid(d.serviceRequestId)&&o.requestId===d.serviceRequestId&&uuid(o.recipientId));
}
function resolve(d:OfferDecision|null,ref:NegotiationReference):{decision:OfferDecision;offer:OfferFact}|Failure {
  if(!d||!validDay(d.asOfDate)||!uuid(d.rfqId)||!uuid(d.snapshotId)||ref.rfqId!==d.rfqId||ref.snapshotId!==d.snapshotId||
    ref.asOfDate!==d.asOfDate||!(ref.kind==="material"||ref.kind==="service")||d[ref.kind].status!=="ready")return "scope_unavailable";
  const matches=d[ref.kind].offers.filter(o=>scoped(d,o,ref.kind)&&o.requestId===ref.requestId&&o.supplierId===ref.supplierId&&o.recipientId===ref.recipientId&&o.quoteId===ref.quoteId&&o.revisionNo===ref.revisionNo);
  if(matches.length!==1)return "revision_unavailable";
  const offer=matches[0];
  if(offer.lifecycle!=="current"||offer.validity==="expired"||offer.reasons.includes("invalid_data"))return "inactive_offer";
  return {decision:d,offer};
}
function full(o:OfferFact):boolean {
  return o.coverage==="full"&&o.fullLines===o.requestedLines&&o.requestedLines===o.lines.length&&
    o.lines.length>0&&new Set(o.lines.map(l=>l.id)).size===o.lines.length&&safeCents(o.fullTotalCents)&&
    o.lines.every(l=>uuid(l.id)&&l.coverage==="full"&&safeCents(l.amountCents))&&
    sum(o.lines.map(l=>l.amountCents as number))===o.fullTotalCents;
}
function currentPrice(o:OfferFact):boolean {
  return o.lifecycle==="current"&&o.validity!=="expired"&&!o.reasons.includes("invalid_data")&&o.moq!=="unmet"&&full(o)&&
    (o.kind==="material"?o.validity==="current":o.validity==="unknown");
}
function terms(a:OfferFact,others:readonly OfferFact[]):NegotiationOpportunity["terms"] {
  if(!others.length)return "not_applicable";
  if([a,...others].some(o=>!o.incoterm||!o.paymentTerms))return "unknown";
  return others.every(o=>o.incoterm===a.incoterm&&o.paymentTerms===a.paymentTerms)?"same_declared":"different";
}
const conditionReasons:readonly Reason[]=["validity_unknown","lead_unknown","delivery_date_past","terms_missing","moq_unknown","moq_unmet","service_terms_unavailable","missing_price","missing_response"];
const objectiveKinds:readonly NegotiationObjective[]=["price","delivery","coverage","conditions"];
export function analyzeNegotiation(d:OfferDecision|null,ref:NegotiationReference,objective:NegotiationObjective):NegotiationAnalysis {
  const fail=(reason:Failure):NegotiationAnalysis=>({status:"unavailable",reason,source:null,objective,opportunities:[],privateOnly:true});
  if(!objectiveKinds.includes(objective))return fail("invalid_target");
  const result=resolve(d,ref);if(typeof result==="string")return fail(result);
  const {decision,offer}=result,source=negotiationReference(decision,offer);
  const peers=decision[offer.kind].offers.filter(o=>scoped(decision,o,offer.kind)&&o.supplierId!==offer.supplierId&&sameLines(offer,o)&&currentPrice(o));
  const opportunities:NegotiationOpportunity[]=[];
  const base={differenceCents:null,differenceDays:null,selectedDate:null,benchmarkDate:null,lineIds:[] as readonly string[],reasons:[] as readonly Reason[],terms:"not_applicable" as const,hypothetical:false as const};
  const add=(kind:NegotiationOpportunity["kind"],others:readonly OfferFact[],extra:Partial<Omit<NegotiationOpportunity,"kind"|"sources"|"hypothetical">>)=>{
    opportunities.push({...base,kind,sources:[source,...others.map(o=>negotiationReference(decision,o))],terms:terms(offer,others),...extra});
  };
  if(objective==="price"&&currentPrice(offer)&&peers.length){
    const lowest=peers.reduce((m,o)=>Math.min(m,o.fullTotalCents!),Number.MAX_SAFE_INTEGER);
    if(lowest<offer.fullTotalCents!)add("net_price_gap",peers.filter(o=>o.fullTotalCents===lowest),{differenceCents:offer.fullTotalCents!-lowest});
  }
  if(objective==="delivery"&&offer.kind==="material"&&currentPrice(offer)&&!offer.reasons.includes("delivery_date_past")){
    const valid=peers.filter(o=>!o.reasons.includes("delivery_date_past")&&o.timing==="complete");
    const dayPeers=valid.filter(o=>o.leadDays!==null);
    if(offer.leadDays!==null&&offer.timing==="complete"&&dayPeers.length){
      const best=dayPeers.reduce((m,o)=>Math.min(m,o.leadDays!),Number.MAX_SAFE_INTEGER);
      if(best<offer.leadDays)add("lead_days_gap",dayPeers.filter(o=>o.leadDays===best),{differenceDays:offer.leadDays-best});
    }
    const datePeers=valid.filter(o=>o.deliveryDate!==null);
    if(offer.deliveryDate!==null&&offer.timing==="complete"&&datePeers.length){
      const best=datePeers.map(o=>o.deliveryDate!).sort()[0];
      if(best<offer.deliveryDate)add("delivery_date_gap",datePeers.filter(o=>o.deliveryDate===best),{selectedDate:offer.deliveryDate,benchmarkDate:best});
    }
  }
  if(objective==="coverage"&&offer.lines.some(l=>l.coverage!=="full")){
    add("coverage_gap",[],{lineIds:offer.lines.filter(l=>l.coverage!=="full").map(l=>l.id),reasons:offer.reasons.filter(r=>["partial_coverage","no_coverage","missing_response","missing_price"].includes(r))});
  }
  const gaps=offer.reasons.filter(r=>conditionReasons.includes(r)),comparisonTerms=terms(offer,peers);
  if(gaps.length||objective==="conditions"&&(comparisonTerms==="different"||comparisonTerms==="unknown")){
    add("condition_check",objective==="conditions"?peers:[],{reasons:gaps});
  }
  return {status:"ready",reason:null,source,objective,opportunities,privateOnly:true};
}

export type MaterialBasis=Readonly<{rfqId:string;snapshotId:string;lines:readonly Readonly<{id:string;lineTonnes:Numeric;weightKgM:Numeric}>[]}>;
export type MaterialTarget=Readonly<{lineId:string;basis:"eur_t"|"eur_m";value:string}>;
export type MaterialScenarioLine=Readonly<{lineId:string;basis:"eur_t"|"eur_m"|null;targetValue:string|null;normalizedEurT:string;normalizedEurM:string;originalCents:number;proposedCents:number}>;
export type ServiceTarget=Readonly<{lineId:string;unit:ServiceUnit;rateEur:string}>;
export type ServiceScenarioLine=Readonly<{lineId:string;unit:ServiceUnit;rateEur:string;quantity:string;originalCents:number;proposedCents:number;changed:boolean}>;
type Scenario<L>=Readonly<{
  status:"hypothetical"|"unavailable";reason:Failure|null;source:NegotiationReference|null;
  originalCents:number|null;proposedCents:number|null;reductionCents:number|null;reductionBasisPoints:number|null;
  lines:readonly L[];privateOnly:true;excludes:readonly ["vat","freight","other_charges"];deliveryConfirmed:false;
}>;
const scenarioBase={privateOnly:true as const,excludes:["vat","freight","other_charges"] as const,deliveryConfirmed:false as const};
const unavailable=<L>(reason:Failure):Scenario<L>=>({...scenarioBase,status:"unavailable",reason,source:null,originalCents:null,proposedCents:null,reductionCents:null,reductionBasisPoints:null,lines:[]});
function scenario<L>(source:NegotiationReference,originalCents:number,proposedCents:number,lines:readonly L[]):Scenario<L>{
  const delta=originalCents-proposedCents,abs=B(Math.abs(delta));
  const bp=originalCents>0?asCents(rounded(abs*B(10000),B(originalCents))):null;
  return {...scenarioBase,status:"hypothetical",reason:null,source,originalCents,proposedCents,reductionCents:delta,reductionBasisPoints:bp===null?null:delta<0?-bp:bp,lines};
}
// Exact positive source decimal, never multiplied as JS floats.
function decimal(value:Numeric):{n:bigint;d:bigint}|null {
  if(typeof value!=="string"&&typeof value!=="number")return null;
  if(typeof value==="number"&&(!Number.isFinite(value)||value<=0||value>Number.MAX_SAFE_INTEGER))return null;
  const match=/^(\d{1,24})(?:\.(\d{1,30}))?(?:[eE]([+-]?\d{1,2}))?$/.exec(String(value));
  if(!match||typeof value==="string"&&match[3]!==undefined)return null;
  const frac=match[2]??"",shift=Number(match[3]??0)-frac.length;
  if(Math.abs(shift)>60)return null;
  const n=B(match[1]+frac);if(n<=ZERO)return null;
  return shift>=0?{n:n*B(10)**B(shift),d:B(1)}:{n,d:B(10)**B(-shift)};
}
function rateMicros(value:Numeric):bigint|null {
  const v=decimal(value);if(!v||v.n*MICRO%v.d!==ZERO)return null;
  const n=v.n*MICRO/v.d;return n>ZERO&&n<=LIMIT?n:null;
}
function targetMicros(value:string):bigint|null {
  return typeof value==="string"&&/^\d{1,12}(?:[.,]\d{1,6})?$/.test(value)?rateMicros(value.replace(",",".")):null;
}
function rateText(v:bigint):string {return String(v/MICRO)+"."+String(v%MICRO).padStart(6,"0");}
function normalized(t:MaterialTarget,weight:{n:bigint;d:bigint}):{t:bigint;m:bigint;v:bigint}|null {
  const v=targetMicros(t.value);if(v===null)return null;
  const tRate=t.basis==="eur_t"?v:t.basis==="eur_m"?rounded(v*B(1000)*weight.d,weight.n):ZERO;
  const mRate=t.basis==="eur_m"?v:t.basis==="eur_t"?rounded(v*weight.n,weight.d*B(1000)):ZERO;
  return tRate>ZERO&&tRate<=LIMIT&&mRate>ZERO&&mRate<=LIMIT?{t:tRate,m:mRate,v}:null;
}
function lineAmount(rate:bigint,tonnes:{n:bigint;d:bigint}):number|null {return asCents(rounded(rate*tonnes.n*B(100),MICRO*tonnes.d));}
export function simulateMaterialTargets(d:OfferDecision|null,ref:NegotiationReference,basis:MaterialBasis,targets:readonly MaterialTarget[]):Scenario<MaterialScenarioLine>{
  const selected=resolve(d,ref);if(typeof selected==="string")return unavailable(selected);
  const {offer,decision}=selected;
  if(offer.kind!=="material"||basis.rfqId!==decision.rfqId||basis.snapshotId!==decision.snapshotId||
    !sameIds(basis.lines.map(l=>l.id),offer.lines.map(l=>l.id))||offer.lines.some(l=>!sameIds(l.sourceLineIds,[l.id])))return unavailable("source_mismatch");
  if(!full(offer)||offer.moq==="unmet")return unavailable("incomplete_offer");
  if(offer.validity!=="current")return unavailable("validity_unknown");
  if(!targets.length||targets.length>200||new Set(targets.map(t=>t.lineId)).size!==targets.length||targets.some(t=>!basis.lines.some(l=>l.id===t.lineId)))return unavailable("invalid_target");
  const result:MaterialScenarioLine[]=[];
  for(const f of offer.lines){
    const src=basis.lines.find(l=>l.id===f.id)!;
    const tonnes=decimal(src.lineTonnes),weight=decimal(src.weightKgM),oldT=rateMicros(f.normalizedEurT),oldM=rateMicros(f.normalizedEurM);
    if(!tonnes||!weight||oldT===null||oldM===null||lineAmount(oldT,tonnes)!==f.amountCents)return unavailable("source_mismatch");
    // Either original basis can have been rounded to six places by SQL.
    if(rounded(oldT*weight.n,weight.d*B(1000))!==oldM&&rounded(oldM*B(1000)*weight.d,weight.n)!==oldT)return unavailable("source_mismatch");
    const target=targets.find(t=>t.lineId===f.id);
    const rates=target?normalized(target,weight):{t:oldT,m:oldM,v:ZERO};
    if(!rates)return unavailable("invalid_target");
    const amount=lineAmount(rates.t,tonnes);
    if(amount===null)return unavailable("unsafe_total");
    result.push({lineId:f.id,basis:target?.basis??null,targetValue:target?rateText(rates.v):null,normalizedEurT:rateText(rates.t),normalizedEurM:rateText(rates.m),originalCents:f.amountCents!,proposedCents:amount});
  }
  const total=sum(result.map(x=>x.proposedCents));
  return total===null?unavailable("unsafe_total"):scenario(negotiationReference(decision,offer),offer.fullTotalCents!,total,result);
}

/** Native operation pricing only. No material conversion or service-send payload. */
export function simulateServiceTargets(d:OfferDecision|null,ref:NegotiationReference,sourceLineIds:readonly string[],detail:ServiceComparisonInput,targets:readonly ServiceTarget[]):Scenario<ServiceScenarioLine>{
  const selected=resolve(d,ref);if(typeof selected==="string")return unavailable(selected);
  const {decision,offer}=selected;
  if(offer.kind!=="service"||detail.id!==decision.serviceRequestId||detail.id!==offer.requestId||detail.sourceSnapshotId!==decision.snapshotId||detail.status!=="released")return unavailable("source_mismatch");
  if(!full(offer))return unavailable("incomplete_offer");
  const recipients=detail.recipients.filter(r=>r.id===offer.recipientId&&r.companyId===offer.supplierId);
  if(recipients.length!==1||recipients[0].revoked)return unavailable("inactive_offer");
  const revisions=recipients[0].revisions,matches=revisions.filter(v=>v.id===offer.quoteId&&v.revisionNo===offer.revisionNo);
  if(matches.length!==1||revisions.some(v=>v.revisionNo>offer.revisionNo)||new Set(revisions.map(v=>v.revisionNo)).size!==revisions.length)return unavailable("revision_unavailable");
  if(!sameIds(detail.lines.map(l=>l.id),offer.lines.map(l=>l.id))||detail.lines.some(l=>!sameIds(l.materials.map(m=>m.sourceLineId??""),offer.lines.find(x=>x.id===l.id)!.sourceLineIds)))return unavailable("source_mismatch");
  if(!targets.length||targets.length>200||new Set(targets.map(t=>t.lineId)).size!==targets.length||targets.some(t=>!detail.lines.some(l=>l.id===t.lineId&&l.unit===t.unit)))return unavailable("invalid_target");
  const source={snapshotId:decision.snapshotId,lineIds:sourceLineIds};
  const request={sourceSnapshotId:detail.sourceSnapshotId,materialOwnership:"customer_supplied" as const,lines:detail.lines.map(({materials,...l})=>({...l,sourceLineIds:materials.map(m=>m.sourceLineId??"")}))};
  const original=matches[0].offer;
  let before:ReturnType<typeof priceServiceOffer>;
  try{before=priceServiceOffer(source,request,original);}catch{return unavailable("source_mismatch");}
  if(before.fullServiceTotalCents!==offer.fullTotalCents||matches[0].fullServiceTotalCents!==offer.fullTotalCents||
    before.lines.some(l=>l.amountCents!==offer.lines.find(f=>f.id===l.lineId)?.amountCents))return unavailable("source_mismatch");
  const proposed:ServiceOffer={currency:"EUR",responses:original.responses.map(r=>{
    const t=targets.find(t=>t.lineId===r.lineId);
    return t&&r.status==="quoted"?{...r,rateEur:t.rateEur}:r;
  })};
  let after:ReturnType<typeof priceServiceOffer>;
  try{after=priceServiceOffer(source,request,proposed);}catch{return unavailable("invalid_target");}
  if(after.fullServiceTotalCents===null)return unavailable("incomplete_offer");
  const lines:ServiceScenarioLine[]=[];
  for(const row of proposed.responses){
    const old=before.lines.find(l=>l.lineId===row.lineId),next=after.lines.find(l=>l.lineId===row.lineId);
    if(row.status!=="quoted"||!old||!next||!safeCents(old.amountCents)||!safeCents(next.amountCents))return unavailable("incomplete_offer");
    lines.push({lineId:row.lineId,unit:row.unit,rateEur:row.rateEur,quantity:row.quantity,originalCents:old.amountCents,proposedCents:next.amountCents,changed:targets.some(t=>t.lineId===row.lineId)});
  }
  return scenario(negotiationReference(decision,offer),offer.fullTotalCents!,after.fullServiceTotalCents,lines);
}
