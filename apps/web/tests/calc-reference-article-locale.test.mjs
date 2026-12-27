import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const calculator = read("../components/public-tube-weight-calculator.tsx");
const english = read("../lib/tube-calculator-locale.ts");
const translated = read("../lib/international-tube-calculator-copy.ts");

test("technical reference disclosure and Italian article notice have all four translations", () => {
  const title = "Riferimenti tecnici del calcolatore";
  const article = "Articolo in italiano";
  assert.ok(calculator.includes('{t("' + title + '")}'));
  assert.ok(english.includes('"'+title+'":"Calculator technical references"'));
  assert.ok(english.includes('"'+article+'":"Article in Italian"'));
  const locales = JSON.parse(translated.slice(translated.indexOf("= ") + 2, translated.lastIndexOf(" as const;")));
  for (const [locale, heading, notice] of [
    ["de", "Technische Referenzen des Rechners", "Artikel auf Italienisch"],
    ["fr", "Références techniques du calculateur", "Article en italien"],
    ["es", "Referencias técnicas de la calculadora", "Artículo en italiano"],
  ]) {
    assert.equal(locales[locale][title], heading);
    assert.equal(locales[locale][article], notice);
  }
  assert.ok(english.includes('if (locale === "it") return value;'));
});

test("both reference destinations remain Italian with visible notice only in other locales", () => {
  const links = [...calculator.matchAll(/<Link href=\{(?:["\x60]\/knowledge\/tubes\/).*?<\/Link>/gs)].map(match => match[0]);
  const detail = links.filter(link => link.includes("reference.dimension_slug"));
  assert.equal(detail.length, 2);
  for (const link of detail) {
    assert.ok(link.includes('hrefLang="it"'));
    assert.ok(link.includes('locale !== "it" ?'));
    assert.ok(link.includes('t("Articolo in italiano")'));
  }
  assert.ok(detail.some(link => link.includes('href={"/knowledge/tubes/" + reference.dimension_slug}')));
  assert.ok(detail.some(link => link.includes('href={`/knowledge/tubes/${reference.dimension_slug}`}')));
});
