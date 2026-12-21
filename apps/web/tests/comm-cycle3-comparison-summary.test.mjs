import test from "node:test";
import assert from "node:assert/strict";
import { selectLinkedComparison, summarizeLinkedComparison } from "../lib/comm-cycle3-comparison-summary.ts";

const good = { quoteId:"one", revisionNo:1, supplierName:"Fornitore A", supplierId:"a",
  lifecycle:"current", advisory:"candidate", fullTotalCents:10000 };
const other = { ...good, quoteId:"two", supplierName:"Fornitore B", supplierId:"b", fullTotalCents:11000 };
const rank = (quote, n=1) => ({quoteId:quote.quoteId,revisionNo:quote.revisionNo,rank:n});
const side = (extra={}) => ({status:"ready", offers:[good,other], termsComparison:"same_declared",
  rankings:{currentNetPrice:[rank(good),rank(other,2)]},...extra });

test("one visible campaign defaults; several Distinte or an invalid request never fall back to another", () => {
  const links=[{campaign_id:"a"},{campaign_id:"b"}];
  assert.equal(selectLinkedComparison([links[0]],undefined),links[0]);
  assert.equal(selectLinkedComparison(links,undefined),null);
  assert.equal(selectLinkedComparison(links,"b"),links[1]);
  assert.equal(selectLinkedComparison([links[0]],"outside"),null);
  assert.equal(selectLinkedComparison(links,["a","b"]),null);
});
test("canonical winner is net material only; equal rankings or unknown terms are not recommendations", () => {
  assert.deepEqual(summarizeLinkedComparison(side()).best,{supplier:"Fornitore A",netCents:10000});
  for(const terms of ["unknown","different"]) assert.equal(summarizeLinkedComparison(side({termsComparison:terms})).reason,"terms");
  assert.equal(summarizeLinkedComparison(side({rankings:{currentNetPrice:[rank(good),rank(other)]}})).reason,"tie");
  assert.equal(summarizeLinkedComparison(side({offers:[{...good,advisory:"conditional"},other]})).reason,"conditions");
});
test("partial and pending counts do not manufacture a winner; unavailable is not empty", () => {
  const pending={...other,lifecycle:"revision_pending"};
  const partial={...good,coverage:"partial",fullTotalCents:null};
  const result=summarizeLinkedComparison(side({offers:[partial,pending],rankings:{currentNetPrice:[]}}));
  assert.deepEqual(result,{state:"ready",received:2,comparable:0,best:null,reason:"few"});
  assert.deepEqual(summarizeLinkedComparison(side({status:"scope_mismatch"})),{state:"unavailable"});
  assert.deepEqual(summarizeLinkedComparison(side({status:"empty",offers:[]})),{state:"empty"});
});
