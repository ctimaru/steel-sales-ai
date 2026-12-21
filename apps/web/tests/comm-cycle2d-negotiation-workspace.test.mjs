// COMM-CYCLE2.D — customer negotiation workspace (pure timeline + static contracts).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  buildNegotiationTimeline,
  negotiationDeadlines,
  offerRevisionSummaries,
} from "../lib/commercial-negotiation-workspace.ts";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

test("timeline: etichette IT e follow-up da changes", () => {
  const rows = buildNegotiationTimeline([
    {
      id: "a",
      action: "negotiation_note",
      note: "Richiesta sconto",
      created_at: "2026-12-20T09:00:00Z",
      changes: [{ field: "follow_up_at", value: "2026-12-22T12:00:00Z" }],
    },
    { id: "b", action: "offer_sent", note: null, created_at: "2026-12-19T09:00:00Z" },
  ]);
  assert.equal(rows[0].label, "Nota interna");
  assert.equal(rows[0].detail, "Richiesta sconto");
  assert.ok(rows[0].followUpAt?.startsWith("2026-12-22"));
  assert.equal(rows[1].label, "Offerta inviata");
});

test("scadenze: richiesta, validità offerta, follow-up ordinati", () => {
  const hints = negotiationDeadlines({
    requestDueAt: "2026-12-25",
    offerValidUntil: "2026-12-21",
    followUps: ["2026-12-22T10:00:00Z"],
    now: Date.parse("2026-12-20T12:00:00Z"),
  });
  assert.deepEqual(hints.map((h) => h.label), ["Validità offerta", "Follow-up trattativa", "Scadenza richiesta"]);
  assert.equal(hints[0].urgent, true);
});

test("revisioni offerta: ordine decrescente per revision_no", () => {
  const list = offerRevisionSummaries([
    { id: "1", revision_no: 1, status: "draft", valid_until: null, created_at: null },
    { id: "2", revision_no: 3, status: "sent", valid_until: "2026-12-30", created_at: null },
  ]);
  assert.equal(list[0].revision, 3);
  assert.equal(list[0].status, "sent");
});

test("contratti: RPC append-only, UI sulla pagina RFQ, gate P0", () => {
  const migration = read("../../../supabase/migrations/20261220103000_comm_cycle2d_negotiation_log.sql");
  assert.match(migration, /negotiation_note/);
  assert.match(migration, /security definer/);
  assert.match(migration, /revoke all on function public\.comm_cycle2d_log/);
  const actions = read("../app/(italian)/(workspace)/commercial/cycle2d-actions.ts");
  assert.match(actions, /db\.rpc\("comm_cycle2d_log"/);
  assert.doesNotMatch(actions, /from\("comm_deal_events"\)\.insert/);
  const page = read("../app/(italian)/(workspace)/rfqs/[id]/page.tsx");
  assert.match(page, /CommercialCustomerNegotiationWorkspace/);
  assert.match(page, /commercial-rfq-detail-stack/);
  const workspace = read("../components/commercial-customer-negotiation-workspace.tsx");
  assert.match(workspace, /comm_deal_events/);
  assert.match(workspace, /CommercialDealCycleActions/);
  assert.match(workspace, /data-testid="commercial-negotiation-workspace"/);
  assert.match(workspace, /commercial-premium\.module\.css/);
  assert.match(read("../components/commercial-negotiation-note-form.tsx"), /formCard/);
  const cycleActions = read("../app/(italian)/(workspace)/commercial/cycle-actions.ts");
  assert.match(cycleActions, /appRoutes\.commercial\.rfq\(recordId\)/);
  const acceptance = read("../../../supabase/tests/comm_cycle2d_negotiation_log.sql");
  assert.match(acceptance, /comm_cycle2d_log/);
  const smoke = read("../tests/ops1-production-commercial-smoke.mjs");
  assert.match(smoke, /OPS1_SMOKE_CONFIRM/);
  assert.match(smoke, /commercial-negotiation-workspace/);
  const gate = read("../../../.github/workflows/p0-required-gate.yml");
  assert.match(gate, /comm_cycle2d_negotiation_log\.sql/);
  const flow1 = read("../../../.github/workflows/product-flow1-e2e.yml");
  assert.match(flow1, /20261220103000_comm_cycle2d_negotiation_log\.sql/);
});

test("smoke: due scritture sintetiche distinte e readback dopo un reload", () => {
  const smoke = read("../tests/ops1-production-commercial-smoke.mjs");
  assert.match(smoke, /I_APPROVE_OPS1_SYNTHETIC_NOTE_AND_COUNTER/);
  assert.match(smoke, /pendingMarker = null; \/\/ No retry/);
  assert.match(smoke, /request\.postData\(\)\?\.includes\(pendingMarker\)/);
  assert.match(smoke, /noteMarker = .*NOTE/);
  assert.match(smoke, /counterMarker = .*COUNTER/);
  const afterReload = smoke.split("await page.reload(")[1];
  assert.ok(afterReload);
  assert.match(afterReload, /await verifyEntry\(noteMarker, "Nota interna"\)/);
  assert.match(afterReload, /await verifyEntry\(counterMarker, "Controproposta"\)/);
  assert.match(afterReload, /assert\.equal\(allowedServerActions, 2/);
});
