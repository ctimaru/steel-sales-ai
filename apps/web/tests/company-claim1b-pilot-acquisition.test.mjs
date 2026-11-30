import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import ts from "typescript";

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), "utf8");
const attributionSource = read("../lib/company-acquisition-channel.ts");
const transpiled = ts.transpileModule(attributionSource, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
}).outputText;
const attribution = await import("data:text/javascript;base64," + Buffer.from(transpiled).toString("base64"));

const landing = read("../app/(italian)/(public)/azienda/page.tsx");
const lookup = read("../components/public-company-lookup.tsx");
const pilot = read("../components/registration-pilot-notice.tsx");
const link = read("../components/pilot-invite-link.tsx");
const events = read("../lib/product-analytics-events.client.ts");
const platform = read("../app/(italian)/(platform)/platform/product-analytics/page.tsx");
const access = read("../lib/registration-access.ts");

test("CLAIM1.B only emits finite, PII-free campaign channels", () => {
  for (const source of ["linkedin", "google", "email", "partner"]) {
    assert.equal(attribution.companyAcquisitionChannel("?utm_source=" + source), source);
  }
  assert.equal(attribution.companyAcquisitionChannel(""), "direct");
  assert.equal(attribution.companyAcquisitionChannel("?utm_source=arbitrary_company_name"), "other");
  assert.equal(attribution.companyAcquisitionChannel("?utm_source=mario@example.com"), "other");
  assert.equal(attribution.companyAcquisitionChannel("?claim_ref=" + "a".repeat(64)), "direct");
  assert.doesNotMatch(link, /company_query|vat_id|claim_ref|legal_name/);
  assert.match(lookup, /channel: companyAcquisitionChannel\(window\.location\.search\)/);
});

test("CLAIM1.B shows pilot invitation request without opening signup", () => {
  assert.match(landing, /registrationPilotGateActive\(\)/);
  assert.match(landing, /Accesso pilota su invito/);
  assert.match(landing, /<PilotInviteLink/);
  assert.match(pilot, /<PilotInviteLink/);
  assert.match(link, /mailto:hello@smartsteelsales\.com/);
  assert.match(events, /company_pilot_invite_click/);
  assert.match(access, /registrationAllowedFor/);
  assert.doesNotMatch(landing, /REGISTRATION_PILOT_ALLOWLIST/);
});

test("CLAIM1.B presents actual claim queue counts separately from analytics clicks", () => {
  assert.match(platform, /requirePlatformSuperadmin/);
  assert.match(platform, /getAdminCompanyClaimQueue\("requested"\)/);
  assert.match(platform, /getAdminCompanyClaimQueue\("under_review"\)/);
  assert.match(platform, /getAdminCompanyClaimQueue\("approved"\)/);
  assert.match(platform, /event\.name === "company_pilot_invite_click"/);
  assert.match(platform, /non sono attribuiti/);
});
