/**
 * EXPERT1-UX1 smoke: Distinta → valutazione → risposta sulla Distinta → RFQ handoff.
 * Disposable FLOW1 local Supabase + DEMOTEST2.3 personas only.
 * Never sends RFQ, email, or opens an external host.
 */
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import {createClient} from "@supabase/supabase-js";
import {chromium} from "playwright";

const URL_ROOT = process.env.DEMOTEST23_WEB_URL;
assert.equal(URL_ROOT, "http://127.0.0.1:3000", "No external application allowed");
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL, "http://127.0.0.1:54321", "No external database allowed");
assert.equal(process.env.FLOW1_LOCAL_PROVIDER, "true", "Only CI-local synthetic transport");
assert.ok(process.env.RUNNER_TEMP, "CI ephemeral fixture directory is required");
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
assert.ok(key && key.length > 20, "Local publishable key is required");

const DISTINTA = "00000000-0000-0000-0000-000000023311";
const personas = JSON.parse(readFileSync(path.join(process.env.RUNNER_TEMP, "demotest23-personas.json"), "utf8"));
const buyer = personas.find((p) => p.id === "buyer");
const producer = personas.find((p) => p.id === "producer");
assert.ok(buyer && producer, "Buyer and producer fixtures are required");

async function authenticatedClient(person) {
  const client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, key, {
    auth: {persistSession: false, autoRefreshToken: false, detectSessionInUrl: false},
  });
  const {error} = await client.auth.signInWithPassword({email: person.email, password: person.password});
  assert.equal(error, null, "Local user authentication failed");
  return client;
}

async function logIn(page, person) {
  await page.goto(URL_ROOT + "/login", {waitUntil: "domcontentloaded", timeout: 90000});
  await page.locator('input[name="email"]').fill(person.email);
  await page.locator('input[name="password"]').fill(person.password);
  await page.getByRole("button", {name: "Accedi", exact: true}).click();
  await page.waitForURL((u) => u.pathname === "/dashboard", {timeout: 90000});
  const consent = page.getByTestId("mobile-cookie-consent");
  if (await consent.isVisible()) await consent.getByRole("button", {name: "Accetta necessari"}).click();
}

const validUntil = (() => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + 14);
  return d.toISOString().slice(0, 10);
})();

const browser = await chromium.launch({headless: true, channel: "chrome"});
try {
  const buyerDb = await authenticatedClient(buyer);
  const producerDb = await authenticatedClient(producer);
  const campaignsBefore = await buyerDb.from("buyer_rfq_campaigns").select("id").eq("source_distinta_id", DISTINTA);
  assert.equal(campaignsBefore.error, null);
  const campaignCount = campaignsBefore.data?.length ?? 0;
  const leaked = await producerDb.from("buyer_distintas").select("id").eq("id", DISTINTA);
  assert.equal(leaked.error, null);
  assert.equal(leaked.data?.length ?? 0, 0, "Producer must not read buyer Distinta");

  const ctx = await browser.newContext({viewport: {width: 1440, height: 900}, locale: "it-IT", reducedMotion: "reduce"});
  await ctx.route("**/*", (route) => {
    const host = new URL(route.request().url()).hostname;
    return ["127.0.0.1", "localhost", "[::1]"].includes(host) ? route.continue() : route.abort();
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await logIn(page, buyer);
  await page.goto(URL_ROOT + "/rfq-hub/distinte/" + DISTINTA, {waitUntil: "domcontentloaded", timeout: 90000});
  const workspace = page.getByTestId("expert1-distinta-workspace");
  await workspace.waitFor({timeout: 60000});
  await workspace.locator('input[maxlength="160"]').fill("Milano");
  await page.getByRole("button", {name: "Rivedi riepilogo"}).click();
  await page.getByRole("button", {name: "Conferma e invia"}).click();
  await page.waitForURL((u) => u.pathname === "/rfq-hub/distinte/" + DISTINTA && u.hash === "#valutazione", {timeout: 90000});
  await page.getByText("Nuova").first().waitFor({timeout: 30000});

  await ctx.clearCookies();
  await logIn(page, producer);
  await page.goto(URL_ROOT + "/platform/price-requests", {waitUntil: "domcontentloaded", timeout: 90000});
  const caseLink = page.getByRole("link", {name: /^EXP-/});
  await caseLink.first().waitFor({timeout: 60000});
  await caseLink.first().click();
  await page.getByTestId("expert1-expert-workspace").waitFor({timeout: 60000});
  await page.getByRole("button", {name: "Prendi in carico"}).click();
  await page.getByTestId("expert1-expert-workspace").waitFor({timeout: 60000});
  const mins = page.getByPlaceholder("Min");
  const maxs = page.getByPlaceholder("Max");
  const n = await mins.count();
  assert.ok(n >= 1, "Expert console must show Distinta lines");
  for (let i = 0; i < n; i++) {
    await mins.nth(i).fill("850");
    await maxs.nth(i).fill("890");
    await page.getByLabel("Validità").nth(i).fill(validUntil);
  }
  await page.getByRole("button", {name: "Aggiungi indicazione di canale generale"}).click();
  await page.getByRole("button", {name: "Anteprima cliente"}).click();
  await page.getByTestId("expert1-customer-preview").waitFor({timeout: 15000});
  await page.getByRole("button", {name: "Invia risposta"}).click();
  await page.getByText("Risposta inviata").waitFor({timeout: 60000});

  await ctx.clearCookies();
  await logIn(page, buyer);
  await page.goto(URL_ROOT + "/rfq-hub/distinte/" + DISTINTA + "#valutazione", {waitUntil: "domcontentloaded", timeout: 90000});
  await page.getByTestId("expert1-distinta-workspace").waitFor({timeout: 60000});
  await page.getByText("850").first().waitFor({timeout: 30000});
  await page.getByText("Valutazione dell’esperto").waitFor({timeout: 15000});
  const rfqCta = page.getByRole("link", {name: "Cerca fornitori e prepara RFQ"});
  await rfqCta.click();
  await page.waitForURL((u) => u.pathname === "/rfq-hub/distinte/" + DISTINTA && u.searchParams.get("from") === "expert1", {timeout: 30000});
  assert.ok(!(await page.getByRole("button", {name: /Invia RFQ|Invia richiesta/i}).count()), "No RFQ send control");

  const campaignsAfter = await buyerDb.from("buyer_rfq_campaigns").select("id").eq("source_distinta_id", DISTINTA);
  assert.equal(campaignsAfter.error, null);
  assert.equal(campaignsAfter.data?.length ?? 0, campaignCount, "Smoke must not create or send an RFQ");
  assert.equal(errors.length, 0, errors.join(" | "));
  await ctx.close();
} finally {
  await browser.close();
}
