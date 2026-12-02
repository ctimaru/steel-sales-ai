import assert from "node:assert/strict";
import test from "node:test";
import {servicePreviewEnabled} from "../lib/industrial-service-rollout.ts";
import {priceServiceRows} from "../lib/industrial-service-quote.ts";
import {initialServiceRows,prepareServiceOffer,validateServiceRequest,savedServiceOfferKey,serviceQuantityLabel,serviceCountLabel} from "../lib/industrial-service-workspace-model.ts";
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const source={snapshotId:id(1),lineIds:[id(2),id(3)]};
const lines=[{id:id(4),kind:"operation",capabilityKey:"cut_to_length",description:"Taglio",unit:"piece",quantity:"40",sourceLineIds:source.lineIds},{id:id(5),kind:"setup",capabilityKey:"cut_to_length",description:"Attrezzaggio",unit:"lot",quantity:"1",sourceLineIds:source.lineIds}];
const scope=lines.map(({sourceLineIds,...line})=>line);
const rows=[{lineId:id(4),status:"quoted",quantity:"40",rateEur:"3,50"},{lineId:id(5),status:"quoted",quantity:"1",rateEur:"60"}];
test("Buyer validates explicit source scope, no invented quantity or source",()=>{
 assert.equal(validateServiceRequest(source,lines),true);
 assert.equal(validateServiceRequest(source,[{...lines[0],sourceLineIds:[]}]),false);
 assert.equal(validateServiceRequest(source,[{...lines[0],sourceLineIds:[id(99)]}]),false);
 assert.equal(validateServiceRequest(source,[{...lines[0],quantity:""}]),false);
});
test("Processor starts unanswered and can price released rows without private IDs",()=>{
 assert.ok(initialServiceRows(scope,null).every(r=>r.status==="unanswered"&&r.quantity===""&&r.rateEur===""));
 assert.equal(prepareServiceOffer(scope,initialServiceRows(scope,null)),null);
 const prepared=prepareServiceOffer(scope,rows);assert.equal(prepared.pricing.fullServiceTotalCents,20000);
 assert.deepEqual(priceServiceRows(scope,prepared.offer),prepared.pricing);
 assert.deepEqual(initialServiceRows(scope,prepared.offer),rows);
});
test("Wrong quantity, duplicate row, blank price and unit change cannot become valid payload",()=>{
 for(const bad of [[{...rows[0],quantity:"41"},rows[1]],[rows[0],rows[0]],[{...rows[0],rateEur:""},rows[1]],[{...rows[0],quantity:"40.5"},rows[1]]])assert.equal(prepareServiceOffer(scope,bad),null);
 assert.equal(prepareServiceOffer(scope,rows).offer.responses[0].unit,"piece");
});
test("Partial coverage remains partial and unavailable has no hidden quantity or rate",()=>{
 const p=prepareServiceOffer(scope,[{...rows[0],quantity:"20"},rows[1]]);
 assert.equal(p.pricing.quotedSubtotalCents,13000);assert.equal(p.pricing.fullServiceTotalCents,null);
 const u=prepareServiceOffer(scope,[{...rows[0],status:"not_available"},rows[1]]);
 assert.deepEqual(u.offer.responses[0],{lineId:id(4),status:"not_available"});assert.equal(u.pricing.fullServiceTotalCents,null);
});
test("Confirmation requires exact saved draft version and canonical prices",()=>{
 const saved={version:3,offer:prepareServiceOffer(scope,rows).offer};
 assert.ok(savedServiceOfferKey(scope,saved.offer,3,saved));
 assert.equal(savedServiceOfferKey(scope,saved.offer,2,saved),null);
 assert.equal(savedServiceOfferKey(scope,saved.offer,3,null),null);
 const equivalent=prepareServiceOffer(scope,[{...rows[0],rateEur:"03.500"},rows[1]]).offer;
 assert.equal(savedServiceOfferKey(scope,equivalent,3,saved),savedServiceOfferKey(scope,saved.offer,3,saved));
 const dirty=prepareServiceOffer(scope,[{...rows[0],rateEur:"4.00"},rows[1]]).offer;
 assert.equal(savedServiceOfferKey(scope,dirty,3,saved),null);
});

test("Italian display labels preserve singular units and decimal meaning",()=>{
 assert.equal(serviceQuantityLabel("1","lot"),"1 lotto");
 assert.equal(serviceQuantityLabel("1.000","piece"),"1,000 pezzo");
 assert.equal(serviceQuantityLabel("1.5","hour"),"1,5 ore");
 assert.equal(serviceQuantityLabel("40","piece"),"40 pezzi");
 assert.equal(serviceCountLabel(1,"revisione","revisioni"),"1 revisione");
 assert.equal(serviceCountLabel(2,"revisione","revisioni"),"2 revisioni");
});

test("Service activation is local or explicit staging preview only; production stays closed",()=>{
 const local={INDUSTRIAL_SERVICE_LOCAL_PREVIEW:"1",NEXT_PUBLIC_SUPABASE_URL:"http://127.0.0.1:54321",NEXT_PUBLIC_SITE_URL:"http://127.0.0.1:3000"};
 const staging={INDUSTRIAL_SERVICE_STAGING_PREVIEW:"1",VERCEL:"1",VERCEL_ENV:"preview",NEXT_PUBLIC_SUPABASE_URL:"https://lwrrrphakpbjhbzljqhn.supabase.co"};
 assert.equal(servicePreviewEnabled({}),false);
 assert.equal(servicePreviewEnabled(local),true);
 assert.equal(servicePreviewEnabled({...local,VERCEL:"1"}),false);
 assert.equal(servicePreviewEnabled(staging),true);
 assert.equal(servicePreviewEnabled({...staging,INDUSTRIAL_SERVICE_STAGING_PREVIEW:"0"}),false);
 assert.equal(servicePreviewEnabled({...staging,VERCEL_ENV:"production"}),false);
 assert.equal(servicePreviewEnabled({...staging,NEXT_PUBLIC_SUPABASE_URL:"https://ecrafjdummcdfycznitx.supabase.co"}),false);
 assert.equal(servicePreviewEnabled({...staging,VERCEL_ENV:undefined}),false);
});
