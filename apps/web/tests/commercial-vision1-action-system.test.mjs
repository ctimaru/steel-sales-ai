import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = path => readFileSync(new URL("../"+path,import.meta.url),"utf8");
const css=read("components/commercial-action.module.css");
const globals=read("app/globals.css");
function token(name) {
  const match=globals.match(new RegExp("--"+name+":\\s*(#[0-9a-f]{6});","i"));
  assert.ok(match,name);
  return match[1];
}
function luminance(hex) {
  return [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255)
    .map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4)
    .reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
}
function ratio(a,b) {const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}

test("A8: action foreground and background pairs meet 4.5:1; control boundary meets 3:1",()=>{
  const textPairs=[
    ["#ffffff",token("brand-primary")],["#ffffff",token("brand-primary-hover")],
    ["#ffffff","#175640"],["#ffffff","#104632"],
    [token("brand-deep"),"#ffffff"],[token("brand-deep"),"#f0f4f2"],
    ["#123b34","#e4e9e6"],["#52645c","#e4e9e6"],
    ["#7a4d0e","#fff6dc"],["#7a4d0e","#ffedc0"],
    ["#9a3412","#fdeee6"],["#9a3412","#fbe2d5"],
    ["#6b4a07","#fff4d6"],["#6b4a07","#ffedc0"],["#6b4a07","#fffaf0"],
  ];
  for (const [fg,bg] of textPairs) assert.ok(ratio(fg,bg)>=4.5,fg+" on "+bg);
  for (const border of ["#788c82","#175640","#9a3412","#8c6b25"]) {
    assert.ok(ratio(border,"#ffffff")>=3,border);
    assert.ok(ratio(border,"#f0f4f2")>=3,border);
  }
  assert.match(css,/--action-fg: #ffffff/);
  assert.match(css,/--action-border: #788c82/);
  assert.match(css,/color: var\(--action-fg\) !important/);
  assert.match(css,/-webkit-text-fill-color: currentColor !important/);
});

test("A8: explicit selected, pressed, disabled and reduced-motion states, with no fixed overlay",()=>{
  assert.match(css,/\[aria-current="page"\]/);
  assert.match(css,/\[aria-pressed="true"\]/);
  assert.match(css,/:focus-visible/);
  assert.match(css,/outline-offset: 3px/);
  assert.match(css,/:is\(:disabled, \[aria-disabled="true"\]\)/);
  assert.match(css,/min-height: 44px/);
  assert.match(css,/width: 44px/);
  assert.match(css,/prefers-reduced-motion: reduce/);
  assert.match(css,/transition: none !important/);
  assert.match(css,/:is\(\[data-commercial-action\], \[data-sss-action\]\):is\(:is\(\[data-commercial-action="ghost"\], \[data-sss-action="ghost"\]\).*\):hover:not\(:disabled\)/);
  assert.match(css,/forced-colors: active/);
  assert.doesNotMatch(css,/position:\s*(fixed|sticky)|backdrop-filter|z-index/);
  assert.doesNotMatch(css,/opacity:\s*0\./);
});

test("A8: use one opt-in module on three commercial surfaces and their private controls",()=>{
  for (const path of [
    "app/(italian)/(workspace)/marketplace/rfq-hub/page.tsx",
    "app/(italian)/(workspace)/marketplace/suppliers/page.tsx",
    "app/(italian)/(workspace)/marketplace/suppliers/[profileId]/page.tsx",
    "app/(italian)/(workspace)/commercial/direzione/page.tsx",
    "components/supplier-preferred-toggle.tsx","components/rfq-hub-start-button.tsx",
    "components/director-desk-controls.tsx","components/supplier-contact-form.tsx",
    "components/supplier-link-button.tsx","components/rfqh11-supplier-profile-editor.tsx"
  ]) {
    const source=read(path);
    assert.match(source,/commercial-action\.module\.css/,path);
    assert.match(source,/data-commercial-action=/,path);
  }
  const hub=read("app/(italian)/(workspace)/marketplace/rfq-hub/page.tsx");
  assert.match(hub,/aria-current=\{view === tab\.view \? "page" : undefined\}/);
  const favorite=read("components/supplier-preferred-toggle.tsx");
  assert.match(favorite,/aria-pressed=\{value\} disabled=\{!hydrated \|\| pending\}/);
  const director=read("components/director-desk-controls.tsx");
  assert.match(director,/if \(ownRequest\) return/);
  assert.match(director,/data-commercial-action="destructive"/);
});
