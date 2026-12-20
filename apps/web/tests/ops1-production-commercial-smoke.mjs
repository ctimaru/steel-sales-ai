/**
 * OPS1 — synthetic authenticated production smoke (commercial write path).
 *
 * After a governed production APPLY, verifies the negotiation workspace and one
 * internal note (comm_cycle2d_log). No email, no counterparty outreach.
 *
 * Required env:
 *   OPS1_SMOKE_CONFIRM=I_APPROVE_OPS1_PRODUCTION_SMOKE
 *   OPS1_SMOKE_EMAIL / OPS1_SMOKE_PASSWORD — dedicated commercial write user
 *   OPS1_SMOKE_RFQ_PATH — e.g. /commercial/rfqs/<uuid> in that user's org
 *
 * Optional:
 *   OPS1_SMOKE_BASE_URL (default https://www.smartsteelsales.com)
 *   OPS1_SMOKE_VERCEL_BYPASS — Vercel deployment protection header value
 *   OPS1_SMOKE_SUPABASE_URL — default production project (auth token POST only)
 */
import assert from "node:assert/strict";
import { chromium } from "playwright";

const ORIGIN = (process.env.OPS1_SMOKE_BASE_URL ?? "https://www.smartsteelsales.com").replace(/\/$/, "");
const SUPABASE_ORIGIN = (process.env.OPS1_SMOKE_SUPABASE_URL ?? "https://ecrafjdummcdfycznitx.supabase.co").replace(/\/$/, "");
const loginPath = "/login";

assert.equal(process.env.OPS1_SMOKE_CONFIRM, "I_APPROVE_OPS1_PRODUCTION_SMOKE", "Explicit acknowledgement required");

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

const marker = `OPS1-SMOKE-${Date.now().toString(36)}`;
const bypass = process.env.OPS1_SMOKE_VERCEL_BYPASS?.trim() ?? "";

const browser = await chromium.launch({ headless: true, channel: "chrome" });
let allowLoginPost = true;
let allowedServerActions = 0;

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
      url.pathname === rfqPath;
    if (login || serverAction) {
      if (serverAction) allowedServerActions++;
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
  const noteField = page.locator(`textarea[name="note"]`).first();
  await noteField.fill(`Collaudo OPS1 sintetico. ${marker}`);
  await page.getByRole("button", { name: "Salva nota", exact: true }).click();
  await page.getByText("Nota interna registrata.", { exact: true }).waitFor({ timeout: 60_000 });

  const timeline = page.getByTestId("commercial-negotiation-timeline");
  await timeline.waitFor({ state: "visible", timeout: 30_000 });
  assert.ok((await timeline.innerText()).includes(marker), "Timeline must show the synthetic note");
  assert.ok(allowedServerActions >= 1, "Expected one server-action POST on RFQ path");

  console.log(
    "OPS1_PRODUCTION_SMOKE_PASS",
    JSON.stringify({ origin: ORIGIN, path: rfqPath, marker, serverActions: allowedServerActions }),
  );
  await context.close();
} finally {
  await browser.close();
}