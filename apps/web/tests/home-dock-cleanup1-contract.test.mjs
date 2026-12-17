import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

const it = read("../app/(italian)/page.tsx");
const en = read("../app/(english)/en/page.tsx");
const hero = read("../components/public-cinematic-hero.tsx");
const proof = read("../components/public-steel-geometry-proof.tsx");
const gallery = read("../components/home-cinematic-tools.tsx");
const mobileAcceptance = read("../../../.github/workflows/perf2-1-mobile-acceptance.yml");
const visualAcceptance = read("home-cine2a8b-visual.mjs");

test("HOME-DOCK-CLEANUP1 removes the obsolete IT/EN floating tool UI and its code", () => {
  for (const page of [it, en]) {
    assert.match(page, /<PublicCinematicHero locale=/);
    assert.doesNotMatch(page, /HomeFloatingTools|home-floating-tools/);
  }
  assert.equal(existsSync(new URL("../components/home-floating-tools.tsx", import.meta.url)), false);
  assert.equal(existsSync(new URL("../components/home-floating-tools.module.css", import.meta.url)), false);
  assert.equal(existsSync(new URL("home-calc-float1b-chrome-acceptance.mjs", import.meta.url)), false);
  assert.equal(existsSync(new URL("home-calc-float1a-contract.test.mjs", import.meta.url)), false);
  assert.doesNotMatch(it, /pb-20 text-\[#1d2824\] sm:pb-16/);
});

test("HOME-DOCK-CLEANUP1 keeps public calculator and bill paths discoverable, no modals required", () => {
  assert.match(it, /label: "Calcola il peso"/);
  assert.match(it, /label: "Crea distinta"/);
  assert.match(it, /<PublicSteelGeometryProof locale="it" tools=\{publicTools\} \/>/);
  assert.match(en, /<HomeCinematicTools locale="en" \/>/);
  assert.match(en, /<PublicSteelGeometryProof locale="en" \/>/);
  assert.match(hero, /builder: "\/distinta"/);
  assert.match(hero, /calculator: "\/knowledge\/tubes\?/);
  assert.match(gallery, /href: "\/en\/distinta"/);
  assert.match(proof, /href=\{calcHref\}/);
  assert.match(proof, /href=\{billHref\}/);
});

test("HOME-DOCK-CLEANUP1 updates Chrome visual QA and nightly mobile workflow", () => {
  assert.match(visualAcceptance, /getByTestId\("home-floating-dock"\)\.count\(\), 0/);
  assert.match(visualAcceptance, /The bill builder stays accessible/);
  assert.doesNotMatch(visualAcceptance, /frameLocator\("#home-floating/);
  assert.match(mobileAcceptance, /apps\/web\/app\/\(italian\)\/page\.tsx/);
  assert.doesNotMatch(mobileAcceptance, /home-calc-float1b-chrome-acceptance|HOME-CALC-FLOAT1B|home-floating-tools\*/);
});
