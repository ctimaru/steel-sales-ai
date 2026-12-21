/**
 * OPS1 — synthetic authenticated production smoke (commercial write path).
 *
 * After a governed production APPLY, verifies the negotiation workspace and one
 * internal note and one counterproposal (comm_cycle2d_log), then reloads once.
 * No email, no counterparty outreach. Use a disposable synthetic RFQ only.
 *
 * Required env:
 *   OPS1_SMOKE_CONFIRM=I_APPROVE_OPS1_SYNTHETIC_NOTE_AND_COUNTER
 *   OPS1_SMOKE_EMAIL / OPS1_SMOKE_PASSWORD — dedicated commercial write user
 *   OPS1_SMOKE_RFQ_PATH — e.g. /commercial/rfqs/<uuid> in that user's org
 *
 * Optional:
 *   OPS1_SMOKE_BASE_URL (default https://www.smartsteelsales.com)
 *   OPS1_SMOKE_VERCEL_BYPASS — Vercel deployment protection header value
 *   OPS1_SMOKE_SUPABASE_URL — default production project (auth token POST only)
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";

const ORIGIN = (process.env.OPS1_SMOKE_BASE_URL ?? "https://www.smartsteelsales.com").replace(/\/$/, "");
const SUPABASE_ORIGIN = (process.env.OPS1_SMOKE_SUPABASE_URL ?? "https://ecrafjdummcdfycznitx.supabase.co").replace(/\/$/, "");
const loginPath = "/login";

assert.equal(process.env.OPS1_SMOKE_CONFIRM, "I_APPROVE_OPS1_SYNTHETIC_NOTE_AND_COUNTER", "Explicit acknowledgement of both internal writes on a synthetic RFQ required");

const email = process.env.OPS1_SMOKE_EMAIL?.trim().toLowerCase() ?? "";
const password = process.env.OPS1_SMOKE_PASSWORD ?? "";
const rfqPath = process.env.OPS1_SMOKE_RFQ_PATH?.trim() ?? "";

assert.match(email, /^[^@\s]+@[^@\s]+\.[^@\s]+$/, "OPS1_SMOKE_EMAIL required");
assert.ok(password.length >= 12, "OPS1_SMOKE_PASSWORD required");
assert.match(rfqPath, /^\/commercial\/rfqs\/[0-9a-f-]{36}$/i, "OPS1_SMOKE_RFQ_PATH must be /commercial/rfqs/<uuid>");

const localPart = email.split("@")[0] ?? "";
assert.ok(
  /^(ops1|comm-cycle2d|rqg32)[-+.]/i.test(localPart) || /[+]ops1[-+.]/i.test(localPart),
  "Use a clearly synthetic account (ops1-, comm-cycle2d-, or rqg32- prefix/tag)",
);

const marker = `OPS1-SMOKE-${randomUUID()}`;
const noteMarker = `${marker}-NOTE`;
const counterMarker = `${marker}-COUNTER`;
const bypass = process.env.OPS1_SMOKE_VERCEL_BYPASS?.trim() ?? "";

const browser = await chromium.launch({ headless: true, channel: "chrome" });
let allowLoginPost = true;
let allowedServerActions = 0;
let pendingMarker = null;

try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: "it-IT",
    serviceWorkers: "block",
    acceptDownloads: false,
  });

  await context.route("**/*", async (route) => {
    const request = route.request();
    const method = request.method();
    if (method === "GET" || method === "HEAD") {
      if (bypass && new URL(request.url()).origin === ORIGIN) {
        return route.continue({
          headers: { ...request.headers(), "x-vercel-protection-bypass": bypass },
        });
      }
      return route.continue();
    }
    const url = new URL(request.url());
    const login =
      allowLoginPost &&
      method === "POST" &&
      ((url.origin === ORIGIN && url.pathname === loginPath) ||
        (url.origin === SUPABASE_ORIGIN && url.pathname === "/auth/v1/token" &&
          url.searchParams.get("grant_type") === "password"));
    const serverAction =
      !allowLoginPost &&
      method === "POST" &&
      url.origin === ORIGIN &&
      url.pathname === rfqPath &&
      pendingMarker !== null &&
      request.postData()?.includes(pendingMarker);
    if (login || serverAction) {
      if (serverAction) {
        allowedServerActions++;
        pendingMarker = null; // No retry or second write for this marker.
      }
      const headers = { ...request.headers() };
      if (bypass && url.origin === ORIGIN) headers["x-vercel-protection-bypass"] = bypass;
      return route.continue({ headers });
    }
    return route.abort("blockedbyclient");
  });

  const page = await context.newPage();
  const loginRes = await page.goto(`${ORIGIN}${loginPath}?next=${encodeURIComponent(rfqPath)}`, {
    waitUntil: "domcontentloaded",
    timeout: 90_000,
  });
  assert.ok(loginRes && loginRes.status() < 500, "Login page unavailable");
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "Accedi", exact: true }).click();
  await page.waitForURL((u) => u.origin === ORIGIN && u.pathname !== loginPath, { timeout: 90_000 });
  allowLoginPost = false;

  const rfqRes = await page.goto(`${ORIGIN}${rfqPath}`, { waitUntil: "domcontentloaded", timeout: 90_000 });
  assert.ok(!rfqRes || rfqRes.status() < 500, "RFQ page failed");
  const workspace = page.getByTestId("commercial-negotiation-workspace");
  await workspace.waitFor({ state: "visible", timeout: 60_000 });

  const forms = page.getByTestId("commercial-negotiation-forms");
  await forms.waitFor({ state: "visible", timeout: 30_000 });
  const timeline = workspace.getByTestId("commercial-negotiation-timeline");
  async function verifyEntry(marker, label) {
    const row = timeline.getByRole("listitem").filter({ hasText: marker });
    await row.waitFor({ state: "visible", timeout: 30_000 });
    assert.equal(await row.count(), 1, "Exactly one persisted row expected: " + label);
    assert.ok(await row.getByText(label, { exact: true }).isVisible(), "Unexpected timeline entry type");
  }

  await forms.getByLabel("Nota interna", { exact: true }).fill(`Collaudo OPS1 sintetico. ${noteMarker}`);
  pendingMarker = noteMarker;
  await forms.getByRole("button", { name: "Salva nota", exact: true }).click();
  await forms.getByText("Nota interna registrata.", { exact: true }).waitFor({ timeout: 60_000 });
  assert.equal(allowedServerActions, 1, "Exactly one authenticated write expected for note");
  await verifyEntry(noteMarker, "Nota interna");

  await forms.getByLabel("Controproposta", { exact: true }).fill(`Collaudo OPS1 sintetico. ${counterMarker}`);
  pendingMarker = counterMarker;
  await forms.getByRole("button", { name: "Registra controproposta", exact: true }).click();
  await forms.getByText("Controproposta registrata.", { exact: true }).waitFor({ timeout: 60_000 });
  assert.equal(allowedServerActions, 2, "Exactly two authenticated writes expected");
  await verifyEntry(counterMarker, "Controproposta");

  // No writes allowed during reload; verify fresh server-rendered timeline.
  const reload = await page.reload({ waitUntil: "domcontentloaded", timeout: 90_000 });
  assert.ok(reload && reload.ok(), "RFQ reload failed");
  assert.equal(new URL(page.url()).pathname, rfqPath, "Reload must remain on the synthetic RFQ");
  await verifyEntry(noteMarker, "Nota interna");
  await verifyEntry(counterMarker, "Controproposta");
  assert.equal(allowedServerActions, 2, "Reload must not trigger another write");

  console.log(
    "OPS1_PRODUCTION_SMOKE_PASS",
    JSON.stringify({ origin: ORIGIN, path: rfqPath, noteMarker, counterMarker, serverActions: allowedServerActions, reloadVerified: true }),
  );
  await context.close();
} finally {
  await browser.close();
}