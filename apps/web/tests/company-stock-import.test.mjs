import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
const js = ts.transpileModule(
  readFileSync(new URL("../lib/company-stock-import.ts", import.meta.url), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } },
).outputText;
const {
  STOCK_IMPORT_BATCH_ROWS, STOCK_IMPORT_MAX_ROWS, parseStockImportCsv,
  normalizeStockImportSheet, suggestStockImportMapping, previewStockImport,
  validStockImportDraft,
} = await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));

const headers = ["Prodotto", "Quantità", "Unità", "Tipo", "Norma", "Grado", "Dimensioni", "Magazzino", "Data prevista"];
const mapping = suggestStockImportMapping(headers);
const preview = (rows, useMapping = mapping) => previewStockImport([headers, ...rows], useMapping, "stock");

test("D.3 CSV detects Italian semicolons, UTF-8 BOM, escaped quotes and embedded newline", () => {
  const csv = '\uFEFFProdotto;Quantità;Unità\n"Tubo ""speciale""; EN 10219";1.250,500;t\n"Riga\nmultipla";1,250;kg\n';
  const parsed = parseStockImportCsv(csv);
  assert.deepEqual(parsed, [
    ["Prodotto", "Quantità", "Unità"],
    ['Tubo "speciale"; EN 10219', "1.250,500", "t"],
    ["Riga\nmultipla", "1,250", "kg"],
  ]);
});

test("D.3 comma/tab CSV and malformed quoting are distinct", () => {
  assert.deepEqual(parseStockImportCsv("Prodotto,Quantità,Unità\nTubo,12.5,t"), [
    ["Prodotto", "Quantità", "Unità"], ["Tubo", "12.5", "t"],
  ]);
  assert.deepEqual(parseStockImportCsv("Prodotto\tQuantità\tUnità\nTubo\t12,5\tkg")[1], ["Tubo","12,5","kg"]);
  assert.throws(() => parseStockImportCsv('Prodotto;Quantità\n"Tubo;12'), /virgolette/);
});

test("D.3 automatically maps common industrial headers without guessing fields", () => {
  assert.deepEqual(mapping, {
    product_name: 0, quantity: 1, unit: 2, kind: 3, standard: 4, grade: 5,
    dimensions: 6, location: 7, available_on: 8,
  });
  assert.equal(suggestStockImportMapping(["Strumento", "Articolo", "Qta", "UM"]).product_name, 1);
});

test("D.3 import preview accepts locale quantities, technical data and dates", () => {
  const result = preview([
    ["Tubo saldato", "1.234,500", "t", "magazzino", "EN 10219", "S355J2H", "100×100×6", "Brescia", ""],
    ["Tubo in arrivo", "1,5", "kg", "in arrivo", "EN 10210", "S235", "Ø 80", "Milano", "20/12/2026"],
  ]);
  assert.equal(result.invalid, 0);
  assert.equal(result.ready.length, 2);
  assert.deepEqual(result.ready.map(x => x.quantity), [1234.5, 1.5]);
  assert.equal(result.ready[0].available_on, null);
  assert.equal(result.ready[1].available_on, "2026-12-20");
  assert.equal(result.ready[1].kind, "incoming");
  assert.equal(result.ready[0].grade, "S355J2H");
});

test("D.3 explicit number format prevents silent 1.250 vs 1,250 misinterpretation", () => {
  const values = [
    ["Tubo italiano", "1.250", "t", "stock", "", "", "", "", ""],
    ["Tubo internazionale", "1,250", "kg", "stock", "", "", "", "", ""],
    ["Tubo grande IT", "1.234,500", "pcs", "stock", "", "", "", "", ""],
  ];
  const italian = previewStockImport([headers, ...values], mapping, "stock", "it");
  assert.deepEqual(italian.ready.map(x => x.quantity), [1250, 1.25, 1234.5]);
  const english = previewStockImport([headers, values[0], values[1]], mapping, "stock", "en");
  assert.deepEqual(english.ready.map(x => x.quantity), [1.25, 1250]);
  assert.equal(italian.invalid, 0);
  assert.ok(validStockImportDraft(italian.ready[1]), "1,250 locale IT is a valid 1.25 draft");
  const threeDecimals = previewStockImport([headers, ["Tubo esatto", "1,234", "t", "stock", "", "", "", "", ""]], mapping, "stock", "it").ready[0];
  assert.equal(threeDecimals.quantity, 1.234);
  assert.ok(validStockImportDraft(threeDecimals), "server numeric validation must not reinterpret a normalized decimal as thousands");
});

test("D.3 duplicate uploaded rows are skipped even when their quantity changes", () => {
  const result = preview([
    ["Tubo", "1", "t", "stock", "", "", "", "Milano", ""],
    [" tubo ", "2", "t", "magazzino", "", "", "", " milano ", ""],
    ["Tubo", "3", "kg", "stock", "", "", "", "Milano", ""],
  ]);
  assert.equal(result.ready.length, 2);
  assert.equal(result.duplicate, 1);
  assert.equal(result.rows[1].state, "duplicate");
});

test("D.3 rejects invalid numbers, unsupported units, dates and long fields", () => {
  const r = preview([
    ["Tubo", "0", "t", "stock", "", "", "", "", ""],
    ["Tubo", "1.2345", "t", "stock", "", "", "", "", ""],
    ["Tubo", "1", "boxes", "stock", "", "", "", "", ""],
    ["Tubo", "4", "pcs", "arrivo", "", "", "", "", "31/02/2026"],
    ["Tubo", "5", "pcs", "stock", "X".repeat(91), "", "", "", ""],
  ]);
  assert.equal(r.invalid, 5);
  assert.equal(r.ready.length, 0);
  assert.ok(r.rows.every(x => x.state === "error" && x.message.length > 3));
});

test("D.3 quantities cannot be silently converted between units", () => {
  const r = preview([
    ["Tubo", "12,5", "m", "magazzino", "", "", "", "", ""],
    ["Tubo", "12,5", "t", "magazzino", "", "", "", "", ""],
  ]);
  assert.equal(r.ready.length, 2);
  assert.deepEqual(r.ready.map(x => x.unit), ["m","t"]);
});

test("D.3 missing required mapping and duplicated column mapping fail before submission", () => {
  assert.throws(() => preview([["Tubo","2","t","stock","","","","",""]], { product_name: 0, quantity: 1 }), /Prodotto, Quantità e Unità/);
  assert.throws(() => preview([["Tubo","2","t","stock","","","","",""]], { product_name: 0, quantity: 0, unit: 2 }), /una sola volta|una sola|associata/);
});

test("D.3 Excel dates are normalized and invalid workbooks are rejected", () => {
  const rows = normalizeStockImportSheet([headers, ["Tubo", 5, "bars", "arrivo", "", "", "", "", new Date("2026-12-31T00:00:00Z")]]);
  assert.equal(rows[1][8], "2026-12-31");
  assert.equal(previewStockImport(rows, mapping, "stock").ready[0].available_on, "2026-12-31");
  const numericExcel = normalizeStockImportSheet([headers, ["Tubo XLSX", 1.234, "t", "stock", "", "", "", "", ""]]);
  const importedExcel = previewStockImport(numericExcel, mapping, "stock", "en").ready[0];
  assert.equal(importedExcel.quantity, 1.234);
  assert.ok(validStockImportDraft(importedExcel));
  assert.throws(() => normalizeStockImportSheet([headers]), /intestazioni/);
});

test("D.3 enforces 500-row and 32-column caps without hiding data", () => {
  const accepted = Array.from({length: STOCK_IMPORT_MAX_ROWS}, (_, i) =>
    ["Tubo "+i,"1","t","stock","","","","",""]);
  assert.equal(preview(accepted).ready.length, STOCK_IMPORT_MAX_ROWS);
  assert.throws(() => preview(accepted.concat([accepted[0]])), /500/);
  assert.throws(() => parseStockImportCsv("a;".repeat(33)+"\nx;y"), /32/);
});

test("D.3 strict server input guard cannot request publication, archived updates or cross-row IDs", () => {
  const draft = preview([["Tubo", "3", "t", "stock", "", "", "", "", ""]]).ready[0];
  assert.ok(validStockImportDraft(draft));
  assert.equal(validStockImportDraft({...draft,publication_status:"published"}), false);
  assert.equal(validStockImportDraft({...draft,item_id:"any"}), false);
  assert.equal(validStockImportDraft({...draft,quantity:-10}), false);
  assert.equal(validStockImportDraft({...draft,quantity:1.2345}), false);
  assert.equal(validStockImportDraft({...draft,available_on:"2026-12-01"}), false);
  assert.equal(validStockImportDraft({...draft,grade:undefined}), false);
});

test("D.3 UI and server action use existing managed Stock auth and private writer", () => {
  const component = readFileSync(new URL("../components/company-stock-import.tsx", import.meta.url), "utf8");
  const manager = readFileSync(new URL("../components/network-inventory-manager.tsx", import.meta.url), "utf8");
  const actions = readFileSync(new URL("../app/(italian)/(workspace)/network/actions.ts", import.meta.url), "utf8");
  const migration = readFileSync(new URL("../../../supabase/migrations/20261201122900_company_ux2d3_stock_import.sql", import.meta.url), "utf8");
  assert.match(component, /read-excel-file\/browser/);
  assert.match(component, /stock-import-number-locale/);
  assert.match(component, /Quantità letta/);
  assert.match(component, /stock-import-errors/);
  assert.match(component, /previewStockImport/);
  assert.match(component, /type="checkbox" checked=\{acknowledged\}/);
  assert.match(component, /count === 1 \? " bozza privata" : " bozze private"/);
  assert.match(component, /count === 1 \? "riga valida" : "righe valide"/);
  assert.match(manager, /<CompanyStockImport/);
  assert.match(manager, /id="stock"/);
  assert.match(actions, /await requireWorkspaceAdmin\(\)/);
  assert.match(actions, /companyInventoryInput\(formData\)/);
  assert.match(actions, /company_ux2d3_import_drafts/);
  assert.match(migration, /private\.netprofile_ux1b_can_manage/);
  assert.match(migration, /private\.netprofile_ux1b_upsert_impl/);
  assert.match(migration, /publication_status in \('draft','published'\)/);
  assert.match(migration, /'draft'/);
  assert.match(migration, /pg_advisory_xact_lock/);
  assert.doesNotMatch(migration, /publication_status\s*=\s*'published'/);
  assert.equal(STOCK_IMPORT_BATCH_ROWS, 50);
});
