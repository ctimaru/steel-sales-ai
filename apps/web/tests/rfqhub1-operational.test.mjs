import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { rfqHubRowState } from "../lib/rfq-hub-rows.ts";
import {
  rfqHubOperationalRow,
  rfqHubOperationalSummary,
  rfqHubReadComplete,
} from "../lib/rfq-hub-operational.ts";

const NOW = Date.parse("2026-12-10T12:00:00Z");
const DAY = 24 * 60 * 60 * 1000;
const date = (delta) => new Date(NOW + delta).toISOString();
const facts = (over = {}) => ({
  campaign: null, previousCount: 0, supplierCount: 0, respondedCount: 0,
  orderStatus: null, attention: null, archived: false, ...over,
});
const campaign = (status, due_at = null) => ({
  id: "synthetic-rfq", status, due_at, created_at: date(-DAY),
});
const row = (f, complete = true, canOperate = true) =>
  rfqHubOperationalRow(f, rfqHubRowState(f), complete, canOperate, NOW);

test("A3: reads with no error are still incomplete when results are truncated", () => {
  assert.equal(rfqHubReadComplete({ data: [], count: 0, error: null }), true);
  assert.equal(rfqHubReadComplete({ data: [1, 2], count: 2, error: null }), true);
  assert.equal(rfqHubReadComplete({ data: [1, 2], count: 3, error: null }), false);
  assert.equal(rfqHubReadComplete({ data: [], count: null, error: null }), false);
  assert.equal(rfqHubReadComplete({ data: null, count: 0, error: null }), false);
  assert.equal(rfqHubReadComplete({ data: [], count: 0, error: new Error("read") }), false);
});

test("A3: preparation follows canonical RFQ stages; action labels never dispatch", () => {
  assert.equal(row(facts()).needsSuppliers, true);
  const draft = row(facts({ campaign: campaign("draft") }));
  assert.equal(draft.needsSuppliers, true);
  assert.equal(draft.action, "Scegli fornitori");
  const ready = row(facts({ campaign: campaign("ready"), supplierCount: 2 }));
  assert.equal(ready.toSend, true);
  assert.equal(ready.action, "Prepara invio");
  assert.equal(ready.needsSuppliers, false);
  assert.equal(row(facts({ campaign: campaign("ready"), supplierCount: 2 }), true, false).action, "Apri");
  assert.equal(row(facts({ campaign: campaign("awarded") })).action, "Consulta ordine");
});

test("A3: offers count requests with at least one current submitted response, not suppliers", () => {
  const collecting = facts({ campaign: campaign("collecting", date(DAY)), supplierCount: 4, respondedCount: 2 });
  assert.equal(row(collecting).hasOffers, true);
  assert.equal(row(collecting).action, "Confronta offerte");
  assert.equal(row({ ...collecting, respondedCount: 0 }).action, "Segui risposte");
  assert.equal(row({ ...collecting, campaign: campaign("awarded") }).hasOffers, false);
  assert.equal(row({ ...collecting, archived: true }).hasOffers, false);
});

test("A3: deadlines use the same instant, rolling seven days, and only open RFQs", () => {
  const project = (status, due) => row(facts({ campaign: campaign(status, due) })).deadline;
  assert.equal(project("collecting", date(-1)), "overdue");
  assert.equal(project("collecting", date(0)), "overdue");
  assert.equal(project("collecting", date(1)), "upcoming");
  assert.equal(project("launched", date(7 * DAY)), "upcoming");
  assert.equal(project("collecting", date(7 * DAY + 1)), "later");
  assert.equal(project("ready", date(-DAY)), "none");
  assert.equal(project("closed", date(-DAY)), "none");
  assert.equal(project("collecting", "invalid-date"), "unknown");
  assert.equal(project("collecting", null), "none");
});

test("A3: urgent queue evidence is surfaced, but archives and failed reads stay neutral", () => {
  const f = facts({ campaign: campaign("collecting"), attention: { urgent: true, label: "Alcuni invii non sono partiti" } });
  assert.equal(row(f).priority, true);
  assert.equal(row(f).action, "Verifica attività");
  assert.equal(row({ ...f, archived: true }).priority, false);
  assert.equal(row(f, false).action, "Apri");
  assert.equal(row(f, false).priority, false);
  assert.equal(row(f, false).deadline, "unknown");
  assert.equal(row(f, true, false).action, "Apri");
});

test("A3: page indicators never duplicate offer counts or replace unknown with zero", () => {
  const visible = [
    row(facts()),
    row(facts({ campaign: campaign("ready"), supplierCount: 1 })),
    row(facts({ campaign: campaign("launched", date(DAY)), supplierCount: 4, respondedCount: 3 })),
    row(facts({ campaign: campaign("collecting", date(-DAY)), supplierCount: 1 })),
    row(facts({ campaign: campaign("collecting", date(-DAY)), archived: true })),
  ];
  assert.deepEqual(rfqHubOperationalSummary(visible, true),
    { needsSuppliers: 1, toSend: 1, withOffers: 1, upcoming: 1, overdue: 1 });
  assert.deepEqual(rfqHubOperationalSummary([], true),
    { needsSuppliers: 0, toSend: 0, withOffers: 0, upcoming: 0, overdue: 0 });
  assert.deepEqual(rfqHubOperationalSummary(visible, false),
    { needsSuppliers: null, toSend: null, withOffers: null, upcoming: null, overdue: null });
  const uncertain = row(facts({ campaign: campaign("collecting", "invalid") }));
  assert.equal(rfqHubOperationalSummary([...visible, uncertain], true).overdue, null);
});

test("A3: page reads existing scoped sources and uses only existing action destinations", () => {
  const page = readFileSync(new URL("../app/(italian)/(workspace)/marketplace/rfq-hub/page.tsx", import.meta.url), "utf8");
  assert.match(page, /canWriteOffice\(context\.role, context\.businessRole, "purchasing"\)/);
  assert.match(page, /eq\("organization_id", organizationId\)/);
  assert.match(page, /loadPurchasingAttention\(supabase, organizationId\)/);
  assert.match(page, /rfqHubOperationalSummary\(worklistRows\.map/);
  assert.match(page, /data-testid="rfq-hub-operational-summary"/);
  assert.match(page, /in questa pagina/);
  assert.match(page, /metric\.value \?\? "—"/);
  assert.match(page, /rfqHubReadComplete\(campaignResult\)/);
  assert.match(page, /\[suppliersResult, quotesResult, ordersResult\]\.every\(rfqHubReadComplete\)/);
  assert.match(page, /attentionViewUnavailable \?/);
  assert.match(page, /\{operational\.action\}<\/Link>/);
  assert.match(page, /state\.target === "step3"/);
  assert.match(page, /"\?passo=invia"/);
  assert.match(page, /complete && owner && canOperate && !distinta\.archived_at/);
  assert.doesNotMatch(page, /autoDispatch|issuePurchaseOrder|launchCampaign|createAdminClient|service_role/);
});
