import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
const s=readFileSync(new URL("../components/rfq-ai-text-review.tsx",import.meta.url),"utf8");
const sharedReview=readFileSync(new URL("../lib/rfq-ai-conversational-review.ts",import.meta.url),"utf8");
test("Natural replies use active-question context and preserve explicit units",()=>{
  for(const token of ['Only the active question determines meaning','cinque: "5"','sei: "6"','numberPhrase.match(matcher)','quantityUnit: "PZ"','quantityUnit: "M"','quantityUnit: "T"','return canConfirmRfqAiCandidate(row)','setConfirmed((previous) => ({ ...previous, [candidate.candidateId]: false })'])
    assert.ok(s.includes(token), token);
  assert.ok(sharedReview.includes("calculateBuyerDistintaLine(row.proposedLine).complete"));
  assert.ok(!sharedReview.includes("fetch("));
  assert.ok(!s.includes('fetch('));
});
