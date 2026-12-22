import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const transpile=p=>ts.transpileModule(read(p),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText.replace(/^import .*$/gm,"").replace(/^export /gm,"");
const buyer=new Function(transpile("../lib/buyer-distinta.ts")+"\nreturn {calculateBuyerDistintaLine};")();
const section=new Function(transpile("../lib/international-tube-mass.ts")+"\nreturn calculateTubeSection;")();
const guided=new Function("calculateTubeSection",transpile("../lib/buyer-tube-guidance.ts")+"\nreturn {guidedTubeMassKgM};")(section);
const engine=new Function("calculateBuyerDistintaLine","guidedTubeMassKgM",transpile("../lib/rfq-ai-intake-contract.ts")+"\nreturn {makeRfqAiIntakeBatch};")(buyer.calculateBuyerDistintaLine,guided.guidedTubeMassKgM);
const adapter=new Function("makeRfqAiIntakeBatch",transpile("../lib/rfq-ai-parser-v4-adapter.ts")+"\nreturn {makeRfqAiBatchFromParserV4};")(engine.makeRfqAiIntakeBatch);
const prepare=new Function("makeRfqAiBatchFromParserV4",transpile("../lib/super-ai1-private-document.ts")+"\nreturn preparePrivateDocumentIntake;")(adapter.makeRfqAiBatchFromParserV4);
const uid=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const scope={organizationId:uid(1),userId:uid(2)},sourceId=uid(3);
const now=Date.parse("2026-12-08T15:00:00Z"),digest="a".repeat(64);
const row={source_text:"40 pz tubo 200x100x6, 12m, EN 10219 S355J2H",width_mm:200,height_mm:100,thickness_mm:6,standard:"EN 10219",grade:"S355J2H",quantity:40,quantity_unit:"PZ",length_mm:12000,item_role:"requested",confidence:0.98,metadata:{parser_contract_version:"v4",validation:{status:"valid"}}};
const receipt=(x={})=>({...scope,contract:"super-ai1-private-document-v1",sourceId,documentSha256:digest,parserSha256:digest,state:"ready",purpose:"distinta",intent:"buyer_request",observedAt:"2026-12-08T14:30:00Z",expiresAt:"2026-12-08T16:30:00Z",observations:[structuredClone(row)],...x});
const run=x=>prepare(scope,sourceId,receipt(x),now);
test("private Distinta reuses RFQAI parser and mass calculation; pending review",()=>{
  const r=run();assert.equal(r.status,"ready_for_review");assert.equal(r.visibility,"tenant_private");
  const c=r.batch.candidates[0];assert.equal(c.approvalState,"pending_human_review");assert.equal(c.status,"ready_for_review");
  assert.equal(c.proposedLine.quantity,"40");assert.equal(c.proposedLine.barLengthM,"12");
  assert.equal(buyer.calculateBuyerDistintaLine(c.proposedLine).meters,480);
  assert.equal(r.dispatchAuthorized,false);assert.equal(r.sharedKnowledge,false);assert.equal(r.trainingAuthorized,false);
});
test("cross-tenant, cross-actor, foreign source, revoked or digest changed denied",()=>{
  for(const extra of [{organizationId:uid(99)},{userId:uid(99)},{sourceId:uid(99)},{state:"revoked"},{parserSha256:"b".repeat(64)},{documentSha256:"bad"}]){
    const r=run(extra);assert.equal(r.status,"locked");assert.equal(r.batch,null);
  }
});
test("expiry, future observation and excessive lifetime denied",()=>{
  for(const extra of [{expiresAt:new Date(now).toISOString()},{observedAt:new Date(now+1).toISOString()},{expiresAt:"2026-12-10T00:00:00Z"}])assert.equal(run(extra).status,"locked");
});
test("supplier quotation or unknown intent and offered/mixed rows never become buyer draft",()=>{
  for(const extra of [{intent:"supplier_quote"},{intent:"unknown"},{observations:[{...row,item_role:"offered"}]},{observations:[row,{...row,item_role:"unknown"}]}]){
    const r=run(extra);assert.equal(r.status,"manual_review");assert.equal(r.batch,null);
  }
});
test("company catalog routes to governed intake, never training",()=>{
  const r=run({purpose:"company_catalog"});assert.equal(r.status,"catalog_requires_governed_submission");assert.equal(r.batch,null);assert.equal(r.sharedKnowledge,false);assert.equal(r.trainingAuthorized,false);
});
test("locators stay actual or unknown; path and storage details not copied",()=>{
  const r=run({purpose:"rfq",locators:[{kind:"pdf_page",page:3,objectPath:"secret"}],storagePath:"secret"});
  assert.deepEqual(r.batch.candidates[0].locator,{kind:"pdf_page",page:3});
  assert.equal(r.batch.source.sha256,digest);assert.doesNotMatch(JSON.stringify(r),/secret/);
  assert.equal(run().batch.candidates[0].locator.kind,"extracted_observation");
  for(const locators of [[],[{kind:"pdf_page",page:0}],[{kind:"email_part",part:"x"}]])assert.equal(run({locators}).status,"invalid_input");
});
test("missing length and grade stay missing; supplier price is not buyer target",()=>{
  const r=run({observations:[{...row,length_mm:null,grade:null,price_value:900,price_unit:"T"}]});
  const c=r.batch.candidates[0];assert.equal(c.status,"needs_review");assert.equal(c.proposedLine.barLengthM,"");assert.equal(c.proposedLine.grade,"");assert.equal(c.proposedLine.targetEurT,"");
});
test("private observation bounds and malformed input",()=>{
  for(const observations of [[],Array.from({length:501},()=>row),[null],["text"]])assert.equal(run({observations}).status,"invalid_input");
  assert.equal(run({purpose:"unrecognized"}).status,"invalid_input");
  assert.doesNotMatch(read("../lib/super-ai1-private-document.ts"),/\b(fetch\(|\.rpc\(|\.insert\(|\.update\(|saveBuyerDistinta\(|createBuyerRfqCampaign\()/);
});
