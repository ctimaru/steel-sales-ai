import assert from "node:assert/strict";
import test from "node:test";
import { buildOfferDecision } from "../lib/commercial-offer-decision.ts";
import { priceServiceOffer } from "../lib/industrial-service-quote.ts";
import { analyzeNegotiation,negotiationReference,simulateMaterialTargets,simulateServiceTargets } from "../lib/commercial-negotiation-engine.ts";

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
const gap=(a,k)=>a.opportunities.find(o=>o.kind===k);

test("C5B approved fixture: exact net benchmark, no partial/expired winner and no promised saving",()=>{
 const d=decide();const a=analyzeNegotiation(d,ref(d),"price"),g=gap(a,"net_price_gap");
 assert.equal(a.status,"ready");assert.equal(a.privateOnly,true);assert.equal(g.differenceCents,10000);assert.equal(g.hypothetical,false);assert.equal(g.terms,"same_declared");assert.deepEqual(g.sources.map(x=>x.quoteId),[id(112),id(111)]);
});
test("delivery gap uses complete declared days, excludes cheaper partial and expired offers",()=>{
 const d=decide();assert.equal(gap(analyzeNegotiation(d,ref(d,111),"delivery"),"lead_days_gap").differenceDays,5);assert.equal(gap(analyzeNegotiation(d,ref(d),"delivery"),"lead_days_gap"),undefined);
});
test("absolute dates stay separate from lead days",()=>{
 const f=fixture();f.suppliers[0].delivery_date="2026-12-18";f.suppliers[1].delivery_date="2026-12-13";
 const d=decide(f);const g=gap(analyzeNegotiation(d,ref(d,111),"delivery"),"delivery_date_gap");assert.equal(g.selectedDate,"2026-12-18");assert.equal(g.benchmarkDate,"2026-12-13");assert.equal(g.differenceDays,null);
});
test("coverage gap identifies partial line; cannot invent total or price opportunity",()=>{
 const d=decide();const a=analyzeNegotiation(d,ref(d,113),"coverage");assert.deepEqual(gap(a,"coverage_gap").lineIds,[id(4)]);assert.equal(gap(analyzeNegotiation(d,ref(d,113),"price"),"net_price_gap"),undefined);assert.equal(sim(d,basis,targets(),ref(d,113)).reason,"incomplete_offer");
});
test("different commercial terms are marked, never assumed comparable landed cost",()=>{
 const f=fixture();f.suppliers[0].incoterm="DAP";const d=decide(f);
 assert.equal(gap(analyzeNegotiation(d,ref(d),"price"),"net_price_gap").terms,"different");
 assert.equal(gap(analyzeNegotiation(d,ref(d),"conditions"),"condition_check").terms,"different");
});
test("unknown validity and missing terms stay explicit",()=>{
 const f=fixture();f.suppliers[1].validity_until=null;f.suppliers[1].payment_terms=null;const d=decide(f);
 const a=analyzeNegotiation(d,ref(d),"price");assert.equal(gap(a,"net_price_gap"),undefined);assert.ok(gap(a,"condition_check").reasons.includes("validity_unknown"));assert.equal(sim(d).reason,"validity_unknown");
});
test("mismatched RFQ, snapshot, supplier, revision and evaluation date fail closed",()=>{
 const d=decide(),r=ref(d);for(const patch of [{rfqId:id(999)},{snapshotId:id(999)},{supplierId:id(999)},{quoteId:id(999)},{revisionNo:3},{asOfDate:"2026-12-04"},{recipientId:id(999)}]){assert.equal(analyzeNegotiation(d,{...r,...patch},"price").status,"unavailable");assert.equal(sim(d,basis,targets(),{...r,...patch}).proposedCents,null);}
});
test("expired, closed and pending revisions cannot be negotiated as current",()=>{
 let d=decide();assert.equal(analyzeNegotiation(d,ref(d,114),"price").reason,"inactive_offer");
 d=decide(fixture(),serviceDetail(),{...scope,campaignStatus:"awarded"});assert.equal(sim(d).reason,"inactive_offer");
 const f=fixture();Object.assign(f.suppliers[1],{quote_status:"superseded",latest_quote_status:"draft",latest_revision_no:3,revision_in_progress:true});for(const l of f.lines)l.quotes[1].revision_in_progress=true;d=decide(f);assert.equal(sim(d).reason,"inactive_offer");
});
test("approved material scenario: 4t at 762.50 = 3050, 50 less, 1.61%, exact source",()=>{
 const d=decide(),s=sim(d);assert.equal(s.status,"hypothetical");assert.equal(s.originalCents,310000);assert.equal(s.proposedCents,305000);assert.equal(s.reductionCents,5000);assert.equal(s.reductionBasisPoints,161);assert.equal(s.deliveryConfirmed,false);assert.deepEqual(s.source,ref(d));assert.deepEqual(s.lines.map(l=>l.proposedCents),[152500,152500]);assert.equal(s.lines[0].normalizedEurM,"15.250000");assert.equal(s.lines[0].targetValue,"762.500000");
});
test("EUR/m is normalized with source weight and six-decimal SQL target precision",()=>{
 const s=sim(decide(),basis,targets("15,25","eur_m"));assert.equal(s.proposedCents,305000);assert.equal(s.lines[0].normalizedEurT,"762.500000");
});
test("explicit subset targets preserve unselected current line amounts, never allocate total",()=>{
 const s=sim(decide(),basis,targets().slice(0,1));assert.equal(s.proposedCents,307500);assert.equal(s.lines[1].targetValue,null);assert.equal(s.lines[1].proposedCents,155000);
});
test("seller revision illustration 770 EUR/t = 3080; price increase is not a reduction",()=>{
 assert.equal(sim(decide(),basis,targets("770")).proposedCents,308000);
 const s=sim(decide(),basis,targets("800"));assert.equal(s.reductionCents,-10000);assert.equal(s.reductionBasisPoints,-323);
});
test("half-up per line, not aggregate float rounding",()=>{
 const s=sim(decide(),basis,targets("0.5025"));assert.equal(s.proposedCents,202);assert.deepEqual(s.lines.map(l=>l.proposedCents),[101,101]);
});
test("zero, negative, empty, grouping, exponents, excess precision, invalid unit and duplicates rejected",()=>{
 for(const bad of ["0","-1","","1.000,25","1e3","1.0000001","9999999999999"," 10 ",Infinity,null])assert.equal(sim(decide(),basis,targets(bad)).reason,"invalid_target");
 assert.equal(sim(decide(),basis,targets("762.50","piece")).reason,"invalid_target");
 assert.equal(sim(decide(),basis,[targets()[0],targets()[0]]).reason,"invalid_target");
 assert.equal(sim(decide(),basis,[{...targets()[0],lineId:id(999)}]).reason,"invalid_target");
 assert.equal(sim(decide(),basis,[]).reason,"invalid_target");
});
test("wrong or inconsistent snapshot quantities/weight cannot produce a scenario",()=>{
 const d=decide();
 for(const b of [{...basis,snapshotId:id(999)},{...basis,lines:[basis.lines[0]]},{...basis,lines:[basis.lines[0],basis.lines[0]]},{...basis,lines:basis.lines.map(l=>({...l,lineTonnes:"1"}))},{...basis,lines:basis.lines.map(l=>({...l,weightKgM:"0"}))},{...basis,lines:basis.lines.map(l=>({...l,weightKgM:"21"}))}])assert.equal(sim(d,b).reason,"source_mismatch");
});
test("unmet minimum, invalid data and overflow fail closed",()=>{
 const f=fixture();f.suppliers[1].moq_tonnes="5";assert.equal(sim(decide(f)).reason,"incomplete_offer");
 const huge=sim(decide(),basis,targets("999999999999.999999","eur_m"));assert.equal(huge.status,"unavailable");
});
test("services compare only complete operations in the selected request, unknown terms explicit",()=>{
 const d=decide(),r=ref(d,51,"service"),a=analyzeNegotiation(d,r,"price");
 assert.equal(gap(a,"net_price_gap").differenceCents,2000);assert.equal(gap(a,"net_price_gap").terms,"unknown");assert.deepEqual(gap(a,"net_price_gap").sources.map(x=>x.quoteId),[id(51),id(53)]);assert.ok(gap(a,"condition_check").reasons.includes("service_terms_unavailable"));
 assert.equal(analyzeNegotiation(d,{...r,requestId:id(999)},"price").status,"unavailable");
});
test("service native per-piece target: 40 x 3 + 60 = 180, no EUR/t conversion",()=>{
 const detail=serviceDetail(),d=decide(fixture(),detail),s=simulateServiceTargets(d,ref(d,51,"service"),scope.sourceLineIds,detail,[{lineId:id(21),unit:"piece",rateEur:"3"}]);assert.equal(s.status,"hypothetical");assert.equal(s.originalCents,20000);assert.equal(s.proposedCents,18000);assert.equal(s.reductionCents,2000);assert.equal(s.lines[1].unit,"lot");assert.equal(s.lines[1].changed,false);
});
test("service explicit zero permitted, partial, unit mismatch, stale/revoked/foreign denied",()=>{
 const detail=serviceDetail(),d=decide(fixture(),detail),r=ref(d,51,"service"),t=[{lineId:id(21),unit:"piece",rateEur:"0"}];
 assert.equal(simulateServiceTargets(d,r,scope.sourceLineIds,detail,t).proposedCents,6000);
 assert.equal(simulateServiceTargets(d,ref(d,52,"service"),scope.sourceLineIds,detail,t).reason,"incomplete_offer");
 assert.equal(simulateServiceTargets(d,r,scope.sourceLineIds,detail,[{...t[0],unit:"eur_t"}]).reason,"invalid_target");
 assert.equal(simulateServiceTargets(d,r,scope.sourceLineIds,{...detail,sourceSnapshotId:id(999)},t).reason,"source_mismatch");
 const revoked=structuredClone(detail);revoked.recipients[0].revoked=true;assert.equal(simulateServiceTargets(d,r,scope.sourceLineIds,revoked,t).reason,"inactive_offer");
 const stale=structuredClone(detail);stale.recipients[0].revisions.push({...stale.recipients[0].revisions[0],id:id(54),revisionNo:2});assert.equal(simulateServiceTargets(d,r,scope.sourceLineIds,stale,t).reason,"revision_unavailable");
});
test("analysis and simulations never mutate data, do not call network, no send payload",()=>{
 const d=decide(),b=structuredClone(basis),t=targets(),before=JSON.stringify([d,b,t]);
 const original=globalThis.fetch;globalThis.fetch=()=>{throw Error("unexpected network");};
 try{const a=analyzeNegotiation(d,ref(d),"price"),s=sim(d,b,t);assert.equal(a.privateOnly,true);assert.equal(s.privateOnly,true);assert.equal(s.status,"hypothetical");assert.equal("send" in s,false);assert.equal(JSON.stringify([d,b,t]),before);}finally{globalThis.fetch=original;}
});
