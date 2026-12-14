import test from "node:test";
import assert from "node:assert/strict";
import {parseAssistedReview,readAssistedPreparation} from "../lib/commercial-negotiation-confirmation-contract.ts";
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const selection={reviewKey:id(1),rfqId:id(2),snapshotId:id(3),supplierId:id(4),quoteId:id(5),revisionNo:2,originalCents:123,proposedCents:100,
 targets:[{lineId:id(8),basis:"eur_m",value:"12.000001"},{lineId:id(7),basis:"eur_t",value:"700.000000"}]};
test("D4 strict review allow-list, exact rates and stable target order",()=>{
 const parsed=parseAssistedReview(selection);assert.ok(parsed);assert.equal(parsed.targets[0].lineId,id(7));
 for(const patch of [{recipient:"foreign@example.test"},{proposedCents:0.1},{targets:[selection.targets[0],selection.targets[0]]},
  {targets:[{...selection.targets[0],value:"012.000001"}]},{targets:[{...selection.targets[0],value:12}]}])assert.equal(parseAssistedReview({...selection,...patch}),null);
});
test("D4 only the exact server preview yields an operation; no private fields returned",()=>{
 const input=parseAssistedReview(selection),now=1700000000000;
 const preview={...input,operationId:id(10),expiresAt:new Date(now+300000).toISOString(),notificationAllowed:false,
 body:"Ti chiediamo una revisione dell'offerta secondo i target indicati per le righe selezionate.",dispatchId:id(11),private:"not returned"};
 assert.deepEqual(readAssistedPreparation(input,preview,now),{status:"ready",operationId:id(10),expiresAt:preview.expiresAt});
 for(const patch of [{revisionNo:3},{snapshotId:id(20)},{originalCents:124},{targets:[{...input.targets[0],value:"700.000001"},input.targets[1]]},{notificationAllowed:true},{expiresAt:new Date(now-1).toISOString()}])
   assert.deepEqual(readAssistedPreparation(input,{...preview,...patch},now),{status:"blocked"});
});
