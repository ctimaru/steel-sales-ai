import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

const read = (file) => readFileSync(new URL(file, import.meta.url), "utf8");
const modelSource = read("../lib/smart-steel-profile-intent.ts");
const clientSource = read("../lib/smart-steel-profile-intent.client.ts");
const eventsSource = read("../lib/product-analytics-events.client.ts");
const pricingUi = read("../components/smart-steel-profile-plans.tsx");
const lookup = read("../components/public-company-lookup.tsx");
const platform = read("../lib/platform-product-analytics.ts");
const admin = read("../app/(italian)/(platform)/platform/product-analytics/page.tsx");

const esm = ts.transpileModule(modelSource, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const intent = await import("data:text/javascript;base64," + Buffer.from(esm).toString("base64"));

test("SSP1.C event names are allowlisted categories without visitor or company data", () => {
  const roleKeys = ["end_user", "processor_service_provider", "trader_distributor", "producer"];
  const stages = ["role_select", "interest", "free_claim_cta", "search", "claim_start"];
  assert.deepEqual([...intent.PROFILE_PLAN_ROLE_KEYS], roleKeys);
  assert.deepEqual([...intent.PROFILE_PLAN_STAGES], stages);
  for (const role of roleKeys) {
    for (const stage of stages) {
      assert.equal(intent.profilePlanEventName(stage, role), "ssp1c_" + stage + "_" + role);
    }
  }
  assert.throws(() => intent.profilePlanEventName("search", "test@example.com"), /not_allowlisted/);
  assert.throws(() => intent.profilePlanEventName("claim_approved", "producer"), /not_allowlisted/);
  assert.match(eventsSource, /ProfilePlanEventName/);
});

function clientHarness() {
  const tracked = [];
  let decision = "denied";
  let pathname = "/azienda";
  let source = "?utm_source=linkedin&claim_ref=THIS_MUST_NOT_BE_SENT";
  const storage = {
    getItem: (key) => key === "sss.analytics-consent.v2" ? JSON.stringify({ decision }) : null,
  };
  const exports = {};
  const code = ts.transpileModule(clientSource, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const importMap = {
    "@/lib/analytics-consent": {
      ANALYTICS_CONSENT_STORAGE_KEY: "sss.analytics-consent.v2",
      parseAnalyticsConsentRecord: (raw) => raw ? JSON.parse(raw) : null,
      analyticsConsentRecordIsCurrent: () => true,
    },
    "@/lib/company-acquisition-channel": {
      companyAcquisitionChannel: (search) => search.includes("utm_source=linkedin") ? "linkedin" : "direct",
    },
    "@/lib/product-analytics-events.client": {
      trackProductEvent: (name, props) => tracked.push({ name, props }),
    },
    "@/lib/smart-steel-profile-intent": {
      PROFILE_PLAN_ROLE_KEYS: intent.PROFILE_PLAN_ROLE_KEYS,
      profilePlanEventName: intent.profilePlanEventName,
    },
  };
  const window = {
    location: {
      get pathname() { return pathname; },
      get search() { return source; },
    },
    localStorage: storage,
  };
  vm.runInNewContext(code, {
    exports, window,
    require: (name) => {
      if (!(name in importMap)) throw new Error("Unmocked import: " + name);
      return importMap[name];
    },
    Date, console,
  }, { filename: "smart-steel-profile-intent.client.js" });
  return { api: exports, tracked, setDecision: v => { decision = v; }, setPath: v => { pathname = v; }, setSource: v => { source = v; } };
}

test("SSP1.C emits no custom events before consent and never stores a referral", () => {
  const h = clientHarness();
  assert.equal(h.api.trackProfilePlanView(), false);
  assert.equal(h.api.trackProfilePlanRoleSelection("producer"), false);
  assert.equal(h.api.trackProfilePlanInterest("producer"), false);
  assert.equal(h.api.noteProfilePlanFreeClaimCta("producer"), false);
  assert.equal(h.api.trackProfilePlanSearch("ok"), false);
  assert.equal(h.api.trackProfilePlanClaimStart(), false);
  assert.equal(h.tracked.length, 0);
  assert.match(clientSource, /let lastFreeClaimCta/);
  assert.match(clientSource, /REFERRAL_TTL_MS/);
  assert.doesNotMatch(clientSource, /\.setItem\(|\.sessionStorage|document\.cookie|randomUUID|crypto\.randomUUID/);
});

test("SSP1.C consented user actions keep role attribution in-memory on /azienda only", () => {
  const h = clientHarness();
  h.setDecision("granted");
  assert.equal(h.api.trackProfilePlanView(), true);
  assert.equal(h.api.trackProfilePlanRoleSelection("end_user"), true);
  assert.equal(h.api.trackProfilePlanInterest("trader_distributor"), true);
  assert.equal(h.api.noteProfilePlanFreeClaimCta("producer"), true);
  assert.equal(h.api.trackProfilePlanSearch("ok"), true);
  assert.equal(h.api.trackProfilePlanClaimStart(), true);
  assert.deepEqual(h.tracked.map(x => x.name), [
    "ssp1c_plan_view",
    "ssp1c_role_select_end_user",
    "ssp1c_interest_trader_distributor",
    "ssp1c_free_claim_cta_producer",
    "ssp1c_search_producer",
    "ssp1c_claim_start_producer",
  ]);
  assert.equal(h.tracked[4].props.result, "ok");
  assert.equal(h.tracked[4].props.channel, "linkedin");
  assert.ok(!JSON.stringify(h.tracked).includes("THIS_MUST_NOT_BE_SENT"));
  assert.equal(h.tracked[0].props.channel, "linkedin");
  h.setPath("/platform/product-analytics");
  assert.equal(h.api.trackProfilePlanSearch("ok"), false);
  assert.equal(h.api.trackProfilePlanView(), false);
  assert.equal(h.tracked.length, 6);
  h.setPath("/azienda");
  h.setDecision("denied");
  assert.equal(h.api.trackProfilePlanClaimStart(), false);
  assert.equal(h.tracked.length, 6);
});

test("SSP1.C measures actual UI interactions and claim starts, never automatic default selection", () => {
  assert.match(pricingUi, /new IntersectionObserver/);
  assert.match(pricingUi, /trackProfilePlanView\(\)/);
  assert.match(pricingUi, /onClick=\{\(\) => \{\s*setSelected\(item\.key\)/);
  assert.match(pricingUi, /trackProfilePlanRoleSelection\(item\.key\)/);
  assert.match(pricingUi, /noteProfilePlanFreeClaimCta\(plan\.key\)/);
  assert.match(pricingUi, /trackProfilePlanInterest\(plan\.key\)/);
  assert.match(pricingUi, /mailto:hello@smartsteelsales\.com/);
  assert.match(pricingUi, /non invia automaticamente/);
  assert.match(lookup, /trackProfilePlanSearch\(payload\.status\)/);
  assert.match(lookup, /trackProfilePlanClaimStart\(\)/);
  assert.match(lookup, /trackProductEvent\("company_claim_start"/);
  assert.doesNotMatch(clientSource, /\bregistration_account_created\b|registration_submit|checkout|p3_6_request_company_claim/);
});

test("SSP1.C dashboard is owner-only and labels events as independent aggregates", () => {
  assert.match(admin, /await requirePlatformSuperadmin\(\)/);
  assert.match(admin, /snapshot\.profilePlanAnalytics/);
  assert.match(admin, /non il ruolo verificato/i);
  assert.match(admin, /non<\/strong> un claim approvato/);
  assert.match(platform, /eventMap\.get\("ssp1c_plan_view"\)/);
  assert.match(platform, /eventMap\.get\("ssp1c_" \+ stage \+ "_" \+ key\)/);
  assert.match(platform, /ingestion === "receiving"/);
});

function aggregationModule() {
  const compiled = ts.transpileModule(platform, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  vm.runInNewContext(compiled, { exports, Map, Date, Number }, { filename: "platform-product-analytics.js" });
  return exports;
}

test("SSP1.C aggregates role-specific event names with honest missing-data semantics", () => {
  const service = aggregationModule();
  const data = new Map([
    ["ssp1c_plan_view", 15],
    ["ssp1c_role_select_processor_service_provider", 7],
    ["ssp1c_interest_processor_service_provider", 3],
    ["ssp1c_free_claim_cta_processor_service_provider", 2],
    ["ssp1c_search_processor_service_provider", 2],
    ["ssp1c_claim_start_processor_service_provider", 1],
    ["ssp1c_role_select_producer", 4],
  ]);
  const result = service.profilePlanAnalyticsSummary(data, "receiving");
  assert.equal(result.state, "observed");
  assert.equal(result.sectionViews, 15);
  assert.equal(result.roles.find(r => r.key === "processor_service_provider").claimStarts, 1);
  assert.equal(result.roles.find(r => r.key === "processor_service_provider").planInterest, 3);
  assert.equal(result.roles.find(r => r.key === "end_user").selections, 0);
  assert.match(result.note, /stessa azienda o visita/);
  const missing = service.profilePlanAnalyticsSummary(data, "partial_data");
  assert.equal(missing.state, "unavailable");
  assert.equal(missing.sectionViews, null);
  assert.equal(missing.roles[0].claimStarts, null);
  assert.equal(service.profilePlanAnalyticsSummary(new Map(), "receiving").state, "awaiting_events");
});
