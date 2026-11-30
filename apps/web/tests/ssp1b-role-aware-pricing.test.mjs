import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const catalogue = read("../lib/smart-steel-profile-plans.ts");
const ui = read("../components/smart-steel-profile-plans.tsx");
const landing = read("../app/(italian)/(public)/azienda/page.tsx");

test("SSP1.B shows four distinct industrial roles and different starting prices", () => {
  for (const role of ["end_user", "processor_service_provider", "trader_distributor", "producer"]) {
    assert.match(catalogue, new RegExp('key: "' + role + '"'));
  }
  for (const value of ["annualFromEuro: null", "annualFromEuro: 29", "annualFromEuro: 59", "annualFromEuro: 99"]) {
    assert.ok(catalogue.includes(value), "Missing " + value);
  }
  assert.match(catalogue, /purchasable: false/);
  assert.match(catalogue, /pricingStatus: "hypothesis"/);
  assert.match(ui, /setSelected\(item\.key\)/);
  assert.match(ui, /aria-pressed=\{active\}/);
  assert.match(ui, /aria-controls="ssp1b-role-details"/);
});

test("SSP1.B preserves free claim and manual inventory, without payment or entitlement actions", () => {
  assert.match(ui, /Con il profilo gratuito puoi già:/);
  assert.match(ui, /href="#ricerca-azienda"/);
  assert.match(ui, /la registrazione richiede un invito/);
  assert.match(ui, /Non comprende la consultazione Network PRO/);
  assert.match(ui, /non è attivo alcun acquisto/);
  assert.match(catalogue, /manualProductAndStockIsFree: true/);
  assert.match(catalogue, /networkProIncluded: false/);
  assert.doesNotMatch(ui, /href="\/checkout"|stripe|createPayment|grantEntitlement|subscription\.create/i);
  assert.doesNotMatch(landing, /href="\/network"/);
  assert.match(landing, /<PublicCompanyLookup \/>/);
  assert.match(landing, /registrationPilotGateActive\(\)/);
});

test("SSP1.B integrates the accessible prototype below claim guidance", () => {
  assert.match(landing, /SmartSteelProfilePlans/);
  assert.match(landing, /<SmartSteelProfilePlans pilotGate=\{pilotGate\} \/>/);
  assert.match(ui, /id="profile-piani"/);
  assert.match(ui, /aria-labelledby="ssp1b-heading"/);
  assert.match(ui, /role="group" aria-labelledby="ssp1b-role-legend"/);
  assert.match(ui, /focus-visible:outline/);
  assert.match(ui, /grid-cols-2/);
  assert.match(ui, /lg:grid-cols-4/);
  const how = landing.indexOf('id="come-funziona"');
  const plans = landing.indexOf("<SmartSteelProfilePlans pilotGate={pilotGate} />");
  const profile = landing.indexOf('id="profilo-azienda"');
  assert.ok(how >= 0 && plans > how && profile > plans);
});
