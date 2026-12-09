import assert from "node:assert/strict";
import test from "node:test";
import { buildOfferDecision } from "../lib/commercial-offer-decision.ts";
import { priceServiceOffer } from "../lib/industrial-service-quote.ts";
import { negotiationReference,simulateMaterialTargets } from "../lib/commercial-negotiation-engine.ts";
import { prepareMaterialNegotiationReview } from "../lib/commercial-negotiation-review.ts";

const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const day="2026-12-03",timestamp="2026-12-02T09:00:00Z";
const scope={rfqId:id(1),snapshotId:id(2),campaignStatus:"collecting",sourceLineIds:[id(3),id(4)],suppliers:[11,12,13,14].map(n=>({id:id(n),status:"responded"}))};
const basis={rfqId:scope.rfqId,snapshotId:scope.snapshotId,lines:scope.sourceLineIds.map(id=>({id,lineTonnes:"2",weightKgM:"20"}))};
function fixture(){
 const rows=[{n:11,rate:750,days:8,full:true},{n:12,rate:775,days:3,full:true},{n:13,rate:600,days:1,full:false},{n:14,rate:700,days:2,full:true,expired:true}];
 const lines=scope.sourceLineIds.map((line_id,i)=>({line_id,quantity:"2",line_tonnes:"2",target_total_eur:"1600",target_eur_t:"800",quotes:rows.map(r=>{
  const qty=!r.full&&i===1?1:2;
  return {supplier_id:id(r.n),quote_id:id(r.n+100),revision_no:2,revision_in_progress:false,response_status:"quoted",normalized_eur_t:r.rate,normalized_eur_m:r.rate/50,line_offer_total_eur:r.rate*qty,offered_quantity:qty,offered_quantity_mode:"tonnes",offered_tonnes:qty,quantity_coverage_pct:qty*50,is_full_line_coverage:qty===2,moq_tonnes:"0",lead_time_days:r.days,delivery_date:null};
 })}));
 return {rfq_id:scope.rfqId,target:{total_eur:"3200"},split_benchmark:{covered_lines:2,total_lines:2,total_eur:"2800"},lines,suppliers:rows.map(r=>({supplier_id:id(r.n),supplier_name:"Synthetic "+r.n,quote_id:id(r.n+100),revision_no:2,quote_status:"submitted",latest_quote_status:"submitted",latest_revision_no:2,revision_in_progress:false,submitted_at:timestamp,incoterm:"EXW",payment_terms:"30 days",validity_until:r.expired?"2026-12-02":"2026-12-31",lead_time_days:r.days,delivery_date:null,moq_tonnes:"0",quoted_lines:2,fully_covered_lines:r.full?2:1,unavailable_lines:0,total_lines:2,line_coverage_pct:r.full?100:50,tonne_coverage_pct:r.full?100:75,comparable_offer_eur:r.rate*(r.full?4:3),full_request_total_eur:r.full?r.rate*4:null}))};
}
const serviceLines=[{id:id(21),kind:"operation",unit:"piece",quantity:"40",capabilityKey:"cut_to_length",description:"Cut",materials:[{sourceLineId:id(3)}]},{id:id(22),kind:"setup",unit:"lot",quantity:"1",capabilityKey:"cut_to_length",description:"Setup",materials:[{sourceLineId:id(4)}]}];
function serviceDetail(){
 const make=(n,rev,qty,rate)=>{const offer={currency:"EUR",responses:[{lineId:id(21),status:"quoted",unit:"piece",quantity:qty,rateEur:rate},{lineId:id(22),status:"quoted",unit:"lot",quantity:"1",rateEur:"60"}]};const p=priceServiceOffer({snapshotId:scope.snapshotId,lineIds:scope.sourceLineIds},{sourceSnapshotId:scope.snapshotId,materialOwnership:"customer_supplied",lines:serviceLines.map(({materials,...l})=>({...l,sourceLineIds:materials.map(m=>m.sourceLineId)}))},offer);return {id:id(n),revisionNo:rev,submittedAt:timestamp,offer,fullServiceTotalCents:p.fullServiceTotalCents,quotedSubtotalCents:p.quotedSubtotalCents,coveredLines:p.coveredLines,requestedLines:p.requestedLines};};
 return {id:id(20),sourceSnapshotId:scope.snapshotId,status:"released",lines:structuredClone(serviceLines),recipients:[{id:id(31),companyId:id(41),companyName:"Processor P",revoked:false,revisions:[make(51,1,"40","3.50")]},{id:id(32),companyId:id(42),companyName:"Processor Q",revoked:false,revisions:[make(52,1,"20","3.50")]},{id:id(33),companyId:id(43),companyName:"Processor R",revoked:false,revisions:[make(53,1,"40","3.00")]}]};
}
const decide=(material=fixture(),detail=serviceDetail(),s=scope,date=day)=>buildOfferDecision(s,material,{requestId:detail.id,archived:false,detail},date);
const ref=(d,n=112,kind="material")=>negotiationReference(d,d[kind].offers.find(o=>o.quoteId===id(n)));
const targets=(value="762,50",unit="eur_t")=>basis.lines.map(l=>({lineId:l.id,basis:unit,value}));
const sim=(d=decide(),b=basis,t=targets(),selection=ref(d))=>simulateMaterialTargets(d,selection,b,t);

const reviewView=(d=decide(),b=basis)=>({decision:d,evaluatedAt:"2026-12-03T08:00:00Z",serviceState:"disabled",serviceRequests:[],selectedRequestId:null,materialLines:[],serviceLines:[],negotiationMaterialBasis:b});
const selection=(v,n=112,kind="material",t=targets())=>({evaluatedAt:v.evaluatedAt,reference:ref(v.decision,n,kind),targets:t});
const prepare=(v=reviewView(),s=selection(v),supplier=id(12))=>prepareMaterialNegotiationReview(v,supplier,s);
test("C5D1 private review recomputes 3100 to 3050 and never authorizes a send",()=>{
 const v=reviewView(),s=selection(v),before=structuredClone({v,s}),result=prepare(v,s);
 assert.equal(result.status,"prepared");assert.equal(result.sendAllowed,false);
 assert.equal(result.buyerOnly.originalCents,310000);assert.equal(result.buyerOnly.proposedCents,305000);assert.equal(result.buyerOnly.reductionCents,5000);
 assert.equal(result.buyerOnly.deliveryConfirmed,false);assert.deepEqual(result.source,s.reference);
 assert.deepEqual(result.recipientDraft.counterTargets,basis.lines.map(l=>({lineId:l.id,basis:"eur_t",value:"762.500000"})));
 assert.deepEqual({v,s},before);
});
test("C5D1 only explicitly entered line targets cross the draft boundary",()=>{
 const v=reviewView(),s=selection(v,112,"material",[{lineId:id(3),basis:"eur_m",value:"15,25",privateBenchmark:"DO_NOT_SHARE"}]);
 const result=prepare(v,{...s,competingQuote:"DO_NOT_SHARE",buyerBudget:"DO_NOT_SHARE"});
 assert.equal(result.status,"prepared");assert.equal(result.buyerOnly.proposedCents,307500);
 assert.deepEqual(Object.keys(result.recipientDraft).sort(),["body","counterTargets","messageType"]);
 assert.deepEqual(result.recipientDraft.counterTargets,[{lineId:id(3),basis:"eur_m",value:"15.250000"}]);
 const shared=JSON.stringify(result.recipientDraft);
 for(const privateValue of ["DO_NOT_SHARE","Synthetic 11",id(111),id(112),"310000","307500","reduction","source","snapshotId","supplierId","quoteId"])assert.equal(shared.includes(privateValue),false);
});
test("C5D1 exact selection and refresh invalidate the review, never select another supplier",()=>{
 const v=reviewView(),s=selection(v);
 for(const patch of [{rfqId:id(999)},{snapshotId:id(999)},{supplierId:id(11)},{quoteId:id(111)},{revisionNo:3},{asOfDate:"2026-12-04"},{recipientId:id(999)},{requestId:id(999)}]){
  const result=prepare(v,{...s,reference:{...s.reference,...patch}});assert.equal(result.status,"unavailable");assert.equal(result.sendAllowed,false);assert.equal("recipientDraft" in result,false);
 }
 assert.equal(prepare(v,s,id(11)).reason,"revision_unavailable");
 assert.equal(prepare({...v,evaluatedAt:"2026-12-03T08:01:00Z"},s).reason,"view_refreshed");
 assert.equal(prepare({...v,decision:null},s).status,"unavailable");
 assert.equal(prepare({...v,negotiationMaterialBasis:null},s).status,"unavailable");
});
test("C5D1 incomplete, expired, pending and closed revisions fail closed",()=>{
 const v=reviewView();
 assert.equal(prepare(v,selection(v,113),id(13)).reason,"incomplete_offer");
 assert.equal(prepare(v,selection(v,114),id(14)).reason,"inactive_offer");
 const f=fixture();Object.assign(f.suppliers[1],{quote_status:"superseded",latest_quote_status:"draft",latest_revision_no:3,revision_in_progress:true});
 for(const l of f.lines)l.quotes[1].revision_in_progress=true;
 assert.equal(prepare(reviewView(decide(f)),selection(v)).status,"unavailable");
 assert.equal(prepare(reviewView(decide(fixture(),serviceDetail(),{...scope,campaignStatus:"awarded"})),selection(v)).status,"unavailable");
});
test("C5D1 invalid, duplicate, foreign or empty targets cannot become a draft",()=>{
 const v=reviewView(),s=selection(v);
 for(const t of [[],targets("0"),targets("-1"),targets("1.1234567"),[{...s.targets[0],lineId:id(999)}],[s.targets[0],s.targets[0]]]){
  const result=prepare(v,{...s,targets:t});assert.equal(result.status,"unavailable");assert.equal("recipientDraft" in result,false);
 }
});
test("C5D1 service simulation remains private and cannot reuse material dispatch",()=>{
 const v=reviewView(),s=selection(v,51,"service",[{lineId:id(21),unit:"piece",rateEur:"3"}]);
 assert.deepEqual(prepare(v,s,id(41)),{status:"unavailable",reason:"service_handoff_unavailable",sendAllowed:false});
});
