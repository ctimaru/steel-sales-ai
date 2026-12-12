import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const css=read("components/commercial-action.module.css");
const globals=read("app/globals.css");
const lum=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
const ratio=(a,b)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
const token=name=>globals.match(new RegExp("--"+name+":\\s*(#[0-9a-f]{6});","i"))?.[1];
test("3S-DESIGN1 extends one canonical opt-in module without changing commercial hooks",()=>{
 assert.match(css,/:is\(\[data-commercial-action\], \[data-sss-action\]\)/);
 for(const variant of ["primary","filter","favorite","ghost","destructive"]){
  assert.ok(css.includes('[data-commercial-action="'+variant+'"], [data-sss-action="'+variant+'"]'),variant);
 }
 assert.match(css,/--action-focus: #ffffff/);
 assert.match(css,/outline: 2px solid var\(--action-focus\)/);
 assert.match(css,/transition: none !important/);
 assert.doesNotMatch(css,/position:\s*(fixed|sticky)|backdrop-filter/);
});
test("3S-DESIGN1 opaque photographic-surface variants meet text contrast",()=>{
 const pairs=[["#ffffff",token("brand-primary")],["#ffffff",token("brand-primary-hover")],["#ffffff","#102921"],["#ffffff","#174b3c"],[token("brand-deep"),"#ffffff"],[token("brand-deep"),"#e7f4eb"]];
 for(const [a,b] of pairs){assert.ok(a&&b);assert.ok(ratio(a,b)>=4.5,a+" on "+b);}
 for(const variant of ["on-dark-primary","on-dark-secondary","on-dark-inverse"]){
  const block=css.match(new RegExp('\\[data-sss-action="'+variant+'"\\]\\s*\\{([^}]+)\\}'))?.[1];
  assert.ok(block,variant);assert.match(block,/--action-bg:/);assert.match(block,/--action-focus: #ffffff/);
  assert.doesNotMatch(block,/transparent|rgba?\(/);
 }
});
test("3S-DESIGN1 School uses shared actions, leaves published routes and private boundaries intact",()=>{
 for(const path of ["components/school-ui.tsx","components/school-unified-navigation.tsx","components/school-workspace-first-viewport.tsx","components/school-assistant-entry.tsx","app/(italian)/(public)/knowledge/page.tsx","app/(english)/en/knowledge/page.tsx","app/(international-calculator)/[locale]/knowledge/page.tsx"]){
  const s=read(path);assert.match(s,/commercial-action\.module\.css/,path);assert.match(s,/data-sss-action=/,path);
 }
 const nav=read("components/school-unified-navigation.tsx");
 assert.match(nav,/aria-current=/);
 assert.match(nav,/schoolWorkspaceHref\("\/school",locale\)/);
 const workspace=read("components/school-workspace-first-viewport.tsx");
 assert.match(workspace,/data-testid="school-ux6-professor-entry"/);
 assert.match(workspace,/action=\{"\/school\/"\+group\}/);
 assert.doesNotMatch(workspace,/supabase|service_role|sendRf[qQ]/);
});
