import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { canChangeSalesRdoAssignee, salesRdoInput } from "../lib/sales-rdo-intake.ts";

const a = "10000000-0000-4000-8000-000000000001";
const b = "10000000-0000-4000-8000-000000000002";
const c = "10000000-0000-4000-8000-000000000003";
function intake(change = {}) {
  const values = { request_id: a, company_id: b, assignee: "", channel: "phone", title: " Tubi per commessa ", note: " 40 pezzi, data da concordare ", ...change };
  const form = new FormData();
  for (const [k, v] of Object.entries(values)) form.set(k, v);
  return form;
}

test("manual intake validates canonical identifiers, channel, and bounded business text", () => {
  assert.deepEqual(salesRdoInput(intake()), {
    id: a, companyId: b, assignee: null, title: "Tubi per commessa",
    notes: "Canale di ricezione: Telefono\n\n40 pezzi, data da concordare",
  });
  assert.equal(salesRdoInput(intake({ assignee: c }))?.assignee, c);
  for (const bad of [{ company_id: "other" }, { channel: "__proto__" }, { request_id: "" }, { assignee: "other" },
    { title: "x".repeat(81) }, { note: "x".repeat(2001) }, { note: " " }]) {
    assert.equal(salesRdoInput(intake(bad)), null);
  }
});

test("sales staff may claim and release their own requests; only admins may reassign colleagues", () => {
  const action = (assignedTo, nextAssignee, admin = false) => canChangeSalesRdoAssignee({ actorId: a, assignedTo, nextAssignee, admin });
  assert.equal(action(null, a), true);
  assert.equal(action(a, null), true);
  assert.equal(action(b, a), false);
  assert.equal(action(null, b), false);
  assert.equal(action(a, b), false);
  assert.equal(action(b, c, true), true);
});

test("entry and mutations stay in sales, scope to the authenticated tenant and compare before changing assignment", () => {
  const actions = readFileSync(new URL("../app/(italian)/(workspace)/commercial/nuova-rdo/actions.ts", import.meta.url), "utf8");
  const home = readFileSync(new URL("../app/(italian)/(workspace)/commercial/page.tsx", import.meta.url), "utf8");
  assert.match(home, /canManageSalesRdo\(context\)[\s\S]*?data-testid="sales-rdo-new-link"/);
  assert.match(actions, /record = \{[\s\S]*organization_id: ctx.organizationId, owner_id: ctx.userId/);
  assert.match(actions, /eq\("organization_id", ctx.organizationId\)\.eq\("id", input.companyId\)/);
  assert.match(actions, /update.is\("assigned_to_user_id", null\) : update.eq\("assigned_to_user_id", before\)/);
  assert.match(actions, /error\?\.code === "23505"[\s\S]*eq\("created_by_user_id", ctx.userId\)/);
  assert.doesNotMatch(actions, /service_role|createAdminClient|\.upsert\(|dispatch|sendEmail/);
});
