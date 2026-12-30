import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import ts from "typescript";

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), "utf8");

test("EXPERT1-UX1 Distinta is the canonical workspace and entries converge", () => {
  const builder = read("../components/buyer-distinta-builder.tsx");
  const sheet = read("../components/distinta-sheet.tsx");
  const saved = read("../app/(italian)/(workspace)/rfq-hub/distinte/[distintaId]/page.tsx");
  const entry = read("../components/expert1-entry-link.tsx");
  const cta = read("../components/expert1-workspace-cta.tsx");
  const publicCta = read("../components/expert1-public-cta.tsx");
  const hub = read("../app/(italian)/(workspace)/marketplace/rfq-hub/page.tsx");
  const nuova = read("../app/(italian)/(workspace)/rfq-hub/distinta/page.tsx");
  const form = read("../components/expert1-request-form.tsx");
  const staff = read("../components/expert1-staff-console.tsx");
  const ia = read("../lib/platform-ia-contract.ts");
  const dialog = read("../lib/super-ai1-industrial-dialog.ts");

  assert.match(saved, /Expert1DistintaWorkspace/);
  assert.match(saved, /#valutazione/);
  assert.match(builder, /askExpertValuation/);
  assert.match(sheet, /distinta-ask-valuation/);
  assert.match(entry, /createDistinta}#valutazione/);
  assert.match(entry, /Storico valutazioni/);
  assert.match(cta, /rfq-hub\/distinta/);
  assert.match(publicCta, /\/rfq-hub\/distinta/);
  assert.doesNotMatch(hub, /Expert1EntryLink/);
  assert.doesNotMatch(nuova, /Expert1EntryLink/);
  assert.match(form, /lockedFromDistinta/);
  assert.match(form, /savedDistinta\(sourceDistintaId\)\}#valutazione/);
  assert.match(staff, /Postazione esperti/);
  assert.match(staff, /Nota interna riservata/);
  assert.match(ia, /Coda valutazioni/);
  assert.match(dialog, /kind:"expert"/);
  assert.doesNotMatch(entry, /EXPERT1/);
  assert.doesNotMatch(cta, /EXPERT1/);
});

test("EXPERT1-UX1 FLOW1 chrome smoke stays Distinta-centric and never sends RFQ", () => {
  const chrome = read("../tests/expert1-ux1-chrome.mjs");
  const flow = read("../../../.github/workflows/product-flow1-e2e.yml");
  assert.match(flow, /expert1-ux1-chrome\.mjs/);
  assert.match(flow, /expert1_ux1_flow1_seed\.sql/);
  assert.match(chrome, /rfq-hub\/distinte\//);
  assert.match(chrome, /#valutazione/);
  assert.match(chrome, /Cerca fornitori e prepara RFQ/);
  assert.match(chrome, /buyer_rfq_campaigns/);
  assert.doesNotMatch(chrome, /\/api\/rfq\/submit/);
});

test("EXPERT1-UX1 valuation fingerprint flags Distinta edits without rewriting history", async () => {
  const docsSrc = ts.transpileModule(read("../lib/buyer-distinta-documents.ts"), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const buyerSrc = ts.transpileModule(read("../lib/buyer-distinta.ts"), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText.replaceAll(
    "@/lib/buyer-distinta-documents",
    "data:text/javascript;base64," + Buffer.from(docsSrc).toString("base64"),
  );
  const expertSrc = ts.transpileModule(read("../lib/expert1-price-request.ts"), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const bridged = ts.transpileModule(read("../lib/expert1-distinta-bridge.ts"), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText
    .replaceAll("@/lib/buyer-distinta", "data:text/javascript;base64," + Buffer.from(buyerSrc).toString("base64"))
    .replaceAll("@/lib/expert1-price-request", "data:text/javascript;base64," + Buffer.from(expertSrc).toString("base64"));
  const mod = await import("data:text/javascript;base64," + Buffer.from(bridged).toString("base64"));
  const original = mod.mapSavedDistintaLineToExpert({
    id: "L1",
    description: "Tubo quadro 100x100x5",
    standard_code: "EN 10219",
    grade_code: "S235JRH",
    finish_code: "",
    quantity_mode: "tonnes",
    quantity: "20",
    bar_length_m: null,
    weight_kg_m: "14.8",
  });
  const edited = { ...original, quantity: "22" };
  assert.equal(mod.isExpertValuationStale(original, original), false);
  assert.equal(mod.isExpertValuationStale(edited, original), true);
  assert.match(mod.expertLineFingerprint(original), /20/);
});
