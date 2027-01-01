/**
 * NET-RO1.4.C.1 — source-backed Romania claimable profiles in REAL Chrome,
 * but only against disposable 127.0.0.1 Supabase / synthetic GoTrue users.
 * NEVER hits hosted production and NEVER submits a company-claim request.
 * 1440/390/320 screenshot evidence accompanies guarded admin/viewer checks.
 */
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { createClient } from "@supabase/supabase-js";

const base = process.env.DEMOTEST23_WEB_URL;
const dbUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
assert.equal(base, "http://127.0.0.1:3000", "Hosted browser target is forbidden");
assert.equal(dbUrl, "http://127.0.0.1:54321", "Hosted Supabase is forbidden");
assert.equal(process.env.FLOW1_LOCAL_PROVIDER, "true", "Synthetic fixture is mandatory");
assert.ok(process.env.RUNNER_TEMP, "RUNNER_TEMP required");
assert.equal(process.env.CI, "true", "Disposable CI is required");
assert.ok(!process.env.VERCEL_ENV && process.env.VERCEL !== "1", "Hosted runtime is forbidden");
const serviceKey = process.env.DEMOTEST23_LOCAL_SERVICE_ROLE_KEY;
assert.ok(serviceKey && serviceKey.length > 20, "Local-only key required");
const adminClient = createClient(dbUrl, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const people = JSON.parse(readFileSync(path.join(process.env.RUNNER_TEMP, "demotest23-personas.json"), "utf8"));
const admin = people.find(x => x.id === "buyer");
const viewer = people.find(x => x.id === "buyerViewer");
const countryViewer = people.find(x => x.id === "processor");
assert.ok(admin && viewer && countryViewer, "Isolated admin, viewer and country-browse personas required");
const out = path.join(process.env.RUNNER_TEMP, "netro14d-synthetic-visual");
mkdirSync(out, { recursive: true });

const domains = [
  { domain: "artrom.com", role: "producer" },
  { domain: "baurom.ro", role: "trader" },
  { domain: "laser-rmc.ro", role: "processor" },
];
const { data: records, error } = await adminClient
  .from("network_companies")
  .select("id,legal_name,website_domain,publication_status,claimed_status,verification_status")
  .eq("country_code", "RO")
  .in("website_domain", domains.map(x => x.domain));
assert.ifError(error);
assert.equal(records?.length, 3, "Expected one local canonical company per reference role");
const companies = domains.map(({domain,role}) => {
  const record = records.find(x => x.website_domain === domain);
  assert.ok(record, "Missing disposable profile " + domain);
  assert.equal(record.publication_status, "published");
  assert.equal(record.claimed_status, "unclaimed");
  assert.equal(record.verification_status, "unverified");
  return { ...record, role };
});

// Create a synthetic active company link for the disposable Free browsing actor.
// Track only the link and claim created here: C.4.E reuses the processor persona
// and requires its original unlinked state. Never remove an existing fixture.
let createdCountryFixture = null;
// This exercises NETUX11's real Free membership guard; the existing Pro pilot
// entitlement alone is intentionally insufficient. Never runs on hosted DB.
const {data:activeLinks,error:activeLinkError}=await adminClient
  .from("organization_network_company_links")
  .select("id").eq("organization_id",countryViewer.org).eq("link_status","active").limit(1);
assert.ifError(activeLinkError);
if(!activeLinks?.length){
  assert.equal(countryViewer.email, "dt23-processor@example.test");
  assert.equal(countryViewer.org, "00000000-0000-0000-0000-000000023304");
  const {data:itCompany,error:itCompanyError}=await adminClient
    .from("network_companies").select("id")
    .eq("country_code","IT").eq("publication_status","published").limit(1).single();
  assert.ifError(itCompanyError);
  const now=new Date().toISOString();
  const {data:claim,error:claimError}=await adminClient
    .from("network_company_claims")
    .insert({network_company_id:itCompany.id,organization_id:countryViewer.org,
      requested_by:countryViewer.userId,status:"approved",reviewed_by:countryViewer.userId,
      reviewed_at:now,proof_method:"manual_review",proof_status:"verified",
      proof_verified_by:countryViewer.userId,proof_verified_at:now})
    .select("id").single();
  assert.ifError(claimError);
  const {data:createdLink,error:linkError}=await adminClient
    .from("organization_network_company_links")
    .insert({organization_id:countryViewer.org,network_company_id:itCompany.id,
      claim_id:claim.id,linked_by:countryViewer.userId,link_status:"active"})
    .select("id").single();
  assert.ifError(linkError);
  createdCountryFixture = {linkId:createdLink.id,claimId:claim.id,companyId:itCompany.id};
}

// NET-UX-FILTERS3: actual authenticated Free RPC against the disposable SQL
// fixture. The old Pro-only M6 reader returned zero although RO rows existed.
const anonKey=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
assert.ok(anonKey && anonKey.length>20,"Local anon key required");
const freeClient=createClient(dbUrl,anonKey,{
  auth:{persistSession:false,autoRefreshToken:false},
});
const {error:freeSignInError}=await freeClient.auth.signInWithPassword({
  email:countryViewer.email,password:countryViewer.password,
});
assert.ifError(freeSignInError);
const {data:countryPage,error:countryError}=await freeClient.rpc("netux_filters3_country_page",{
  p_organization_id:countryViewer.org,p_access:"free",p_country:"RO",
  p_page:1,p_limit:18,
});
assert.ifError(countryError);
assert.equal(countryPage?.contract,"netux-filters3-country-v1");
assert.equal(countryPage?.country,"RO");
assert.ok(countryPage?.total>=3,"Free Romania must include three seeded published companies");
assert.ok(countryPage?.items?.some(x=>companies.some(c=>c.id===x.id)),
  "Country lookup must return actual canonical company rows");
const {data:unauthorizedPage,error:unauthorizedError}=await freeClient.rpc("netux_filters3_country_page",{
  p_organization_id:"00000000-0000-4000-8000-000000000000",
  p_access:"free",p_country:"RO",p_page:1,p_limit:18,
});
assert.ok(unauthorizedError,"Unowned company must be rejected");
assert.equal(unauthorizedPage,null);
await freeClient.auth.signOut();

const browser = await chromium.launch({ channel: "chrome", headless: true });
let assertions = 0;
async function session(person, width) {
  const height = width === 1440 ? 900 : width === 390 ? 844 : 720;
  const context = await browser.newContext({
    viewport: {width, height}, locale:"it-IT", reducedMotion:"reduce",
    deviceScaleFactor: width < 1000 ? 2 : 1, serviceWorkers:"block",
  });
  await context.route("**/*", route => {
    const url = route.request().url();
    const target = new URL(url);
    return target.hostname === "127.0.0.1" || target.hostname === "localhost"
      ? route.continue() : route.abort();
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", err => errors.push(err.message));
  await page.goto(base + "/login", { waitUntil:"domcontentloaded", timeout:90000 });
  await page.locator('input[name="email"]').fill(person.email);
  await page.locator('input[name="password"]').fill(person.password);
  await page.getByRole("button",{name:"Accedi",exact:true}).click();
  await page.waitForURL(u=>u.pathname==="/dashboard",{timeout:90000});
  return {context,page,height,errors};
}
async function navigate(page, href) {
  const response = await page.goto(base + href, {waitUntil:"domcontentloaded",timeout:90000});
  assert.ok(response,"Missing response "+href);
  assert.equal(response.status(),200,"Unexpected HTTP response "+href);
  assert.ok((await page.locator("body").innerText()).length>80,"Blank or inaccessible "+href);
}
async function noOverflow(page, tag) {
  const metrics = await page.evaluate(() => ({
    width: document.documentElement.clientWidth,
    documentWidth: document.documentElement.scrollWidth,
  }));
  if (metrics.documentWidth > metrics.width + 12) {
    // Fail with actionable culprit geometry, not only the document's scrollWidth.
    // No user data is included; this runner uses disposable local fixtures only.
    const offenders = await page.evaluate(() => {
      const width = document.documentElement.clientWidth;
      return [...document.querySelectorAll("body *")].map((element) => {
        const rect = element.getBoundingClientRect();
        const computed = getComputedStyle(element);
        return {
          tag: element.tagName.toLowerCase(),
          className: typeof element.className === "string" ? element.className.slice(0,180) : "",
          testId: element.getAttribute("data-testid") || "",
          left: Math.round(rect.left), right: Math.round(rect.right),
          scrollWidth: element.scrollWidth, clientWidth: element.clientWidth,
          overflowX: computed.overflowX,
        };
      }).filter(item => item.right > width + 12 && item.left < width)
        .sort((a,b) => b.right - a.right).slice(0,20);
    });
    assert.fail("Horizontal overflow on "+tag+": "+JSON.stringify({metrics,offenders}));
  }
  // Native selects must remain inside the viewport even if an ancestor
  // hides page-level overflow. This catches intrinsic min-content regressions.
  const escapedSelects = await page.evaluate(() => {
    const viewport = document.documentElement.clientWidth;
    return [...document.querySelectorAll("select")].flatMap((select) => {
      const box = select.getBoundingClientRect();
      if (!box.width || box.right <= viewport + 12) return [];
      return [{label:select.getAttribute("aria-label") || select.name,
        left:Math.round(box.left),right:Math.round(box.right),viewport}];
    });
  });
  assert.deepEqual(escapedSelects, [], "Native filter select escaped the mobile viewport on "+tag);
  assertions++;
}
async function screenshot(page,slug,width) {
  // All credentials are synthetic; screenshots never include tokens or keys.
  await page.screenshot({path:path.join(out,slug+"-"+width+".png"),fullPage:false,animations:"disabled"});
}

try {
  // NET-UX-FILTERS3: test the real interactive Network component in the
  // localhost-only visual fixture. Synthetic login may render the legacy
  // fallback on /network; the guarded Free RPC was already tested above.
  // Window identity survives client-side router.replace and Next <Link>, but
  // would be lost on a full document reload.
  const geoSession=await session(admin,1440);
  try {
    const geoPage=geoSession.page;
    const fixture=async()=>{
      await navigate(geoPage,"/network-visual-qa");
      await geoPage.getByTestId("network-compact-experience")
        .waitFor({state:"visible",timeout:90000});
      // The wrapper is already present in SSR. Regional polygons only appear
      // after the map's client effect, so its controls are ready for real clicks.
      await geoPage.getByTestId("network-eu-map-mini-svg")
        .locator('a[data-nuts-region="Piemonte"]')
        .waitFor({state:"attached",timeout:45000});
      await geoPage.evaluate(()=>{window.__networkGeoSpaProbe="intact";});
    };
    await fixture();
    await geoPage.getByTestId("network-country-ticker")
      .getByRole("link",{name:/Romania/}).first().click();
    await geoPage.waitForURL(url=>url.pathname==="/network"&&url.searchParams.get("country")==="RO",
      {timeout:60000});
    assert.equal(await geoPage.evaluate(()=>window.__networkGeoSpaProbe),"intact",
      "Country ticker navigated by reloading the document");
    // Country drilldown: first confirm React has hydrated by actually opening
    // and closing the client-only dialog; an unhydrated SSR anchor would cause
    // a false document-reload failure in this disposable Chrome fixture.
    await fixture();
    await geoPage.getByRole("button",{name:"Espandi mappa europea"}).click();
    const readyDialog=geoPage.getByRole("dialog",{name:"Mappa interattiva dell'Europa estesa"});
    await readyDialog.waitFor({state:"visible",timeout:30000});
    await readyDialog.getByRole("button",{name:"Chiudi mappa europea"}).click();
    await readyDialog.waitFor({state:"hidden"});
    await geoPage.evaluate(()=>{window.__networkGeoSpaProbe="intact";});
    await geoPage.getByTestId("network-map-compact-regions")
      .getByRole("link",{name:"Piemonte"}).click();
    await geoPage.waitForURL(url=>url.pathname==="/network"&&
      url.searchParams.get("country")==="IT"&&
      url.searchParams.get("region")==="Piemonte",{timeout:60000});
    assert.equal(await geoPage.evaluate(()=>window.__networkGeoSpaProbe),"intact",
      "Italian region click reloaded the document");

    // The map can return from Italy zoom to overview without touching URL,
    // then select a different country without a full document reload.
    await fixture();
    const europeBack=geoPage.getByTestId("network-map-back-europe");
    await europeBack.click();
    assert.equal(await geoPage.getByTestId("network-eu-map-mini-svg").getAttribute("viewBox"),
      "-240 0 1330 710");
    await geoPage.locator('[data-testid="network-eu-map-mini-svg"] a[data-country="RO"]').click();
    await geoPage.waitForURL(url=>url.pathname==="/network"&&url.searchParams.get("country")==="RO",
      {timeout:60000});
    assert.equal(await geoPage.evaluate(()=>window.__networkGeoSpaProbe),"intact",
      "SVG map navigated by reloading the document");
    // NET-FILTERBAR1.P0 — real React+Chrome acceptance for select and spec
    // submissions. Neither must navigate the whole document (as the old
    // GET-form requestSubmit did before this change).
    const hydratedFacetFixture=async()=>{
      await fixture();
      const modal=geoPage.getByRole("dialog",{name:"Mappa interattiva dell'Europa estesa"});
      const expand=geoPage.getByRole("button",{name:"Espandi mappa europea"});
      // An SSR button can receive its first click before the map's client
      // handlers are hydrated after repeated SPA test fixture navigations.
      // Retry only the hydration probe, not the actual facet assertions.
      let hydrated=false;
      for(let attempt=0;attempt<3&&!hydrated;attempt++){
        await expand.click();
        try{
          await modal.waitFor({state:"visible",timeout:8000});
          hydrated=true;
        } catch(error){
          if(attempt===2)throw error;
        }
      }
      await modal.getByRole("button",{name:"Chiudi mappa europea"}).click();
      await modal.waitFor({state:"hidden"});
      await geoPage.evaluate(()=>{window.__networkGeoSpaProbe="intact";});
    };
    await hydratedFacetFixture();
    await geoPage.getByTestId("network-filter-toolbar").locator('select[name="product"]')
      .selectOption("tubes_pipes");
    await geoPage.waitForURL(url=>url.pathname==="/network"&&
      url.searchParams.get("country")==="IT"&&
      url.searchParams.get("product")==="tubes_pipes",{timeout:60000});
    assert.equal(await geoPage.evaluate(()=>window.__networkGeoSpaProbe),"intact",
      "Products facet caused a full document reload");

    await hydratedFacetFixture();
    await geoPage.getByTestId("network-filter-toolbar").locator('select[name="capability"]')
      .selectOption("welding_fabrication");
    await geoPage.waitForURL(url=>url.pathname==="/network"&&
      url.searchParams.get("country")==="IT"&&
      url.searchParams.get("capability")==="welding_fabrication",{timeout:60000});
    assert.equal(await geoPage.evaluate(()=>window.__networkGeoSpaProbe),"intact",
      "Capabilities facet caused a full document reload");

    await hydratedFacetFixture();
    await geoPage.getByTestId("network-filter-toolbar").locator('select[name="market"]')
      .selectOption("construction_infrastructure");
    await geoPage.waitForURL(url=>url.pathname==="/network"&&
      url.searchParams.get("country")==="IT"&&
      url.searchParams.get("market")==="construction_infrastructure",{timeout:60000});
    assert.equal(await geoPage.evaluate(()=>window.__networkGeoSpaProbe),"intact",
      "Market facet caused a full document reload");

    await hydratedFacetFixture();
    await geoPage.getByTestId("network-spec-panel").getByTestId("network-spec-summary").click();
    // Input with a datalist has the implicit combobox role, not textbox.
    await geoPage.locator('input[name="std"]').fill("EN 10219");
    await geoPage.getByRole("textbox",{name:"Grado o materiale"}).fill("S355");
    await geoPage.getByRole("button",{name:"Cerca fornitori compatibili"}).click();
    await geoPage.waitForURL(url=>url.pathname==="/network"&&
      url.searchParams.get("std")==="EN 10219"&&
      url.searchParams.get("grade")==="S355",{timeout:60000});
    assert.equal(await geoPage.evaluate(()=>window.__networkGeoSpaProbe),"intact",
      "Technical specification search caused a full document reload");
    assert.deepEqual(geoSession.errors,[],"SPA geography caused a browser runtime error");
    assertions+=5;
  } finally { await geoSession.context.close(); }
  for (const width of [1440,390,320]) {
    const {context,page,height,errors}=await session(admin,width);
    try {
      await navigate(page,"/network?country=RO");
      // Wait for authenticated workspace hydration and the first sourced company card.
      // DOM content alone can still show "Caricamento workspace…" immediately after navigation.
      await page.getByText(/ARTROM|Baurom/).first().waitFor({state:"visible",timeout:90000});
      assert.match(await page.locator("body").innerText(), /ARTROM|Baurom/);
      // Synthetic organizations may take the legacy Network fallback. Assert the
      // actual compact component in a strictly local test-only route instead;
      // never treat a fallback screenshot as acceptance of the redesigned card.
      const realCompact = await page.getByTestId("network-refined-filters").count();
      if (!realCompact) console.log("NET-UX-FILTERS1 REAL ROUTE FALLBACK: using local component fixture");
      await navigate(page,"/network-visual-qa");
      await page.getByTestId("network-refined-filters").waitFor({state:"attached",timeout:90000});
      // Trust qualifiers must remain visible at every breakpoint, without
      // showing indicative labels on a row with no such flags.
      const indicativeRow=page.getByTestId("network-compact-company-row").filter({has:page.getByRole("link",{name:"Apri profilo di DEMO Carpenteria Tecnica",exact:true})});
      const ordinaryRow=page.getByTestId("network-compact-company-row").filter({has:page.getByRole("link",{name:"Apri profilo di DEMO Tubi Strutturali",exact:true})});
      await indicativeRow.waitFor({state:"visible",timeout:45000});
      assert.equal(await indicativeRow.getByText("Ruolo indicativo",{exact:true}).filter({visible:true}).count(),1,"Role qualifier missing or duplicated at "+width);
      assert.equal(await indicativeRow.getByText("Località indicativa",{exact:true}).filter({visible:true}).count(),1,"Locality qualifier missing or duplicated at "+width);
      const geoSource=indicativeRow.getByRole("link",{name:"Fonte della località indicativa di DEMO Carpenteria Tecnica",exact:true});
      assert.equal(await geoSource.count(),1,"Locality source missing or duplicated at "+width);
      assert.equal(await geoSource.getAttribute("href"),"https://example.org/fonte-localita");
      assert.equal(await ordinaryRow.getByText(/^(Ruolo|Località) indicativ[oa]$/).count(),0,"Unflagged row received an indicative label");
      assertions+=5;
      // NET-UX-FILTERS1: real Chrome visual acceptance of the new filter card
      // at 1440 / 390 / 320, with the map still visible outside the mobile drawer.
      const europeMap = page.getByTestId("network-europe-persistent-map");
      const filtersCard = page.getByTestId("network-refined-filters");
      const toolbar = page.getByTestId("network-filter-toolbar");
      const mapRail = page.getByTestId("network-side-column");
      const drawer = page.getByTestId("network-filter-drawer");
      const toggle = drawer.getByRole("button", {name:/Affina i filtri/i});
      // An App Router SSR shell can be attached before its visibility transition
      // settles; wait for the map itself, not merely an attached filter card.
      await europeMap.waitFor({state:"visible",timeout:45000}).catch(async error=>{
        const state=await europeMap.evaluate(element=>{
          const chain=[];
          for(let el=element;el&&chain.length<8;el=el.parentElement){
            const css=getComputedStyle(el);
            chain.push({tag:el.tagName,testid:el.getAttribute("data-testid"),hidden:el.hidden,
              display:css.display,visibility:css.visibility,opacity:css.opacity});
          }
          return chain;
        }).catch(()=>[]);
        console.log("NET-UX-TECH1 MAP VISIBILITY DIAGNOSTIC",JSON.stringify(state));
        throw error;
      });
      if (!(await europeMap.isVisible())) {
        // Synthetic-only diagnostics: investigate why a data-backed compact
        // directory fell back to the legacy view. Never print session secrets.
        const pageState = await page.evaluate(() => ({
          headings: [...document.querySelectorAll("h1,h2")].slice(0,8).map(el=>el.textContent?.trim().slice(0,90)),
          compact: Boolean(document.querySelector('[data-testid="network-compact-experience"]')),
          map: Boolean(document.querySelector('[data-testid="network-europe-persistent-map"]')),
          filterCard: Boolean(document.querySelector('[data-testid="network-refined-filters"]')),
          pathname: location.pathname,
        }));
        const anonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
        let rpcDiagnostics = {error:"local diagnostic unavailable"};
        if (anonKey) {
          const viewerClient = createClient(dbUrl, anonKey, {auth:{persistSession:false,autoRefreshToken:false}});
          const auth = await viewerClient.auth.signInWithPassword({email:admin.email,password:admin.password});
          if (auth.error) rpcDiagnostics={authError:auth.error.code||auth.error.message};
          else {
            const access = await viewerClient.rpc("pa1_3_network_access_state",{p_organization_id:admin.org});
            const browse = await viewerClient.rpc("netlaunch4b_browse_page",{
              p_organization_id:admin.org,p_access:"pro",p_source:"published",
              p_query:null,p_role:null,p_region:null,p_persona:null,p_page:1,p_limit:18,
            });
            rpcDiagnostics={
              accessError:access.error?{code:access.error.code,message:access.error.message}:null,
              entitled:access.data?.can_access_network??null,
              browseError:browse.error?{code:browse.error.code,message:browse.error.message}:null,
              browseContract:browse.data?.contract??null,
              browseCount:browse.data?.total??null,
            };
          }
        }
        console.log("NET-UX-FILTERS1 SYNTHETIC DIAGNOSTIC",JSON.stringify({width,pageState,rpcDiagnostics}));
      }
      assert.equal(await europeMap.isVisible(), true, "Country map disappeared at "+width);
      // NET-EUROPE-EXT1: real Chrome verifies geographically extended map and
      // keyboard-accessible extra-EU choices at desktop and narrow mobile.
      const miniSvg=europeMap.getByTestId("network-eu-map-mini-svg");
      assert.notEqual(await miniSvg.getAttribute("viewBox"),"-240 0 1330 710",
        "The country must be the initial compact view when URL selects Italy");
      await miniSvg.locator('a[data-nuts-region="Piemonte"]')
        .waitFor({state:"attached",timeout:45000});
      assert.equal(await europeMap.getByTestId("network-map-compact-regions").getByRole("link").count(),20);
      // The overview button only changes map zoom; the Italy filter persists.
      await europeMap.getByTestId("network-map-back-europe").click();
      assert.equal(await miniSvg.getAttribute("viewBox"),"-240 0 1330 710");
      for(const countryCode of ["GB","CH","RS","UA","TR"]){
        assert.equal(await miniSvg.locator('a[data-country="'+countryCode+'"]').count(),1,
          "Missing clickable European country "+countryCode+" at "+width);
      }
      assert.equal(await miniSvg.locator('a[data-country="US"]').count(),0,
        "US is outside the European map");
      await europeMap.getByRole("button",{name:"Espandi mappa europea"}).click();
      const expandedMap=page.getByRole("dialog",{name:"Mappa interattiva dell'Europa estesa"});
      await expandedMap.waitFor({state:"visible"});
      assert.equal(await expandedMap.getByRole("navigation",{name:"Paesi europei extra UE"}).getByRole("link").count(),5);
      await screenshot(page,"network-europe-extended-dialog",width);
      await expandedMap.getByRole("button",{name:"Chiudi mappa europea"}).click();
      await expandedMap.waitFor({state:"hidden"});
      await screenshot(page,"network-europe-extended-overview",width);
      // NET-AI-TOOLBAR1: map-only rail; one-click AI beside company search.
      const aiToggle=page.getByTestId("network-ai-launcher");
      const aiPanel=page.getByTestId("network-ai-assistant-panel");
      const aiInput=aiPanel.locator("#network-chat-input");
      assert.equal(await mapRail.getByTestId("network-conversational-discovery").count(),0,
        "AI chat still occupies the map sidebar at "+width);
      assert.equal(await aiToggle.isVisible(),true,"Search AI launcher missing at "+width);
      assert.equal(await aiToggle.getAttribute("aria-expanded"),"false");
      assert.equal(await aiPanel.isVisible(),false,"AI must start collapsed");
      await aiToggle.click();
      await aiPanel.waitFor({state:"visible",timeout:15000});
      assert.equal(await aiToggle.getAttribute("aria-expanded"),"true");
      assert.equal(await aiPanel.getByTestId("network-conversational-discovery").count(),1,
        "AI conversation should open directly without a second disclosure");
      await aiInput.fill("Cerco produttori di tubi in Italia");
      await screenshot(page,"network-ai-search-open",width);
      await aiInput.press("Escape");
      await aiPanel.waitFor({state:"hidden",timeout:15000});
      assert.equal(await aiToggle.getAttribute("aria-expanded"),"false");
      assert.equal(await aiToggle.evaluate(el=>document.activeElement===el),true,
        "Escape should return keyboard focus to the AI launcher");
      await aiToggle.click();
      await aiPanel.waitFor({state:"visible",timeout:15000});
      assert.equal(await aiInput.inputValue(),"Cerco produttori di tubi in Italia",
        "Closing the AI assistant erased the local draft");
      await aiPanel.getByRole("button",{name:"Chiudi assistente AI"}).click();
      await aiPanel.waitFor({state:"hidden",timeout:15000});
      assert.equal(await europeMap.isVisible(),true,"Map disappeared after AI toggle");
      await noOverflow(page,"AI-search-closed/"+width);
      assertions+=11;

      if (width === 1440) {
        const geometry=await page.evaluate(()=>{
          const coords=selector=>{
            const r=document.querySelector(selector)?.getBoundingClientRect();
            return r?{left:r.left,right:r.right,top:r.top,bottom:r.bottom}:null;
          };
          return {map:coords('[data-testid="network-side-column"]'),
            bar:coords('[data-testid="network-filter-toolbar"]'),
            list:coords('#network-results')};
        });
        assert.ok(geometry.map&&geometry.bar&&geometry.list&&
          geometry.map.right<=geometry.bar.left+2&&
          geometry.bar.bottom<=geometry.list.top,
          "Desktop facet toolbar must be to the right of the map and above the list: "+JSON.stringify(geometry));
        assert.equal(await filtersCard.isVisible(), true, "Desktop filter card must remain open");
        assert.equal(await toggle.isVisible(), false, "Desktop drawer toggle must stay hidden");
      } else {
        assert.equal(await toggle.isVisible(), true, "Mobile filter toggle must be visible");
        assert.equal(await toggle.getAttribute("aria-expanded"), "false");
        assert.equal(await filtersCard.isVisible(), false, "Mobile filters must start collapsed");
        await toggle.click();
        await page.locator('[data-testid="network-filter-drawer"] button[aria-expanded="true"]')
          .waitFor({state:"visible",timeout:15000});
        assert.equal(await toggle.getAttribute("aria-expanded"), "true");
        await filtersCard.waitFor({state:"visible"});
      }
      // Read one atomic browser-layout snapshot after hydration. Individual
      // boundingBox() calls across redirects/hydration can return transient nulls.
      await filtersCard.scrollIntoViewIfNeeded();
      const layout = await filtersCard.evaluate(card => {
        const bounds = (element) => {
          const box = element.getBoundingClientRect();
          return {x:box.x,width:box.width,height:box.height,right:box.right,visible:
            box.width>0 && box.height>0 && getComputedStyle(element).display!=="none"};
        };
        return {
          roles:[...card.querySelectorAll('nav[aria-label="Ruolo nella filiera"] a')]
            .map(element=>({label:(element.textContent||"").trim(),...bounds(element)})),
          selects:[...card.querySelectorAll("select[aria-label]")]
            .map(element=>({label:element.getAttribute("aria-label"),...bounds(element)})),
        };
      });
      // A dark green selected chip must never inherit a dark WebKit text fill.
      const selectedForeground = await filtersCard.locator('nav[aria-label="Ruolo nella filiera"] a[aria-current="page"]')
        .evaluate(element => {
          const style=getComputedStyle(element);
          return {color:style.color,textFill:style.webkitTextFillColor};
        });
      assert.equal(selectedForeground.color,"rgb(255, 255, 255)",
        "Selected role must use high-contrast white text: "+JSON.stringify(selectedForeground));
      assert.equal(selectedForeground.textFill,"rgb(255, 255, 255)",
        "Selected role WebKit text fill must stay white: "+JSON.stringify(selectedForeground));
      const expectedRoles=["Tutta la filiera","Produttori","Commercianti","Terzisti","Utilizzatori"];
      assert.equal(layout.roles.length,5,"All industrial roles stay reachable: "+JSON.stringify(layout));
      for (const roleName of expectedRoles) {
        const roleBox = layout.roles.find(role=>role.label===roleName);
        assert.ok(roleBox?.visible&&roleBox.height>=44,
          "Role target too small/hidden: "+roleName+"/"+width+": "+JSON.stringify(layout.roles));
      }
      for (const label of ["Paese", "Regione", "Prodotti", "Lavorazioni e servizi", "Mercato"]) {
        const rect = layout.selects.find(select=>select.label===label);
        assert.ok(rect?.visible&&rect.height>=44,
          "Filter select too small/hidden: "+label+"/"+width+": "+JSON.stringify(layout.selects));
        assert.ok(rect.x >= -1 && rect.right <= width + 1,
          "Filter select outside viewport: "+label+"/"+width+": "+JSON.stringify(rect));
      }
      // This panel has already been brought into view before the atomic layout
      // snapshot. A second scroll can target a stale hydrated DOM node.
      assert.equal(new URL(page.url()).pathname,"/network-visual-qa",
        "Visual test must remain on the isolated compact component");
      await noOverflow(page,"Filters-card-open/"+width);
      await screenshot(page,"network-filters-open-admin",width);
      assertions += 13;
      // NET-UX-TECH1: open the real technical accordion at 1440/390/320 and
      // verify each measurement field remains aligned and at least 44px high.
      // NET-FILTERBAR2: no technical controls dominate the first viewport
      // until the user opens them, but the 44px summary remains accessible.
      const specPanel=page.getByTestId("network-spec-panel");
      assert.equal(await specPanel.getAttribute("open"),null,
        "Technical specification must start collapsed with no active spec");
      const compactSummaryHeight=await specPanel.getByTestId("network-spec-summary")
        .evaluate(element=>element.getBoundingClientRect().height);
      assert.ok(compactSummaryHeight>=44&&compactSummaryHeight<=56,
        "Collapsed technical control is not compact and accessible at "+width+": "+compactSummaryHeight);
      const roleBar=page.getByTestId("network-compact-role-bar");
      assert.equal(await roleBar.count(),1,"Missing compact role bar at "+width);
      await specPanel.getByTestId("network-spec-summary").click();
      assert.equal(await specPanel.getAttribute("open"),"","Technical panel failed to open at "+width);
      const specLayout=await specPanel.evaluate(panel=>{
        const box=el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right};};
        const fields=[...panel.querySelectorAll("input:not([type=hidden]),select")]
          .map(el=>({name:el.name,...box(el)}));
        const rows=["network-spec-diameter-row","network-spec-sides-row"].map(id=>
          [...panel.querySelector('[data-testid="'+id+'"]').querySelectorAll("input")].map(box));
        return {panel:box(panel),fields,rows,cta:box(panel.querySelector('button[type=submit]'))};
      });
      assert.equal(specLayout.fields.length,8,"All technical fields remain accessible");
      for(const field of specLayout.fields.filter(f=>f.name!=="stock")){
        assert.ok(field.h>=44,"Technical field below 44px: "+field.name+"/"+width);
        assert.ok(field.x>=-1&&field.right<=width+1,"Technical field escaped viewport: "+field.name+"/"+width);
        assert.ok(field.x>=specLayout.panel.x-1&&field.right<=specLayout.panel.right+1,
          "Technical field escaped card: "+field.name+"/"+width);
      }
      for(const row of specLayout.rows){
        assert.equal(row.length,2);
        assert.ok(Math.abs(row[0].y-row[1].y)<2&&Math.abs(row[0].w-row[1].w)<2,
          "Misaligned technical dimensions at "+width+": "+JSON.stringify(row));
      }
      assert.ok(specLayout.cta.h>=44&&Math.abs(specLayout.cta.w-(specLayout.panel.w-24))<5,
        "Technical submit is not full width / 44px at "+width);
      await noOverflow(page,"Technical-spec-open/"+width);
      await specPanel.scrollIntoViewIfNeeded();
      await screenshot(page,"network-technical-spec-open-admin",width);
      assertions += 20;
      if (width !== 1440) {
        await toggle.click();
        await page.locator('[data-testid="network-filter-drawer"] button[aria-expanded="false"]')
          .waitFor({state:"visible",timeout:15000});
        assert.equal(await toggle.getAttribute("aria-expanded"), "false");
        assert.equal(await filtersCard.isVisible(), false, "Mobile drawer failed to collapse");
        await screenshot(page,"network-filters-closed-admin",width);
        assertions += 2;
      }
      // NET-PROFILE-UX7: the founder's compact tabbed company page,
      // with one selected panel, honest empty states and clear navigation.
      const companyHero=page.getByTestId("network-profile-ux1a").first();
      await companyHero.waitFor({state:"visible",timeout:45000});
      assert.equal(await companyHero.getAttribute("data-profile-layout"),"compact-tabs");
      assert.equal(await companyHero.getByRole("heading",{name:"DEMO Tubi Strutturali"}).count(),1);
      const companyHub=companyHero.getByTestId("network-company-card-hub");
      await companyHub.waitFor({state:"visible"});
      await companyHub.locator("button:not([disabled])").first().waitFor({state:"visible",timeout:45000});
      const cards=["attivita","stock","contatti","approfondimenti"];
      const labels=["Attività e prodotti","Stock e produzioni","Contatti e sedi","Documenti e fonti"];
      assert.equal(await companyHub.getByTestId("network-company-section-nav").locator("button").count(),4);
      assert.equal(await companyHero.getByTestId("network-profile-request-rdo").count(),1);
      // NET-RDO-INLINE2: a high-contrast button opens an accessible modal without
      // replacing or reloading the current company page (320/390/1440).
      const rdoLauncher=companyHero.getByTestId("network-profile-request-rdo");
      assert.equal(await rdoLauncher.getAttribute("aria-haspopup"),"dialog");
      const buttonContrast=await rdoLauncher.evaluate((el)=>{
        const style=getComputedStyle(el);
        const parse=(value)=>{const m=value.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);return m?[Number(m[1]),Number(m[2]),Number(m[3])]:null;};
        const fg=parse(style.color),bg=parse(style.backgroundColor);
        const luminance=(parts)=>parts.map(v=>{const n=v/255;return n<=0.04045?n/12.92:Math.pow((n+0.055)/1.055,2.4);})
          .reduce((sum,v,i)=>sum+v*[0.2126,0.7152,0.0722][i],0);
        if(!fg||!bg)return 0;
        const a=luminance(fg),b=luminance(bg);
        return (Math.max(a,b)+0.05)/(Math.min(a,b)+0.05);
      });
      assert.ok(buttonContrast>=4.5,"RDO button must meet WCAG AA text contrast, got "+buttonContrast.toFixed(2));
      const previousCompanyUrl=page.url();
      await rdoLauncher.click();
      const inlineRdo=page.getByTestId("network-rdo-modal");
      await inlineRdo.waitFor({state:"visible",timeout:15000});
      assert.equal(page.url(),previousCompanyUrl,"Opening RDO must not navigate or reload the company profile");
      assert.equal(await inlineRdo.getAttribute("open"),"");
      await inlineRdo.getByRole("button",{name:"Chiudi la Distinta"}).click();
      await inlineRdo.waitFor({state:"hidden",timeout:15000});
      assert.equal(page.url(),previousCompanyUrl);
      for(let i=0;i<cards.length;i++){
        assert.equal(await companyHub.getByTestId("network-company-card-"+cards[i]).count(),1);
        assert.match(await companyHub.getByTestId("network-company-card-"+cards[i]).innerText(),
          new RegExp(labels[i]));
      }
      await companyHub.getByTestId("network-company-card-attivita").click();
      await companyHub.getByRole("heading",{name:"Attività e prodotti"}).last().waitFor({state:"visible",timeout:15000});
      const sourceEvidence=companyHub.getByTestId("network-company-source-attribution");
      assert.match(await sourceEvidence.innerText(),/fonte pubblica/);
      assert.equal(await sourceEvidence.getByRole("link",{name:/Consulta la fonte/}).count(),1);
      await companyHub.getByTestId("network-company-card-contatti").click();
      await companyHub.getByTestId("network-company-panel-contatti").getByRole("heading",{name:"Contatti e sedi"}).waitFor({state:"visible"});
      assert.equal(await companyHub.getByTestId("network-company-panel-attivita").isVisible(),false,
        "Only one company area should be visible");
      assert.equal(await companyHub.getByTestId("network-company-card-connessioni").count(),0);
      const commercialHeaderActions=companyHero.getByTestId("network-profile-quick-actions");
      assert.equal(await commercialHeaderActions.count(),1);
      assert.equal(await commercialHeaderActions.getByRole("link",{name:/Esplora attività/}).count(),1);
      await companyHub.getByTestId("network-company-card-approfondimenti").click();
      const trustPanel=companyHub.getByTestId("network-profile-trust-panel");
      await trustPanel.waitFor({state:"visible",timeout:15000});
      assert.match(await trustPanel.innerText(),/Fonte web disponibile/);
      assert.match(await trustPanel.innerText(),/Profilo rivendicato/);
      assert.match(await trustPanel.innerText(),/Dati dichiarati dall’azienda/);
      const technicalDisclosure=page.getByTestId("fixture-rich-technical-details");
      assert.equal(await technicalDisclosure.getAttribute("open"),null);
      assert.equal(await technicalDisclosure.isVisible(),false,
        "Old technical dossier must stay out of the initial concept page");
      const drillDown=companyHub.getByTestId("network-profile-open-details");
      await drillDown.click();
      assert.equal(await technicalDisclosure.getAttribute("open"),"");
      assert.equal(await technicalDisclosure.isVisible(),true,
        "Explicit Documenti e fonti action must reveal the real dossier");
      await companyHero.scrollIntoViewIfNeeded();
      await noOverflow(page,"Company-four-tabs-hero/"+width);
      await screenshot(page,"network-company-profile-ux6-five-cards",width);

      // Exact founder concept example is isolated under localhost-only QA.
      const asg=page.getByTestId("network-profile-asg-concept-fixture");
      const asgHub=asg.getByTestId("network-company-card-hub");
      assert.equal(await asg.getByRole("heading",{name:"ASG S.p.A."}).count(),1);
      assert.match(await asg.innerText(),/Commerciante di prodotti siderurgici/);
      assert.equal(await asgHub.getByTestId("network-company-section-nav").locator("button").count(),4);
      await asgHub.getByTestId("network-company-card-attivita").click();
      assert.match(await asgHub.getByTestId("network-company-panel-attivita").innerText(),/Tubi senza saldatura/);
      assert.match(await asgHub.getByTestId("network-company-panel-attivita").innerText(),/Tubi saldati longitudinali/);
      await asg.scrollIntoViewIfNeeded();
      await screenshot(page,"network-company-profile-ux6-asg-concept",width);
      await asg.getByTestId("network-profile-ux1a").screenshot({
        path:path.join(out,"network-company-profile-ux6-asg-full-card-"+width+".png"),
        animations:"disabled",
      });
      await asgHub.getByTestId("network-company-card-stock").click();
      assert.match(await asgHub.getByTestId("network-company-panel-stock").innerText(),/Nessuna disponibilità o produzione pubblicata/);
      assert.equal(await asgHub.getByTestId("network-company-card-connessioni").count(),0);
      assert.equal(await asg.getByTestId("network-profile-request-rdo").count(),0);
      await asgHub.getByTestId("network-company-card-approfondimenti").click();
      assert.match(await asgHub.getByTestId("network-company-panel-approfondimenti").innerText(),/Identità non verificata/);
      await noOverflow(page,"ASG-founder-concept/"+width);

      const publicSourceFixture=page.getByTestId("network-profile-public-source-fixture");
      const publicSourceHub=publicSourceFixture.getByTestId("network-company-card-hub");
      await publicSourceHub.getByTestId("network-company-card-approfondimenti").click();
      const publicTrustPanel=publicSourceHub.getByTestId("network-profile-trust-panel");
      await publicTrustPanel.waitFor({state:"visible",timeout:15000});
      assert.match(await publicTrustPanel.innerText(),/Identità non verificata/);
      assert.match(await publicTrustPanel.innerText(),/Fonte web disponibile/);
      assert.equal(await publicSourceHub.getByTestId("network-profile-open-details").count(),0);
      await publicTrustPanel.scrollIntoViewIfNeeded();
      await screenshot(page,"network-profile-ux6-public-source",width);

      const sparseHero=page.getByTestId("network-profile-sparse-fixture");
      assert.equal(await sparseHero.getByRole("heading",{name:"DEMO Acciai S.p.A."}).count(),1);
      const compactCard=sparseHero.getByTestId("network-profile-ux1a");
      assert.equal(await compactCard.getAttribute("data-profile-density"),"compact");
      const sparseHub=sparseHero.getByTestId("network-company-card-hub");
      assert.equal(await sparseHub.getByTestId("network-company-section-nav").locator("button").count(),4,
        "Sparse entries must still show all five compact tabs");
      await sparseHub.getByTestId("network-company-card-attivita").click();
      assert.match(await sparseHub.getByTestId("network-company-panel-attivita").innerText(),
        /Prodotti e specializzazioni non ancora pubblicati/);
      const websiteCta=sparseHero.getByRole("link",{name:/Sito aziendale/});
      assert.equal(await websiteCta.count(),1);
      const websiteColor=await websiteCta.evaluate(node=>({
        color:getComputedStyle(node).color,
        textFill:getComputedStyle(node).webkitTextFillColor,
      }));
      assert.notEqual(websiteColor.color,"rgb(255, 255, 255)", "Secondary website action needs readable dark text");
      assert.notEqual(websiteColor.textFill,"rgb(255, 255, 255)", "WebKit website action must not be white on white");
      await compactCard.scrollIntoViewIfNeeded();
      await noOverflow(page,"Company-sparse-hero/"+width);
      await screenshot(page,"network-company-profile-ux6-sparse",width);
      const sparseAction=page.getByTestId("network-profile-sparse-action-fixture");
      const sparseActionHero=sparseAction.getByTestId("network-profile-ux1a");
      const sparseActionHub=sparseActionHero.getByTestId("network-company-card-hub");
      assert.equal(await sparseActionHub.getByTestId("network-company-card-connessioni").count(),0);
      assert.equal(await sparseActionHero.getByRole("link",{name:"Connetti"}).count(),1);
      assert.equal(await sparseActionHero.getByRole("link",{name:/Sito aziendale/}).count(),1);
      const provisionalHero=page.getByTestId("network-profile-provisional-fixture").getByTestId("network-profile-ux1a");
      const provisionalHub=provisionalHero.getByTestId("network-company-card-hub");
      await provisionalHub.getByTestId("network-company-card-approfondimenti").click();
      assert.match(await provisionalHub.getByTestId("network-profile-trust-panel").innerText(),/Identità da confermare/);
      assert.match(await provisionalHub.getByTestId("network-profile-trust-panel").innerText(),/Fonte web disponibile/);
      await noOverflow(page,"Sparse-action-and-provisional/"+width);
      await sparseAction.scrollIntoViewIfNeeded();
      await screenshot(page,"network-company-profile-ux6-sparse-actions",width);
      await provisionalHero.scrollIntoViewIfNeeded();
      await screenshot(page,"network-company-profile-ux6-provisional",width);
      assertions+=45;
      // Restore selected stock panel for the existing inventory QA below.
      await companyHub.getByTestId("network-company-card-stock").click();
      // NET-PROFILE-UX1.B: inspect the *real* production components with
      // synthetic stock. /network-visual-qa is hard-gated to localhost development.
      const stockCard=page.getByTestId("network-profile-stock");
      await stockCard.waitFor({state:"visible",timeout:45000});
      assert.match(await stockCard.innerText(),/12,75/,"Stock quantity missing");
      assert.match(await stockCard.innerText(),/Prossimi arrivi \/ produzioni/);
      assert.match(await stockCard.innerText(),/2026/);
      await stockCard.scrollIntoViewIfNeeded();
      await noOverflow(page,"Published-stock/"+width);
      await screenshot(page,"network-stock-published-admin",width);
      const stockManager=page.getByTestId("network-stock-manager");
      await stockManager.waitFor({state:"visible"});
      assert.match(await stockManager.innerText(),/3 pubblicate/);
      assert.match(await stockManager.innerText(),/1 bozza privata/);
      await stockManager.getByRole("button",{name:"Aggiungi disponibilità",exact:true}).click();
      const newStock=stockManager.getByTestId("network-stock-form");
      await newStock.waitFor({state:"visible"});
      assert.equal(await newStock.getByRole("button",{name:"Pubblica nel Network"}).count(),1);
      assert.equal(await newStock.getByRole("button",{name:"Salva bozza privata"}).count(),1);
      await stockManager.scrollIntoViewIfNeeded();
      await noOverflow(page,"Stock-manager/"+width);
      await screenshot(page,"network-stock-manager-admin",width);
      assertions+=8;

      await noOverflow(page,"Romania-directory/admin/"+width);
      await screenshot(page,"romania-directory-admin",width);
      assertions += 2;

      for (const co of companies) {
        const profilePath="/network/"+co.id;
        await navigate(page,profilePath);
        await page.getByRole("heading",{level:1,name:co.legal_name}).waitFor({state:"visible",timeout:45000});
        const overview=page.getByTestId("network-profile-ux1a");
        await overview.waitFor({state:"visible",timeout:45000});
        const cardHub=overview.getByTestId("network-company-card-hub");
        if(await cardHub.count()){
          await cardHub.locator("button:not([disabled])").first().waitFor({state:"visible",timeout:45000});
          assert.equal(await cardHub.getByTestId("network-company-card-connessioni").count(),0,
            "Connections must be actions in the company header, not a fifth tab");
          assert.equal(await cardHub.getByTestId("network-company-section-nav").locator("button").count(),4);
          assert.equal(await overview.getByTestId("network-profile-hero-actions").count(),1);
          const activityCard=cardHub.getByTestId("network-company-card-attivita");
          if(await activityCard.count()){
            await activityCard.click();
            await cardHub.getByTestId("network-company-panel-attivita").getByRole("heading",{name:"Attività e prodotti"}).waitFor({state:"visible",timeout:15000});
          }
          const contactCard=cardHub.getByTestId("network-company-card-contatti");
          if(await contactCard.count()){
            await contactCard.click();
            await cardHub.getByTestId("network-company-panel-contatti").getByRole("heading",{name:"Contatti e sedi"}).waitFor({state:"visible",timeout:15000});
          }
        }
        const claim=page.getByTestId("network-unclaimed-company-claim");
        await claim.waitFor({state:"visible",timeout:45000});
        assert.match(await claim.innerText(),/Rappresenti questa azienda/);
        assert.equal(await claim.getAttribute("open"),null,"Claim details must start collapsed");
        await noOverflow(page,co.role+"/admin/"+width);
        await screenshot(page,"romania-"+co.role+"-admin",width);
        await claim.locator("summary").click();
        assert.equal(await claim.getAttribute("open"),"","Claim must be expandable");
        const link=claim.getByRole("link",{name:"Rivendica questa azienda"});
        assert.equal(await link.count(),1);
        assert.equal(new URL(await link.getAttribute("href"),base).pathname,profilePath+"/claim");
        if(co.role==="producer") await screenshot(page,"romania-claim-disclosure-admin",width);
        assertions+=11;

        if(co.role==="producer") {
          await navigate(page,profilePath+"/claim");
          await page.getByRole("heading",{level:1,name:/^Richiedi la gestione di /}).waitFor({state:"visible"});
          assert.match(await page.locator("body").innerText(), /Non verificata/);
          assert.equal(await page.locator('input[name="network_company_id"]').inputValue(),co.id);
          await noOverflow(page,"claim/admin/"+width);
          await screenshot(page,"romania-claim-admin",width);
          assertions+=3;
          // Only inspect the form: NEVER click submit, send an email or claim a real company.
        }
      }
      assert.deepEqual(errors,[],"Hydration/runtime errors on admin "+width);
    } finally { await context.close(); }

    // Same entitled synthetic organization but viewer role: the claim CTA must
    // enter registration, never expose the owner submission form.
    const v=await session(viewer,width);
    try {
      const company=companies[0];
      const profilePath="/network/"+company.id;
      await navigate(v.page,profilePath);
      const overview=v.page.getByTestId("network-profile-ux1a");
      await overview.waitFor({state:"visible"});
      const claim=v.page.getByTestId("network-unclaimed-company-claim");
      await claim.waitFor({state:"visible"});
      assert.equal(await claim.getAttribute("open"),null,"Viewer claim starts collapsed");
      await screenshot(v.page,"romania-producer-viewer",width);
      await claim.locator("summary").click();
      const link=claim.getByRole("link",{name:"Rivendica questa azienda"});
      assert.equal(await link.count(),1);
      const next=new URL(await link.getAttribute("href"),base);
      assert.equal(next.pathname,"/register");
      assert.equal(next.searchParams.get("company"),company.legal_name);
      assert.equal(next.searchParams.get("return_to"),profilePath+"/claim");
      assert.equal(next.hash,"#company-check");
      await noOverflow(v.page,"producer/viewer/"+width);
      await screenshot(v.page,"romania-producer-viewer-claim-expanded",width);
      // A viewer may not open the privileged claim form.
      await v.page.goto(base+profilePath+"/claim",{waitUntil:"domcontentloaded",timeout:90000});
      await v.page.waitForURL(u=>u.pathname!==profilePath+"/claim",{timeout:45000});
      assert.equal(await v.page.locator('input[name="network_company_id"]').count(),0);
      assert.deepEqual(v.errors,[],"Hydration/runtime errors on viewer "+width);
      assertions+=7;
    } finally { await v.context.close(); }
    console.log("NET-RO1.4.C.1 LOCAL CHROME PASS",width,"admin / viewer, 3 company roles, claim safety");
  }
} finally {
  await browser.close();
}
// All browser assertions passed in the disposable database. Release only this
// test's own link, then its claim (the link has a restrictive claim FK).
// If another test supplied the link, preserve it byte-for-byte.
if (createdCountryFixture) {
  const {linkId,claimId,companyId} = createdCountryFixture;
  const {data:removedLink,error:removeLinkError}=await adminClient
    .from("organization_network_company_links").delete()
    .eq("id",linkId).eq("claim_id",claimId).eq("organization_id",countryViewer.org)
    .eq("network_company_id",companyId).eq("linked_by",countryViewer.userId)
    .eq("link_status","active").select("id").single();
  assert.ifError(removeLinkError);
  assert.equal(removedLink.id,linkId);
  const {data:removedClaim,error:removeClaimError}=await adminClient
    .from("network_company_claims").delete()
    .eq("id",claimId).eq("organization_id",countryViewer.org)
    .eq("network_company_id",companyId).eq("requested_by",countryViewer.userId)
    .eq("status","approved").select("id").single();
  assert.ifError(removeClaimError);
  assert.equal(removedClaim.id,claimId);
  const {data:remainingLinks,error:remainingLinkError}=await adminClient
    .from("organization_network_company_links").select("id")
    .eq("organization_id",countryViewer.org).eq("link_status","active");
  assert.ifError(remainingLinkError);
  assert.equal(remainingLinks.length,0,"Disposable processor link cleanup must restore the prior state");
  console.log("NET-RO1.4.C.1 LOCAL FIXTURE CLEANUP PASS");
}
console.log("NET-RO1.4.C.1 SYNTHETIC CHROME PASS",assertions,
  "local-only assertions, no profile ownership changes, 1440/390/320 screenshots");
