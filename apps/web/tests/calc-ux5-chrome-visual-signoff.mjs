/** CALC-UX5 — production-style visual sign-off on a disposable local build.
 * No production account, backend mutation, outbound RFQ or private data.
 * Browser dimensions: phone (320/390), tablet (768), desktop (1440).
 */
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
const BASE=process.env.NEXT_PUBLIC_SITE_URL||"http://127.0.0.1:3000";
const OUT="/tmp/calc-ux5-production-visual-signoff";
await mkdir(OUT,{recursive:true});
// DESIGN1.B: check the computed foreground (including text-fill), not utility
// names. Every opted-in action uses an opaque fill, including disabled states.
async function premiumActions(scope,label) {
 const values=await scope.locator("[data-sss-action]").evaluateAll(nodes=>{
  const rgba=s=>{const n=s.match(/[\d.]+/g)?.map(Number);if(!n||n.length<3)throw Error("Unsupported color "+s);return [n[0],n[1],n[2],n[3]??1];};
  const lum=c=>c.slice(0,3).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
  const ratio=(a,b)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
  return nodes.filter(n=>n.getClientRects().length&&getComputedStyle(n).visibility==="visible"&&!n.closest("[inert]")).map(n=>{
   const s=getComputedStyle(n),r=n.getBoundingClientRect(),bg=rgba(s.backgroundColor);
   const text=[n,...n.querySelectorAll("span,strong,small")].filter(x=>x.getClientRects().length&&Array.from(x.childNodes).some(t=>t.nodeType===3&&t.textContent.trim()));
   const ratios=text.map(x=>ratio(rgba(getComputedStyle(x).webkitTextFillColor||getComputedStyle(x).color),bg));
   return {variant:n.dataset.sssAction,height:r.height,width:r.width,radius:parseFloat(s.borderTopLeftRadius),
    opaque:bg[3]===1,ratios,opacity:Number(s.opacity),duration:s.transitionDuration,
    disabled:n.matches(":disabled"),pressed:n.getAttribute("aria-pressed"),name:n.textContent.trim().slice(0,60),
    foreground:s.webkitTextFillColor||s.color,background:s.backgroundColor};
  });
 });
 assert.ok(values.length>=3,label+" control coverage");
 for(const v of values){
  const hint=label+" "+JSON.stringify(v);
  assert.ok(v.opaque,hint+" opaque control background");
  assert.ok(v.ratios.length&&v.ratios.every(x=>x>=4.5),hint+" computed contrast");
  assert.ok(v.height>=43.5&&v.width>=24,hint+" touch target");
  assert.ok(v.radius>=18,hint+" capsule");
  assert.equal(v.opacity,1,hint+" legibility");
  assert.ok(v.duration.split(",").every(s=>parseFloat(s)===0),hint+" reduced motion");
  if(v.pressed==="true"&&v.variant==="selector"&&!v.disabled)assert.equal(v.foreground,"rgb(255, 255, 255)",hint+" selected");
 }
 console.log("DESIGN1.B COMPUTED ACTION PASS",label,values.length,Math.min(...values.flatMap(v=>v.ratios)));
}
const browser=await chromium.launch({headless:true,channel:"chrome"});
try {
 for(const locale of ['it','en','de','fr','es']) for(const width of [320,390,768,1440]) {
  const context=await browser.newContext({viewport:{width,height:900},reducedMotion:"reduce",serviceWorkers:"block"});
  await context.route("**/*",route=>{
   const request=route.request();
   return new URL(request.url()).origin===new URL(BASE).origin && ["GET","HEAD"].includes(request.method())?route.continue():route.abort();
  });
  const page=await context.newPage(), errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  const route=(locale==="it"?"":"/"+locale)+"/knowledge/tubes";
  const response=await page.goto(BASE+route,{waitUntil:"domcontentloaded",timeout:60000});
  assert.equal(response?.status(),200,locale+" "+route);
  const consent=page.locator('[data-testid="mobile-cookie-consent"]');
  if(await consent.isVisible()) {
   const necessary=consent.getByRole("button",{name:/Accetta necessari|Necessary|essentiels|notwendige|necesarias/i});
   if(await necessary.count()) await necessary.first().click();
  }
  const calc=page.locator('#calcolatore-pesi');
  await page.locator('#calcolatore-pesi[data-calculator-ready="true"]').waitFor({state:"visible"});
  await calc.locator('[data-cockpit-add]').waitFor({state:"visible"});
  await premiumActions(calc,locale+" EU "+width);
  const shape=calc.locator('[data-calc-shape-buttons] button[aria-pressed="true"]');
  await page.keyboard.press("Tab");
  await shape.focus();
  assert.ok(await shape.evaluate(el=>el.matches(":focus-visible")&&parseFloat(getComputedStyle(el).outlineWidth)>=2),"Keyboard focus");
  await shape.blur();
  const targets=calc.locator('[data-commercial-targets]');
  assert.equal(await targets.count(),1,"There must be one visible commercial area");
  const commercialDisclosure=calc.locator('[data-commercial-disclosure]');
  if(await commercialDisclosure.count() && !(await commercialDisclosure.evaluate(d=>d.open))) await commercialDisclosure.locator(':scope > summary').click();
  assert.equal(await calc.locator('[data-cockpit-kpis] > div').count(),3);
  const price=targets.locator('[data-commercial-price-fields] input').first();
  const priceVisual=await price.evaluate(el=>{
   const css=getComputedStyle(el);
   return {border:parseFloat(css.borderTopWidth),height:el.getBoundingClientRect().height,
     color:css.color,background:css.backgroundColor};
  });
  assert.ok(priceVisual.border>=1,"Visible price border required: "+JSON.stringify(priceVisual));
  assert.ok(priceVisual.height>=43.5,"Price inputs must be touch accessible");
  const mass=calc.locator('[data-cockpit-results] [aria-live="polite"].metric-number');
  // The live kg/m remains the dominant numerical element.
  const result=calc.locator('[data-cockpit-results]');
  const resultBox=await result.boundingBox();
  assert.ok(resultBox&&resultBox.width>=205,"Result column remains readable");
  const gallery=calc.locator('[data-cinematic-stage]');
  assert.equal(await gallery.count(),1,"One secondary industrial gallery");
  // HOME-CALC1: the gallery is one dimensioned drawing, no stock photo.
  assert.equal(await gallery.locator('[data-cinematic-product]').count(),0,"No decorative photo");
  const image=gallery.locator('svg[role="img"]');
  await image.scrollIntoViewIfNeeded();
  const imageBox=await image.boundingBox(),galleryBox=await gallery.boundingBox();
  assert.ok(imageBox&&galleryBox);
  assert.ok(imageBox.height<=230,"Drawing must not dominate the workstation: "+imageBox.height);
  assert.ok(galleryBox.height<=(width>=680?360:440),
    "Secondary gallery too tall: "+locale+" "+width+" "+galleryBox.height);
  if(width===1440){
   const kpiGrid=await calc.locator('[data-cockpit-kpis]').evaluate(el=>getComputedStyle(el).gridTemplateColumns.trim().split(/\s+/).length);
   assert.equal(kpiGrid,3,"Desktop KPIs should occupy a single compact row");
   // The gallery scrolls into view above. Measure both columns in the same
   // scroll position; comparing an old viewport-relative box is misleading.
   const [fields,alignedResults]=await Promise.all([
    calc.locator('[data-cockpit-fields]').boundingBox(),result.boundingBox()
   ]);
   assert.ok(fields&&alignedResults&&Math.abs(fields.y-alignedResults.y)<4,"Balanced main columns");
   const buttonBox=await calc.locator('[data-cockpit-add]').boundingBox();
   const toolbarBox=await calc.locator('[data-cockpit-toolbar]').boundingBox();
   assert.ok(buttonBox&&toolbarBox&&buttonBox.y-toolbarBox.y<430,"Primary action remains in the working viewport");
  }
  // A final visual must remain stable after a real quantity edit; the DOM has
  // one summary and one action, and commercial price never triggers a RFQ.
  const metres=targets.locator('input').first();
  await metres.fill("48");
  assert.equal(await calc.locator('#tube-calculator-quantity').inputValue(),"4");
  const summary=calc.locator('[data-effective-order-summary]');
  assert.match(await summary.innerText(),/4/);
  assert.match(await summary.innerText(),/48/);
  assert.equal(await calc.locator('[data-cockpit-add]').isEnabled(),true);
  assert.equal(await page.evaluate(()=>sessionStorage.getItem("sss:inline-distinta:v1")),null,
    "Typing a commercial target cannot silently add a line");
  const horizontalOverflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
  assert.ok(horizontalOverflow<=4,"No horizontalOverflow: "+locale+" "+width+" "+horizontalOverflow);
  await calc.screenshot({path:`${OUT}/${locale}-${width}.png`,animations:"disabled",timeout:30000});
  // A deliberately invalid wall disables the same primary action without
  // creating a line; restoration re-enables it. All input state stays local.
  const wall=calc.locator("[data-cockpit-measurements] input").last();
  const originalWall=await wall.inputValue();
  await wall.fill("999999");
  await calc.locator('[data-calc-input-error]').waitFor({state:"visible"});
  assert.ok(await calc.locator('[data-cockpit-add]').isDisabled());
  await premiumActions(calc,locale+" invalid EU "+width);
  await wall.fill(originalWall);
  assert.ok(await calc.locator('[data-cockpit-add]').isEnabled());
  assert.equal(await page.evaluate(()=>sessionStorage.getItem("sss:inline-distinta:v1")),null);
  if(width===390||locale==="it"){
   // Existing regional toggle must preserve the EU fields and the draft.
   const region=page.locator("[data-calc-region-switch]");
   const selector=region.locator("[data-region][role=group]");
   const eu=selector.getByRole("button").first(),us=selector.getByRole("button").last();
   const original=await calc.locator("[data-cockpit-measurements] input").first().inputValue();
   await us.click();
   const pipe=region.locator("[data-us-calculator]");
   await pipe.waitFor({state:"visible"});
   // A mounted shell does not establish that the active controls are ready.
   await pipe.locator('button[data-sss-action="selector"][aria-pressed="true"]').first().waitFor({state:"visible"});
   await pipe.locator('[data-us-add-to-inline-bill]').filter({visible:true}).waitFor({state:"visible"});
   assert.equal(await us.getAttribute("aria-pressed"),"true");
   assert.equal(await calc.isVisible(),false);
   assert.equal(await us.evaluate(el=>getComputedStyle(el).webkitTextFillColor),"rgb(255, 255, 255)");
   await premiumActions(pipe,locale+" USA "+width);
   await pipe.screenshot({path:OUT+"/"+locale+"-"+width+"-usa.png",animations:"disabled",timeout:30000});
   await pipe.locator('button[data-sss-action="selector"]').filter({hasText:/HSS/}).first().click();
   const hss=region.locator("[data-us-hss-calculator]");
   await hss.waitFor({state:"visible"});
   await hss.locator('button[data-sss-action="selector"][aria-pressed="true"]').waitFor({state:"visible"});
   await hss.locator('[data-us-add-to-inline-bill]').waitFor({state:"visible"});
   await premiumActions(hss,locale+" HSS "+width);
   await hss.screenshot({path:OUT+"/"+locale+"-"+width+"-hss.png",animations:"disabled",timeout:30000});
   await eu.click();
   await calc.waitFor({state:"visible"});
   assert.equal(await calc.locator("[data-cockpit-measurements] input").first().inputValue(),original);
   assert.equal(await eu.getAttribute("aria-pressed"),"true");
   assert.equal(await page.evaluate(()=>sessionStorage.getItem("sss:inline-distinta:v1")),null);
  }
  assert.deepEqual(errors,[],"Unhandled errors: "+locale+" "+width);
  console.log("CALC-UX5 VISUAL PASS",locale,width,
   "galleryHeight",Math.round(galleryBox.height),"photoHeight",Math.round(imageBox.height),
   "priceBorder",priceVisual.border,"horizontalOverflow",horizontalOverflow);
  await context.close();
 }
} finally {await browser.close();}
