/** Real local Auth, Next action, TLS PDF worker and explicit Distinta review. */
import assert from "node:assert/strict";
import { readFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const origin=process.env.DEMOTEST23_WEB_URL;
assert.equal(origin,"http://127.0.0.1:3000");
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL,"http://127.0.0.1:54321");
assert.equal(process.env.SUPER_AI1_PRIVATE_PDF_WORKER_URL,"https://127.0.0.1:8443/");
assert.equal(process.env.RESEND_API_KEY??"","");
assert.equal(process.env.AI_GATEWAY_API_KEY??"","");
assert.equal(process.env.SUPER_AI1_INDUSTRIAL_CHAT_ENABLED,"0");
assert.equal(process.env.SUPER_AI1_GENERATIVE_PILOT,"0");
const tmp=process.env.RUNNER_TEMP;
assert.ok(tmp);
const personas=JSON.parse(readFileSync(path.join(tmp,"demotest23-personas.json"),"utf8"));
const buyer=personas.find(p=>p.id==="buyer"), producer=personas.find(p=>p.id==="producer"), viewer=personas.find(p=>p.id==="buyerViewer");
assert.ok(buyer&&producer&&viewer);
assert.equal(process.env.SUPER_AI1_PRIVATE_PDF_PILOT_ACTORS,buyer.org+":"+buyer.userId);
const fixture=path.join(tmp,"super-ai1-pdf-request.pdf");
const offered=path.join(tmp,"super-ai1-pdf-offer.pdf");
const shots=path.join(tmp,"super-ai1-private-pdf-synthetic-screenshots");
mkdirSync(shots,{recursive:true});
const browser=await chromium.launch({channel:"chrome",headless:true});
async function goto(page,route){
  const res=await page.goto(origin+route,{waitUntil:"domcontentloaded",timeout:90000});
  assert.ok(res&&res.status()<500,"Navigation failed: "+route);
}
async function login(page,persona){
  await goto(page,"/login");
  await page.locator('input[name="email"]').fill(persona.email);
  await page.locator('input[name="password"]').fill(persona.password);
  await page.getByRole("button",{name:"Accedi",exact:true}).click();
  await page.waitForURL(u=>u.pathname==="/dashboard",{timeout:90000});
}
async function acceptCookie(page){
  const cookie=page.getByTestId("mobile-cookie-consent");
  if(await cookie.isVisible())await cookie.getByRole("button",{name:"Accetta necessari"}).click();
}
async function openCommercialAssistant(page){
  await goto(page,"/commercial");
  await acceptCookie(page);
  const dock=page.getByTestId("commercial-desk-assistant");
  if(await dock.count()){
    await dock.waitFor({state:"visible",timeout:90000});
    if(await dock.getAttribute("open")===null)await dock.locator("summary").click();
  }
  await page.getByTestId("commercial-ai-native-shell").waitFor({state:"visible",timeout:90000});
}
const lineCount=page=>page.locator('[data-testid="distinta-sheet-lines"] > li').count();
// This is the actual Next.js route with genuine local Auth, not a component
// mock. Check the original production-facing layout with industrial pilot off.
async function assertLegacyLayout(page,hasRows){
  const screen=page.getByTestId("distinta-one-screen");
  const box=screen.getByTestId("distinta-smart-box");
  await box.waitFor({state:"visible",timeout:90000});
  assert.equal(await screen.getAttribute("data-industrial-chat-layout"),null);
  assert.equal(await screen.evaluate(el=>getComputedStyle(el).display),"block");
  assert.equal(await box.count(),1);
  assert.equal(await page.getByTestId("industrial-coverage-panel").count(),0);
  assert.equal(await screen.getByTestId("distinta-sheet").count(),hasRows?1:0);
  if(!hasRows){
    assert.equal(await screen.getByTestId("distinta-empty-hint").count(),1);
  }else{
    const positions=await screen.evaluate(el=>{
      const a=el.querySelector('[data-testid="distinta-smart-box"]').getBoundingClientRect();
      const b=el.querySelector('[data-testid="distinta-sheet"]').getBoundingClientRect();
      return {boxBottom:a.bottom,sheetTop:b.top};
    });
    assert.ok(positions.sheetTop>=positions.boxBottom-1,"Legacy sheet must remain below its only composer");
  }
}
async function openBill(page){
  await goto(page,"/rfq-hub/distinta");
  await page.locator('[data-private-calculator-page][data-buyer-draft-ready="true"]').waitFor({state:"visible",timeout:90000});
  await acceptCookie(page);
}
try{
  // Separate contexts prevent cookie, draft or file sharing between tenants.
  for(const persona of [producer,viewer]){
    const ctx=await browser.newContext({locale:"it-IT",viewport:{width:1440,height:900}});
    const page=await ctx.newPage();
    await login(page,persona);
    await openCommercialAssistant(page);
    assert.equal(await page.getByTestId("commercial-ai-native-private-pdf").count(),0);
    if(persona.id==="producer"){
      await goto(page,"/rfq-hub/distinta");
      await page.getByTestId("distinta-smart-box").waitFor({state:"visible",timeout:90000});
    }else{
      // Match the existing passing DEMOTEST23 viewer acceptance: Next may
      // complete a streamed redirect after DOMContentLoaded. A transient URL
      // is not proof of either access or denial.
      try {
        await goto(page,"/rfq-hub/distinta");
      } catch(error) {
        if(!String(error).includes("net::ERR_ABORTED"))throw error;
      }
      await page.waitForURL(u=>u.pathname==="/rfq-hub",{waitUntil:"domcontentloaded",timeout:30000});
      assert.equal(new URL(page.url()).pathname,"/rfq-hub","viewer must redirect to RFQ Hub");
      assert.equal(await page.getByTestId("distinta-smart-box").count(),0,"viewer must not see the writable editor");
      assert.equal(await page.locator("[data-private-calculator-page]").count(),0,"private calculator must not be rendered for viewer");
    }
    assert.equal(await page.getByTestId("super-ai1-private-pdf").count(),0);
    await ctx.close();
    console.log("SUPER_AI1_PDF_BROWSER_DENIED",persona.id);
  }
  for(const width of [1440,390]){
    const ctx=await browser.newContext({locale:"it-IT",viewport:{width,height:width===390?844:900},isMobile:width===390,reducedMotion:"reduce"});
    const page=await ctx.newPage();
    await login(page,buyer);
    await openCommercialAssistant(page);
    const link=page.getByTestId("commercial-ai-native-private-pdf");
    await link.waitFor({state:"visible",timeout:90000});
    await link.click();await page.waitForURL(u=>u.pathname==="/rfq-hub/distinta",{timeout:90000});
    await page.locator('[data-private-calculator-page][data-buyer-draft-ready="true"]').waitFor({state:"visible",timeout:90000});
    await acceptCookie(page);
    assert.equal(await lineCount(page),0,"private draft initially empty");
    await assertLegacyLayout(page,false);
    const control=page.getByTestId("super-ai1-private-pdf");
    await control.waitFor({state:"visible",timeout:90000});
    await control.locator("summary").click();
    await control.locator('input[type="file"]').setInputFiles(fixture);
    const read=control.getByRole("button",{name:"Leggi PDF e verifica articoli"});
    assert.equal(await read.isEnabled(),false,"explicit buyer attestation required");
    await control.getByRole("checkbox").check();
    await read.click();
    const review=page.getByRole("region",{name:"Revisione degli articoli estratti"});
    await review.waitFor({state:"visible",timeout:90000});
    assert.equal(await lineCount(page),0,"parser must never append without review");
    assert.match(await review.innerText(),/200\s*[×x]\s*100\s*[×x]\s*6/i);
    assert.match(await review.innerText(),/S355J2H/);
    assert.match(await review.innerText(),/EN 10219/);
    assert.match(await review.getByTestId("super-ai1-pdf-source-page").innerText(),/Pagina PDF 1/);
    const insert=review.getByRole("button",{name:/Inserisci \d+ articol/});
    assert.equal(await insert.isEnabled(),false);
    const viewport=await page.evaluate(()=>({w:document.documentElement.clientWidth,s:document.documentElement.scrollWidth}));
    assert.ok(viewport.s<=viewport.w+12,"horizontal overflow "+width+" "+viewport.s+"/"+viewport.w);
    await review.screenshot({path:path.join(shots,"review-"+width+".png")});
    const approval=review.getByRole("checkbox",{name:/Ho verificato questo articolo/});
    if(width===1440){
      const composer=page.getByTestId("distinta-smart-box").locator("textarea");
      const messages=page.getByTestId("distinta-smart-thread").locator('[data-testid="commercial-rfq-user-message"],[data-testid="commercial-rfq-assistant-message"]');
      const before=await messages.count();
      assert.ok(before>=2&&before<=3,"Standard conversation window");
      // A one-character answer cannot enter the ordinary correction path.
      await composer.fill("2");
      assert.equal(await page.getByRole("button",{name:"Correggi proposta AI"}).isDisabled(),true);
      await composer.press("Enter");
      assert.equal(await composer.inputValue(),"2");
      assert.equal(await messages.count(),before);
      assert.equal(await lineCount(page),0);
      assert.equal(await insert.isEnabled(),false);
      // The numbered correction must use the existing human review, reset a
      // prior confirmation, retain PDF provenance and never insert a row.
      await approval.check();
      assert.equal(await insert.isEnabled(),true);
      const summary=review.locator("[data-rfqai-commercial-summary]");
      await composer.fill("riga 1: 41 barre");
      await composer.press("Enter");
      await summary.getByText(/^41\s+PZ$/).waitFor({state:"visible",timeout:15000});
      assert.equal(await approval.isChecked(),false);
      assert.equal(await insert.isEnabled(),false);
      assert.equal(await lineCount(page),0);
      assert.equal(await messages.count(),3,"Legacy thread shows only three recent turns");
      // Restore the original benchmark quantity through the same review path.
      await composer.fill("riga 1: 40 barre");
      await composer.press("Enter");
      await summary.getByText(/^40\s+PZ$/).waitFor({state:"visible",timeout:15000});
      assert.match(await review.getByTestId("super-ai1-pdf-source-page").innerText(),/Pagina PDF 1/);
      assert.equal(await lineCount(page),0);
      assert.equal(await messages.count(),3);
      console.log("SUPER_AI1_LEGACY_COMPOSER_REGRESSION_PASS");
    }
    await approval.check();
    assert.equal(await insert.isEnabled(),true,"explicit confirmation enables insert");
    await insert.click();
    await page.waitForFunction(()=>document.querySelectorAll('[data-testid="distinta-sheet-lines"] > li').length===1);
    const bill=page.getByTestId("distinta-sheet");
    assert.match(await bill.innerText(),/480(?:[,.]0+)? m/);
    await assertLegacyLayout(page,true);
    await bill.screenshot({path:path.join(shots,"confirmed-"+width+".png")});
    // Offered/ambiguous documents fail closed and cannot modify the existing bill.
    if(width===1440){
      // A server-side per-actor cooldown prevents immediate re-upload; do not
      // weaken the rate brake just for this test.
      await new Promise(resolve=>setTimeout(resolve,15500));
      if(await control.locator("summary").count() && await control.getAttribute("open")===null)await control.locator("summary").click();
      await control.locator('input[type="file"]').setInputFiles(offered);
      await control.getByRole("checkbox").check();
      await read.click();
      await page.getByRole("alert").filter({hasText:/Il PDF contiene righe ambigue/}).first().waitFor({state:"visible",timeout:90000});
      assert.equal(await lineCount(page),1);
      assert.equal(await review.count(),0);
      // The next mobile upload uses the same buyer, so honor cooldown.
      await new Promise(resolve=>setTimeout(resolve,15500));
    }
    await ctx.close();
    console.log("SUPER_AI1_PDF_BROWSER_PASS",width);
  }
  console.log("SUPER_AI1_C3P3_LOCAL_AUTH_BROWSER_PASS");
}finally{await browser.close();}
