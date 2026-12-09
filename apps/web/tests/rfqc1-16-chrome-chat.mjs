/**
 * RFQC1.16 — LOCAL-ONLY authenticated RFQ chat smoke at 1440/390/320.
 * Reuse ephemeral GoTrue persona and RFQH14.2 synthetic quote fixture.
 * No provider calls, real accounts, screenshots, logs of tokens or dispatch.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const origin = process.env.DEMOTEST23_WEB_URL;
assert.equal(origin, "http://127.0.0.1:3000", "External frontend forbidden");
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL, "http://127.0.0.1:54321", "External Supabase forbidden");
assert.ok(process.env.RUNNER_TEMP, "Ephemeral CI runner required");
const people = JSON.parse(readFileSync(path.join(process.env.RUNNER_TEMP, "demotest23-personas.json"), "utf8"));
const buyer = people.find(person => person.id === "buyer");
assert.ok(buyer?.rfq && buyer?.email && buyer?.password && buyer?.rfqTitle);
const browser = await chromium.launch({ headless: true, channel: "chrome" });
const checks = [];

async function check(label, callback) {
  try {
    await callback();
    checks.push(label);
    console.log("RFQC1.16 LOCAL PASS", label);
  } catch (error) {
    // Never print browser state, auth tokens, private page content or credentials.
    console.error("RFQC1.16 LOCAL FAIL", label);
    throw new Error("RFQC1.16 browser acceptance failed: " + label);
  }
}

try {
  for (const width of [1440, 390, 320]) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, locale: "it-IT", serviceWorkers:"block" });
    // Match the existing FLOW1 local-only browser policy. Deny egress before
    // authentication; still count every attempted POST in the invariant.
    await context.route("**/*",route=>{
      const host=new URL(route.request().url()).hostname;
      return ["127.0.0.1","localhost","[::1]"].includes(host)?route.continue():route.abort();
    });
    try {
      const page = await context.newPage();
      // Same direct authenticated handoff as C.4.E. Avoid starting unrelated
      // dashboard server actions in the browser used to measure zero POST.
      const rfqPath = "/rfq-hub/" + encodeURIComponent(buyer.rfq);
      await page.goto(origin + "/login?next=" + encodeURIComponent(rfqPath), {
        waitUntil: "domcontentloaded", timeout: 90000,
      });
      const consent = page.getByRole("dialog", { name: "Cookie e privacy", exact: true });
      if (await consent.isVisible()) await consent.getByRole("button", { name: "Accetta necessari", exact: true }).click();
      await page.locator('input[name="email"]').fill(buyer.email);
      await page.locator('input[name="password"]').fill(buyer.password);
      await page.getByRole("button", { name: "Accedi", exact: true }).click();
      await page.waitForURL(url => url.origin === origin && url.pathname === rfqPath, { timeout: 90000 });
      if (await consent.isVisible()) await consent.getByRole("button", { name: "Accetta necessari", exact: true }).click();

      await check("buyer RFQ chat first viewport " + width, async () => {
        const work = page.getByTestId("rfqc1-chat-workspace");
        await work.waitFor({ state: "visible", timeout: 60000 });
        assert.equal(await work.getByRole("heading", { name: buyer.rfqTitle, exact: true }).count(), 1);
        assert.equal(await work.getByRole("heading", { name: "Confronto offerte", exact: true }).count(), 1);
        assert.ok(await work.getByRole("tab", { name: /DEMO Steel Manufacturing/ }).isVisible());
        assert.ok(await work.getByRole("tab", { name: /DEMO Tubes Trading/ }).isVisible());
        assert.ok(await work.locator('a[href="#rfqc1-comparison"]').count() === (width < 1280 ? 1 : 0) ||
          await work.locator('a[href="#rfqc1-comparison"]').count() === 1);
      });

      await check("supplier threads are isolated " + width, async () => {
        const work = page.getByTestId("rfqc1-chat-workspace");
        const producer = work.getByRole("tab", { name: /DEMO Steel Manufacturing/ });
        const trader = work.getByRole("tab", { name: /DEMO Tubes Trading/ });
        await producer.click();
        const thread = work.getByRole("tabpanel");
        assert.ok((await thread.innerText()).includes("735"), "Submitted synthetic quote hidden from producer thread");
        assert.ok(await thread.getByText(/Offerta ricevuta/).first().isVisible(), "Offer card missing");
        await trader.click();
        assert.ok(!(await thread.innerText()).includes("735"), "Producer quote appeared in unrelated supplier thread");
        assert.ok(!(await thread.innerText()).includes("755"), "Producer second-line quote appeared in unrelated thread");
        assert.ok(await work.getByRole("heading", { name: "Confronto offerte", exact: true }).isVisible());
      });

      // C.4.C: extend the existing synthetic session, no extra logins or provider calls.
      await check("shared Buyer decision panel " + width, async () => {
        const panel = page.getByTestId("commercial-offer-decision");
        await panel.waitFor({ state: "visible", timeout: 60000 });
        assert.equal(await panel.count(), 1);
        assert.equal(await page.getByTestId("commercial-offer-summary").count(), 1);
        assert.ok(await panel.getByTestId("commercial-offer-row").count() > 0, "Authorized material RPC evidence missing");
        await panel.getByRole("button", { name: "Giorni", exact: true }).click();
        assert.equal(await panel.getByRole("button", { name: "Giorni", exact: true }).getAttribute("aria-pressed"), "true");
        await panel.getByRole("button", { name: "Lavorazioni", exact: true }).click();
        assert.ok(await panel.getByText(/Lavorazioni non disponibili in questo ambiente/).isVisible(), "Service gate must remain off in this fixture");
        await panel.getByRole("button", { name: "Combinazione", exact: true }).click();
        assert.equal(await panel.getByTestId("commercial-offer-combined-total").count(), 0, "Missing service cannot become a free cost");
        await panel.getByRole("button", { name: "Materiali", exact: true }).click();
        await panel.getByRole("button", { name: "Prezzo", exact: true }).click();
      });

      // C.4.D/E: same authenticated synthetic RFQ. Wait for hydrated controls and
      // assert each answer by its actual heading rather than a racing DOM snapshot.
      await check("private offer analysis never enters supplier conversation " + width, async () => {
        let phase = "assistant-presence";
        const work = page.getByTestId("rfqc1-chat-workspace");
        const assistant = work.getByTestId("commercial-offer-assistant");
        const requests = [];
        const onRequest = request => {
          if (request.method() !== "POST") return;
          // Fixed categories only; never log a URL, query, header, payload or ID.
          const url = new URL(request.url());
          requests.push(url.origin === "http://127.0.0.1:54321" ? (
            url.pathname === "/rest/v1/rpc/nc31_workspace_notifications_read" ? "local-workspace-notification-read" :
            url.pathname === "/rest/v1/rpc/nc32_platform_notifications_read" ? "local-platform-notification-read" :
            url.pathname.startsWith("/auth/v1/") ? "local-auth" : url.pathname.startsWith("/rest/v1/rpc/") ? "local-other-rpc" : "local-supabase") :
            url.origin !== origin ? (["127.0.0.1","localhost","[::1]"].includes(url.hostname) ? "other-loopback" :
              /(^|\.)google-analytics\.com$|(^|\.)googletagmanager\.com$/.test(url.hostname) ? "google-analytics" :
              /(^|\.)(vercel-scripts\.com|vercel-insights\.com|vercel-analytics\.com)$/.test(url.hostname) ? "vercel-analytics" : "external") :
            url.pathname === "/dashboard" ? "dashboard" :
            url.pathname === rfqPath || url.pathname.startsWith("/marketplace/rfq-hub/") ? "rfq" :
            url.pathname.startsWith("/api/") ? "api" : "other-local");
        };
        try {
          await assistant.waitFor({state:"visible",timeout:60000});
          assert.equal(await assistant.count(), 1);
          phase = "capture-supplier-thread";
          const thread = work.getByRole("tabpanel");
          const threadBefore = await thread.innerText();
          const composer = work.getByTestId("rfqc1-composer");
          const supplierDraft = composer.getByRole("textbox",{name:"Messaggio al fornitore",exact:true});
          const draft = await supplierDraft.inputValue();
          const initialURL = page.url();
          page.on("request", onRequest);
          phase = "open-and-hydrate";
          if (!await assistant.evaluate(el=>el.open)) await assistant.locator("summary").click();
          await assistant.locator('[data-assistant-ready="true"]').waitFor({state:"attached",timeout:60000});
          const question = assistant.getByRole("textbox", { name: "Domanda privata", exact: true });
          const answer = assistant.getByTestId("commercial-offer-assistant-answer");
          await question.waitFor({state:"visible",timeout:10000});
          assert.ok(await question.isEnabled(), "Private input must be hydrated");
          phase = "service-disabled";
          // Playwright isDisabled() does not recognize native HTMLOptionElement disabled.
          // Assert the actual DOM contract, not the driver's generalized role helper.
          const scopeControl = assistant.getByRole("combobox", { name: "Ambito analisi", exact: true });
          const serviceOption = scopeControl.locator('option[value="service"]');
          assert.equal(await serviceOption.count(),1,"Exactly one service choice");
          assert.deepEqual(await serviceOption.evaluate(el=>({
            option:el instanceof HTMLOptionElement,
            disabled:el.disabled,
            nativeDisabled:el.matches(":disabled"),
          })),{option:true,disabled:true,nativeDisabled:true},"Service choice must be natively disabled");
          assert.equal(await scopeControl.inputValue(),"material","Only material scope is active");
          const analyze = assistant.getByRole("button", { name: "Analizza", exact: true });
          phase = "price-answer";
          await question.fill("Quale offerta completa costa meno?");
          await analyze.click();
          await answer.getByRole("heading",{name:/Prezzo netto completo|Benchmark netto condizionato/}).waitFor({timeout:10000});
          assert.ok(await answer.getByTestId("commercial-offer-assistant-source").count() > 0, "Answer must cite an actual revision");
          phase = "negotiation-requires-reference";
          await question.fill("Quali condizioni devo negoziare?");
          await analyze.click();
          await answer.getByRole("heading",{name:/Seleziona l.offerta e la revisione/}).waitFor({timeout:10000});
          phase = "explicit-revision";
          const reference = assistant.getByRole("combobox", { name: "Revisione da analizzare", exact: true });
          const selected = reference.locator("option").filter({ hasText: /DEMO Steel Manufacturing/ }).first();
          assert.equal(await selected.count(), 1);
          const selectedValue = await selected.getAttribute("value");
          assert.ok(selectedValue,"Actual authorized revision key required");
          await reference.selectOption(selectedValue);
          await analyze.click();
          await answer.getByTestId("commercial-offer-assistant-source").filter({hasText:"DEMO Steel Manufacturing"}).waitFor({timeout:10000});
          assert.equal(await answer.getByTestId("commercial-offer-assistant-source").count(),1);
          phase = "unsupported-send-command";
          await question.fill("Invia automaticamente l'offerta");
          await analyze.click();
          await answer.getByRole("heading",{name:"Domanda non riconosciuta.",exact:true}).waitFor({timeout:10000});
          assert.equal(await answer.getByTestId("commercial-offer-assistant-source").count(), 0);
          phase = "verify-no-write";
          // Preserve every original invariant, but report which failed without
          // exposing tenant data. Evaluate all five before failing the gate.
          const invariants = {
            draftUnchanged: (await supplierDraft.inputValue()) === draft,
            timelineUnchanged: (await thread.innerText()) === threadBefore,
            noConfirmation: (await composer.getByRole("button", { name: "Confermo e invio" }).count()) === 0,
            urlUnchanged: page.url() === initialURL,
            zeroPost: requests.length === 0,
          };
          const postCategories = Object.fromEntries(
            ["external", "google-analytics", "vercel-analytics", "local-auth", "local-workspace-notification-read", "local-platform-notification-read", "local-other-rpc", "local-supabase", "other-loopback", "dashboard", "rfq", "api", "other-local"].map(category =>
              [category, requests.filter(item => item === category).length]),
          );
          console.log("C4D NO-WRITE EVIDENCE", width, JSON.stringify({ ...invariants, postCategories }));
          assert.deepEqual(invariants, {
            draftUnchanged: true, timelineUnchanged: true, noConfirmation: true,
            urlUnchanged: true, zeroPost: true,
          }, "All five private-analysis invariants must hold");
          await assistant.locator("summary").click();
        } catch(e) {
          // Fixed phase labels only, no Playwright error messages or private DOM.
          console.error("C4D PRIVATE ANALYSIS CHECKPOINT",width,phase,e instanceof Error?e.name:"Error");
          throw e;
        } finally {
          page.off("request", onRequest);
        }
      });

      await check("screen width and manual send gate " + width, async () => {
        const bounds = await page.evaluate(() => ({
          clientWidth: document.documentElement.clientWidth,
          scrollWidth: document.documentElement.scrollWidth,
        }));
        assert.ok(bounds.scrollWidth <= bounds.clientWidth + 12, "Horizontal document overflow");
        const composer = page.getByTestId("rfqc1-composer");
        assert.ok(await composer.isVisible(), "Private composer missing");
        assert.equal(await composer.getByRole("button", { name: "Confermo e invio" }).count(), 0,
          "Confirmation must not be shown before review");
        assert.ok(!(await page.locator("body").innerText()).includes("Application error: a server-side exception"));
      });
    } finally {
      await context.close();
    }
  }
  console.log("RFQC1.16 CHROME PASS", checks.length, "local-only browser checks across 1440/390/320; zero sends");
} finally {
  await browser.close();
}
