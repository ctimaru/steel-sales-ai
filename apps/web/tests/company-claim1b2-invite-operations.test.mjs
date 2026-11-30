import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import ts from "typescript";

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), "utf8");
const source = read("../lib/company-acquisition-triage.ts");
const transpiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
}).outputText;
const triage = await import("data:text/javascript;base64," + Buffer.from(transpiled).toString("base64"));

const page = read("../app/(italian)/(platform)/platform/company-acquisition/page.tsx");
const composer = read("../components/company-pilot-invite-composer.tsx");
const existingRegistration = read("../lib/registration-access.ts");
const signup = read("../app/(italian)/login/actions.ts");
const registrationPage = read("../app/(italian)/(platform)/platform/registrations/page.tsx");
const claimsPage = read("../app/(italian)/(platform)/platform/company-claims/page.tsx");
const analyticsPage = read("../app/(italian)/(platform)/platform/product-analytics/page.tsx");

test("CLAIM1.B.2 prioritizes existing Network identities but never resolves governance", () => {
  const base = { matched_network_company_id: null, identity_state: "clear",
    blocking_candidate_count: 0, possible_match_count: 0,
    application_status: "pending_review", age_hours: 1 };
  assert.equal(triage.registrationNetworkSignal(base), "unmatched");
  assert.equal(triage.registrationNetworkSignal({ ...base, possible_match_count: 1 }), "possible");
  assert.equal(triage.registrationNetworkSignal({ ...base, matched_network_company_id: "123" }), "linked");
  assert.ok(triage.registrationTriagePriority({ ...base, matched_network_company_id: "123" }) >
    triage.registrationTriagePriority({ ...base, possible_match_count: 1 }));
  assert.ok(triage.registrationTriagePriority({ ...base, possible_match_count: 1 }) >
    triage.registrationTriagePriority(base));
  assert.ok(triage.claimTriagePriority({ proof_status: "verified", requested_at: "2026-11-29T12:00:00Z" },
    Date.parse("2026-11-30T16:00:00Z")) >
    triage.claimTriagePriority({ proof_status: "pending", requested_at: "2026-11-30T12:00:00Z" },
    Date.parse("2026-11-30T16:00:00Z")));
});

test("CLAIM1.B.2 uses the existing owner-restricted governance readers", () => {
  assert.match(page, /await requirePlatformSuperadmin\(\)/);
  assert.match(page, /getRegistrationQueue\(null, null\)/);
  assert.match(page, /getAdminCompanyClaimQueue\(null\)/);
  assert.match(page, /Promise\.allSettled/);
  assert.match(page, /Nessun valore zero ipotizzato/);
  assert.match(page, /matched_network_company_id/);
  assert.match(page, /proof_status/);
  assert.doesNotMatch(page, /\.from\("network_company_claims"\).*\.update/s);
});

test("CLAIM1.B.2 never claims sending or authorizing invites automatically", () => {
  assert.match(page, /registrationPilotGateActive\(\)/);
  assert.match(composer, /REGISTRATION_PILOT_ALLOWLIST/);
  assert.match(composer, /setAllowlistConfirmed\(false\)/);
  assert.match(composer, /valid && allowlistConfirmed/);
  assert.match(composer, /mailto:/);
  assert.doesNotMatch(composer, /sendEmail|supabase|fetch\(/);
  assert.match(existingRegistration, /pilotEmailAllowed/);
  assert.match(signup, /registrationAllowedFor\(email\)/);
});

test("CLAIM1.B.2 links operational handoffs only to existing protected review paths", () => {
  for (const surface of [registrationPage, claimsPage, analyticsPage]) {
    assert.match(surface, /href="\/platform\/company-acquisition"/);
  }
  assert.match(page, /\/platform\/registrations\/\$\{item\.id\}/);
  assert.match(page, /\/platform\/company-claims\?status=/);
  assert.match(page, /claim.*Network PRO/s);
});
