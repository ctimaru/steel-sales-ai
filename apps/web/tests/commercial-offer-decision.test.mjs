import assert from "node:assert/strict";
import test from "node:test";
import { buildOfferDecision, combineSelectedOffers } from "../lib/commercial-offer-decision.ts";
import { priceServiceOffer } from "../lib/industrial-service-quote.ts";

const id = n => `00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
const asOf = "2026-12-03", submitted = "2026-12-02T09:00:00+00:00";
const source = { rfqId:id(1), snapshotId:id(2), campaignStatus:"collecting", sourceLineIds:[id(3),id(4)], suppliers:[11,12,13,14].map(n=>({id:id(n),status:"responded"})) };
const suppliers = [
  { n:11, price:3000, coverage:100, lead:8, name:"Producer A" },
  { n:12, price:3100, coverage:100, lead:3, name:"Distributor B" },
  { n:13, price:2200, coverage:75, lead:1, name:"Distributor C" },
  { n:14, price:2800, coverage:100, lead:2, name:"Expired D", validity:"2026-12-02" },
];
function fixture(rows=suppliers) {
  const lines=source.sourceLineIds.map((lineId,i)=>({line_id:lineId,quantity:"20",line_tonnes:"1",target_total_eur:"1600",target_eur_t:"1600",quotes:rows.map(r=>{
    const offered=i===0||r.coverage===100?1:0.5;
    const rate=r.price/(r.coverage===100?2:1.5);
    // Canonical RFQH5 amounts; fixture keeps exact totals independently from normalized unit price.
    const amount=r.coverage===100?r.price/2:(i===0?1466.666667:733.333333);
    return {supplier_id:id(r.n),quote_id:id(r.n+100),revision_no:1,revision_in_progress:false,response_status:"quoted",normalized_eur_t:rate,normalized_eur_m:rate/100,line_offer_total_eur:amount,offered_quantity:offered,offered_quantity_mode:"tonnes",offered_tonnes:offered,quantity_coverage_pct:offered*100,is_full_line_coverage:offered===1,moq_tonnes:"0",lead_time_days:r.lead,delivery_date:null};
  })}));
  return {rfq_id:source.rfqId,target:{total_eur:"3200"},split_benchmark:{covered_lines:2,total_lines:2,total_eur:"2800"},suppliers:rows.map(r=>({supplier_id:id(r.n),supplier_name:r.name,quote_id:id(r.n+100),revision_no:1,quote_status:"submitted",latest_quote_status:"submitted",latest_revision_no:1,revision_in_progress:false,submitted_at:submitted,incoterm:"EXW",payment_terms:"30 days",validity_until:r.validity??"2026-12-31",lead_time_days:r.lead,delivery_date:null,moq_tonnes:"0",quoted_lines:2,fully_covered_lines:r.coverage===100?2:1,unavailable_lines:0,total_lines:2,line_coverage_pct:r.coverage===100?100:50,tonne_coverage_pct:r.coverage,comparable_offer_eur:r.price,full_request_total_eur:r.coverage===100?r.price:null})),lines};
}
const serviceLines=[
 {id:id(21),kind:"operation",unit:"piece",quantity:"40",capabilityKey:"cut_to_length",description:"Cut",materials:[{sourceLineId:id(3)}]},
 {id:id(22),kind:"setup",unit:"lot",quantity:"1",capabilityKey:"cut_to_length",description:"Setup",materials:[{sourceLineId:id(3)},{sourceLineId:id(4)}]},
];
function revision(n,rev=1,quantity="40",rate="3.50",setup="60") {
  const offer={currency:"EUR",responses:[{lineId:id(21),status:"quoted",unit:"piece",quantity,rateEur:rate},{lineId:id(22),status:"quoted",unit:"lot",quantity:"1",rateEur:setup}]};
  const priced=priceServiceOffer({snapshotId:source.snapshotId,lineIds:source.sourceLineIds},{sourceSnapshotId:source.snapshotId,materialOwnership:"customer_supplied",lines:serviceLines.map(({materials,...l})=>({...l,sourceLineIds:materials.map(m=>m.sourceLineId)}))},offer);
  return {id:id(n),revisionNo:rev,submittedAt:submitted,offer,fullServiceTotalCents:priced.fullServiceTotalCents,quotedSubtotalCents:priced.quotedSubtotalCents,coveredLines:priced.coveredLines,requestedLines:priced.requestedLines};
}
function services() { return {requestId:id(20),archived:false,detail:{id:id(20),sourceSnapshotId:source.snapshotId,status:"released",lines:structuredClone(serviceLines),recipients:[{id:id(31),companyId:id(41),companyName:"Processor P",revoked:false,revisions:[revision(51)]},{id:id(32),companyId:id(42),companyName:"Processor Q",revoked:false,revisions:[revision(52,1,"20")]}]}}; }
const decide=(material=fixture(),service=services(),scope=source,date=asOf)=>buildOfferDecision(scope,material,service,date);
const m=(decision,n=11)=>decision.material.offers.find(o=>o.supplierId===id(n));
const s=(decision,n=51)=>decision.service.offers.find(o=>o.quoteId===id(n));
const ranking=(side,key)=>side.rankings[key].map(o=>[o.quoteId,o.rank]);
const selection={rfqId:source.rfqId,snapshotId:source.snapshotId,materialQuoteId:id(111),materialRevisionNo:1,serviceRequestId:id(20),serviceQuoteId:id(51),serviceRevisionNo:1,confirmsServiceScope:true};
function patchQuote(data,n,extra){Object.assign(data.suppliers.find(x=>x.supplier_id===id(n)),extra);return data;}
function patchLine(data,i,n,extra){Object.assign(data.lines[i].quotes.find(x=>x.supplier_id===id(n)),extra);return data;}

test("same authorized source: full current material price, delivery and coverage rank independently",()=>{
 const d=decide();assert.equal(d.material.status,"ready");assert.equal(d.service.status,"ready");
 assert.deepEqual(ranking(d.material,"currentNetPrice"),[[id(111),1],[id(112),2]]);
 assert.deepEqual(ranking(d.material,"leadDays"),[[id(112),1],[id(111),2]]);
 assert.deepEqual(ranking(d.material,"coverage"),[[id(111),1],[id(112),1],[id(113),2]]);
 assert.equal(m(d).fullTotalCents,300000);assert.equal(m(d,12).fullTotalCents,310000);assert.equal(m(d).advisory,"candidate");
 assert.equal(d.targetCents,320000);assert.equal(m(d).targetDeltaCents,-20000);
 assert.deepEqual(d.splitBenchmark,{totalCents:280000,theoretical:true,unfiltered:true});
});
test("partial material is a covered subtotal, never cheapest full offer or fastest complete delivery",()=>{
 const d=decide(),o=m(d,13);assert.equal(o.coverage,"partial");assert.equal(o.coveragePct,75);assert.equal(o.fullLines,1);assert.equal(o.subtotalCents,220000);assert.equal(o.fullTotalCents,null);assert.equal(o.leadDays,null);assert.ok(o.reasons.includes("partial_coverage"));assert.equal(o.advisory,"conditional");
});
test("expired quote preserved as history, no ranking or combination; validity date inclusive",()=>{
 let d=decide();assert.equal(m(d,14).validity,"expired");assert.equal(m(d,14).advisory,"excluded");assert.equal(m(d,14).fullTotalCents,280000);
 assert.equal(combineSelectedOffers(d,{...selection,materialQuoteId:id(114)}).totalCents,null);
 d=decide(patchQuote(fixture(),14,{validity_until:asOf}));assert.equal(m(d,14).validity,"current");assert.equal(d.material.rankings.currentNetPrice[0].quoteId,id(114));
});
test("missing validity or terms is explicitly conditional, not a certified current price",()=>{
 const d=decide(patchQuote(fixture(),11,{validity_until:null,payment_terms:""}));const o=m(d);assert.equal(o.validity,"unknown");assert.equal(o.advisory,"conditional");assert.ok(o.reasons.includes("validity_unknown"));assert.ok(o.reasons.includes("terms_missing"));assert.equal(d.material.rankings.netPriceBenchmark[0].quoteId,id(111));assert.equal(d.material.rankings.currentNetPrice[0].quoteId,id(112));
 assert.equal(combineSelectedOffers(d,selection).status,"conditional");
});
test("newer draft keeps prior quote visible but not a selectable current benchmark",()=>{
 const data=patchQuote(fixture(),11,{quote_status:"superseded",latest_quote_status:"draft",latest_revision_no:2,revision_in_progress:true});for(let i=0;i<2;i++)patchLine(data,i,11,{revision_in_progress:true});
 const d=decide(data);assert.equal(m(d).lifecycle,"revision_pending");assert.equal(m(d).fullTotalCents,300000);assert.equal(m(d).advisory,"conditional");assert.ok(!d.material.rankings.netPriceBenchmark.some(o=>o.quoteId===id(111)));assert.equal(combineSelectedOffers(d,selection).totalCents,null);
});
test("declined, cancelled, closed campaign and awarded status cannot recommend historical offers",()=>{
 const declined=decide(patchQuote(fixture(),11,{latest_quote_status:"declined",latest_revision_no:2}));assert.equal(m(declined).lifecycle,"declined");assert.equal(m(declined).advisory,"excluded");
 for(const status of ["declined","cancelled","not_awarded","awarded","failed"]) {const scope={...source,suppliers:source.suppliers.map(x=>x.id===id(11)?{...x,status}:x)};const d=decide(fixture(),services(),scope);assert.equal(m(d).advisory,"excluded");assert.equal(combineSelectedOffers(d,selection).totalCents,null);}
 const closed=decide(fixture(),services(),{...source,campaignStatus:"awarded"});assert.equal(closed.material.rankings.currentNetPrice.length,0);assert.equal(m(closed).lifecycle,"historical");
});
test("all material lines need prices; missing, blank, nonfinite, zero or negative prices never become complete totals",()=>{
 for(const bad of [null,"",0,-1,"NaN","1,2",Infinity," 1 "]){const d=decide(patchLine(fixture(),0,11,{normalized_eur_t:bad}));assert.equal(m(d).fullTotalCents,null);assert.ok(m(d).reasons.includes("missing_price"));assert.ok(!d.material.rankings.netPriceBenchmark.some(o=>o.quoteId===id(111)));}
 for(const bad of [null,0,"0",-1,Number.MAX_SAFE_INTEGER,"9999999999999999999999"]){const d=decide(patchLine(fixture(),0,11,{line_offer_total_eur:bad}));assert.equal(m(d).fullTotalCents,null);}
});
test("missing line response and invalid coverage cannot win or fabricate full coverage",()=>{
 let data=fixture();data.lines[0].quotes=data.lines[0].quotes.filter(q=>q.supplier_id!==id(11));let d=decide(data);assert.equal(m(d).fullTotalCents,null);assert.ok(m(d).reasons.includes("missing_response"));
 for(const bad of [{offered_tonnes:0.5},{quantity_coverage_pct:99},{is_full_line_coverage:false},{offered_quantity_mode:null},{offered_quantity:""},{offered_quantity:null,offered_tonnes:0.5}]){d=decide(patchLine(fixture(),0,11,bad));assert.equal(m(d).lifecycle,"invalid");assert.equal(m(d).fullTotalCents,null);}
 d=decide(patchQuote(fixture(),11,{fully_covered_lines:1}));assert.equal(m(d).lifecycle,"invalid");
});
test("unavailable material line is explicitly none; zero-quantity unknowns never get full total",()=>{
 const data=patchLine(fixture(),1,11,{response_status:"not_available",normalized_eur_t:null,normalized_eur_m:null,line_offer_total_eur:null,offered_quantity:null,offered_quantity_mode:null,offered_tonnes:0,quantity_coverage_pct:0,is_full_line_coverage:false});patchQuote(data,11,{quoted_lines:1,unavailable_lines:1,fully_covered_lines:1,line_coverage_pct:50,tonne_coverage_pct:50,comparable_offer_eur:1500,full_request_total_eur:null});
 const d=decide(data);assert.equal(m(d).lines[1].coverage,"none");assert.equal(m(d).subtotalCents,150000);assert.equal(m(d).fullTotalCents,null);
 const bad=fixture();bad.lines[0].line_tonnes=0;assert.equal(m(decide(bad)).fullTotalCents,null);
});
test("scope mismatch and duplicate quote or line association fail closed",()=>{
 for(const data of [{...fixture(),rfq_id:id(999)},{...fixture(),lines:[fixture().lines[0],fixture().lines[0]]},patchLine(fixture(),0,11,{quote_id:id(999)}),patchLine(fixture(),0,11,{revision_no:2}),patchQuote(fixture(),11,{supplier_id:id(999)})]){const d=decide(data);assert.equal(d.material.status,"scope_mismatch");assert.equal(d.material.offers.length,0);assert.equal(combineSelectedOffers(d,selection).totalCents,null);}
 const duplicate=fixture();duplicate.lines[0].quotes.push(duplicate.lines[0].quotes[0]);assert.equal(decide(duplicate).material.status,"invalid_data");
 assert.equal(decide(fixture(),services(),{...source,sourceLineIds:[id(3),id(3)]}).material.status,"invalid_data");
});
test("half-up per material line matches RFQH7, original aggregate precision retained",()=>{
 const data=fixture([suppliers[0]]);for(let i=0;i<2;i++)patchLine(data,i,11,{line_offer_total_eur:"1.005",normalized_eur_t:"1.005",normalized_eur_m:"0.01005"});patchQuote(data,11,{comparable_offer_eur:"2.010",full_request_total_eur:"2.010"});
 const d=decide(data);assert.equal(m(d).sourceFullEur,"2.010");assert.deepEqual(m(d).lines.map(l=>l.amountCents),[101,101]);assert.equal(m(d).fullTotalCents,202);assert.equal(combineSelectedOffers(d,selection).totalCents,20202);
 assert.equal(m(decide(patchQuote(data,11,{full_request_total_eur:"2.03"}))).fullTotalCents,null);
});
test("target delta unavailable if even one target missing; incomplete split not a total",()=>{
 const data=fixture();data.lines[0].target_total_eur=null;data.split_benchmark={covered_lines:1,total_lines:2,total_eur:1400};const d=decide(data);assert.equal(d.targetCents,null);assert.equal(m(d).targetDeltaCents,null);assert.equal(d.splitBenchmark,null);assert.equal(m(d).fullTotalCents,300000);
});
test("known max lead is not enough; quote-wide lead can cover missing per-line value",()=>{
 let data=patchQuote(fixture(),11,{lead_time_days:null});patchLine(data,0,11,{lead_time_days:1});patchLine(data,1,11,{lead_time_days:null});let d=decide(data);assert.equal(m(d).leadDays,null);assert.equal(m(d).timing,"partial");assert.equal(d.material.rankings.leadDays[0].quoteId,id(112));
 patchQuote(data,11,{lead_time_days:7});d=decide(data);assert.equal(m(d).leadDays,7);assert.equal(m(d).timing,"complete");
});
test("absolute dates and relative days are distinct; past dates and invalid calendar days not promoted",()=>{
 let data=patchQuote(fixture(),11,{delivery_date:"2026-12-11"});patchLine(data,0,11,{delivery_date:"2026-12-09"});let d=decide(data);assert.equal(m(d).deliveryDate,"2026-12-11");assert.equal(d.material.rankings.deliveryDate[0].quoteId,id(111));
 data=patchLine(data,0,11,{delivery_date:"2026-12-01"});d=decide(data);assert.ok(m(d).reasons.includes("delivery_date_past"));assert.equal(m(d).advisory,"conditional");assert.ok(!d.material.rankings.leadDays.some(o=>o.quoteId===id(111)));
 assert.equal(m(decide(patchQuote(fixture(),11,{validity_until:"2026-02-30"}))).lifecycle,"invalid");assert.equal(decide(fixture(),services(),source,"2026-02-30").material.status,"invalid_data");
});
test("MOQ and conditions are not assumed; unmet minimum excluded from actionable candidates and combination",()=>{
 const d=decide(patchQuote(fixture(),11,{moq_tonnes:"3"}));assert.equal(m(d).moq,"unmet");assert.equal(m(d).advisory,"excluded");assert.equal(d.material.rankings.netPriceBenchmark[0].quoteId,id(111));assert.equal(d.material.rankings.currentNetPrice[0].quoteId,id(112));assert.equal(combineSelectedOffers(d,selection).totalCents,null);
 const unknown=decide(patchLine(fixture(),0,11,{moq_tonnes:null}));assert.equal(m(unknown).moq,"unknown");assert.equal(m(unknown).advisory,"conditional");
});
test("stable tied ranks, no arbitrary global score and inputs immutable",()=>{
 const tied=[{...suppliers[0]},{...suppliers[1],price:3000,lead:8}];const data=fixture(tied.reverse()),service=services();const before=JSON.stringify({data,service,source});const d=decide(data,service);
 assert.deepEqual(ranking(d.material,"currentNetPrice"),[[id(111),1],[id(112),1]]);assert.deepEqual(ranking(d.material,"leadDays"),[[id(111),1],[id(112),1]]);assert.equal(JSON.stringify({data,service,source}),before);
});
test("services use original pricing, explicit complete operation basis, missing terms, partial and zero semantics",()=>{
 const d=decide();assert.equal(s(d).fullTotalCents,20000);assert.equal(s(d).coverageBasis,"complete_operations");assert.equal(s(d).advisory,"conditional");assert.ok(s(d).reasons.includes("service_terms_unavailable"));assert.equal(s(d,52).fullTotalCents,null);assert.equal(s(d,52).subtotalCents,13000);assert.equal(s(d,52).coverage,"partial");assert.deepEqual(ranking(d.service,"netPriceBenchmark"),[[id(51),1]]);assert.equal(d.service.rankings.currentNetPrice.length,0);assert.equal(d.service.rankings.leadDays.length,0);
 const v=services();v.detail.recipients[0].revisions=[revision(51,1,"40","0","0")];const free=decide(fixture(),v);assert.equal(s(free).fullTotalCents,0);assert.equal(combineSelectedOffers(free,selection).totalCents,300000);
});
test("service latest revision only, revoked and archived history preserved and excluded",()=>{
 const v=services();v.detail.recipients[0].revisions.push(revision(53,2));let d=decide(fixture(),v);assert.equal(s(d).lifecycle,"historical");assert.equal(s(d,53).lifecycle,"current");assert.equal(combineSelectedOffers(d,selection).totalCents,null);assert.equal(combineSelectedOffers(d,{...selection,serviceQuoteId:id(53),serviceRevisionNo:2}).totalCents,320000);
 v.detail.recipients[0].revoked=true;d=decide(fixture(),v);assert.equal(s(d,53).lifecycle,"revoked");assert.equal(s(d,53).fullTotalCents,20000);assert.equal(d.service.rankings.netPriceBenchmark.length,0);
 const archived=services();archived.archived=true;assert.equal(s(decide(fixture(),archived)).lifecycle,"historical");
});
test("service rejects wrong currency, duplicate or missing response and stored totals mismatch",()=>{
 for(const mutate of [v=>v.offer.currency="USD",v=>v.offer.responses.pop(),v=>v.offer.responses[1]=v.offer.responses[0],v=>v.fullServiceTotalCents=1,v=>v.quotedSubtotalCents=0,v=>v.coveredLines=1,v=>v.submittedAt="bad"]){const data=services();mutate(data.detail.recipients[0].revisions[0]);const d=decide(fixture(),data);assert.equal(s(d).lifecycle,"invalid");assert.equal(s(d).fullTotalCents,null);assert.equal(combineSelectedOffers(d,selection).totalCents,null);}
 const data=services();data.detail.recipients[0].revisions.push(revision(53,1));assert.equal(decide(fixture(),data).service.status,"invalid_data");
});
test("explicit same-snapshot released service scope required; no implicit selection or missing service treated as free",()=>{
 for(const data of [{...services(),requestId:id(999)},{...services(),detail:{...services().detail,sourceSnapshotId:id(999)}},{...services(),detail:{...services().detail,status:"draft"}}]){const d=decide(fixture(),data);assert.notEqual(d.service.status,"ready");assert.equal(combineSelectedOffers(d,selection).totalCents,null);}
 const wrong=services();wrong.detail.lines[0].materials[0].sourceLineId=id(999);assert.equal(decide(fixture(),wrong).service.status,"scope_mismatch");
 const absent=decide(fixture(),null);assert.equal(absent.service.status,"unavailable");assert.equal(combineSelectedOffers(absent,selection).totalCents,null);
 assert.equal(combineSelectedOffers(decide(),{...selection,confirmsServiceScope:false}).reason,"scope_not_confirmed");
});
test("explicit pair produces conditional EUR 3200 or 3300, not landed cost or delivery commitment",()=>{
 const d=decide(),a=combineSelectedOffers(d,selection),b=combineSelectedOffers(d,{...selection,materialQuoteId:id(112)});
 assert.deepEqual(a,{status:"conditional",materialCents:300000,serviceCents:20000,totalCents:320000,reason:"net_only",excludes:["vat","freight","other_charges"],completeDelivery:null});assert.equal(b.totalCents,330000);assert.equal(b.totalCents-a.totalCents,10000);
 for(const extra of [{rfqId:id(999)},{snapshotId:id(999)},{serviceRequestId:id(999)},{materialRevisionNo:2},{serviceRevisionNo:2},{materialQuoteId:id(113)},{serviceQuoteId:id(52)}])assert.equal(combineSelectedOffers(d,{...selection,...extra}).totalCents,null);
});
test("unsafe aggregates fail closed; explicit invalid or absent data yields distinct states",()=>{
 const data=fixture([suppliers[0]]);for(let i=0;i<2;i++)patchLine(data,i,11,{line_offer_total_eur:"90071992547409.00"});patchQuote(data,11,{comparable_offer_eur:"180143985094818.00",full_request_total_eur:"180143985094818.00"});assert.equal(m(decide(data)).fullTotalCents,null);
 assert.equal(decide(null,null).material.status,"unavailable");assert.equal(decide(fixture([]),null).material.status,"empty");assert.equal(decide({...fixture(),suppliers:null},null).material.status,"invalid_data");
});
test("declared commercial terms are compared separately, never asserted economically equivalent",()=>{
 const normal=decide();assert.equal(normal.material.termsComparison,"same_declared");
 const different=decide(patchQuote(fixture(),12,{incoterm:"DAP"}));assert.equal(different.material.termsComparison,"different");assert.equal(different.material.rankings.currentNetPrice[0].quoteId,id(111));
 assert.equal(decide(patchQuote(fixture(),12,{payment_terms:null})).material.termsComparison,"unknown");
 const v=services();v.detail.recipients[1].revisions=[revision(52)];assert.equal(decide(fixture(),v).service.termsComparison,"unknown");
});
test("canonical high-precision numeric strings, explicit zero days and missing quantity default contract",()=>{
 const data=fixture([suppliers[0]]);for(let i=0;i<2;i++)patchLine(data,i,11,{offered_quantity:null,offered_quantity_mode:null,line_offer_total_eur:"1.005000000000000000000001",lead_time_days:0});patchQuote(data,11,{comparable_offer_eur:"2.010000000000000000000002",full_request_total_eur:"2.010000000000000000000002",lead_time_days:0});
 const d=decide(data);assert.equal(m(d).fullTotalCents,202);assert.equal(m(d).leadDays,0);assert.equal(m(d).coverage,"full");
});
test("two individually safe totals may overflow when combined",()=>{
 const data=fixture([suppliers[0]]);for(let i=0;i<2;i++)patchLine(data,i,11,{line_offer_total_eur:"45035996273704.95"});patchQuote(data,11,{comparable_offer_eur:"90071992547409.90",full_request_total_eur:"90071992547409.90"});
 const d=decide(data);assert.equal(m(d).fullTotalCents,Number.MAX_SAFE_INTEGER-1);assert.equal(combineSelectedOffers(d,selection).reason,"unsafe_total");
});
