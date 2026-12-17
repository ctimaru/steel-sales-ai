import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = p => fs.readFileSync(new URL(p, import.meta.url), "utf8");

test("HOME-CALC-EMBED1 keeps noindex reusable calculator routes independently of the retired home dock", () => {
  const it = read("../app/(italian)/(public)/calculator-embed/page.tsx");
  const en = read("../app/(english)/en/calculator-embed/page.tsx");
  for (const [source, locale] of [[it, "it"], [en, "en"]]) {
    assert.match(source, new RegExp('locale="' + locale + '"'));
    assert.match(source, /CalculatorRegionSwitch/);
    assert.match(source, /listPublicTubeDimensionPages/);
    assert.match(source, /index: false/);
    assert.doesNotMatch(source, /PublicHomeHeader|EnglishPublicSubpage|CalculatorPageLanguageSelector|EnStructuralMethodEvidence|FAQPage/);
    assert.doesNotMatch(source, /mobile-cookie-consent|privacy-reopen-button/);
  }
  // The standalone embed remains available for integrations, but no longer
  // creates an iframe/modal launcher on either homepage.
  for (const path of ["../app/(italian)/page.tsx", "../app/(english)/en/page.tsx"]) {
    assert.doesNotMatch(read(path), /HomeFloatingTools|home-floating-tools/);
  }
  assert.equal(fs.existsSync(new URL("../components/home-floating-tools.tsx", import.meta.url)), false);
});
