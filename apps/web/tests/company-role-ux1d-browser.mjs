/** COMPANY-ROLE-UX1.D — one real, local-only browser acceptance journey.
 * No hosted credentials, service calls to production or browser mocks.
 * Synthetic approved claims are seeded ONLY in the disposable local database.
 */
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { createClient } from "@supabase/supabase-js";

const base = process.env.DEMOTEST23_WEB_URL;
const dbUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
assert.equal(base, "http://127.0.0.1:3000", "Hosted browser targets are forbidden");
assert.equal(dbUrl, "http://127.0.0.1:54321", "Hosted Supabase is forbidden");
assert.equal(process.env.FLOW1_LOCAL_PROVIDER, "true");
assert.equal(process.env.NETWORK_VISUAL_FIXTURE, "true");
assert.ok(process.env.RUNNER_TEMP);
const serviceKey = process.env.DEMOTEST23_LOCAL_SERVICE_ROLE_KEY;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
assert.ok(serviceKey && anonKey, "Disposable local credentials required");
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const service = createClient(dbUrl, serviceKey, options);
const anonymous = createClient(dbUrl, anonKey, options);
const people = JSON.parse(readFileSync(path.join(process.env.RUNNER_TEMP, "demotest23-personas.json"), "utf8"));
const owner = people.find(p => p.id === "buyer");
const reader = people.find(p => p.id === "producer");
assert.ok(owner && reader && owner.org !== reader.org);
const companyId = "00000000-0000-4000-8000-00000001d041";
const readerCompanyId = "00000000-0000-4000-8000-00000001d042";
const companyName = "DEMO UX1D Multi-role S.r.l.";
const publishedEmail = "public@ux1d.example.test";
const pendingEmail = "pending@ux1d.example.test";
const draftEmail = "draft@ux1d.example.test";
const output = path.join(process.env.RUNNER_TEMP, "netro14d-synthetic-visual");
mkdirSync(output, { recursive: true });

async function rpc(client, name, args) {
  const result = await client.rpc(name, args);
  assert.equal(result.error, null, name + ": " + (result.error?.message ?? ""));
  return result.data;
}

async function signed(person) {
  const client = createClient(dbUrl, anonKey, options);
  const { error } = await client.auth.signInWithPassword({ email: person.email, password: person.password });
  assert.ifError(error);
  return client;
}

async function localApprovedLink(person, targetId, existingClaimId = null) {
  const now = new Date().toISOString();
  const values = { status: "approved", reviewed_by: person.userId, reviewed_at: now,
    proof_method: "manual_review", proof_status: "verified", proof_verified_by: person.userId,
    proof_verified_at: now };
  const result = existingClaimId
    ? await service.from("network_company_claims").update(values).eq("id", existingClaimId)
      .eq("organization_id", person.org).eq("network_company_id", targetId).select("id").single()
    : await service.from("network_company_claims").insert({ ...values, network_company_id: targetId,
      organization_id: person.org, requested_by: person.userId }).select("id").single();
  assert.ifError(result.error);
  assert.ok(result.data?.id);
  const linked = await service.from("organization_network_company_links").insert({
    organization_id: person.org, network_company_id: targetId, claim_id: result.data.id,
    linked_by: person.userId, link_status: "active",
  });
  assert.ifError(linked.error);
  const marked = await service.from("network_companies").update({ claimed_status: "claimed" })
    .eq("id", targetId).select("id").single();
  assert.ifError(marked.error);
}

for (const person of [owner, reader]) {
  const links = await service.from("organization_network_company_links").select("id")
    .eq("organization_id", person.org).eq("link_status", "active");
  assert.ifError(links.error);
  assert.equal(links.data.length, 0, "Never replace an existing company link");
}
const seeded = await service.from("network_companies").insert([
  { id: companyId, legal_name: companyName, country_code: "IT",
    website_url: "https://ux1d.example.test", description: "Synthetic producer and distributor.",
    publication_status: "published", claimed_status: "unclaimed", verification_status: "unverified" },
  { id: readerCompanyId, legal_name: "DEMO UX1D Reader S.r.l.", country_code: "IT",
    website_url: "https://ux1d-reader.example.test", description: "Independent synthetic reader.",
    publication_status: "published", claimed_status: "unclaimed", verification_status: "unverified" },
]);
assert.ifError(seeded.error);
await localApprovedLink(owner, companyId);
await localApprovedLink(reader, readerCompanyId);
const grant = await service.from("organization_product_entitlement_events").insert({
  organization_id: reader.org, product_key: "network_access", event_type: "granted",
  source_kind: "pilot", source_reference: "UX1D-local-only",
  idempotency_key: "ux1d.local.reader", actor_authority_type: "system",
  metadata: { synthetic: true, no_production: true },
});
assert.ifError(grant.error);

const ownerClient = await signed(owner);
const readerClient = await signed(reader);
assert.equal((await rpc(ownerClient, "pa1_3_network_access_state", { p_organization_id: owner.org })).can_access_network, true);
assert.equal((await rpc(readerClient, "pa1_3_network_access_state", { p_organization_id: reader.org })).can_access_network, true);
for (const [role, primary] of [["producer", true], ["trader_distributor", false]]) {
  await rpc(ownerClient, "p3_7b_set_role", { p_network_company_id: companyId,
    p_role_key: role, p_enabled: true, p_is_primary: primary });
}
const productIds = [];
for (const [key, relationship] of [["tubes_pipes", "produces"], ["plates", "distributes"]]) {
  const result = await rpc(ownerClient, "p3_7b_set_product", { p_network_company_id: companyId,
    p_product_key: key, p_relationship_type: relationship, p_facility_id: null, p_enabled: true });
  assert.ok(result.relation_id);
  productIds.push(result.relation_id);
}
const now = new Date();
const publicContact = await service.from("network_contacts").insert({
  company_id: companyId, contact_type: "sales", display_name: "DEMO UX1D Published",
  email: publishedEmail, publication_status: "published", privacy_classification: "company_channel",
  privacy_legal_basis: "not_applicable_company_data", lia_status: "not_required", art14_status: "not_required",
  privacy_reviewed_by: owner.userId, privacy_reviewed_at: now.toISOString(),
  privacy_review_expires_at: new Date(now.getTime() + 86400000).toISOString(),
  privacy_review_note: "Synthetic local fixture; never production.",
});
assert.ifError(publicContact.error);
for (const [email, desired, actual, label] of [
  [pendingEmail, "published", "pending_review", "Pending"],
  [draftEmail, "draft", "draft", "Draft"],
]) {
  const result = await rpc(ownerClient, "p3_7d_upsert_contact", { p_network_company_id: companyId,
    p_contact_id: null, p_payload: { contact_type: "general", display_name: "DEMO UX1D " + label,
      email, publication_status: desired } });
  assert.equal(result.publication_status, actual);
}

const browser = await chromium.launch({ channel: "chrome", headless: true });
async function session(width) {
  const context = await browser.newContext({ viewport: { width, height: width === 1440 ? 1000 : 844 },
    locale: "it-IT", reducedMotion: "reduce", serviceWorkers: "block" });
  await context.route("**/*", route => ["127.0.0.1", "localhost"].includes(new URL(route.request().url()).hostname)
    ? route.continue() : route.abort());
  const page = await context.newPage();
  const errors = [];
  const consoleIssues = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    const content = message.text();
    if (message.type() !== "error" && !(message.type() === "warning" && /hydration|validateDOMNesting|same key|cannot specify.*form|each child in a list/i.test(content))) return;
    const source = message.location().url;
    if (/Failed to load resource/i.test(content) && /^https?:/.test(source)
        && !["127.0.0.1", "localhost"].includes(new URL(source).hostname)) return;
    consoleIssues.push(content.slice(0, 24000));
  });
  return { context, page, width, errors, consoleIssues };
}
async function navigate(page, route) {
  const response = await page.goto(base + route, { waitUntil: "domcontentloaded", timeout: 90000 });
  if (response) assert.ok(response.status() < 400, "Unexpected response on " + route + ": " + response.status());
}
async function login(page, person, target = null) {
  if (target !== null) await navigate(page, "/login?next=" + encodeURIComponent(target));
  await page.locator('input[name="email"]').fill(person.email);
  await page.locator('input[name="password"]').fill(person.password);
  await page.getByRole("button", { name: "Accedi", exact: true }).click();
}
async function capture(run, name) {
  const { page, width } = run;
  await page.evaluate(async () => { await document.fonts.ready; });
  const metrics = await page.evaluate(() => ({ width: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }));
  assert.ok(metrics.scroll <= metrics.width + 2, name + " overflow at " + width + ": " + JSON.stringify(metrics));
  await page.evaluate(() => window.scrollTo({ top: 0, left: 0, behavior: "instant" }));
  await page.screenshot({ path: path.join(output, "company-role-ux1d-" + name + "-" + width + ".png"),
    fullPage: true, animations: "disabled", caret: "initial" });
  assert.deepEqual(run.errors, [], name + " page errors");
  assert.deepEqual(run.consoleIssues, [], name + " console errors/warnings");
}
async function diagnose(run, scenario) {
  console.error("COMPANY-ROLE-UX1.D failed scenario", { scenario, width: run.width,
    path: new URL(run.page.url()).pathname, errors: run.errors, consoleIssues: run.consoleIssues });
  await run.page.screenshot({ path: path.join(output, "company-role-ux1d-failed-" + scenario + "-" + run.width + ".png"),
    fullPage: true, animations: "disabled", caret: "initial" }).catch(() => {});
}


const route = "/network/" + companyId;
const secondary = /Trader\s*\/\s*Distributor|Commerciante|Distributore/i;
const primary = /Producer|Produttore/i;

async function dismissConsent(page) {
  const dialog = page.getByRole("dialog", { name: "Cookie e privacy", exact: true });
  if (await dialog.isVisible()) {
    await dialog.getByRole("button", { name: "Accetta necessari", exact: true }).click();
    await dialog.waitFor({ state: "hidden" });
  }
}
async function signInTo(run, person, target) {
  await navigate(run.page, "/login?next=" + encodeURIComponent(target));
  await dismissConsent(run.page);
  await login(run.page, person);
  await run.page.waitForURL(u => u.pathname === target, { timeout: 90000 });
  await dismissConsent(run.page);
}
async function checkPublic(run) {
  const p = run.page;
  assert.equal(new URL(p.url()).pathname, route);
  const overview = p.getByTestId("network-profile-ux1a");
  await overview.getByRole("heading", { level: 1, name: companyName, exact: true }).waitFor();
  assert.match(await overview.locator("header").innerText(), primary);
  const products = p.getByTestId("network-profile-industrial-summary");
  await products.getByText("Tubi", { exact: true }).waitFor();
  await products.getByText("Lamiere da treno", { exact: true }).waitFor();
  await p.getByRole("tab", { name: "Documenti e fonti", exact: true }).click();
  await p.getByTestId("network-profile-open-details").click();
  const details = p.getByTestId("network-profile-technical-details");
  await details.getByText("Produttore · principale", { exact: true }).waitFor();
  await details.getByText("Commerciante", { exact: true }).waitFor();
  await p.getByRole("tab", { name: "Contatti e sedi", exact: true }).click();
  await p.getByTestId("network-profile-header-contact").locator('a[href="mailto:' + publishedEmail + '"]').waitFor();
  const html = await p.content();
  assert.ok(!html.includes(pendingEmail) && !html.includes(draftEmail), "Public HTML/RSC must exclude unpublished contacts");
}

let ownerRun, readerRun;
try {
  ownerRun = await session(1440);
  readerRun = await session(1440);
  const p = ownerRun.page;
  await signInTo(ownerRun, owner, route);
  await checkPublic(ownerRun);
  await capture(ownerRun, "01-owner-public");
  const manage = p.getByRole("link", { name: "Gestisci profilo", exact: true });
  await manage.waitFor();
  await manage.click();
  await p.waitForURL(u => ["/network/manage", "/company/profile"].includes(u.pathname), { timeout: 90000 });
  await p.getByRole("heading", { level: 1, name: companyName, exact: true }).waitFor();
  const summary = p.getByTestId("company-role-summary");
  await summary.waitFor();
  assert.equal(await summary.getAttribute("data-industrial-role"), "producer");
  assert.match(await summary.getByTestId("company-secondary-roles").innerText(), secondary);
  const publicLink = p.getByRole("link", { name: "Vedi profilo nel Network", exact: true });
  assert.equal(await publicLink.getAttribute("href"), route);
  const nav = p.getByRole("navigation", { name: "Gestione azienda", exact: true });
  const hrefs = await nav.locator("a").evaluateAll(links => links.map(a => a.getAttribute("href")));
  assert.equal(new Set(hrefs).size, 10, "All original panels remain accessible");
  assert.ok(hrefs.includes("#stock") && hrefs.includes("#products"));
  await capture(ownerRun, "02-owner-workspace");

  await nav.getByRole("link", { name: "Ruolo nella filiera", exact: true }).click();
  const roles = p.locator("#company-panel-positioning").getByTestId("company-industrial-role");
  await roles.first().waitFor();
  assert.equal(await roles.count(), 2);
  assert.match(await roles.nth(0).innerText(), primary);
  assert.match(await roles.nth(0).innerText(), /principale/);
  assert.match(await roles.nth(1).innerText(), secondary);
  await roles.nth(1).getByRole("button", { name: "Rendi principale", exact: true }).waitFor();
  await nav.getByRole("link", { name: "Prodotti e cataloghi", exact: true }).click();
  for (const id of productIds) await p.locator('[id="products-item-' + id + '"]').waitFor({ state: "visible" });
  await nav.getByRole("link", { name: "Contatti pubblici", exact: true }).click();
  for (const [status, label] of [["published", "Published"], ["pending_review", "Pending"], ["draft", "Draft"]]) {
    const card = p.locator('[data-testid="company-contact-card"][data-publication-status="' + status + '"]');
    await card.getByText("DEMO UX1D " + label, { exact: true }).waitFor();
  }
  await publicLink.click();
  await p.waitForURL(u => u.pathname === route, { timeout: 90000 });
  await checkPublic(ownerRun);
  await capture(ownerRun, "03-owner-return");

  // A distinct authenticated PRO tenant sees the very same shared profile.
  await signInTo(readerRun, reader, route);
  await checkPublic(readerRun);
  assert.equal(await readerRun.page.getByRole("link", { name: "Gestisci profilo", exact: true }).count(), 0);
  await capture(readerRun, "04-independent-reader");
  // One responsive check, no repeated journey.
  await readerRun.page.setViewportSize({ width: 390, height: 844 });
  readerRun.width = 390;
  await capture(readerRun, "05-independent-reader-mobile");
  console.log("COMPANY-ROLE-UX1.D BROWSER PASS: owner public -> same managed profile -> same public profile; primary and secondary roles, two product relations, published-only contacts, independent PRO reader, mobile overflow guard.");
} catch (error) {
  if (ownerRun) await diagnose(ownerRun, "owner");
  if (readerRun) await diagnose(readerRun, "reader");
  throw error;
} finally {
  if (ownerRun) await ownerRun.context.close();
  if (readerRun) await readerRun.context.close();
  await browser.close();
  await Promise.all([ownerClient, readerClient].map(client => client.auth.signOut()));
}
