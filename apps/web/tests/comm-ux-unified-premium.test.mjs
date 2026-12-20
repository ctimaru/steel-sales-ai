// COMM-UX unified — shared premium surfaces across commercial workspace.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

test("commercial-premium module wired on desk, RFQ, offer and clients", () => {
  const modulePath = "../components/commercial-premium.module.css";
  assert.match(read(modulePath), /\.workspacePanel/);
  assert.match(read(modulePath), /\.listSurface/);
  assert.match(read(modulePath), /\.pageHeaderBar/);
  for (const file of [
    "../components/commercial-deals-desk.tsx",
    "../components/commercial-customer-negotiation-workspace.tsx",
    "../components/commercial-negotiation-note-form.tsx",
    "../components/commercial-customer-offer-editor.tsx",
    "../components/commercial-sales-cycle-panel.tsx",
    "../app/(italian)/(workspace)/customers/page.tsx",
    "../app/(italian)/(workspace)/customers/[companyId]/page.tsx",
    "../app/(italian)/(workspace)/commercial/analysis/page.tsx",
    "../components/commercial-section-header.tsx",
  ]) {
    assert.match(read(file), /commercial-premium\.module\.css/);
  }
  assert.match(read("../app/(italian)/(workspace)/commercial/analysis/page.tsx"), /CommercialSectionHeader/);
  assert.match(read("../app/(italian)/(workspace)/commercial/analysis/page.tsx"), /commercial-analysis-hub/);
});

test("analysis hub satellites use CommercialAnalysisSatelliteShell", () => {
  const shell = "../components/commercial-analysis-satellite-shell.tsx";
  assert.match(read(shell), /CommercialSectionHeader/);
  const satellites = [
    "../app/(italian)/(workspace)/commercial/price-intelligence/page.tsx",
    "../app/(italian)/(workspace)/commercial/products/page.tsx",
    "../app/(italian)/(workspace)/commercial/market-intelligence/page.tsx",
    "../app/(italian)/(workspace)/commercial/explorer/page.tsx",
    "../app/(italian)/(workspace)/commercial/demand/page.tsx",
    "../app/(italian)/(workspace)/commercial/reengagement/page.tsx",
    "../app/(italian)/(workspace)/commercial/conversion/page.tsx",
    "../app/(italian)/(workspace)/commercial/conversion/relationships/page.tsx",
  ];
  for (const file of satellites) {
    assert.match(read(file), /CommercialAnalysisSatelliteShell/);
    assert.match(read(file), /commercial-analysis-satellite-/);
  }
});

test("A3–A4–B1 commercial mobile desk, offer editor and entity simplification", () => {
  const css = read("../components/commercial-premium.module.css");
  assert.match(css, /\.dealRowMobileCard/);
  assert.match(css, /\.dealListMobileCanvas/);
  const desk = read("../components/commercial-deals-desk.tsx");
  assert.match(desk, /dealRowMobileCard/);
  const editor = read("../components/commercial-customer-offer-editor.tsx");
  assert.match(editor, /sm:grid-cols-\[minmax\(0,1fr\)_104px\]/);
  assert.match(editor, /w-full.*sm:w-auto/s);
  const entity = read("../components/operational-entity-detail.tsx");
  assert.match(entity, /presentation\?: "default" \| "commercial"/);
  assert.match(entity, /commercial-operational-entity/);
  const rfq = read("../app/(italian)/(workspace)/rfqs/[id]/page.tsx");
  assert.match(rfq, /presentation="commercial"/);
  assert.match(rfq, /CommercialCustomerOfferPanel/);
  assert.match(rfq, /CommercialCustomerNegotiationWorkspace/);
});