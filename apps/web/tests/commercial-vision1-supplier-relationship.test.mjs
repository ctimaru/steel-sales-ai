import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const { supplierRelationship, supplierResponseDuration, supplierHistoryCoverage } = await import("../lib/supplier-relationship.ts");
const { supplierBookFilter, supplierBookView, supplierBookHref } = await import("../lib/rfqhub-suppliers.ts");
const event = (id, sent_at, responded_at) => ({ rfq_id: id, sent_at, responded_at });
const t = hour => new Date(Date.UTC(2026, 11, 1, hour)).toISOString();

test("A5: drafts do not dilute response rates; one observation per sent request", () => {
  const events = [event("r1", t(0), t(4)), event("r1", t(1), t(8)), event("r2", t(3), null),
    event("r3", null, null), event("r4", null, t(5))];
  const result = supplierRelationship(events, true);
  assert.deepEqual(result, { sent: 2, responded: 1, ratePct: 50, meanHours: 4, lastResponseAt: t(8) });
});

test("A5: incomplete history is unknown, not zero", () => {
  assert.deepEqual(supplierRelationship([event("r1", t(0), t(1))], false),
    { sent: null, responded: null, ratePct: null, meanHours: null, lastResponseAt: null });
  assert.equal(supplierRelationship([event("r1", "invalid", null)], true).sent, null);
  assert.equal(supplierRelationship([event("r1", t(5), t(1))], true).ratePct, null);
  assert.equal(supplierRelationship([], true).ratePct, null);
  assert.equal(supplierRelationship([event("r1", t(0), null)], true).ratePct, 0);
  assert.equal(supplierRelationship([event("r1", t(0), null)], true).meanHours, null);
});

test("A5: response durations preserve immediate observations and absent values", () => {
  assert.equal(supplierResponseDuration(null), "—");
  assert.equal(supplierResponseDuration(0), "0 min");
  assert.equal(supplierResponseDuration(0.5), "30 min");
  assert.equal(supplierResponseDuration(6.5), "6,5 h");
  assert.equal(supplierResponseDuration(24), "1 gg");
});

test("A5: capped or contradictory supplier detail history cannot produce lifetime KPIs", () => {
  assert.equal(supplierHistoryCoverage([], 0), true);
  assert.equal(supplierHistoryCoverage([event("r1", t(0), null)], 2), false);
  assert.equal(supplierHistoryCoverage([event("r1", t(0), null)], undefined), false);
  const capped = Array.from({length: 50}, (_, i) => event(String(i), t(0), null));
  assert.equal(supplierHistoryCoverage(capped, 50), false);
  assert.equal(supplierHistoryCoverage([event("r1", t(0), null), event("r1", t(0), t(1))], 1), true);
});

test("A5: favorite view remains URL-addressable and searches authorized contact fields and groups", () => {
  const rows = [
    {key:"a", name:"Acciai", active:true, saved:true, preferred:true, fallbackEmail:null, tags:["S355"], networkChannel:null,
      contacts:[{full_name:"Rossi", email:"sales@example.test", phone:"0123456", role:"Vendite"}]},
    {key:"b", name:"Tubi", active:true, saved:false, preferred:false, fallbackEmail:null, tags:[], contacts:[], networkChannel:null},
  ];
  assert.equal(supplierBookView("preferiti"), "preferiti");
  assert.match(supplierBookHref("preferiti", "S355"), /vista=preferiti&q=S355/);
  assert.deepEqual(supplierBookFilter(rows, "preferiti", "s355").map(r => r.key), ["a"]);
  assert.deepEqual(supplierBookFilter(rows, "attivi", "01234").map(r => r.key), ["a"]);
  assert.deepEqual(supplierBookFilter(rows, "attivi", "vendite").map(r => r.key), ["a"]);
  assert.deepEqual(supplierBookFilter(rows, "preferiti", "tubi"), []);
});

test("A5: selected organization enforced before rendering; no new write routes", () => {
  const list = readFileSync(new URL("../app/(italian)/(workspace)/marketplace/suppliers/page.tsx", import.meta.url), "utf8");
  const detail = readFileSync(new URL("../app/(italian)/(workspace)/marketplace/suppliers/[profileId]/page.tsx", import.meta.url), "utf8");
  assert.match(list, /directoryItems\.filter\(p => p\.organization_id === organizationId\)/);
  assert.match(detail, /profile\.organization_id !== context\.organizationId/);
  assert.match(list, /canWriteOffice\(context\.role, context\.businessRole, "purchasing"\)/);
  assert.match(detail, /canWriteOffice\(context\.role, context\.businessRole, "purchasing"\)/);
  assert.match(list, /rfqHubReadComplete\(usageResult\)/);
  assert.match(detail, /supplierHistoryCoverage\(historyRows, summary\.rfq_count\)/);
  assert.match(list, /supplierRequestHref\(supplier\.networkCompanyId\)/);
  assert.match(detail, /supplierRequestHref\(profile\.supplier_network_company_id\)/);
  assert.doesNotMatch(list + detail, /service_role|createAdminClient|\.insert\(|\.update\(|\.delete\(/);
});
