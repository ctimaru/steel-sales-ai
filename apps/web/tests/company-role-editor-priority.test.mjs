import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const compiled = ts.transpileModule(
  readFileSync(new URL("../lib/company-role-editor-priority.ts", import.meta.url), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } },
).outputText;
const { getCompanyEditorPriorities, prioritizeCompanyEditorItems } = await import(
  "data:text/javascript;base64," + Buffer.from(compiled).toString("base64")
);

const role = (key, is_primary = true) => ({ key, is_primary });

test("C.1 prioritizes explicitly declared primary industrial role, not the user RBAC role", () => {
  const cases = [
    ["producer", "produces", "plant", "sales", true],
    ["trader_distributor", "distributes", "warehouse", "sales", false],
    ["processor_service_provider", "processes", "plant", "technical", false],
    ["end_user", "uses", "plant", "purchasing", false],
  ];
  for (const [key, relationship, facility, contact, catalogue] of cases) {
    const focus = getCompanyEditorPriorities([role(key)]);
    assert.equal(focus.primaryRole, key);
    assert.equal(focus.newProductRelationship, relationship);
    assert.equal(focus.productRelationships[0], relationship);
    assert.equal(focus.facilityTypes[0], facility);
    assert.equal(focus.newContactType, contact);
    assert.equal(focus.contactTypes[0], contact);
    assert.equal(focus.catalogueFirst, catalogue);
  }
});

test("C.1 preserves neutral defaults if primary is missing or unknown, even with secondary roles", () => {
  for (const roles of [[], [role("producer", false)], [role("future_role")], [role("end_user", false), role("producer", false)]]) {
    const focus = getCompanyEditorPriorities(roles);
    assert.equal(focus.primaryRole, null);
    assert.equal(focus.newProductRelationship, "distributes");
    assert.equal(focus.newContactType, "general");
    assert.equal(focus.catalogueFirst, false);
  }
});

test("C.1 hybrid businesses retain every product, with only the primary relationship prioritized", () => {
  const inputs = [
    { id: "buyer", relationship_type: "uses" },
    { id: "cut", relationship_type: "processes" },
    { id: "sale", relationship_type: "distributes" },
    { id: "sale2", relationship_type: "distributes" },
    { id: "unknown", relationship_type: "future" },
  ];
  const before = JSON.stringify(inputs);
  const focus = getCompanyEditorPriorities([role("trader_distributor"), role("processor_service_provider", false)]);
  const sorted = prioritizeCompanyEditorItems(inputs, focus.productRelationships, (item) => item.relationship_type);
  assert.deepEqual(sorted.map((item) => item.id), ["sale", "sale2", "cut", "buyer", "unknown"]);
  assert.equal(JSON.stringify(inputs), before, "sorting may not mutate the source RPC payload");
  assert.notStrictEqual(sorted, inputs);
  assert.deepEqual(new Set(sorted.map((item) => item.id)), new Set(inputs.map((item) => item.id)));
});

test("C.1 orders existing sites and contacts without assigning fabricated capabilities", () => {
  const sites = [
    { id: "plant", facility_type: "plant", capabilities: [{ key: "welding_fabrication" }] },
    { id: "other", facility_type: "unknown_site", capabilities: [] },
    { id: "warehouse", facility_type: " warehouse ", capabilities: [] },
  ];
  const contacts = [
    { id: "sales", contact_type: "sales" },
    { id: "purchasing", contact_type: "purchasing" },
    { id: "general", contact_type: "general" },
  ];
  const distributor = getCompanyEditorPriorities([role("trader_distributor")]);
  const buyer = getCompanyEditorPriorities([role("end_user")]);
  assert.deepEqual(
    prioritizeCompanyEditorItems(sites, distributor.facilityTypes, (item) => item.facility_type).map((x) => x.id),
    ["warehouse", "plant", "other"],
  );
  assert.equal(sites[0].capabilities.length, 1);
  assert.deepEqual(
    prioritizeCompanyEditorItems(contacts, buyer.contactTypes, (item) => item.contact_type).map((x) => x.id),
    ["purchasing", "general", "sales"],
  );
});

test("C.1 existing workspace uses sorted views and the original governed forms", () => {
  const page = readFileSync(new URL("../app/(italian)/(workspace)/network/manage/page.tsx", import.meta.url), "utf8");
  const catalogue = readFileSync(new URL("../components/company-product-catalog.tsx", import.meta.url), "utf8");
  const footprint = readFileSync(new URL("../components/company-industrial-footprint.tsx", import.meta.url), "utf8");
  assert.match(page, /getCompanyEditorPriorities\(state\.roles\)/);
  assert.match(page, /editorProducts\.map\(\(product\) =>/);
  assert.match(page, /editorFacilities\.map\(\(facility\) =>/);
  assert.match(page, /editorContacts\.map\(\(contact\) =>/);
  assert.match(page, /defaultValue=\{editorPriorities\.newProductRelationship\}/);
  assert.match(page, /defaultValue=\{editorPriorities\.newContactType\}/);
  assert.match(page, /editorPriorities\.catalogueFirst \? catalogueEditor : null/);
  assert.match(page, /!editorPriorities\.catalogueFirst \? catalogueEditor : null/);
  assert.match(page, /action=\{setManagedCompanyProduct\}/);
  assert.match(page, /action=\{upsertManagedFacility\}/);
  assert.match(page, /action=\{upsertManagedPublicContact\}/);
  assert.match(catalogue, /products = state\.products/);
  assert.match(footprint, /facilities = state\.facilities/);
});
