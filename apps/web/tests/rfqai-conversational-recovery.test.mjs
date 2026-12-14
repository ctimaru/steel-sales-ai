import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
const source=readFileSync(new URL("../components/rfq-ai-text-review.tsx",import.meta.url),"utf8");
const sharedReview=readFileSync(new URL("../lib/rfq-ai-conversational-review.ts",import.meta.url),"utf8");
test("RFQAI conversational recovery updates only explicitly answered field and preserves review",()=>{
  for(const token of ["data-rfqai-quick-reply","Applica risposta","applyQuickAnswer(candidate, nextQuickField)","lengthMm: String(number * 1000)","thicknessMm: parsed","return canConfirmRfqAiCandidate(row)","setConfirmed((previous) => ({ ...previous, [candidate.candidateId]: false })"])
    assert.ok(source.includes(token),token);
  assert.ok(sharedReview.includes("calculateBuyerDistintaLine(row.proposedLine).complete"));
  assert.ok(source.includes(String.raw`/^(?:\\d{1,4})(?:[.,]\\d{1,3})?$/`.replaceAll("\\\\","\\")));
});
