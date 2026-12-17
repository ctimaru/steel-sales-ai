/** 3S-DESIGN1.A — actual local Next production build; no external traffic or auth secrets. */
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright";
const base="http://127.0.0.1:3000", out="/tmp/sss-design1-school";
const locales=["it","en","de","fr","es"];
const publicPath=locale=>locale==="it"?"/knowledge":"/"+locale+"/knowledge";
const privatePath=locale=>locale==="it"?"/school":"/school?lang="+locale;
await fs.mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true});
const results=[];
try {
 for(const width of [320,390,768,1440]){
  const context=await browser.newContext({viewport:{width,height:width===320?720:width===390?844:900},reducedMotion:"reduce"});
  await context.route("**/*",route=>{
   const request=route.request(), url=new URL(request.url());
   return url.origin===base&&["GET","HEAD"].includes(request.method())?route.continue():route.abort();
  });
  const page=await context.newPage();
  for(const scope of ["public","demo-workspace"]){
   for(const locale of locales){
    const tag=scope+"-"+locale+"-"+width;
    const start=performance.now();
    const response=await page.goto(base+(scope==="public"?publicPath(locale):privatePath(locale)),{waitUntil:"domcontentloaded",timeout:60000});
    assert.equal(response?.status(),200,tag+" HTTP");
    if(scope==="public")assert.equal(await page.locator("html").getAttribute("lang"),locale,tag+" locale");
    else await page.locator('[data-testid="school-ux6-professor-entry"]').waitFor({state:"visible"});
    const controls=page.locator("[data-sss-action]");
    await controls.first().waitFor({state:"visible"});
    const metrics=await controls.evaluateAll(nodes=>{
     const rgba=s=>{const values=s.match(/[\d.]+/g)?.map(Number);if(!values||values.length<3)throw new Error("Unrecognized computed color "+s);return [values[0],values[1],values[2],values[3]??1];};
     const lum=c=>c.slice(0,3).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
     const ratio=(a,b)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
     return nodes.filter(n=>n.getClientRects().length&&getComputedStyle(n).visibility==="visible").map(n=>{
      const s=getComputedStyle(n), rect=n.getBoundingClientRect();
      let bg=rgba(s.backgroundColor);
      if(bg[3]<1) {
       // Ghost actions in this slice are light-surface only. Walk opaque ancestors.
       let parent=n.parentElement;
       while(parent){const next=rgba(getComputedStyle(parent).backgroundColor);bg=[0,1,2].map(i=>bg[i]*bg[3]+next[i]*(1-bg[3])).concat(bg[3]+next[3]*(1-bg[3]));if(bg[3]>=.999)break;parent=parent.parentElement;}
       if(bg[3]<.999)bg=[0,1,2].map(i=>bg[i]*bg[3]+255*(1-bg[3])).concat(1);
      }
      const text=[n,...n.querySelectorAll("span,strong,small")].filter(x=>x.getClientRects().length&&Array.from(x.childNodes).some(t=>t.nodeType===3&&t.textContent.trim()));
      const ratios=text.map(x=>ratio(rgba(getComputedStyle(x).webkitTextFillColor||getComputedStyle(x).color),bg));
      return {variant:n.dataset.sssAction,ratio:Math.min(...ratios),height:rect.height,width:rect.width,radius:parseFloat(s.borderTopLeftRadius),
       duration:s.transitionDuration,selected:n.getAttribute("aria-current")==="page",foreground:s.webkitTextFillColor||s.color,
       focus:s.outlineColor,opacity:Number(s.opacity),name:n.textContent.trim().slice(0,80)};
     });
    });
    assert.ok(metrics.length>=3,tag+" action coverage");
    for(const m of metrics){
     const label=tag+" "+JSON.stringify(m);
     assert.ok(Number.isFinite(m.ratio)&&m.ratio>=4.5,label+" text contrast");
     assert.ok(m.height>=(["filter","ghost"].includes(m.variant)?36:44)-.5&&m.width>=24,label+" target size");
     assert.ok(m.radius>=18,label+" capsule");
     assert.equal(m.opacity,1,label+" opacity");
     assert.ok(m.duration.split(",").every(s=>parseFloat(s)===0),label+" reduced motion");
     if(m.selected&&m.variant==="filter")assert.equal(m.foreground,"rgb(255, 255, 255)",label+" active foreground");
    }
    const selected=controls.filter({hasText:/./}).first();
    await page.keyboard.press("Tab");
    await selected.focus();
    assert.ok(await selected.evaluate(n=>n.matches(":focus-visible")&&parseFloat(getComputedStyle(n).outlineWidth)>=2),tag+" visible keyboard focus");
    await selected.blur();
    const dims=await page.evaluate(()=>({viewport:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));
    assert.ok(dims.scroll<=dims.viewport+12,tag+" overflow "+JSON.stringify(dims));
    if(scope==="public"){
     const links=await page.locator('section[aria-labelledby="school-unified-journey"] a[href]').count();
     assert.equal(links,4,tag+" original professional cards");
     const canonical=page.locator('link[rel="canonical"]').first();
     assert.equal(new URL(await canonical.getAttribute("href")).pathname,publicPath(locale),tag+" canonical route");
    }else{
     assert.equal(await page.locator('form[action="/school/norme"]').count(),1,tag+" standards");
     assert.equal(await page.locator('form[action="/school/gradi"]').count(),1,tag+" grades");
     const professor=page.getByTestId("school-ux6-professor-entry");
     assert.equal(await professor.getAttribute("href"),locale==="it"?"/school/professore":"/school/professore?lang="+locale,tag+" professor route");
     const height=(await page.locator('section[aria-labelledby="school-workspace-cine-heading"]').boundingBox())?.height;
     assert.ok(height>160&&height<(width===320?430:width===390?365:290),tag+" compact hero "+height);
    }
    const entry={tag,controls:metrics.length,minimumContrast:Math.min(...metrics.map(m=>m.ratio)),navigationMs:Math.round(performance.now()-start)};
    results.push(entry);
    console.log("3S-DESIGN1 SCHOOL PASS",JSON.stringify(entry));
    await page.screenshot({path:out+"/"+tag+".png",animations:"disabled",fullPage:false});
    await fs.writeFile(out+"/results.json",JSON.stringify(results,null,2));
   }
  }
  await context.close();
 }
}finally{await browser.close();}
assert.equal(results.length,40);
console.log("3S-DESIGN1 SCHOOL PASS: 5 languages x 4 widths x public/demo workspace");
