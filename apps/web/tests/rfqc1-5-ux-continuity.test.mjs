import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const root = fileURLToPath(new URL("..", import.meta.url));
const chat = readFileSync(join(root, "components/rfqc1-chat-workspace.tsx"), "utf8");
const route = readFileSync(join(root, "app/(italian)/(workspace)/marketplace/rfq-hub/[rfqId]/page.tsx"), "utf8");
const decision = readFileSync(join(root, "components/commercial-offer-comparison.tsx"), "utf8");
const view = readFileSync(join(root, "lib/commercial-offer-view.ts"), "utf8");

test("RFQC1.5 shows a real line-by-line RFQH5 comparison alongside chat", () => {
  assert.match(chat, /<CommercialOfferDecisionSummary view=\{props\.offerDecisionView\}/);
  assert.match(decision, /Confronto offerte<\/h2>/);
  assert.match(decision, /numeric\(p\.eurT\)/);
  assert.match(decision, /p\.name/);
  assert.match(view, /summaryLinePrices/);
  assert.match(view, /o\.lines\.find/);
  assert.match(view, /l\.normalizedEurT/);
  assert.match(route, /offerDecisionView=\{offerDecisionView\}/);
  assert.match(route, /<RfqQuoteComparison decisionView=\{offerDecisionView\}/);
  assert.doesNotMatch(chat, /is_best_full_price|is_best_lead_time/);
  assert.doesNotMatch(chat, /showComparison \? "block" : "hidden"/);
});
test("RFQC1.5 keeps governed actions visible when PO requires attention", () => {
  assert.match(route, /open=\{isPreparation \|\| Boolean\(awardSnapshot\)/);
  assert.match(route, /<Rfqh13GovernancePanel/);
  assert.match(route, /<Rfqh9PurchaseOrderPanel/);
  assert.match(route, /<RfqDispatchPanel/);
});
test("RFQC1.5 has only one exact RFQ title H1 and no automatic send", () => {
  assert.match(chat, /<h1 className=/);
  // DISTINTA2: the route renders its own H1 only in the draft step-2 screen,
  // where the chat workspace (and its H1) is not rendered.
  const h1 = route.indexOf("<h1 className=");
  assert.equal(route.split("<h1 className=").length - 1, 1);
  assert.ok(h1 > route.indexOf("if (isPreparation && canExecuteCritical) {") && h1 < route.indexOf("<Rfqc1ChatWorkspace"));
  assert.doesNotMatch(chat, /postBuyerRfqNegotiation/);
  assert.match(route, /Gestione RFQ/);
});
