// COMM-UX unified — shared premium surfaces across commercial workspace.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

test("commercial-premium module wired on desk, RFQ, offer and clients", () => {
  const modulePath = "../components/commercial-premium.module.css";
  assert.match(read(modulePath), /\.workspacePanel/);
  assert.match(read(modulePath), /\.listSurface/);
  for (const file of [
    "../components/commercial-deals-desk.tsx",
    "../components/commercial-customer-negotiation-workspace.tsx",
    "../components/commercial-negotiation-note-form.tsx",
    "../components/commercial-customer-offer-editor.tsx",
    "../components/commercial-sales-cycle-panel.tsx",
    "../app/(italian)/(workspace)/customers/page.tsx",
  ]) {
    assert.match(read(file), /commercial-premium\.module\.css/);
  }
});