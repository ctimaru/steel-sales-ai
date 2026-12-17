/**
 * COMM-SIMPLE1 — local-only visual density acceptance at 1440/768/390/320.
 * Synthetic buyer/viewer, throwaway GoTrue+Postgres, reversible favorite write only; no provider email.
 * Screenshots contain synthetic workspace data only; no login or token capture.
 */
import assert from "node:assert/strict";
import { readFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const origin = process.env.DEMOTEST23_WEB_URL;
assert.equal(origin, "http://127.0.0.1:3000", "Visual QA cannot target production");
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL, "http://127.0.0.1:54321", "Throwaway Supabase only");
const temp = process.env.RUNNER_TEMP;
assert.ok(temp, "CI-only screenshots");
const personas = JSON.parse(readFileSync(path.join(temp, "demotest23-personas.json"), "utf8"));
const buyer = personas.find(p => p.id === "buyer");
const viewer = personas.find(p => p.id === "buyerViewer");
assert.ok(buyer?.email && buyer?.password && buyer?.rfq && viewer, "Synthetic buyer and viewer fixtures required");
const output = path.join(temp, "comm-simple1-synthetic-visual");
mkdirSync(output, { recursive: true });

async function login(page, persona = buyer) {
  await page.goto(origin + "/login", { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.locator('input[name="email"]').fill(persona.email);
  await page.locator('input[name="password"]').fill(persona.password);
  await page.getByRole("button", { name: "Accedi", exact: true }).click();
  await page.waitForURL(url => url.pathname === "/dashboard", { timeout: 90000 });
}
async function noOverflow(page, label) {
  const sizes = await page.evaluate(() => ({
    view: document.documentElement.clientWidth,
    document: document.documentElement.scrollWidth,
  }));
  assert.ok(sizes.document <= sizes.view + 12, label + " overflow " + JSON.stringify(sizes));
}
// A8: measure computed text-fill (including legacy cascade overrides), not
// a class-name proxy. The page and all fixtures are disposable and local.
async function assertCommercialActions(scope, label) {
  const values = await scope.locator("[data-commercial-action]").evaluateAll(elements => {
    function rgba(value) {
      const n = value.match(/[\d.]+/g)?.map(Number);
      if (!n || n.length < 3) throw Error("Unsupported computed colour: " + value);
      return [n[0], n[1], n[2], n[3] ?? 1];
    }
    function blend(top, bottom) {
      return [0,1,2].map(i => top[i]*top[3]+bottom[i]*(1-top[3])).concat(1);
    }
    function bg(el) {
      const stack = [];
      for (let node=el; node; node=node.parentElement) stack.push(rgba(getComputedStyle(node).backgroundColor));
      return stack.reverse().reduce((base, top)=>blend(top,base), [255,255,255,1]);
    }
    function lum(rgb) {
      return rgb.slice(0,3).map(v=>v/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4)
        .reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
    }
    function contrast(a,b) {const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
    return elements.filter(el=>el.getClientRects().length && getComputedStyle(el).visibility==="visible").map(el=>{
      const css=getComputedStyle(el), rect=el.getBoundingClientRect();
      const textNodes=[el,...el.querySelectorAll("span,strong,small")].filter(node=>Array.from(node.childNodes).some(n=>n.nodeType===3 && n.textContent.trim()));
      const ratios=textNodes.map(node=>{const s=getComputedStyle(node), background=bg(node);
        return contrast(blend(rgba(s.webkitTextFillColor||s.color),background),background);});
      const minHeight=["filter","chip","ghost","disclosure"].includes(el.dataset.commercialAction)?36:44;
      const background=bg(el), border=rgba(css.borderTopColor);
      return {variant:el.dataset.commercialAction, label:el.textContent.trim().slice(0,60),
        ratios, height:rect.height,width:rect.width,minHeight,
        radius:parseFloat(css.borderTopLeftRadius),
        disabled:el.matches(":disabled"), opacity:Number(css.opacity),
        selected:el.getAttribute("aria-current")==="page",
        color:css.webkitTextFillColor||css.color, background:css.backgroundColor,
        borderContrast:contrast(blend(border,background),bg(el.parentElement)),
        shadow:css.boxShadow, transition:css.transitionDuration};
    });
  });
  assert.ok(values.length, label + ": scoped action controls required");
  for (const v of values) {
    const hint=label+" "+JSON.stringify(v);
    assert.ok(v.ratios.length && v.ratios.every(r=>r>=4.5), "Text contrast "+hint);
    assert.ok(v.height>=v.minHeight-.5 && v.width>=24, "Target size "+hint);
    assert.ok(v.radius>=18,"Capsule radius "+hint);
    assert.equal(v.opacity,1,"Do not fade enabled or disabled text "+hint);
    assert.ok(v.transition.split(",").every(s=>parseFloat(s)===0),"Reduced motion "+hint);
    if(v.selected && v.variant==="filter") assert.equal(v.color,"rgb(255, 255, 255)","Selected foreground "+hint);
    if(v.variant==="primary" && !v.disabled) assert.notEqual(v.shadow,"none","Primary elevation "+hint);
    if(!v.disabled && v.variant!=="ghost") assert.ok(v.borderContrast>=3,"Control boundary "+hint);
  }
  console.log("A8 ACTION CONTRAST PASS",label,values.length,Math.min(...values.flatMap(v=>v.ratios)));
}
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  for (const width of [1440, 768, 390, 320]) {
    const height = width === 1440 ? 900 : width === 768 ? 1024 : width === 390 ? 844 : 720;
    const context = await browser.newContext({
      viewport: { width, height },
      isMobile: width < 1000,
      deviceScaleFactor: width < 1000 ? 2 : 1,
      locale: "it-IT",
      reducedMotion: "reduce",
    });
    try {
      const page = await context.newPage();
      await login(page);
      await page.goto(origin + "/commercial", { waitUntil: "domcontentloaded", timeout: 90000 });
      // COMM-DEALS1: Commerciale is the deal list; the assistant is closed in one row
      // above the table so the deals start in the first viewport on every width.
      await page.getByRole("heading", { name: "Richieste d'offerta", exact: true, level: 1 })
        .waitFor({ state: "visible", timeout: 60000 });
      const deals = page.getByTestId("commercial-deals-list");
      await deals.waitFor({ state: "visible", timeout: 60000 });
      assert.equal(await page.getByTestId("commercial-ai-native-shell").isVisible(), false,
        "The assistant starts closed above the deals");
      const dealBox = await deals.boundingBox();
      assert.ok(dealBox && dealBox.y < height, "Deals must start in the first viewport at " + width + ": " + dealBox?.y);
      assert.equal(await page.getByTestId("commercial-new-request").count(), 1,
        "Buyer has exactly one entry to a new request, never an automatic send");
      await noOverflow(page, "Commerciale " + width);
      // Avoid modifying the SSR search field before hydration. Playwright's
      // default caret:"hide" can temporarily insert caret-color:transparent
      // and trigger a synthetic Next.js hydration warning during screenshots.
      await page.screenshot({
        path: path.join(output, `commerciale-${width}.png`),
        fullPage: false, animations: "disabled", caret: "initial",
      });

      const hubStarted = performance.now();
      await page.goto(origin + "/rfq-hub", { waitUntil: "domcontentloaded", timeout: 90000 });
      await page.getByRole("heading", { name: "Approvvigionamento", exact: true }).waitFor({ state: "visible", timeout: 60000 });
      if (width < 1000) {
        const header = await page.locator('[data-testid="rfq-hub-simple-workspace"] > header').boundingBox();
        assert.ok(header && header.height <= 155,
          "COMM-SIMPLE1 mobile RFQ header must not bury the list: " + header?.height);
      }
      // RFQHUB1: one list, a row per Distinta with its request state.
      const list = page.getByTestId("rfq-hub-list");
      await list.waitFor({ state: "visible", timeout: 60000 });
      for (const tab of ["attive", "da-gestire", "archiviate"]) {
        assert.equal(await page.getByTestId("rfq-hub-tab-" + tab).count(), 1, "Missing tab " + tab);
      }
      const listBox = await list.boundingBox();
      const firstRow = page.getByTestId("rfq-hub-row").first();
      await firstRow.waitFor({state:"visible", timeout:60000});
      const rowBox = await firstRow.boundingBox();
      assert.ok(rowBox && rowBox.y < height, "Actual request must begin in first viewport at " + width + ": " + rowBox?.y);
      assert.ok(listBox && listBox.y < height, "Approvvigionamento list must start in the first viewport: " + listBox?.y);
      assert.equal(await page.getByTestId("rfq-hub-compact-summary").count(), 0);
      await noOverflow(page, "RFQ Hub " + width);
      await assertCommercialActions(page.getByTestId("rfq-hub-simple-workspace"), "Approvvigionamento "+width);
      await page.keyboard.press("Tab");
      const activeTab=page.getByTestId("rfq-hub-tab-attive");
      await activeTab.focus();
      assert.ok(await activeTab.evaluate(el=>el.matches(":focus-visible") && parseFloat(getComputedStyle(el).outlineWidth)>=2),"Keyboard focus ring");
      await activeTab.blur();
      if (width === 1440) {
        // Check real hover behavior with normal motion, then restore the
        // reduced-motion context used for the remainder of acceptance.
        await page.emulateMedia({ reducedMotion: "no-preference" });
        assert.ok(await page.evaluate(() => matchMedia("(hover: hover) and (pointer: fine)").matches));
        const primary = page.getByTestId("rfq-hub-simple-workspace").locator('header [data-commercial-action="primary"]');
        await primary.hover();
        await primary.evaluate(el => Promise.all(el.getAnimations().map(a => a.finished.catch(() => {}))));
        assert.equal(await primary.evaluate(el => getComputedStyle(el).transform), "matrix(1, 0, 0, 1, 0, -1)");
        await activeTab.hover();
        await activeTab.evaluate(el => Promise.all(el.getAnimations().map(a => a.finished.catch(() => {}))));
        assert.equal(await activeTab.evaluate(el => getComputedStyle(el).transform), "none", "Filters stay anchored");
        await page.mouse.move(0, 0);
        await page.emulateMedia({ reducedMotion: "reduce" });
      }
      await page.screenshot({
        path: path.join(output, `rfq-hub-${width}.png`),
        fullPage: false, animations: "disabled", caret: "initial",
      });
      console.log("COMM-SIMPLE1 VISUAL PASS", width, {
        worklistY: dealBox.y,
        rfqListY: listBox.y,
        rfqFirstRowY: rowBox.y,
        localHubReadyMs: Math.round(performance.now()-hubStarted),
      });
      // A4: the existing synthetic buyer must be able to operate the actual
      // search controls; use an existing visible reference, never a real RFQ.
      const controls = page.getByTestId("rfq-hub-search-controls");
      await controls.waitFor({ state: "visible", timeout: 60000 });
      assert.equal(await controls.locator('input[name="q"]').count(), 1);
      assert.equal(await controls.getByTestId("rfq-hub-advanced-filters").count(), 1);
      if (width === 1440) {
        const first = page.getByTestId("rfq-hub-row").first();
        await first.waitFor({ state: "visible", timeout: 60000 });
        const title = (await first.locator("a").first().locator("span").first().innerText()).trim();
        assert.ok(title, "Synthetic request reference required");
        const query = title.slice(0, 80);
        await controls.locator('input[name="q"]').fill(query);
        await controls.getByRole("button", { name: "Cerca", exact: true }).click();
        await page.waitForURL(url => url.searchParams.get("q") === query, { timeout: 60000 });
        await page.getByTestId("rfq-hub-list").waitFor({ state: "visible", timeout: 60000 });
        assert.equal(await page.getByTestId("rfq-hub-search-unavailable").count(), 0, "Complete synthetic index required");
        assert.ok(await page.getByTestId("rfq-hub-row").count() > 0, "Reference search must retrieve the synthetic request");
        await page.getByTestId("rfq-hub-offers-shortcut").click();
        await page.waitForURL(url => url.searchParams.get("stato") === "offerte", { timeout: 60000 });
        assert.equal(new URL(page.url()).searchParams.get("q"), query);
        await page.getByTestId("rfq-hub-list").waitFor({ state: "visible", timeout: 60000 });
        assert.equal(await page.getByTestId("rfq-hub-search-unavailable").count(), 0, "Offer filter must use the complete synthetic index");
        await noOverflow(page, "Procurement search and offer filters");
        await page.goto(origin + "/rfq-hub?stato=offerte", {waitUntil:"domcontentloaded",timeout:90000});
        await page.getByTestId("rfq-hub-list").waitFor({state:"visible",timeout:60000});
        assert.equal(await page.getByTestId("rfq-hub-search-unavailable").count(),0);
        assert.equal(await page.getByTestId("rfq-hub-offers-shortcut").getAttribute("aria-current"), "page");
        await page.getByRole("link",{name:"Azzera filtri",exact:true}).click();
        await page.waitForURL(u=>u.pathname==="/rfq-hub" && !u.search,{timeout:60000});
      }
      const supplierStarted = performance.now();
      await page.goto(origin + "/rfq-hub/suppliers", {waitUntil:"domcontentloaded",timeout:90000});
      await page.getByRole("heading",{name:"Fornitori",exact:true,level:1}).waitFor({state:"visible",timeout:60000});
      await page.getByTestId("supplier-book-list").waitFor({state:"visible",timeout:60000});
      for (const tab of ["attivi","salvati","preferiti"]) assert.equal(await page.getByTestId("supplier-book-tab-"+tab).count(),1);
      const supplierRow = page.getByTestId("supplier-book-row").filter({hasText:"DEMO Steel Manufacturing"}).first();
      await supplierRow.waitFor({state:"visible",timeout:60000});
      const supplierRowBox = await supplierRow.boundingBox();
      assert.ok(supplierRowBox && supplierRowBox.y < height, "Supplier must begin in first viewport at "+width+": "+supplierRowBox?.y);
      const supplierReadyMs = Math.round(performance.now()-supplierStarted);
      await noOverflow(page,"Supplier book "+width);
      await assertCommercialActions(page.getByTestId("supplier-book"),"Fornitori "+width);
      await page.screenshot({path:path.join(output,"suppliers-"+width+".png"),animations:"disabled",caret:"initial"});
      const profile = supplierRow.getByRole("link",{name:"Scheda",exact:true});
      const href = await profile.getAttribute("href");
      assert.match(href ?? "", /^\/rfq-hub\/suppliers\/[0-9a-f-]{36}$/);
      if (width===1440) {
        const favorite = supplierRow.getByTestId("supplier-preferred-toggle");
        await favorite.waitFor({state:"visible",timeout:60000});
        const wasPreferred = await favorite.getAttribute("aria-pressed")==="true";
        // Change only a throwaway buyer's preference; restore it afterwards.
        if (!wasPreferred) {
          await favorite.click();
          await page.waitForFunction(()=>[...document.querySelectorAll('[data-testid="supplier-book-row"]')].some(row=>row.textContent?.includes("DEMO Steel Manufacturing") && row.querySelector('[data-testid="supplier-preferred-toggle"]')?.getAttribute("aria-pressed")==="true" && !row.querySelector('[data-testid="supplier-preferred-toggle"]')?.disabled),{timeout:60000});
        }
        await page.getByTestId("supplier-book-tab-preferiti").click();
        await page.waitForURL(u=>u.searchParams.get("vista")==="preferiti",{timeout:60000});
        await supplierRow.waitFor({state:"visible",timeout:60000});
        await page.getByLabel("Cerca fornitore, referente o gruppo").fill("DEMO Steel Manufacturing");
        await page.getByRole("button",{name:"Cerca",exact:true}).click();
        await page.waitForURL(u=>u.searchParams.get("q")==="DEMO Steel Manufacturing" && u.searchParams.get("vista")==="preferiti",{timeout:60000});
        await supplierRow.waitFor({state:"visible",timeout:60000});
        if (!wasPreferred) {
          await supplierRow.getByTestId("supplier-preferred-toggle").click();
          await supplierRow.waitFor({state:"hidden",timeout:60000});
        }
      }
      const detailStarted = performance.now();
      await page.goto(origin + href, {waitUntil:"domcontentloaded",timeout:90000});
      await page.getByTestId("supplier-card").waitFor({state:"visible",timeout:60000});
      for (const id of ["supplier-card-reactivity","supplier-card-contacts","supplier-card-requests","supplier-card-prices"]) {
        await page.getByTestId(id).waitFor({state:"visible",timeout:60000});
      }
      assert.equal(await page.getByTestId("supplier-card-requests").locator('a[href="/rfq-hub/'+buyer.rfq+'"]').count(),1,
        "Supplier history must contain exactly one canonical request link");
      await noOverflow(page,"Supplier detail "+width);
      await assertCommercialActions(page.getByTestId("supplier-card"),"Scheda fornitore "+width);
      console.log("A6 LOCAL SYNTHETIC PROCUREMENT VIEWPORT",width,{supplierRowY:supplierRowBox.y, supplierReadyMs, detailReadyMs:Math.round(performance.now()-detailStarted)});
      await page.screenshot({path:path.join(output,"supplier-card-"+width+".png"),animations:"disabled",caret:"initial"});
      await page.goto(origin+"/commercial/direzione",{waitUntil:"domcontentloaded",timeout:90000});
      const director=page.getByTestId("director-desk");
      await director.waitFor({state:"visible",timeout:60000});
      await assertCommercialActions(director,"Direzione "+width);
      await noOverflow(page,"Direzione "+width);
      await page.screenshot({path:path.join(output,"direzione-"+width+".png"),animations:"disabled",caret:"initial"});
      if (width===1440) {
        const readOnly = await browser.newContext({viewport:{width,height},locale:"it-IT"});
        try {
          const vp = await readOnly.newPage();
          await login(vp,viewer);
          await vp.goto(origin+"/rfq-hub/suppliers",{waitUntil:"domcontentloaded",timeout:90000});
          await vp.getByTestId("supplier-book-list").waitFor({state:"visible",timeout:60000});
          assert.equal(await vp.getByTestId("supplier-preferred-toggle").count(),0);
          assert.equal(await vp.getByTestId("supplier-book-request").count(),0);
          await vp.goto(origin+href,{waitUntil:"domcontentloaded",timeout:90000});
          await vp.getByRole("heading",{name:"Fornitore non disponibile",exact:true}).waitFor({state:"visible",timeout:60000});
          assert.equal(await vp.getByTestId("supplier-card-notes").count(),0);
        } finally { await readOnly.close(); }
      }
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
