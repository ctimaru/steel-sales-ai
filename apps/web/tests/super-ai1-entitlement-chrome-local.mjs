/** Real authenticated Next.js + actual Supabase readers; disposable CI only.
 * No mocked server actions, no production URLs, no AI calls or RFQ writes.
 */
import assert from "node:assert/strict";
import {mkdirSync} from "node:fs";
import path from "node:path";
import {chromium} from "playwright";
import {app,origin,people,IT,RO,businessSnapshot,revokeItaly,login,access} from "./super-ai1-entitlement-evidence-local.mjs";
assert.equal(process.argv[2],"browser");
assert.equal(process.env.SUPER_AI1_INDUSTRIAL_CHAT_ENABLED,"1");
assert.equal(process.env.SUPER_AI1_INDUSTRIAL_CHAT_ACTORS,[people.buyer,people.trader,people.processor,people.producer].map(p=>p.org+":"+p.userId).join(","));
const before=businessSnapshot();
const shots=path.join(process.env.RUNNER_TEMP,"super-ai1-entitlement-synthetic");
mkdirSync(shots,{recursive:true});
const browser=await chromium.launch({channel:"chrome",headless:true});
let phase="startup";
let checkpoint="startup";
const resultId="industrial-coverage-result";
async function open(person,width){
  const context=await browser.newContext({locale:"it-IT",viewport:{width,height:width===390?844:900},reducedMotion:"reduce"});
  // The actual browser may only talk to the disposable app/API. Never follow
  // a synthetic .test source, a real domain or an analytics destination.
  await context.route("**/*",route=>{
    const url=new URL(route.request().url());
    return url.origin===app||url.origin===origin?route.continue():route.abort();
  });
  const page=await context.newPage();
  await page.goto(app+"/login",{waitUntil:"domcontentloaded",timeout:90000});
  await page.locator('input[name="email"]').fill(person.email);
  await page.locator('input[name="password"]').fill(person.password);
  await page.getByRole("button",{name:"Accedi",exact:true}).click();
  await page.waitForURL(u=>u.pathname==="/dashboard",{timeout:90000});
  try{await page.goto(app+"/rfq-hub/distinta",{waitUntil:"domcontentloaded",timeout:90000});}
  catch(e){if(!String(e).includes("net::ERR_ABORTED"))throw e;}
  return {context,page};
}
async function bill(page){
  await page.locator('[data-private-calculator-page][data-buyer-draft-ready="true"]').waitFor({state:"visible",timeout:90000});
  const cookie=page.getByTestId("mobile-cookie-consent");
  if(await cookie.isVisible())await cookie.getByRole("button",{name:"Accetta necessari"}).click();
  assert.equal(await page.getByTestId("distinta-one-screen").getAttribute("data-industrial-chat-layout"),"pilot");
  const box=page.getByTestId("distinta-smart-box"),search=box.locator("textarea");
  await box.waitFor({state:"visible",timeout:90000});
  assert.equal(await page.getByTestId("industrial-coverage-panel").count(),1);
  // Reuse the canonical quick-add interaction from BD15, not test injection.
  for(const [measure,n] of [["quadro 100x100x5","40"],["rettangolare 200x100x6","10"]]){
    await search.fill(measure);
    await box.getByRole("option").first().waitFor({state:"visible",timeout:30000});
    await search.press("Enter");
    await page.waitForFunction(()=>document.activeElement?.getAttribute("placeholder")==="Quantità");
    const options=box.getByTestId("distinta-smart-options-toggle");
    if(await options.getAttribute("aria-expanded")!=="true")await options.click();
    await box.getByLabel("Norma",{exact:true}).selectOption("EN 10219");
    await box.getByLabel("Grado",{exact:true}).fill("S355J2H");
    const qty=box.getByLabel("Quantità",{exact:true});
    await qty.fill(n);await qty.press("Enter");
    await page.waitForFunction(()=>document.activeElement?.id==="distinta-smart-box");
  }
  await page.waitForFunction(()=>document.querySelectorAll('[data-testid="distinta-sheet-lines"] > li').length===2);
  assert.equal(await page.getByTestId("distinta-smart-box").count(),1);
  const sheet=page.getByTestId("distinta-sheet");
  assert.equal(await sheet.count(),1);
  const text=await sheet.innerText();
  assert.match(text,/600(?:[,.]0+)? m/);
  assert.match(text,/100\s*[×x]\s*100\s*[×x]\s*5/);
  assert.match(text,/200\s*[×x]\s*100\s*[×x]\s*6/);
  return text;
}
async function turn(page,message,expected){
  const composer=page.getByTestId("distinta-smart-box").locator("textarea");
  await composer.fill(message);await composer.press("Enter");
  await page.getByTestId("commercial-rfq-assistant-message").last().filter({hasText:expected}).waitFor({state:"visible",timeout:60000});
}
// Exercise the actual single composer; never inject rows or bypass a session.
async function reviewTurn(page,message,expected){
  await turn(page,message,expected);
  // A repeated summary must be the reply to THIS message, not an older bubble.
  await page.waitForFunction(message=>{
    const thread=document.querySelector('[data-testid="distinta-smart-thread"]');
    const users=thread?.querySelectorAll('[data-testid="commercial-rfq-user-message"]');
    const last=users?.[users.length-1];
    return last?.textContent?.trim()===message &&
      last.nextElementSibling?.getAttribute("data-testid")==="commercial-rfq-assistant-message";
  },message);
  const reply=page.getByTestId("commercial-rfq-assistant-message").last();
  assert.match(await reply.innerText(),expected);
  return reply;
}
async function captureReview(page,country,width){
  const reply=page.getByTestId("commercial-rfq-assistant-message").last();
  assert.match(await reply.innerText(),/Riepilogo teorico della Distinta: 2 righe · 600 m · 10[,.]0\d+ t/);
  assert.match(await reply.innerText(),/Prossimo passo: «cerca produttori».*«prepara RFQ»/);
  const paragraph=reply.locator("p");
  await paragraph.evaluate(el=>window.scrollTo({top:Math.max(0,window.scrollY+el.getBoundingClientRect().top-128),left:0,behavior:"instant"}));
  assert.ok(await paragraph.evaluate(el=>{
    const r=el.getBoundingClientRect();
    const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
    return r.width>0&&r.top>=0&&r.bottom<=window.innerHeight&&hit!==null&&el.contains(hit)&&
      el.scrollWidth<=el.clientWidth+2&&el.scrollHeight<=el.clientHeight+2&&
      document.documentElement.scrollWidth<=document.documentElement.clientWidth+12;
  }),"Summary clipped, overflowing or obscured");
  await page.screenshot({path:path.join(shots,country+"-"+width+"-review.png")});
  console.log("SUPER_AI1_E1_REVIEW_VIEWPORT_PASS: "+country+"-"+width);
}
async function reviewBill(page,country,width,initial){
  const baseline=businessSnapshot();
  const sheet=page.getByTestId("distinta-sheet");
  const rows=sheet.getByTestId("distinta-sheet-lines").locator(":scope > li");
  const row=rows.nth(1);
  const quantity=page.getByLabel("Quantità riga 2",{exact:true});
  const toggle=row.locator("button[aria-expanded]").first();
  const checkNoResult=async()=>assert.equal(await page.getByTestId(resultId).count(),0);
  // First show the complete original bill, then exercise actual editable fields.
  if(country==="IT"){
    const value=await quantity.inputValue();
    assert.equal(value,"10");
    checkpoint="empty quantity";
    await quantity.fill("");
    const incomplete=await reviewTurn(page,"riepiloga distinta",/Rivedi le righe 2/);
    assert.match(await incomplete.innerText(),/Non mostro totali parziali/);
    assert.doesNotMatch(await incomplete.innerText(),/ · \d/);
    checkpoint="incomplete RFQ guidance";
    await reviewTurn(page,"prepara RFQ",/Completa prima tutte le righe/);
    await checkNoResult();
    await quantity.fill(value);
    if(await toggle.getAttribute("aria-expanded")!=="true")await toggle.click();
    const grade=row.getByLabel("Grado della riga 2",{exact:true});
    const oldGrade=await grade.inputValue();
    assert.equal(oldGrade,"S355J2H");
    checkpoint="partial grade";
    await grade.fill("S355");
    await reviewTurn(page,"controlla i dati della distinta",/Rivedi le righe 2/);
    await grade.fill(oldGrade);
    const unit=row.getByRole("combobox",{name:"Unità",exact:true});
    checkpoint="unit combobox";
    assert.equal(await unit.count(),1);
    assert.equal(await unit.inputValue(),"bars");
    checkpoint="metres";
    await unit.selectOption("meters");
    await quantity.fill("120");
    await reviewTurn(page,"riepiloga distinta",/2 righe · 600 m · 10[,.]0\d+ t/);
    checkpoint="tonnes";
    await unit.selectOption("tonnes");
    await quantity.fill("1");
    const mixed=await reviewTurn(page,"bill summary",/Riepilogo teorico della Distinta: 2 righe/);
    // 480 m of the original first row plus 1 tonne of the original second
    // geometry: cross-check approximate independent expected totals.
    const m=/2 righe · ([\d.,]+) m · ([\d.,]+) t/.exec(await mixed.innerText());
    assert.ok(m,"Missing mixed-unit totals");
    const decimal=s=>Number(s.replace(/\./g,"").replace(",","."));
    assert.ok(decimal(m[1])>517&&decimal(m[1])<519,"Unexpected mixed-unit metres");
    assert.ok(decimal(m[2])>7.90&&decimal(m[2])<7.93,"Unexpected mixed-unit tonnes");
    checkpoint="restore original quantities";
    await unit.selectOption("bars");await quantity.fill(value);
    if(await toggle.getAttribute("aria-expanded")==="true")await toggle.click();
    assert.equal(await sheet.innerText(),initial);
    console.log("SUPER_AI1_E1_INCOMPLETE_MIXED_PASS: incomplete quantity, missing grade, bars/metres/tonnes, restoration");
  }
  checkpoint="complete bill summary";
  await reviewTurn(page,country==="IT"?"riepiloga distinta":"bill summary",/2 righe · 600 m · 10[,.]0\d+ t/);
  await checkNoResult();
  await captureReview(page,country,width);
  if(width===390){
    for(const w of [320,768]){
      await page.setViewportSize({width:w,height:w===320?800:900});
      await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
      await captureReview(page,country,w);
    }
    await page.setViewportSize({width,height:844});
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  }
  assert.equal(await sheet.innerText(),initial);
  assert.deepEqual(businessSnapshot(),baseline);
  await checkNoResult();
}
// Keep the real browser and all normal navigation visible. Full-page captures
// taken at a nonzero scroll offset can place fixed navigation in the middle
// of the image; actual viewport captures also check it does not cover targets.
async function visualLayout(page,width){
  const dimensions=await page.evaluate(()=>({w:document.documentElement.clientWidth,s:document.documentElement.scrollWidth,
    panel:document.querySelector('[data-testid="industrial-coverage-panel"]').getBoundingClientRect().toJSON(),
    bill:document.querySelector('[data-testid="distinta-sheet"]').getBoundingClientRect().toJSON()}));
  assert.ok(dimensions.s<=dimensions.w+12,"Unexpected horizontal overflow");
  if(width===1440)assert.ok(dimensions.bill.x>dimensions.panel.x+dimensions.panel.width-1);
  else assert.ok(dimensions.bill.y>=dimensions.panel.y+dimensions.panel.height-1);
  for(const name of ["distinta-row-description","distinta-row-specification"]){
    const labels=page.getByTestId(name);
    assert.equal(await labels.count(),2);
    for(const label of await labels.all()){
      assert.ok(await label.evaluate(el=>el.clientWidth>0&&el.clientHeight>0&&
        getComputedStyle(el).whiteSpace!=="nowrap"&&
        el.scrollWidth<=el.clientWidth+2&&el.scrollHeight<=el.clientHeight+2),"Truncated technical row");
    }
  }
}
async function captureVisual(page,country,width){
  await visualLayout(page,width);
  const stem=country+"-"+width;
  await page.evaluate(()=>window.scrollTo({top:0,left:0,behavior:"instant"}));
  await page.waitForFunction(()=>window.scrollY===0);
  await page.screenshot({path:path.join(shots,stem+"-top.png")});
  await page.screenshot({path:path.join(shots,stem+".png"),fullPage:true});
  const targets=[
    ["evidence",page.getByTestId(resultId).getByRole("heading",{name:"Evidenze industriali",exact:true})],
    ["bill",page.getByTestId("distinta-sheet").locator("header").first()]
  ];
  for(const [suffix,locator] of targets){
    await locator.evaluate(el=>window.scrollTo({top:Math.max(0,window.scrollY+el.getBoundingClientRect().top-128),left:0,behavior:"instant"}));
    assert.ok(await locator.evaluate(el=>{
      const r=el.getBoundingClientRect();
      if(r.width<=0||r.top<0||r.bottom>window.innerHeight)return false;
      const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
      return hit!==null&&el.contains(hit);
    }),"Viewport target hidden by navigation");
    await page.screenshot({path:path.join(shots,stem+"-"+suffix+".png")});
  }
  console.log("SUPER_AI1_VISUAL_LAYOUT_PASS: "+stem+" complete technical rows, visible targets, real viewport");
}
async function positive(page,p,country,width){
  checkpoint="canonical quick add";
  const initial=await bill(page),panel=page.getByTestId("industrial-coverage-panel");
  await reviewBill(page,country,width,initial);
  checkpoint="scoped evidence";
  await turn(page,"cerca produttori in "+(country==="IT"?"Italia":"Romania"),/Consulta il pannello/);
  const result=page.getByTestId(resultId);
  await result.waitFor({state:"visible",timeout:60000});
  assert.equal(await panel.getByLabel("Paese dei produttori").inputValue(),country);
  const cards=result.getByRole("list",{name:"Evidenze industriali"});
  assert.equal(await cards.getByText(p.name,{exact:true}).count(),1);
  assert.equal(await cards.getByText(country==="IT"?RO.name:IT.name,{exact:true}).count(),0);
  const candidate=result.getByText("Con indizi su tutte le righe",{exact:true});
  assert.equal(await candidate.count(),1);
  assert.match(await candidate.locator("..").innerText(),/^1\s+Con indizi su tutte le righe$/);
  const exact=result.getByText("Copertura esatta documentata",{exact:true});
  assert.equal(await exact.count(),1);
  assert.match(await exact.locator("..").innerText(),/^0\s+Copertura esatta documentata$/);
  await turn(page,"mostra fonti",/Consulta le evidenze/);
  const summary=cards.getByText(p.name,{exact:true});
  const details=summary.locator("xpath=ancestor::details[1]");
  if(await details.getAttribute("open")===null)await summary.click();
  const sources=details.getByRole("link",{name:"Fonte: "+p.sourceTitle,exact:true});
  assert.ok(await sources.count()>=2,"Expected source-linked observations");
  for(const link of await sources.all())assert.equal(await link.getAttribute("href"),"https://"+p.domain+p.sourcePath);
  if(country==="IT")assert.equal(await details.getByRole("link",{name:IT.catalogTitle,exact:true}).getAttribute("href"),"https://"+IT.domain+IT.catalogPath);
  assert.equal(await page.getByTestId("distinta-sheet").innerText(),initial);
  await captureVisual(page,country,width);
  if(width===390){
    // Resize the same authenticated session/result: no extra searches,
    // fabricated data, focus overrides, or entitlement changes.
    for(const w of [320,768]){
      await page.setViewportSize({width:w,height:w===320?800:900});
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      assert.equal(await result.count(),1);
      await captureVisual(page,country,w);
    }
    await page.setViewportSize({width,height:844});
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    await visualLayout(page,width);
  }
  await turn(page,"prepara RFQ",/Nessuna RFQ/);
  assert.equal(await page.getByTestId("distinta-choose-suppliers").evaluate(el=>document.activeElement===el),true);
  assert.equal(await page.getByTestId("distinta-sheet").innerText(),initial);
  await reviewTurn(page,"invia RFQ",/Non invio richieste dalla chat/);
  assert.equal(await page.getByTestId("distinta-sheet").innerText(),initial);
  console.log("SUPER_AI1_E1_COMMERCIAL_GUIDANCE_PASS: "+country+" summary, evidence, recipient selection focus and explicit dispatch refusal");
  return {initial,completed:Date.now()};
}
async function blocked(page,country){
  await turn(page,"cerca produttori in "+(country==="IT"?"Italia":"Romania"),/ricerca non è autorizzata/);
  assert.equal(await page.getByTestId(resultId).count(),0);
  assert.match(await page.getByTestId("industrial-coverage-panel").getByRole("alert").innerText(),/Accesso non disponibile/);
}
const contexts=[];
try{
  phase="IT desktop positive";
  const it=await open(people.buyer,1440);contexts.push(it.context);
  const i=await positive(it.page,IT,"IT",1440);
  phase="EU mobile positive";
  const eu=await open(people.trader,390);contexts.push(eu.context);
  await positive(eu.page,RO,"RO",390);
  phase="Free and expired UI";
  for(const p of [people.processor,people.producer]){
    const b=await open(p,390);contexts.push(b.context);
    await bill(b.page);await blocked(b.page,"IT");await b.context.close();
  }
  phase="viewer UI denied";
  const v=await open(people.buyerViewer,390);contexts.push(v.context);
  await v.page.waitForURL(u=>u.pathname==="/rfq-hub",{waitUntil:"domcontentloaded",timeout:90000});
  assert.equal(await v.page.getByTestId("distinta-smart-box").count(),0);
  assert.equal(await v.page.getByTestId("industrial-coverage-panel").count(),0);
  phase="Italy-only geographic denial";
  // Respect the actual per-actor cooldown instead of weakening the brake.
  const pause=Math.max(0,i.completed+11000-Date.now());
  if(pause)await new Promise(r=>setTimeout(r,pause));
  await blocked(it.page,"RO");
  assert.equal(await it.page.getByTestId("distinta-sheet").innerText(),i.initial);
  phase="append-only revocation on existing session";
  const session=await login(people.buyer);
  try{
    await access(session,people.buyer,true,false);
    revokeItaly();
    await access(session,people.buyer,false,false);
    const r=await session.rpc("netproducers1_technical_claims",{p_organization_id:people.buyer.org,p_company_ids:[IT.id]});
    assert.equal(r.error?.code,"42501");
  }finally{assert.ok(!(await session.auth.signOut({scope:"global"})).error);}
  // signOut global above could revoke the browser's refresh token. Use a fresh
  // ordinary browser session to isolate the entitlement denial from sign-out.
  const after=await open(people.buyer,1440);contexts.push(after.context);
  await bill(after.page);
  await new Promise(r=>setTimeout(r,11000));
  await blocked(after.page,"IT");
  phase="no commercial persistence";
  assert.deepEqual(businessSnapshot(),before);
  console.log("SUPER_AI1_DISPOSABLE_ENTITLEMENT_CHROME_PASS: IT desktop and EU mobile, candidate-only source links, Free/expired/viewer/geography/revocation denial, zero commercial persistence");
  if(process.env.SUPER_AI1_E1B_PREVIEW_TEST==="1"){
    phase="E1B isolated commercial preview";
    const {runRfqPreview}=await import("./super-ai1-e1b-rfq-preview-local.mjs");
    await runRfqPreview({open,bill,reviewTurn});
  }
}catch{
  // Fixed phase names only, never raw page content, auth state or credentials.
  throw new Error("SUPER-AI1 disposable Chrome failed: "+phase+" / "+checkpoint);
}finally{
  await browser.close();
}
