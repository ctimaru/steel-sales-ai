import assert from "node:assert/strict";
import test from "node:test";
import { priceServiceOffer, combinedJobCost } from "../lib/industrial-service-quote.ts";
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
const source = { snapshotId: id(1), lineIds: [id(2),id(3)] };
const line = (n,kind,unit,quantity) => ({ id:id(n),kind,unit,quantity,capabilityKey:"cut_to_length",description:kind,sourceLineIds:[...source.lineIds] });
const request = { sourceSnapshotId:source.snapshotId,materialOwnership:"customer_supplied",lines:[line(4,"operation","piece","40"),line(5,"setup","lot","1")] };
const offer = { currency:"EUR",responses:[{lineId:id(4),status:"quoted",unit:"piece",quantity:"40",rateEur:"3,50"},{lineId:id(5),status:"quoted",unit:"lot",quantity:"1",rateEur:"60"}] };
const price = (r=request,o=offer,s=source) => priceServiceOffer(s,r,o);
const first = extra => ({...offer,responses:[{...offer.responses[0],...extra},offer.responses[1]]});
test("40 cuts plus setup: exact 200 EUR, source immutable",()=>{
  const before=JSON.stringify({source,request,offer});const result=price();
  assert.deepEqual(result.lines.map(x=>x.amountCents),[14000,6000]);
  assert.equal(result.coveredLines,2);assert.equal(result.fullServiceTotalCents,20000);
  assert.equal(combinedJobCost(120000,20000),140000);
  assert.equal(JSON.stringify({source,request,offer}),before);
});
test("partial and unavailable cannot produce complete comparable totals",()=>{
  const p=price(request,first({quantity:"20"}));assert.equal(p.quotedSubtotalCents,13000);assert.equal(p.fullServiceTotalCents,null);
  const u=price(request,{...offer,responses:[{lineId:id(4),status:"not_available"},offer.responses[1]]});
  assert.equal(u.quotedSubtotalCents,6000);assert.equal(u.fullServiceTotalCents,null);
  assert.equal(combinedJobCost(120000,u.fullServiceTotalCents),null);assert.equal(combinedJobCost(null,20000),null);
});
test("fixed-point rounding half-up and explicit included setup",()=>{
  const r={...request,lines:[line(4,"operation","hour","1.005"),request.lines[1]]};
  const o={...offer,responses:[{lineId:id(4),status:"quoted",unit:"hour",quantity:"1.005",rateEur:"1"},{...offer.responses[1],rateEur:"0"}]};
  assert.equal(price(r,o).fullServiceTotalCents,101);
  assert.equal(price(request,first({rateEur:"0"})).fullServiceTotalCents,6000);
});
test("reject missing, duplicate, foreign response and false unavailable pricing",()=>{
  for(const responses of [[offer.responses[0]],[offer.responses[0],offer.responses[0]],[{...offer.responses[0],lineId:id(99)},offer.responses[1]],[{...offer.responses[0],status:"not_available"},offer.responses[1]]])assert.throws(()=>price(request,{...offer,responses}),RangeError);
});
test("reject wrong snapshot, foreign source reference, duplicate scope and ownership",()=>{
  assert.throws(()=>price({...request,sourceSnapshotId:id(99)}),RangeError);
  assert.throws(()=>price({...request,materialOwnership:"supplier_supplied"}),RangeError);
  assert.throws(()=>price({...request,lines:[{...request.lines[0],sourceLineIds:[id(99)]},request.lines[1]]}),RangeError);
  assert.throws(()=>price({...request,lines:[request.lines[0],request.lines[0]]}),RangeError);
  assert.throws(()=>price({...request,lines:[{...request.lines[0],sourceLineIds:[id(2),id(2)]},request.lines[1]]}),RangeError);
});
test("reject wrong unit, unsupported currency, invalid decimals, fractional pieces and overcoverage",()=>{
  for(const extra of [{unit:"eur_t"},{quantity:"40.001"},{quantity:"41"},{quantity:"0"},{rateEur:""},{rateEur:"-1"},{rateEur:"1e3"},{rateEur:"1.00001"},{rateEur:"1,2.3"},{rateEur:"NaN"}])assert.throws(()=>price(request,first(extra)),RangeError);
  assert.throws(()=>price(request,{...offer,currency:"USD"}),RangeError);
  assert.throws(()=>price({...request,lines:[request.lines[0],{...request.lines[1],unit:"hour"}]}),RangeError);
});
test("reject unsafe monetary overflow and never fabricate missing costs",()=>{
  const r={...request,lines:[line(4,"operation","piece","999999999"),request.lines[1]]};
  assert.throws(()=>price(r,first({quantity:"999999999",rateEur:"999999999"})),RangeError);
  assert.throws(()=>combinedJobCost(Number.MAX_SAFE_INTEGER,1),RangeError);
  assert.throws(()=>combinedJobCost(null,-1),RangeError);
  assert.throws(()=>combinedJobCost(1.5,1),RangeError);
  assert.equal(combinedJobCost(0,20000),20000);
});
