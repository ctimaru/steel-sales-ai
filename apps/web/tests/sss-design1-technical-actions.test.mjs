import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const css=read("components/commercial-action.module.css");
const cine=read("components/calculator-cinematic.module.css");
const eu=read("components/public-tube-weight-calculator.tsx");
const region=read("components/calculator-region-switch.tsx");
const regionCss=read("components/calculator-region-switch.module.css");
const hss=read("components/us-hss-calculator.tsx");
const pipe=read("components/us-pipe-sample-calculator.tsx");
const pricing=read("components/calculator-commercial-pricing.tsx");
const intl=read("components/international-steel-calculator.tsx");
const lum=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
const ratio=(a,b)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);

test("DESIGN1.B technical selectors and dark CTA meet contrast in normal, selected, hover and disabled states",()=>{
 for(const [a,b] of [
  ["#ffffff","#175640"],["#ffffff","#104632"],["#ffffff","#102921"],["#ffffff","#174b3c"],
  ["#123b34","#dcf3e5"],["#123b34","#ffffff"],["#52645c","#e4e9e6"]
 ])assert.ok(ratio(a,b)>=4.5,a+" on "+b);
 for(const [border,surface] of [["#9abfae","#09251c"],["#9abfae","#071f17"],["#b4deca","#08271c"],["#788c82","#ffffff"]])
  assert.ok(ratio(border,surface)>=3,border+" on "+surface);
 assert.match(css,/\[data-sss-action="selector"\]\[aria-pressed="true"\]/);
 assert.match(css,/\[data-sss-action="on-dark-selector"\]\[aria-pressed="true"\]/);
 assert.match(css,/\[data-sss-action="on-dark-emphasis"\]/);
 assert.match(css,/\.action\.technicalUnit\[data-sss-action="selector"\] \{ min-width: 44px; \}/);
 for(const source of [pipe,hss]){
  assert.equal((source.match(/actionStyles\.technicalUnit/g)||[]).length,2,"Both compact US unit buttons retain the touch width");
 }
 assert.match(css,/\[data-sss-action="on-dark-selector"\]\):hover:not\(:disabled\)/);
 assert.match(cine,/\[data-cockpit-add\]:not\(\[data-sss-action\]\)/);
 assert.match(regionCss,/\.option\[aria-pressed="true"\] \{ color: #ffffff !important/);
 assert.match(regionCss,/-webkit-text-fill-color: currentColor !important/);
});

test("DESIGN1.B opts into one premium module; theoretical mass, quantity, private price and bill contracts stay canonical",()=>{
 for(const source of [eu,pipe,hss,pricing,intl]){
  assert.match(source,/commercial-action\.module\.css/);
  assert.match(source,/data-sss-action=/);
 }
 assert.match(eu,/data-cockpit-add\s+data-sss-action="on-dark-emphasis"/);
 assert.match(eu,/disabled=\{!currentSnapshot \|\| \(Boolean\(onAddToDistinta\) && !canAddToDistinta\)\}/);
 assert.match(eu,/calculatorRfqFromValues\(currentSnapshot,/);
 assert.match(eu,/resolveCommercialBarQuantity\(commercialQuantity.mode, commercialQuantity.raw, kgM, l\)/);
 assert.match(eu,/calculateTubeSection/);
 for(const [source,handler] of [[pipe,"addToRfqBill"],[hss,"addRfq"]]){
  assert.match(source,/estimatePublicTubeMass/);
  const cta=(source.match(/<button(?=[^>]*data-us-add-to-inline-bill)[^>]*>/)||[])[0];
  assert.ok(cta,"The USA calculator must expose its existing bill CTA");
  assert.ok(cta.includes("onClick={"+handler+"}"),"The bill CTA retains its concrete handler");
  assert.match(source,/data-sss-result="total"/);
 }
 assert.match(pricing,/convertCommercialRate\(source.raw, source.basis, weightKgM, locale\)/);
 assert.match(pricing,/if \(!validBuyerTarget \|\| weightKgM === null\) return/);
 assert.match(region,/aria-hidden=\{region !== "eu"\} inert=\{region !== "eu"\}/);
 assert.match(region,/aria-hidden=\{region !== "us"\} inert=\{region !== "us"\}/);
 assert.match(region,/setVisited/);
});
