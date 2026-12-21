import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { customerRfqToDistinta } from "../lib/comm-cycle3-distinta.ts";
import { newRequestHref } from "../lib/new-request-href.ts";
const row={id:"12345678-1234-1234-1234-123456789abc",requested_quantity:500,quantity_unit:"M",requested_standard:"EN 10219",requested_grade:"S355J2H",canonical_product_key:"tube:v1|family=round_tube|grade=s355j2h|standard=en10219|material=_|geom=od:323.9|t=10|process=_", private_price:920,raw_spec_text:"Client name"};
const mass=(family,standard,a,b,t)=>{assert.deepEqual([family,standard,a,b,t],["round_tube","EN 10219",323.9,323.9,10]);return 77.412;};
test("customer request maps technical rows without customer data or guessed length",()=>{
  const result=customerRfqToDistinta([row],mass);
  assert.equal(result.ok,true);
  assert.deepEqual(result.lines,[{id:row.id,description:"Tubo tondo Ø 323.9 × 10 mm",standard:"EN 10219",grade:"S355J2H",finish:"",quantityMode:"meters",quantity:"500",barLengthM:"",weightKgM:"77.412",targetEurT:"",note:""}]);
  const bars=customerRfqToDistinta([{...row,quantity_unit:"PZ",requested_quantity:12}],mass);
  assert.equal(bars.ok,true);assert.equal(bars.lines[0].quantityMode,"bars");assert.equal(bars.lines[0].barLengthM,"");
  assert.equal(newRequestHref({customerRfq:row.id}),"/rfq-hub/distinta?customerRfq="+row.id);
  assert.equal(newRequestHref({customerRfq:"bad"}),"/rfq-hub/distinta");
});
test("fails closed on ambiguous/conflicting or duplicate lines; no partial import",()=>{
  for(const malformed of [{...row,quantity_unit:"unknown"},{...row,requested_standard:"EN 10210"},{...row,canonical_product_key:"unknown"},{...row,requested_quantity:0}])assert.equal(customerRfqToDistinta([row,malformed],mass).ok,false);
  assert.equal(customerRfqToDistinta([row,row],mass).ok,false);
  assert.equal(customerRfqToDistinta([],mass).ok,false);
});

test("source read is tenant-scoped and the source-specific draft never consumes unrelated queues",()=>{
  const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
  const source=read("../lib/comm-cycle3-source.ts");
  assert.match(source,/canWriteOffice\(context.role, context.businessRole, "purchasing"\)/);
  assert.match(source,/\.eq\("organization_id", context.organizationId\)\.eq\("id", rfqId\)/);
  assert.match(source,/\.eq\("organization_id", context.organizationId\)\.eq\("rfq_id", rfqId\)/);
  assert.doesNotMatch(source,/raw_spec_text|price_value|customer_email|\.insert\(/);
  const builder=read("../components/buyer-distinta-builder.tsx");
  assert.match(builder, /":customer-rfq:" \+ sourceCustomerRfqId/);
  assert.match(builder,/authenticated && !sourceCustomerRfqId/);
  assert.match(builder,/sourceCustomerRfqId \|\| !draftReady \|\| restoreCandidate\) return;\s+const pending = readCalculatorRfqQueue/);
  assert.match(builder,/sourceCustomerRfqId \|\| !draftReady \|\| restoreCandidate\) return;\s+const pending = readUsPipeRfqQueue/);
});

test("missing standard keeps the technical row, without inventing a mass or length",()=>{
  const inherited={...row,requested_standard:null,canonical_product_key:row.canonical_product_key.replace("standard=en10219","standard=_")};
  const result=customerRfqToDistinta([inherited],()=>{throw new Error("mass model must not be selected");});
  assert.equal(result.ok,true);
  assert.equal(result.lines[0].description,"Tubo tondo Ø 323.9 × 10 mm");
  assert.equal(result.lines[0].standard,"");assert.equal(result.lines[0].weightKgM,"");
  assert.equal(result.lines[0].quantity,"500");
});

test("linked creation preserves the legacy path and reads the origin only on private workspace pages",()=>{
  const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
  const actions=read("../app/(italian)/(public)/distinta/actions.ts");
  const builder=read("../components/buyer-distinta-builder.tsx");
  const incoming=read("../app/(italian)/(workspace)/rfqs/[id]/page.tsx");
  const purchasing=read("../app/(italian)/(workspace)/marketplace/rfq-hub/[rfqId]/page.tsx");
  assert.match(builder,/createBuyerRfqCampaign\(savedId, sourceCustomerRfqId\)/);
  assert.match(actions,/if \(customerRfqId != null\)[\s\S]+rpc\("comm_cycle3_create_linked_campaign"[\s\S]+rpc\("rfqh1_create_campaign_from_distinta"/);
  assert.match(incoming,/\.eq\("organization_id", context.organizationId\)\.eq\("customer_rfq_id", id\)/);
  assert.match(purchasing,/\.eq\("organization_id", campaign.organization_id\)\s*\.eq\("campaign_id", campaign.id\)/);
});
