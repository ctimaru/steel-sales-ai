import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {chromium} from 'playwright';
import AxeBuilder from '@axe-core/playwright';

const origin=process.env.CINE1A_ORIGIN ?? 'http://127.0.0.1:3000';
const output=process.env.CINE1A_ARTIFACTS ?? '/tmp/calc-cine1a';
await mkdir(output,{recursive:true});
function contrast(foreground,background) {
 const luminance=rgb=>rgb.match(/[\d.]+/g).slice(0,3).map(Number).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
 const a=luminance(foreground),b=luminance(background);
 return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
}
const browser=await chromium.launch({headless:true,...(process.env.CINE1A_CHROMIUM?{executablePath:process.env.CINE1A_CHROMIUM}:{channel:'chrome'})});
try {
 for(const locale of ['it','en','de','fr','es']) for(const width of [320,390,768,1440]) {
  const context=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce',permissions:['clipboard-read','clipboard-write']});
  await context.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
  const page=await context.newPage();const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+(locale==='it'?'':'/'+locale)+'/knowledge/tubes',{waitUntil:'domcontentloaded',timeout:60000});
  const root=page.locator('#calcolatore-pesi[data-calculator-ready="true"]');
  await root.waitFor({state:'visible'});
  // Explicitly choose essential-only consent through the real interface.
  const consent=page.getByTestId('mobile-cookie-consent');
  if(await consent.isVisible())await consent.locator('button').nth(1).click();
  assert.equal(await root.getAttribute('data-calc-cine1a'),'true');
  const shape=family=>root.locator(`[data-calc-shape-buttons] button`).nth(family==='round_tube'?0:family==='square_tube'?1:2);
  const fields=root.locator('[data-cockpit-measurements] input');
  await shape('round_tube').click();
  await fields.nth(0).fill('168.3');await fields.nth(1).fill('8');
  await root.locator('#tube-calculator-quantity').fill('3');
  const mass=root.locator('[data-cockpit-results] [aria-live="polite"].metric-number');
  assert.match(await mass.innerText(),/31[,.]63\s*kg\/m/,'Real engine output, not the illustrative reference number');
  const sectionValue=key=>root.locator(`[data-section-value="${key}"]`);
  assert.match(await sectionValue('outer').innerText(),/168[,.]3\s*mm/);
  assert.match(await sectionValue('inner').innerText(),/152[,.]3\s*mm/,'Internal diameter follows the actual outside diameter and wall');
  assert.equal((await sectionValue('area').innerText()).replace(/[^\d]/g,''),'402878','Known CHS area is 4028.78 mm² in every locale');
  assert.match(await root.locator('[data-cinematic-context]').innerText(),/12 m · 3 /);
  if(locale==='it'&&width===390) {
   // HOME-CALC1: the free bar length opens with «Altro».
   await root.locator('[data-calc-length-other]').click();
   const customLength=root.getByLabel('Lunghezza barra personalizzata');
   await root.locator('#tube-calculator-quantity').fill('1');
   assert.match(await root.locator('[data-cinematic-context]').innerText(),/12 m · 1 barra$/,'Singular quantity uses the singular unit');
   await customLength.fill('12.345');await root.locator('#tube-calculator-quantity').fill('2.5');
   assert.match(await root.locator('[data-cinematic-context]').innerText(),/12,345 m · 2,5 /,'Visible context must not round away valid input precision');
   await customLength.fill('12');await root.locator('#tube-calculator-quantity').fill('3');
  }
  const [left,stage,right]=await Promise.all(['[data-cockpit-fields]','[data-cinematic-stage]','[data-cockpit-results]'].map(s=>root.locator(s).boundingBox()));
  assert.ok(left&&stage&&right);
  const containerWidth=await root.evaluate(e=>e.parentElement.clientWidth);
  for(const label of await root.locator('[data-cockpit-kpis] > div > p:first-child').all()) {
   assert.equal(await label.evaluate(e=>e.scrollWidth>e.clientWidth+1),false,'Translated result labels must fit their tiles, including German at 320px');
  }
  if(containerWidth>=1000) {
   assert.ok(left.x+left.width<=right.x+2 && stage.y>=right.y+right.height-2,'Balanced two-column cockpit, secondary stage below');
   assert.ok(Math.abs(left.y-right.y)<3,'Controls and results align');
   const action=await root.locator('[data-cockpit-add]').boundingBox();
   const toolbar=await root.locator('[data-cockpit-toolbar]').boundingBox();
   assert.ok(action.y-toolbar.y<430,'Primary bill action stays inside the existing condensed desktop work surface');
  }
  const [primary,geometry]=await Promise.all([root.locator('[data-cockpit-add]'),root.locator('[data-cinematic-geometry]')].map(e=>e.boundingBox()));
  assert.ok(primary.y+primary.height<=geometry.y,'Primary action precedes secondary section facts at every width');
  for(const input of await fields.all()) {
   const styles=await input.evaluate(e=>({color:getComputedStyle(e).webkitTextFillColor || getComputedStyle(e).color,bg:getComputedStyle(e).backgroundColor}));
   assert.ok(contrast(styles.color,styles.bg)>=4.5,'Input numbers must meet WCAG text contrast');
  }
  await fields.first().focus();
  const focus=await fields.first().evaluate(e=>({color:getComputedStyle(e).outlineColor,bg:getComputedStyle(e).backgroundColor}));
  assert.ok(contrast(focus.color,focus.bg)>=3,'Keyboard focus stays visible on the dark fields');
  async function assertProductPhoto(family) {
   // HOME-CALC1: no stock photo; the live dimensioned drawing is the only visual.
   assert.equal(await root.locator('[data-cinematic-product]').count(),0,'No decorative product photo');
   assert.equal(await root.locator('[data-cinematic-stage] svg[role="img"]').count(),1,'One live drawing for '+family);
  }
  await assertProductPhoto('round');
  if(containerWidth<680) {
   const addButton=root.locator('[data-cockpit-add]');
   async function assertMobileAdd(context) {
    const metrics=await addButton.evaluate(e=>{
     const {width,height}=e.getBoundingClientRect();
     const {fontFamily,fontSize,lineHeight}=getComputedStyle(e);
     return {label:e.innerText.trim(),width,height,fontFamily,fontSize,lineHeight,overflow:e.scrollWidth-e.clientWidth};
    });
    assert.ok(metrics.height>=44&&metrics.height<=46&&metrics.overflow<=1,
     `Mobile primary action must stay compact and unclipped (${context}): ${JSON.stringify(metrics)}`);
   }
   await assertMobileAdd(`${locale} viewport ${width}, container ${containerWidth}`);
   if(locale==='de'&&width===320&&containerWidth>264) {
    // Preserve breathing room even when a narrow host reserves extra inline space.
    const host=root.locator('xpath=..');
    const original=await host.getAttribute('style');
    try {
     await host.evaluate(e=>{e.style.width='264px';e.style.maxWidth='100%';});
     await assertMobileAdd('de viewport 320, constrained container 264');
    } finally {
     await host.evaluate((e,style)=>style===null?e.removeAttribute('style'):e.setAttribute('style',style),original);
    }
   }
   const copy=await root.locator('[data-cinematic-copy]').boundingBox();
   assert.ok(copy.height>=44&&copy.height<=46,'Mobile copy control keeps a small visual surface within a 44px target');
   const controls=root.locator('[data-cockpit-length-quantity]');
   const preset=controls.locator('[role="group"] button').first();
   const stepper=controls.locator('[data-calc-quantity-stepper]');
   const [minus,plus]=await stepper.getByRole('button').all();
   const quantity=stepper.locator('#tube-calculator-quantity');
   const [m,p]=await Promise.all([minus.boundingBox(),plus.boundingBox()]);
   assert.ok(m&&p&&m.width>=44&&p.width>=44&&m.height>=44&&p.height>=44&&m.x+m.width<=p.x,
    'Mobile quantity controls retain separate 44 × 44 px hit targets');
   const presetBox=await preset.boundingBox();
   assert.ok(presetBox&&presetBox.height>=44&&presetBox.width>=24,'Length presets retain a 44 px row and a usable hit target');
   async function clickNearEdge(button,right=false){
    await button.scrollIntoViewIfNeeded();
    const point=await button.evaluate((el,right)=>{
     const r=el.getBoundingClientRect(),x=right?r.right-2:r.left+2,y=r.top+r.height/2;
     const hit=document.elementFromPoint(x,y);
     return {x,y,owns:hit===el||el.contains(hit)};
    },right);
    assert.ok(point.owns,'The intended control owns the hit near its edge');
    await page.mouse.click(point.x,point.y);
   }
   const lengthPresets=controls.locator('[role="group"] button');
   const standard=preset.locator('xpath=..').getByRole('button',{name:'12 m',exact:true});
   const savedQty=await quantity.inputValue();
   await clickNearEdge(preset);
   assert.equal(await preset.getAttribute('aria-pressed'),'true');
   assert.equal(await quantity.inputValue(),savedQty,'A length preset does not step quantity');
   if(await standard.count()===1)await standard.click();
   else {
    const longest=await lengthPresets.allTextContents();
    throw Error('12m preset missing: '+longest.join('/'));
   }
   await quantity.fill('1');
   await clickNearEdge(minus);
   assert.equal(await quantity.inputValue(),'1','Minimum quantity never drops below one');
   await clickNearEdge(plus,true);
   assert.equal(await quantity.inputValue(),'2','Quantity increments once at the outer edge');
   await clickNearEdge(minus);
   assert.equal(await quantity.inputValue(),'1','Quantity decrements once at the outer edge');
   await quantity.focus();
   await page.keyboard.press('Tab');
   assert.ok(await plus.evaluate(el=>document.activeElement===el&&el.matches(':focus-visible')));
   await page.keyboard.press('Space');
   assert.equal(await quantity.inputValue(),'2','Keyboard can operate the same quantity button');
   assert.equal(await standard.getAttribute('aria-pressed'),'true','Quantity controls do not change length');
   await quantity.fill(savedQty);
  }
  await root.screenshot({path:`${output}/${locale}-${width}-round.png`});
  if([390,1440].includes(width)) {
   const result=await new AxeBuilder({page}).include('#calcolatore-pesi').analyze();
   assert.deepEqual(result.violations.filter(v=>['serious','critical'].includes(v.impact)).map(v=>({id:v.id,targets:v.nodes.map(n=>n.target)})),[]);
  }
  await root.locator('[data-cockpit-add]').click();
  await shape('square_tube').click();await fields.nth(0).fill('120');await fields.nth(1).fill('6.3');
  assert.equal(await sectionValue('inner').count(),0,'CHS internal diameter is not presented for square sections');
  assert.match(await sectionValue('outer').innerText(),/120\s*mm/);
  await assertProductPhoto('square');
  if(locale==='it')await root.screenshot({path:`${output}/${locale}-${width}-square.png`});
  assert.match(await root.locator('[data-cinematic-stage] svg[role="img"]').getAttribute('aria-label'),/120/);
  await root.locator('[data-cockpit-add]').click();
  await shape('rectangular_tube').click();await fields.nth(0).fill('140');await fields.nth(1).fill('80');await fields.nth(2).fill('5');
  assert.match(await sectionValue('outer').innerText(),/140 × 80\s*mm/);
  assert.equal((await sectionValue('area').innerText()).replace(/[^\d]/g,''),'203562','RHS area uses normative corner radii');
  await assertProductPhoto('rectangular');
  if(locale==='it')await root.screenshot({path:`${output}/${locale}-${width}-rectangular.png`});
  assert.match(await root.locator('[data-cinematic-stage] svg[role="img"]').getAttribute('aria-label'),/140/);
  await root.locator('[data-cockpit-add]').click();
  if(locale==='it' && width===1440) {
   const commercialDisclosure=root.locator('[data-commercial-disclosure]');
   if(await commercialDisclosure.count() && !(await commercialDisclosure.evaluate(d=>d.open))) await commercialDisclosure.locator(':scope > summary').click();
   const targets=root.locator('[data-commercial-targets]');
   const metres=targets.getByRole('textbox',{name:'Metri totali'});
   const tonnes=targets.getByRole('textbox',{name:'Tonnellate'});
   await metres.fill('12');
   assert.ok(Number((await tonnes.inputValue()).replace(',','.'))>0,'Metres must derive tonnes from real kg/m');
   await tonnes.fill('1');
   assert.ok(Number((await metres.inputValue()).replace(',','.'))>0,'Tonnes must derive metres from real kg/m');
   await targets.getByRole('textbox',{name:'Prezzo €/t'}).fill('850');
   assert.notEqual(await targets.getByRole('textbox',{name:'Prezzo €/m'}).inputValue(),'');
   const initialPerMetre=Number((await targets.getByRole('textbox',{name:'Prezzo €/m'}).inputValue()).replace(',','.'));
   assert.ok(initialPerMetre>0,'Tonne price converts to positive €/m');
   await targets.getByRole('textbox',{name:'Prezzo €/m'}).fill('25');
   assert.ok(Number((await targets.getByRole('textbox',{name:'Prezzo €/t'}).inputValue()).replace(',','.'))>0,'Metre price converts to positive €/t');
   await targets.getByRole('textbox',{name:'Prezzo €/t'}).fill('850');
   assert.ok(Number((await targets.locator('[aria-live="polite"]').innerText()).replace(/[^0-9,]/g,'').replace(',','.'))>850,'Total uses full-bar actual quantity');

  }
  await root.locator('[data-cinematic-copy]').click();
  const copied=await page.evaluate(()=>navigator.clipboard.readText());
  assert.doesNotMatch(copied,/850/,'Copy results excludes ephemeral commercial prices');
  assert.match(copied,/EN 10219/);assert.match(copied,/140/);
  const copiedBars=await root.locator('#tube-calculator-quantity').inputValue();
  assert.ok(copied.includes(`${copiedBars} `),'Copied calculation follows the live full-bar quantity, not stale 36m');
  const saved=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('sss:inline-distinta:v1')));
  assert.equal(saved.lines.length,3,'All three shapes retained without duplication');
  assert.ok(saved.lines.every(line=>line.targetEurT===''),'No private price introduced by the new presentation');
  await page.getByTestId('calculator-cart-trigger').click();
  assert.equal(await page.locator('#distinta-inline-dialog article').count(),3);
  await page.keyboard.press('Escape');
  // Invalid dimensions must never leave a plausible-looking technical drawing.
  await fields.nth(0).fill('1');
  assert.equal(await root.locator('[data-cinematic-stage] svg').count(),0);
  assert.equal(await root.locator('[data-cinematic-product]').count(),0,'Invalid geometry suppresses illustrative product as well');
  for(const fact of await root.locator('[data-section-value]').all())assert.match(await fact.innerText(),/^—/,'Invalid geometry must not present plausible result facts');
  assert.equal(await root.locator('[data-cockpit-add]').isDisabled(),true);
  await fields.nth(0).fill('140');
  const standard=root.locator('[data-cockpit-controls] select').first();
  await standard.selectOption('geometric');
  assert.equal(await root.locator('[data-cinematic-stage] strong').first().innerText(),
   await standard.evaluate(e=>e.selectedOptions[0].textContent),'Free-calculation stage label follows the selected language');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  assert.deepEqual(errors,[]);
  console.log('CALC-CINE1A PASS',locale,width,'layout, contrast, real mass, 3 shapes, copy, bill and invalid geometry');
  await context.close();
 }
}finally {await browser.close();}
