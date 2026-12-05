import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const id = "00000000-0000-4000-8000-000000000101";
const org = "00000000-0000-4000-8000-000000000102";
const other = "00000000-0000-4000-8000-000000000103";
function load(path, imports = {}) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(read(path), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  }).outputText, { exports, URL, URLSearchParams, FormData, require: specifier => {
    if (specifier in imports) return imports[specifier];
    throw Error("Unexpected module: " + specifier);
  } });
  return exports;
}
const contract = load("../lib/company-identity-journey.ts");
const input = { companyId: id, organizationId: org, claimedStatus: "unclaimed",
  provisional: false, isWorkspaceAdmin: true, claim: null };
const claim = status => ({ network_company_id: id, organization_id: org, status });
const state = changes => contract.resolveCompanyIdentityJourney({ ...input, ...changes });

test("canonical claim requires an active workspace admin, and only explicit owner state exposes manage", () => {
  assert.equal(state({}), "request");
  assert.equal(state({ isWorkspaceAdmin: false }), "admin_required");
  assert.equal(state({ claim: claim("requested") }), "review");
  assert.equal(state({ claim: claim("under_review") }), "review");
  assert.equal(state({ claimedStatus: "claimed", claim: claim("approved") }), "manage");
  assert.equal(state({ claim: claim("approved") }), "unavailable");
  assert.equal(state({ claimedStatus: "claimed", claim: null }), "other");
  assert.equal(state({ claimedStatus: "claimed", isWorkspaceAdmin: false, claim: claim("approved") }), "other");
  assert.equal(state({ claim: claim("rejected") }), "request");
  assert.equal(state({ claimedStatus: "revoked", claim: claim("revoked") }), "request");
});

test("provisional, foreign, malformed and unavailable claims fail closed", () => {
  for (const own of [null, claim("approved"), claim("requested"), undefined]) {
    assert.equal(state({ provisional: true, claim: own }), "source");
  }
  for (const own of [undefined, [], {}, 1, claim("unknown"),
    { ...claim("approved"), organization_id: other },
    { ...claim("approved"), network_company_id: other }]) {
    assert.equal(state({ claim: own }), "unavailable");
  }
  assert.equal(state({ companyId: "bad" }), "unavailable");
});

test("correction handoff carries editable company/country only and no trusted claim target", () => {
  const url = new URL(contract.companyDataRequestHref("Acciai & Tubi S.r.l.", "it"), "https://example.test");
  assert.equal(url.pathname, "/company-data");
  assert.equal(url.hash, "#segnalazione");
  assert.equal(url.searchParams.get("company"), "Acciai & Tubi S.r.l.");
  assert.equal(url.searchParams.get("country"), "IT");
  assert.deepEqual([...url.searchParams.keys()], ["company", "country"]);
  for (const invalid of ["a", "x".repeat(256), "Test\nOther", ["one", "two"], {}]) {
    assert.equal(contract.parseCompanyDataPrefill({ company: invalid }).companyName, "");
  }
  assert.equal(contract.parseCompanyDataPrefill({ country: "ITA" }).countryCode, "");
});

test("Platform v1 crosswalk links require both exact distinct UUIDs, never inferred domain matches", () => {
  assert.equal(contract.exactIdentityPair(undefined, undefined), null);
  assert.equal(contract.exactIdentityPair(id, id.toUpperCase()), null);
  assert.equal(contract.exactIdentityPair(id, "https://example.test"), null);
  assert.equal(contract.exactIdentityPair(id, other).a, id);
  assert.equal(contract.exactIdentityPair(id, other).b, other);
  const page = read("../app/(italian)/(platform)/platform/company-discovery/italian-identities/page.tsx");
  assert.match(page, /requirePlatformPermission\("discovery\.read"\)/);
  assert.match(page, /hasPlatformPermission\("claims\.read"\)/);
  assert.match(page, /canReadClaims\?<Link href="\/platform\/company-claims"/);
  assert.match(page, /exactIdentityPair\(item\.entity_a_id,item\.entity_b_id\)/);
  assert.match(page, /pair\?<Link href=\{"\/network\/"\+encodeURIComponent\(pair\.a\)\}/);
  assert.doesNotMatch(page, /\.from\("netit_identity_link_proposals"\)/);
});

test("both profile readers render one identity journey in the header without new writers", () => {
  const free = read("../components/free-network-profile.tsx");
  const pro = read("../app/(italian)/(workspace)/network/[id]/page.tsx");
  const overview = read("../components/network-profile-overview.tsx");
  const journey = read("../components/network-company-identity-journey.tsx");
  for (const source of [free, pro]) {
    assert.equal((source.match(/ownershipContent=\{<NetworkCompanyIdentityJourney/g) || []).length, 1);
    assert.doesNotMatch(source, /<NetworkActivationCta/);
  }
  assert.match(overview, /\{ownershipContent\}\s*<\/header>\s*<NetworkProfileHub/);
  assert.match(journey, /state === "request" \? <NetworkActivationCta mode="published"/);
  assert.match(journey, /state === "manage" \? <Link href="\/network\/manage"/);
  assert.match(journey, /state === "review" && claim/);
  assert.match(journey, /proofStatus === "verified"/);
  assert.match(journey, /proofStatus === "rejected"/);
  assert.match(journey, /state === "source" && isWorkspaceAdmin/);
  assert.match(journey, /<PublicCompanyLookup bare initialQuery=\{companyName\}/);
  assert.doesNotMatch(journey, /service_role|\/reconcile|\/suggest-correction|\.rpc\(|mode="discovered"/);
});

test("only exact received PA1.5 receipt acknowledges the correction; no new claim or publication RPC", async () => {
  for (const data of [null, [], {}, { ok: true, request_id: id },
      { ok: true, status: "approved", request_id: id },
      { ok: false, status: "received", request_id: id },
      { ok: true, status: "received", request_id: "bad" }]) {
    assert.equal(contract.receivedCompanyDataRequestId(data), null);
  }
  const form = new FormData();
  form.set("request_type", "correction");
  form.set("company_name", "Acciai Test");
  form.set("country_code", "IT");
  form.set("request_text", "Verificare il dato dichiarato.");
  const calls = [];
  let data = {};
  const actions = load("../app/(italian)/(public)/company-data/actions.ts", {
    "@/lib/company-identity-journey": contract,
    "@/lib/supabase/server": { createClient: async () => ({ rpc: async (name, args) => {
      calls.push({ name, args }); return { data, error: null };
    } }) }
  });
  assert.equal((await actions.submitCompanyDataRequest({}, form)).status, "error");
  data = { ok: true, status: "received", request_id: id };
  const result = await actions.submitCompanyDataRequest({}, form);
  assert.equal(result.status, "success");
  assert.equal(result.requestId, id);
  for (const call of calls) {
    assert.equal(call.name, "pa1_5_submit_company_data_request");
    assert.equal(call.args.p_company_name, "Acciai Test");
    assert.equal(call.args.p_claim_ref, undefined);
    assert.equal(call.args.p_organization_id, undefined);
  }
});
