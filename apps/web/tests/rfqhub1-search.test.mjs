import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  parseProcurementCriteria, procurementNeedsIndex, procurementHref,
  procurementNormalize, procurementMatchesText, procurementMatchesStage,
  procurementSortRows, procurementPage, RFQ_HUB_SEARCH_LIMIT,
} from "../lib/rfq-hub-search.ts";
import { rfqHubRowState } from "../lib/rfq-hub-rows.ts";
import { rfqHubOperationalRow } from "../lib/rfq-hub-operational.ts";

const now = Date.parse("2026-12-10T12:00:00Z");
const at = (hours) => new Date(now + hours * 3600000).toISOString();
function item(id, status, extra = {}) {
  const { createdAt = at(-Number(id)), due = null, ...over } = extra;
  const campaign = status ? { id, status, due_at: due, created_at: createdAt } : null;
  const facts = { campaign, previousCount: 0, supplierCount: 0, respondedCount: 0,
    orderStatus: null, attention: null, archived: false, ...over };
  return { distinta: { id: String(id), title: "RDO " + id, created_at: createdAt }, campaign, facts,
    complete: true, operational: rfqHubOperationalRow(facts, rfqHubRowState(facts), true, true, now) };
}

test("A4: validate typed criteria and ignore unsupported scope, stage and order values", () => {
  const invalid = parseProcurementCriteria({ q: ["x"], stato: "select *", ordine: "fake", campo: "anything" }, "attive");
  assert.deepEqual(invalid, { query: "", filter: "", sort: "data", field: "all" });
  assert.equal(procurementNeedsIndex(invalid), false);
  assert.deepEqual(parseProcurementCriteria({ q: "  S355  ", stato: "offerte", ordine: "scadenza" }, "archiviate"),
    { query: "S355", filter: "", sort: "data", field: "all" });
  assert.equal(parseProcurementCriteria({ q: "a".repeat(90) }, "attive").query.length, 80);
});

test("A4: preserve validated filters and page in URL; name-only fallback stays on the basic paginated query", () => {
  const criteria = parseProcurementCriteria({ q: "100 × 100 × 4", stato: "offerte", ordine: "priorita" }, "attive");
  const url = new URL(procurementHref("da-gestire", criteria, 2), "https://example.invalid");
  assert.deepEqual(Object.fromEntries(url.searchParams), { vista: "da-gestire", q: "100 × 100 × 4", stato: "offerte", ordine: "priorita", page: "2" });
  assert.equal(procurementNeedsIndex(criteria), true);
  assert.equal(procurementNeedsIndex(parseProcurementCriteria({ q: "RDO", campo: "nome" }, "attive")), false);
  assert.equal(procurementHref("archiviate", criteria), "/rfq-hub?vista=archiviate&q=100+%C3%97+100+%C3%97+4");
});

test("A4: search uses references, all material lines and current supplier names, with normalized dimensions", () => {
  const fields = ["RDO 2026/0042", "Tubo quadro 100 × 100 × 4 mm EN 10219 S355", "Tubo tondo 168,3 × 6,3", "Acciaì Nord"];
  assert.equal(procurementNormalize("168,3 × 6,3"), "168.3x6.3");
  assert.equal(procurementMatchesText(fields, "RDO 2026/0042"), true);
  assert.equal(procurementMatchesText(fields, "S355 EN10219 100x100x4"), true);
  assert.equal(procurementMatchesText(fields, "acciai nord 168.3x6.3"), true);
  assert.equal(procurementMatchesText(fields, "100x100x40"), false);
  assert.equal(procurementMatchesText(["RHS 100x100x40"], "100x100x4"), false);
  assert.equal(procurementMatchesText(fields, "%"), false);
  assert.equal(procurementMatchesText(fields, "non disponibile"), false);
});

test("A4: filters follow canonical latest-RFQ status, not a heuristic on a label", () => {
  const draft = item("1", null);
  const ready = item("2", "ready", { supplierCount: 1 });
  const waiting = item("3", "collecting", { supplierCount: 1, due: at(1) });
  const offers = item("4", "collecting", { supplierCount: 2, respondedCount: 1, due: at(-1) });
  const awarded = item("5", "awarded", { supplierCount: 1, respondedCount: 1 });
  assert.equal(procurementMatchesStage(draft, "fornitori"), true);
  assert.equal(procurementMatchesStage(ready, "da-inviare"), true);
  assert.equal(procurementMatchesStage(waiting, "in-attesa"), true);
  assert.equal(procurementMatchesStage(waiting, "scadenze"), true);
  assert.equal(procurementMatchesStage(offers, "offerte"), true);
  assert.equal(procurementMatchesStage(offers, "scadute"), true);
  assert.equal(procurementMatchesStage(awarded, "offerte"), false);
  assert.equal(procurementMatchesStage(awarded, "aggiudicate"), true);
  assert.equal(procurementMatchesStage(item("6", "cancelled"), "chiuse"), true);
  assert.equal(procurementMatchesStage({ ...offers, complete: false }, "offerte"), false);
  assert.equal(procurementMatchesStage(item("7", "collecting", { archived: true, respondedCount: 1 }), "offerte"), false);
});

test("A4: sort the complete candidate set before slicing, including old urgent rows", () => {
  const newest = Array.from({ length: 28 }, (_, i) => item(String(i + 1), "ready", { supplierCount: 1 }));
  const urgent = item("90", "collecting", { attention: { urgent: true, label: "Verifica" }, due: at(20) });
  const overdue = item("91", "collecting", { due: at(-1) });
  const future = item("92", "collecting", { due: at(10) });
  const rows = [...newest, urgent, overdue, future];
  const byPriority = procurementPage(procurementSortRows(rows, "priorita"), 1, 25);
  assert.equal(byPriority.rows[0].distinta.id, "90");
  assert.equal(byPriority.rows[1].distinta.id, "91");
  const byDeadline = procurementPage(procurementSortRows(rows, "scadenza"), 1, 25);
  assert.equal(byDeadline.rows[0].distinta.id, "91");
  assert.equal(byDeadline.rows[1].distinta.id, "92");
  assert.equal(procurementPage(procurementSortRows(rows, "data"), 1, 25).rows[0].distinta.id, "1");
  assert.equal(procurementPage(procurementSortRows(rows, "data"), 99, 25).page, 2);
  assert.equal(procurementPage([], 9, 25).total, 0);
});

test("A4: related reads remain tenant scoped, search is bounded and fails closed before pagination", () => {
  const source = readFileSync(new URL("../app/(italian)/(workspace)/marketplace/rfq-hub/page.tsx", import.meta.url), "utf8");
  assert.equal(RFQ_HUB_SEARCH_LIMIT, 200);
  assert.match(source, /request\.range\(0, RFQ_HUB_SEARCH_LIMIT - 1\)/);
  assert.match(source, /rfqHubReadComplete\(result\)/);
  assert.match(source, /if \(!fullText\) lines = lines\.lte\("line_position", 2\)/);
  assert.match(source, /standard_code,grade_code/);
  assert.match(source, /searchDataComplete/);
  assert.match(source, /procurementPage\(procurementSortRows\(matches, criteria\.sort\)/);
  assert.match(source, /data-testid="rfq-hub-search-unavailable"/);
  assert.match(source, /data-testid="rfq-hub-offers-shortcut"/);
  assert.match(source, /procurementHref\(view, criteria, page \+ 1\)/);
  assert.equal((source.match(/\.eq\("organization_id", organizationId\)/g) || []).length, 4);
  assert.doesNotMatch(source, /service_role|createAdminClient|autoDispatch|issuePurchaseOrder|launchCampaign/);
});
