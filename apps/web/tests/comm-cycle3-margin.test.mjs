import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {isMarginSource,matchMarginRows,sellRateWithMarkup} from "../lib/comm-cycle3-margin.ts";

test("markup = cost plus a percentage or euros per tonne; exact four-decimal output",()=>{
  assert.equal(sellRateWithMarkup("850.125","percent","10"),"935,1375");
  assert.equal(sellRateWithMarkup(850,"per-tonne","75,25"),"925,2500");
  assert.equal(sellRateWithMarkup("100.00005","per-tonne","1"),"101,0001");
  for (const n of ["", "0", "-2", "1.200,50", "1e2", "1001"]) assert.equal(sellRateWithMarkup(850,"percent",n),null);
  assert.equal(sellRateWithMarkup(null,"percent","5"),null);
});
const row={id:"customer",description:"Tubo tondo Ø 323.9 × 10 mm", standard:"EN 10219",grade:"S355J2H",
  finish:"",mode:"meters",quantity:"500",kgM:"77.412"};
test("line pairing is unambiguous and dimensional, not by position or description alone",()=>{
  const pr={...row,id:"supplier",quantity:500,kgM:"77.412000"};
  assert.deepEqual(matchMarginRows([row],[pr]),[{customerId:"customer",purchaseId:"supplier",weight:"77,412"}]);
  for(const changed of [{quantity:499},{kgM:"77.413"},{grade:"S235"},{standard:""},{finish:"zincato"},{mode:"bars"}])
    assert.equal(matchMarginRows([row],[{...pr,...changed}]),null);
  assert.equal(matchMarginRows([row,{...row,id:"customer2"}],[pr,{...pr,id:"supplier2"}]),null);
});
test("pricing requires the current valid complete material revision; preview has no write or send",()=>{
  const offer={kind:"material",lifecycle:"current",validity:"current",advisory:"candidate",coverage:"full"};
  assert.equal(isMarginSource(offer),true);
  for(const change of [{kind:"service"},{lifecycle:"revision_pending"},{validity:"expired"},{advisory:"conditional"},{coverage:"partial"}])
    assert.equal(isMarginSource({...offer,...change}),false);
  const a=readFileSync(new URL("../app/(italian)/(workspace)/commercial/cycle3-margin-actions.ts",import.meta.url),"utf8");
  assert.match(a,/\.eq\("organization_id",org\)\.eq\("customer_rfq_id",rfqId\)\.eq\("campaign_id",campaignId\)/);
  assert.match(a,/line\.price_value !== null/);
  assert.doesNotMatch(a,/\.insert\(|\.update\(|\.delete\(|\.rpc\(|comm_cycle2b_save_offer/);
});
