/** HOME-CINE2A.8B: public-only disposable local screenshots; no credentials or writes. */
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.HOME_VISUAL_BASE_URL ?? "http://127.0.0.1:3000";
const output = process.env.HOME_VISUAL_OUT ?? "artifacts/home-cine2a-8b";
const targets = [
  { name: "mobile-320", width: 320, height: 720 },
  { name: "mobile-390", width: 390, height: 844 },
  { name: "tablet-768", width: 768, height: 1024 },
  { name: "desktop-1440", width: 1440, height: 900 },
];
await fs.mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true });
const report = [];
let errors = [];
try {
  for (const locale of ["it", "en"]) {
    for (const viewport of targets) {
      const context = await browser.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        locale: locale === "it" ? "it-IT" : "en-US",
        reducedMotion: "reduce", serviceWorkers: "block", acceptDownloads: false,
      });
      const page = await context.newPage();
      try {
        await page.route("**/*", async route => {
          const req = route.request();
          const url = new URL(req.url());
          if (!["GET", "HEAD"].includes(req.method()) || url.origin !== new URL(base).origin) return route.abort();
          return route.continue();
        });
        const url = base + (locale === "en" ? "/en" : "/");
        const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
        assert.equal(response?.status(), 200, url + " must respond 200");
        const primary = page.locator('section[aria-labelledby="home-cinematic-title"] a').filter({
          // HOME-CALC1: the Italian hero opens the full calculator from the quick weight card.
          hasText: locale === "it" ? "Apri la calcolatrice completa" : "Standards & weights",
        }).first();
        assert.equal(await primary.count(), 1, "Hero primary action missing");
        const href = await primary.getAttribute("href");
        assert.ok(href?.includes("/knowledge/tubes"), "Hero CTA must link to calculator");
        const cards = page.locator("#home-tools a");
        // HOME-CALC1: the five-tool shelf stays on the English home only.
        assert.equal(await cards.count(), locale === "it" ? 0 : 5, "Tool cards count");
        const metrics = await page.evaluate(() => ({
          documentWidth: document.documentElement.scrollWidth,
          viewportWidth: document.documentElement.clientWidth,
        }));
        assert.ok(metrics.documentWidth <= metrics.viewportWidth + 12,
          "Horizontal overflow " + JSON.stringify(metrics));
        const cta = await primary.boundingBox();
        assert.ok(cta && cta.width > 80 && cta.height >= 44 &&
          cta.x >= -2 && cta.x + cta.width <= viewport.width + 2,
          "Primary CTA clipped or too small");
        // HOME-DOCK-CLEANUP1: No duplicate floating buttons or tool iframes.
        // Public tools remain directly accessible from the hero and proof/gallery.
        assert.equal(await page.getByTestId("home-floating-dock").count(), 0,
          "The retired floating tool dock must not render");
        assert.equal(await page.locator("#home-floating-weights, #home-floating-request").count(), 0,
          "Retired modal dialogs must not render");
        const proof = page.locator("#steel-tools-proof");
        assert.equal(await proof.count(), 1, "The technical proof and public tool links must remain");
        assert.equal(await proof.locator('a[href*="/knowledge/tubes"]').count(), 1,
          "The calculator stays accessible as a direct page link");
        const billHref = locale === "it" ? "/distinta" : "/en/distinta";
        assert.equal(await proof.locator(`a[href="${billHref}"]`).count(), 1,
          "The bill builder stays accessible as a direct page link");
        const name = locale + "-" + viewport.name;
        await page.screenshot({ path: path.join(output, name + ".png"), fullPage: true, animations: "disabled" });
        report.push({ name, url, status: "pass", cards: await cards.count(), href, ...metrics });
      } catch (error) {
        errors.push({ locale, viewport: viewport.name, error: String(error) });
        try { await page.screenshot({ path: path.join(output, locale + "-" + viewport.name + "-failure.png"), fullPage: true }); } catch {}
      } finally { await context.close(); }
    }
  }
} finally {
  await browser.close();
  await fs.writeFile(path.join(output, "report.json"), JSON.stringify({ report, errors }, null, 2));
}
console.log(JSON.stringify({ report, errors }, null, 2));
assert.equal(errors.length, 0, "Visual acceptance failed; inspect report.json and screenshots");
