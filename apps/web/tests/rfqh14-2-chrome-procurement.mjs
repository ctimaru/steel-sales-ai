/**
 * RFQH14.2 — Real Google Chrome stable + local Supabase GoTrue + Next.js.
 * Two supplier tokens are random, ephemeral and never printed or persisted.
 * No Vercel, production DB, Resend/SMTP, external buyer or supplier requests.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
const homeHeading = (name) => new RegExp("^(Buongiorno|Buonasera), " + name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "$"); // HOME-FIRSTRUN1B title

const origin = process.env.DEMOTEST23_WEB_URL;
assert.equal(origin, "http://127.0.0.1:3000", "External Next URL prohibited");
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL, "http://127.0.0.1:54321", "External Supabase prohibited");
const temp = process.env.RUNNER_TEMP;
assert.ok(temp, "GitHub runner ephemeral directory required");
const personas = JSON.parse(readFileSync(path.join(temp, "demotest23-personas.json"), "utf8"));
const tokens = JSON.parse(readFileSync(path.join(temp, "rfqh14-2-tokens.json"), "utf8"));
const buyer = personas.find(p => p.id === "buyer");
const producer = personas.find(p => p.id === "producer");
const trader = personas.find(p => p.id === "trader");
assert.ok(buyer && producer && trader && tokens.producer.token && tokens.trader.token);
const rfqPath = "/rfq-hub/" + buyer.rfq;
const checks = [];
const browser = await chromium.launch({ headless: true, channel: "chrome" });

const redact = x => String(x).replaceAll(tokens.producer.token, "[private producer token]")
  .replaceAll(tokens.trader.token, "[private trader token]");

async function step(label, fn) {
  try {
    await fn();
    checks.push(label);
    console.log("RFQH14.2 Chrome PASS", label);
  } catch (error) {
    console.error("RFQH14.2 Chrome FAIL", label, redact(error instanceof Error ? error.message : error));
    throw new Error("RFQH14.2 Chrome check failed: " + label);
  }
}
async function visit(page, href) {
  const res = await page.goto(origin + href, {waitUntil: "domcontentloaded",timeout: 90000});
  assert.ok(res, "No HTTP response");
  assert.ok(res.status() < 500, "Unexpected server HTTP " + res.status());
}
async function realLogin(page, person) {
  await visit(page, "/login");
  await page.locator('input[name="email"]').fill(person.email);
  await page.locator('input[name="password"]').fill(person.password);
  await page.getByRole("button",{name:"Accedi",exact:true}).click();
  await page.waitForURL(url => url.pathname === "/dashboard", {timeout:90000});
  await page.getByRole("heading", {name: homeHeading(person.name) })
    .waitFor({state:"visible",timeout:60000});
}
async function checkMobile(page, label) {
  await page.waitForLoadState("domcontentloaded");
  await page.locator("body").waitFor({state:"visible"});
  const widths = await page.evaluate(() => ({
    viewport:document.documentElement.clientWidth,full:document.documentElement.scrollWidth,
  }));
  assert.ok(widths.full <= widths.viewport + 12,
    label + " body overflow " + widths.full + " vs " + widths.viewport);
  const body = await page.locator("body").innerText();
  assert.ok(!body.includes("Application error: a server-side exception"),label + " runtime crash");
  assert.ok(body.trim().length > 40,label + " blank page");
}

try {
  const anon = await browser.newContext({viewport:{width:1440,height:900},locale:"it-IT"});
  const anonPage = await anon.newPage();
  await step("anonymous buyer RFQ redirects to login or real not-found", async () => {
    await visit(anonPage,rfqPath);
    await anonPage.waitForURL(url => url.pathname === "/login" || url.pathname === rfqPath,
      {timeout:30000});
    const body = await anonPage.locator("body").innerText();
    assert.ok(!body.includes(buyer.rfqTitle),"buyer RFQ title leaked");
  });
  await step("unknown supplier RFQ capability reveals no business details", async () => {
    await visit(anonPage,"/rfq/respond/" + "0".repeat(64));
    await anonPage.getByRole("heading",{name:"Link RFQ non disponibile"}).waitFor();
    const body = await anonPage.locator("body").innerText();
    assert.ok(!body.includes(buyer.rfqTitle));
  });
  await step("unknown supplier PO capability is rejected", async () => {
    await visit(anonPage,"/po/respond/" + "0".repeat(64));
    await anonPage.getByRole("heading",{name:"Link ordine non valido"}).waitFor();
  });
  await anon.close();

  const supplierContexts = {};
  for (const supplier of [producer,trader]) {
    const name = supplier.id;
    const ctx = await browser.newContext({viewport:{width:1440,height:900},locale:"it-IT"});
    supplierContexts[name] = ctx;
    const page = await ctx.newPage();
    const route = "/rfq/respond/" + tokens[name].token;
    await step(name + " anonymous isolated capability opens requested RFQ", async () => {
      await visit(page,route);
      await page.getByRole("heading",{name:buyer.rfqTitle,exact:true})
        .waitFor({state:"visible",timeout:60000});
      const body = await page.locator("body").innerText();
      assert.match(body,/EN 10210/);
      assert.match(body,/EN 10219/);
      assert.ok(!body.includes("DEMO Steel Processing"));
      const competitor = name === "producer" ? "DEMO Tubes Trading" : "DEMO Steel Manufacturing";
      assert.ok(!body.includes(competitor),"Competing supplier identity leaked");
      // Buyer has target price 900€/t and 22.5€/m in source data.
      assert.ok(!/Target\s*(?:€|EUR|prezzo)?\s*900\b/i.test(body),"Buyer private target disclosed");
      assert.ok(!body.includes("€ 22,5/m"),"Buyer private metre target disclosed");
      assert.ok(body.includes("Target buyer non condiviso"),"Supplier privacy guidance missing");
    });
    await step(name + " Chrome guest UI supports private line-level quote",async()=>{
      assert.ok(await page.getByRole("button",{name:"Salva bozza"}).isVisible());
      assert.ok(await page.getByRole("button",{name:"Invia offerta"}).isVisible());
    });
    if (name === "producer") {
      await step("producer submits local quote in browser with normalized prices",async()=>{
        // Playwright may edit SSR input markup before React event handlers mount.
        // This explicit gate matches the user-visible inert hydration contract.
        await page.locator('[data-supplier-response-ready="true"]')
          .waitFor({state:"attached",timeout:60000});
        const prices=page.locator('input[placeholder="es. 760"]');
        assert.equal(await prices.count(),2,"Expected mixed two-line RFQ");
        await prices.nth(0).fill("735");
        await prices.nth(1).fill("755");
        assert.equal(await prices.nth(0).inputValue(),"735","First price captured after hydration");
        assert.equal(await prices.nth(1).inputValue(),"755","Second price captured after hydration");
        await page.getByRole("button",{name:"Salva bozza"}).click();
        await page.getByText("Bozza salvata.",{exact:true})
          .waitFor({state:"visible",timeout:45000});
        assert.equal(await prices.nth(0).inputValue(),"735","First quoted price must survive draft save");
        assert.equal(await prices.nth(1).inputValue(),"755","Second quoted price must survive draft save");
        await page.getByRole("button",{name:"Invia offerta"}).click();
        await page.getByText(/Offerta inviata|submitted/i).first()
          .waitFor({state:"visible",timeout:45000});
      });
    }
  }

  await step("trader cannot see producer private offer after producer submission", async () => {
    const page = supplierContexts.trader.pages()[0];
    await page.reload({waitUntil:"domcontentloaded"});
    await page.getByRole("heading",{name:buyer.rfqTitle,exact:true})
      .waitFor({state:"visible",timeout:60000});
    const body = await page.locator("body").innerText();
    assert.ok(!/\b735\b|\b755\b/.test(body),"Competing supplier unit prices leaked");
  });
  for (const context of Object.values(supplierContexts)) await context.close();

  const buyerContext=await browser.newContext({viewport:{width:1440,height:900},locale:"it-IT"});
  const buyerPage=await buyerContext.newPage();
  await step("buyer uses real GoTrue login",()=>realLogin(buyerPage,buyer));
  await step("buyer private RFQ detail receives supplier quote",async()=>{
    await visit(buyerPage,rfqPath);
    await buyerPage.getByRole("heading",{name:buyer.rfqTitle,exact:true})
      .waitFor({state:"visible",timeout:60000});
    const body=await buyerPage.locator("body").innerText();
    assert.ok(body.includes("735"),"Normalized submitted supplier quote not shown");
    assert.ok(body.includes("DEMO Steel Manufacturing"),"Supplier missing");
  });
  // COMMERCIAL-VISION1.A6: the submitted local quote must also reach the
  // new worklist and the same supplier's private address book. No dispatch.
  let buyerSupplierPath;
  await step("buyer offer shortcut and supplier history reconcile the submitted local quote",async()=>{
    await visit(buyerPage,"/rfq-hub?stato=offerte");
    await buyerPage.getByTestId("rfq-hub-list").waitFor({state:"visible",timeout:60000});
    assert.equal(await buyerPage.getByTestId("rfq-hub-search-unavailable").count(),0);
    const request = buyerPage.getByTestId("rfq-hub-row").filter({hasText:buyer.rfqTitle});
    await request.waitFor({state:"visible",timeout:60000});
    assert.ok(await request.getByRole("link",{name:"Confronta offerte",exact:true}).isVisible());
    await visit(buyerPage,"/rfq-hub/suppliers");
    const supplier = buyerPage.getByTestId("supplier-book-row").filter({hasText:"DEMO Steel Manufacturing"}).first();
    await supplier.waitFor({state:"visible",timeout:60000});
    buyerSupplierPath = await supplier.getByRole("link",{name:"Scheda",exact:true}).getAttribute("href");
    assert.match(buyerSupplierPath ?? "", /^\/rfq-hub\/suppliers\/[0-9a-f-]{36}$/);
    await visit(buyerPage,buyerSupplierPath);
    await buyerPage.getByTestId("supplier-card-reactivity").waitFor({state:"visible",timeout:60000});
    const history=buyerPage.getByTestId("supplier-card-requests");
    await history.waitFor({state:"visible",timeout:60000});
    assert.match(await history.innerText(),/offerta ricevuta/);
    const price=buyerPage.getByTestId("supplier-card-prices");
    await price.waitFor({state:"visible",timeout:60000});
    assert.match(await price.innerText(),/735/);
    assert.match(await price.innerText(),/755/);
    const link=history.locator('a[href="'+rfqPath+'"]');
    assert.equal(await link.count(),1,"One canonical request per supplier history");
    await link.click();
    await buyerPage.waitForURL(u=>u.pathname===rfqPath,{timeout:60000});
    await buyerPage.getByRole("heading",{name:buyer.rfqTitle,exact:true}).waitFor({state:"visible",timeout:60000});
  });
  // RFQHUB1: the old Inbox address lands on Centro RFQ «Da gestire».
  await step("buyer old inbox address redirects to Centro RFQ",async()=>{
    await visit(buyerPage,"/rfq-hub/inbox");
    await buyerPage.waitForURL(u=>u.pathname==="/rfq-hub"&&u.searchParams.get("vista")==="da-gestire",{timeout:60000});
    await buyerPage.getByTestId("rfq-hub-list").waitFor({state:"visible",timeout:60000});
  });
  for (const route of ["/rfq-hub?vista=da-gestire","/rfq-hub/suppliers","/rfq-hub/intelligence"]) {
    await step("buyer own procurement page "+route,async()=>{
      await visit(buyerPage,route);
      const body=await buyerPage.locator("body").innerText();
      assert.ok(body.trim().length>80);
      assert.ok(!body.includes("Application error: a server-side exception"));
    });
  }
  await buyerContext.close();

  for (const other of [trader,producer]) {
    const ctx=await browser.newContext({viewport:{width:1440,height:900},locale:"it-IT"});
    const page=await ctx.newPage();
    await step(other.id + " real GoTrue login for cross-tenant RFQH14 security",()=>realLogin(page,other));
    await step(other.id + " cannot read buyer procurement",async()=>{
      await visit(page,rfqPath);
      await page.waitForFunction(title=>{
        const txt=document.body.innerText;
        return /404|non trovata|not found|could not be found/i.test(txt)||txt.includes(title);
      },buyer.rfqTitle,{timeout:60000});
      const body=await page.locator("body").innerText();
      assert.ok(!body.includes(buyer.rfqTitle),"Cross-tenant RFQ exposed");
      assert.ok(!body.includes("735"),"Cross-tenant supplier price exposed");
      assert.ok(buyerSupplierPath,"Buyer supplier fixture required");
      await visit(page,buyerSupplierPath);
      await page.getByRole("heading",{name:"Fornitore non disponibile",exact:true}).waitFor({state:"visible",timeout:60000});
      assert.equal(await page.getByTestId("supplier-card-prices").count(),0,"Cross-tenant private price history must not render");
    });
    await ctx.close();
  }

  for (const width of [390,430]) {
    const mctx=await browser.newContext({
      viewport:{width,height:width===390?844:932},isMobile:true,deviceScaleFactor:2,locale:"it-IT"
    });
    const page=await mctx.newPage();
    await step("Chrome mobile "+width+" buyer real login",()=>realLogin(page,buyer));
    for (const route of [rfqPath,"/rfq-hub","/rfq-hub/suppliers","/rfq-hub/intelligence"]) {
      await step("Chrome mobile "+width+" buyer "+route,async()=>{
        await visit(page,route);
        await checkMobile(page,route);
      });
    }
    const guest=await mctx.newPage();
    await step("Chrome mobile "+width+" supplier portal without login",async()=>{
      await visit(guest,"/rfq/respond/"+tokens.trader.token);
      await guest.getByRole("heading",{name:buyer.rfqTitle,exact:true})
        .waitFor({state:"visible",timeout:60000});
      await checkMobile(guest,"supplier portal");
    });
    await mctx.close();
  }

  console.log("RFQH14.2 CHROME PASS",checks.length,
    "checks, ephemeral GoTrue identities, supplier quote submitted locally, no Vercel traffic");
} finally {
  await browser.close();
}
