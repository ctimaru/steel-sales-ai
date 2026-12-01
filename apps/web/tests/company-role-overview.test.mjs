import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

// The pure business projection is tested without importing Next.js or a database.
const compiled = ts.transpileModule(
  readFileSync(new URL("../lib/company-role-overview.ts", import.meta.url), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } },
).outputText;
const { buildCompanyRoleOverview } = await import(
  "data:text/javascript;base64," + Buffer.from(compiled).toString("base64")
);

function fixture(primaryKey = "producer") {
  return {
    roles: [
      { key: primaryKey, name: primaryKey, is_primary: true },
      { key: "trader_distributor", name: "Distributore", is_primary: false },
    ],
    products: [
      { key: "tubes", relationship_type: "produces" },
      { key: "tubes", relationship_type: "distributes" },
      { key: "tubes", relationship_type: "stocks" },
      { key: "profiles", relationship_type: "processes" },
      { key: "profiles", relationship_type: "uses" },
      { key: "tubes", relationship_type: "uses" },
    ],
    facilities: [
      { facility_type: "plant", capabilities: [{}, {}] },
      { facility_type: "warehouse", capabilities: [] },
    ],
    markets: [{}, {}],
    certifications: [{}],
    contacts: [{}, {}],
    inventory: { ready: true, items: [{ kind: "stock" }, { kind: "stock" }, { kind: "incoming" }] },
  };
}

function values(overview) {
  return Object.fromEntries(overview.metrics.map((metric) => [metric.key, metric.value]));
}

test("producer sees only produced families, declared plant and capabilities, plus second role", () => {
  const overview = buildCompanyRoleOverview(fixture());
  assert.equal(overview.roleKey, "producer");
  assert.deepEqual(values(overview), { produced: 1, plants: 1, capabilities: 2, certifications: 1 });
  assert.deepEqual(overview.secondaryRoleNames, ["Distributore"]);
  assert.deepEqual(overview.actions.map((action) => action.href), ["#products", "#facilities", "#certifications"]);
});

test("distributor sees only loaded stock/incoming positions and distinct commercial families", () => {
  const overview = buildCompanyRoleOverview(fixture("trader_distributor"));
  assert.deepEqual(values(overview), { distributed: 1, stock: 2, incoming: 1, facilities: 2 });
  assert.ok(overview.inventoryLimited);
  assert.equal(overview.metrics.length, 4);
  assert.deepEqual(overview.actions.map((action) => action.href), ["#stock", "#products", "#facilities"]);
});

test("unavailable stock is not shown as zero, while other declared data remains", () => {
  const sample = fixture("trader_distributor");
  sample.inventory = { ready: false, items: [] };
  const overview = buildCompanyRoleOverview(sample);
  assert.equal(values(overview).stock, null);
  assert.equal(values(overview).incoming, null);
  assert.equal(values(overview).facilities, 2);
});

test("processor shows only declared service-family and facility capabilities, not imagined machinery", () => {
  const overview = buildCompanyRoleOverview(fixture("processor_service_provider"));
  assert.deepEqual(values(overview), { capabilities: 2, facilities: 2, processed: 1, markets: 2 });
  assert.deepEqual(overview.actions.map((action) => action.href), ["#facilities", "#products", "#markets"]);
});

test("end user counts only explicitly used families and exposes no inferred procurement", () => {
  const overview = buildCompanyRoleOverview(fixture("end_user"));
  assert.deepEqual(values(overview), { uses: 2, markets: 2, facilities: 2, contacts: 2 });
  assert.match(overview.description, /non vengono dedotte/);
  assert.deepEqual(overview.actions.map((action) => action.href), ["#products", "#markets", "#inquiries"]);
});

test("unselected or unfamiliar primary role has a neutral view without hiding other industrial roles", () => {
  const sample = fixture("unknown_role");
  sample.roles = [{ key: "trader_distributor", name: "Distributore", is_primary: false }];
  const neutral = buildCompanyRoleOverview(sample);
  assert.equal(neutral.roleKey, "");
  assert.equal(neutral.primaryRoleName, null);
  assert.deepEqual(neutral.secondaryRoleNames, ["Distributore"]);
  assert.deepEqual(values(neutral), { products: 2, facilities: 2, markets: 2, certifications: 1 });
  assert.equal(neutral.actions[0].href, "#positioning");
  const unknown = buildCompanyRoleOverview(fixture("future_role"));
  assert.equal(unknown.roleKey, "future_role");
  assert.equal(unknown.title, "Panoramica aziendale");
  assert.equal(unknown.actions[0].href, "#positioning");
});

test("snapshot projections do not mutate source records or invent quantity totals", () => {
  const data = fixture();
  const original = JSON.stringify(data);
  const output = buildCompanyRoleOverview(data);
  assert.equal(JSON.stringify(data), original);
  assert.ok(output.metrics.every((metric) => typeof metric.value === "number"));
  assert.ok(output.metrics.every((metric) => /^#/.test(metric.href)));
});


test("industrial navigation prioritizes declared roles without removing any panel or breaking neutral fallback", async () => {
  const navigation = readFileSync(new URL("../components/company-workspace-navigation.tsx", import.meta.url), "utf8");
  const start = navigation.indexOf("export const companyWorkspaceSections");
  const end = navigation.indexOf("function sectionFromHash");
  assert.ok(start >= 0 && end > start, "role ordering must be a pure mapping");
  const pureNavigation = ts.transpileModule(navigation.slice(start, end), {
    compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const { companyWorkspaceSections, orderedCompanyWorkspaceSections } = await import(
    "data:text/javascript;base64," + Buffer.from(pureNavigation).toString("base64")
  );
  const ids = companyWorkspaceSections.map((section) => section.id);
  for (const [role, preferred] of [
    ["producer", "products"],
    ["trader_distributor", "stock"],
    ["processor_service_provider", "facilities"],
    ["end_user", "inquiries"],
  ]) {
    const ordered = orderedCompanyWorkspaceSections(role);
    assert.deepEqual(ordered.slice(0, 3).map((section) => section.id), ["summary", "overview", "positioning"]);
    assert.deepEqual(new Set(ordered.map((section) => section.id)), new Set(ids));
    // Priorities apply inside each existing sidebar group, keeping all grouped panels.
    const group = ordered.find((section) => section.id === preferred)?.group;
    assert.equal(ordered.find((section) => section.group === group && !["summary", "overview", "positioning"].includes(section.id))?.id, preferred);
  }
  assert.deepEqual(orderedCompanyWorkspaceSections("unexpected").map((section) => section.id), ids);
  assert.deepEqual(orderedCompanyWorkspaceSections().map((section) => section.id), ids);
  assert.match(navigation, /companyWorkspaceSections\.map\(\(section\) =>/);
  assert.match(navigation, /min-h-11[\s\S]*lg:min-h-9/);
});
