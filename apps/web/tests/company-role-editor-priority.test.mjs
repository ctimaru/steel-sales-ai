import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const compiled = ts.transpileModule(
  readFileSync(new URL("../lib/company-role-editor-priority.ts", import.meta.url), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } },
).outputText;
const { getCompanyEditorPriorities, prioritizeCompanyEditorItems, getCompanyEditorCopy, getCompanyDeclaredActivities } = await import(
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


test("C.3 hybrid distributor + processor prioritizes both declared product activities", () => {
  const focus = getCompanyEditorPriorities([role("trader_distributor"), role("processor_service_provider", false)]);
  assert.deepEqual(focus.productRelationships.slice(0, 3), ["distributes", "processes", "stocks"]);
  assert.deepEqual(focus.facilityTypes, ["warehouse", "plant", "office"]);
  assert.deepEqual(focus.contactTypes.slice(0, 3), ["sales", "technical", "logistics"]);
  assert.equal(focus.newProductRelationship, "distributes", "secondary role cannot replace primary default");
  const mixed = [
    { id: 1, relationship_type: "stocks" },
    { id: 2, relationship_type: "uses" },
    { id: 3, relationship_type: "processes" },
    { id: 4, relationship_type: "distributes" },
  ];
  const sorted = prioritizeCompanyEditorItems(mixed, focus.productRelationships, (item) => item.relationship_type);
  assert.deepEqual(sorted.map((item) => item.id), [4, 3, 1, 2]);
  assert.equal(sorted.length, mixed.length);
});

test("C.3 declared activities describe all supported roles without duplicates or authorization changes", () => {
  const roles = [
    { key: "processor_service_provider", name: "Lavorazioni", is_primary: false },
    { key: "trader_distributor", name: "Commerciante", is_primary: true },
    { key: "processor_service_provider", name: "Lavorazioni bis", is_primary: false },
    { key: "future_role", name: "Ruolo futuro", is_primary: false },
  ];
  const original = JSON.stringify(roles);
  const activities = getCompanyDeclaredActivities(roles);
  assert.deepEqual(activities.map((activity) => activity.roleName), ["Commerciante", "Lavorazioni"]);
  assert.deepEqual(activities.map((activity) => activity.relationship), ["distributes", "processes"]);
  assert.deepEqual(activities.map((activity) => activity.isPrimary), [true, false]);
  assert.equal(JSON.stringify(roles), original);
  assert.deepEqual(getCompanyDeclaredActivities([{ key: "producer", name: "Produttore", is_primary: false }])
    .map((activity) => activity.isPrimary), [false], "a secondary-only role is never promoted");
});

test("C.2 all four primary roles supply explicit factual editor guidance and empty states", () => {
  const cases = [
    ["producer", /produci/, /famiglia prodotta/, /stabilimenti/, /ufficio commerciale/i],
    ["trader_distributor", /commercializzate/, /famiglia commercializzata/, /magazzini/, /vendite/i],
    ["processor_service_provider", /lavori/, /famiglia lavorata/, /lavorazioni/, /tecnico/i],
    ["end_user", /materiali/, /materiale utilizzato/, /operative/, /acquisti/i],
  ];
  for (const [roleKey, productIntro, productEmpty, facilitiesIntro, contactsEmpty] of cases) {
    const copy = getCompanyEditorCopy([role(roleKey)]);
    assert.match(copy.productsIntro, productIntro);
    assert.match(copy.productsEmpty, productEmpty);
    assert.match(copy.facilitiesIntro, facilitiesIntro);
    assert.match(copy.contactsEmpty, contactsEmpty);
    for (const key of ["productsIntro", "productsEmpty", "facilitiesIntro", "facilitiesEmpty", "marketsIntro", "marketsEmpty", "contactsIntro", "contactsEmpty"]) {
      assert.ok(copy[key].length > 20, roleKey + " missing guidance for " + key);
    }
  }
  assert.equal(getCompanyEditorCopy([]).productsIntro, getCompanyEditorCopy([role("producer", false)]).productsIntro);
  assert.notEqual(getCompanyEditorCopy([role("producer")]).productsIntro, getCompanyEditorCopy([role("end_user")]).productsIntro);
});

test("C.2/C.3 reuse a single governed editor per field, with contextual copy and hybrid hash links", () => {
  const page = readFileSync(new URL("../app/(italian)/(workspace)/network/manage/page.tsx", import.meta.url), "utf8");
  const products = readFileSync(new URL("../components/company-product-catalog.tsx", import.meta.url), "utf8");
  const facilities = readFileSync(new URL("../components/company-industrial-footprint.tsx", import.meta.url), "utf8");
  const markets = readFileSync(new URL("../components/company-markets-certifications.tsx", import.meta.url), "utf8");
  assert.match(page, /getCompanyEditorCopy\(state\.roles\)/);
  assert.match(page, /getCompanyDeclaredActivities\(state\.roles\)/);
  assert.match(page, /data-testid="company-hybrid-editor-guide"/);
  assert.match(page, /href="#products-add"/);
  assert.match(page, /description=\{editorCopy\.productsIntro\}/);
  assert.match(page, /description=\{editorCopy\.facilitiesIntro\}/);
  assert.match(page, /description=\{editorCopy\.marketsIntro\}/);
  assert.match(page, /description=\{editorCopy\.contactsIntro\}/);
  assert.match(page, /emptyMessage=\{editorCopy\.productsEmpty\}/);
  assert.match(page, /emptyMessage=\{editorCopy\.facilitiesEmpty\}/);
  assert.match(page, /emptyMessage=\{editorCopy\.marketsEmpty\}/);
  assert.match(page, /\{editorCopy\.contactsEmpty\}/);
  assert.match(products, /emptyMessage \?\?/);
  assert.match(facilities, /emptyMessage \?\?/);
  assert.match(markets, /emptyMessage \?\?/);
  assert.equal((page.match(/<CompanyCatalogueWorkspace\b/g) || []).length, 1);
  assert.equal((page.match(/id="products-add"/g) || []).length, 1);
  assert.equal((page.match(/action=\{setManagedCompanyProduct\}/g) || []).length, 2);
});
