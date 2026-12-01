import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

const read = (file) => readFileSync(new URL(file, import.meta.url), "utf8");
const inventorySource = read("../lib/company-inventory-workspace.ts");
const csvSource = read("../lib/ssp1d-stock-csv.ts");
const gateSource = read("../lib/ssp1d-stock-import-pilot.ts");
const actionSource = read("../app/(italian)/(workspace)/network/actions.ts");
const component = read("../components/stock-csv-pilot-import.tsx");
const manager = read("../components/network-inventory-manager.tsx");
const page = read("../app/(italian)/(workspace)/network/manage/page.tsx");
const companyId = "00000000-0000-4000-8000-000000026270";

const inventoryModule = ts.transpileModule(inventorySource, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const inventory = await import("data:text/javascript;base64," + Buffer.from(inventoryModule).toString("base64"));

const exports = {};
const csvCommonJs = ts.transpileModule(csvSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
vm.runInNewContext(csvCommonJs, {
  exports, FormData, TextEncoder, Set, Error,
  require: (id) => {
    if (id === "@/lib/company-inventory-workspace") return inventory;
    throw new Error("Unmocked import: " + id);
  },
}, { filename: "ssp1d-stock-csv.js" });
const { parseStockCsvImport, stockCsvSignature, SSP1D_STOCK_CSV_MAX_BYTES, SSP1D_STOCK_CSV_MAX_ROWS } = exports;
const header = "tipo;prodotto;quantita;unita;norma;grado;dimensioni;localita;data_prevista";
const stock = "stock;Tubo strutturale;12,5;t;EN 10219;S355J2H;100x100x6;Milano;";
const arrival = "incoming;Tubo tondo;180;m;EN 10219;S235JRH;60,3x3;Brescia;2027-01-20";

test("SSP1.D1 parses bounded Italian CSV without changing manual stock rules or publication", () => {
  const result = parseStockCsvImport("\uFEFF" + header + "\r\n" + stock + "\r\n" + arrival + "\r\n", companyId);
  assert.equal(result.ok, true, result.message);
  assert.equal(result.rows.length, 2);
  assert.equal(result.rows[0].input.quantity, 12.5);
  assert.equal(result.rows[0].input.publicationStatus, "draft");
  assert.equal(result.rows[0].input.itemId, null);
  assert.equal(result.rows[0].input.companyId, companyId);
  assert.equal(result.rows[0].input.availableOn, null);
  assert.equal(result.rows[1].input.kind, "incoming");
  assert.equal(result.rows[1].input.availableOn, "2027-01-20");
  assert.equal(result.rows[1].input.publicationStatus, "draft");
  assert.notEqual(result.rows[0].signature, result.rows[1].signature);
  assert.equal(SSP1D_STOCK_CSV_MAX_ROWS, 25);
  assert.equal(SSP1D_STOCK_CSV_MAX_BYTES, 32768);
});

test("SSP1.D1 handles quoted values and rejects malformed/duplicate CSV", () => {
  const quotedHeader = header.replaceAll(";", ",");
  const quoted = 'stock,"Tubo, strutturale",12.5,t,"EN 10219",S355J2H,100x100x6,Milano,';
  const parsed = parseStockCsvImport(quotedHeader + "\n" + quoted, companyId);
  assert.equal(parsed.ok, true, parsed.message);
  assert.equal(parsed.rows[0].input.productName, "Tubo, strutturale");
  assert.equal(parseStockCsvImport(header + "\n" + stock + "\n" + stock.replace("12,5", "13,5"), companyId).ok, false);
  assert.equal(parseStockCsvImport(header + "\n" + stock.replace("Tubo strutturale", "=1+2"), companyId).ok, false);
  assert.equal(parseStockCsvImport(header + "\n" + stock.replace("stock;", "invalid;"), companyId).ok, false);
  assert.equal(parseStockCsvImport(header + "\n" + stock.replace("12,5", "-5"), companyId).ok, false);
  assert.equal(parseStockCsvImport(header + "\n" + stock.replace(";Milano;", ";Milano;2026-02-30"), companyId).ok, true); // stock ignores expected dates
  assert.equal(parseStockCsvImport(header + "\n" + arrival.replace("2027-01-20", "2027-02-30"), companyId).ok, false);
  assert.equal(parseStockCsvImport(header + "\n" + '"stock;not,valid;12;t;;;;"', companyId).ok, false);
  assert.equal(parseStockCsvImport(header + "\n" + stock + "\n".repeat(1) + arrival + "\n", "not-a-uuid").ok, false);
});

test("SSP1.D1 rejects oversized batches and nonstandard input", () => {
  assert.equal(parseStockCsvImport("", companyId).ok, false);
  assert.equal(parseStockCsvImport(header + "\n" + stock.repeat(40), companyId).ok, false);
  assert.equal(parseStockCsvImport(header + "\n" + new Array(26).fill(stock).join("\n"), companyId).ok, false);
  assert.equal(parseStockCsvImport(header + "\n" + stock + "x".repeat(32768), companyId).ok, false);
  assert.equal(parseStockCsvImport("foo;bar\n" + stock, companyId).ok, false);
  assert.equal(parseStockCsvImport(header + "\n" + stock + "\0", companyId).ok, false);
  assert.equal(parseStockCsvImport(header + "\n" + stock.replace("t;EN", "oops;EN"), companyId).ok, false);
});

test("SSP1.D1 de-duplicates normalized business keys without using quantity as identity", () => {
  const parsed = parseStockCsvImport(header + "\n" + stock, companyId);
  assert.equal(parsed.ok, true);
  assert.equal(stockCsvSignature(parsed.rows[0].input),
    stockCsvSignature({ ...parsed.rows[0].input, quantity: 800, productName: " TUBO  STRUTTURALE " }));
});

test("SSP1.D1 feature gate is server-only and empty by default", () => {
  assert.match(gateSource, /import "server-only"/);
  assert.match(gateSource, /SSP1D_STOCK_IMPORT_PILOT_ORGS/);
  const compiled = ts.transpileModule(gateSource.replace('import "server-only";', ""), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exposed = {};
  const process = { env: {} };
  vm.runInNewContext(compiled, { exports: exposed, process });
  assert.equal(exposed.ssp1dStockImportPilotEnabled(companyId), false);
  process.env.SSP1D_STOCK_IMPORT_PILOT_ORGS = "not-a-uuid";
  assert.equal(exposed.ssp1dStockImportPilotEnabled(companyId), false);
  process.env.SSP1D_STOCK_IMPORT_PILOT_ORGS = "00000000-0000-4000-8000-000000026271, " + companyId;
  assert.equal(exposed.ssp1dStockImportPilotEnabled(companyId), true);
  assert.equal(exposed.ssp1dStockImportPilotEnabled("00000000-0000-4000-8000-000000026272"), false);
});

test("SSP1.D1 batch is owner-checked and guarded, always saves private drafts", () => {
  const fn = actionSource.slice(actionSource.indexOf("export async function importStockPilotCsv("),
    actionSource.indexOf("/** Legacy redirect entry point shares", actionSource.indexOf("export async function importStockPilotCsv(")));
  assert.match(fn, /await requireWorkspaceAdmin\(\)/);
  assert.match(fn, /ssp1dStockImportPilotEnabled\(context\.organizationId\)/);
  assert.match(fn, /parseStockCsvImport\(csv, companyId\)/);
  assert.match(fn, /await getManagedNetworkInventory\(context\.organizationId, companyId\)/);
  assert.match(fn, /current\.items\.length >= 100/);
  assert.match(fn, /current\.items\.length \+ newRows > 100/);
  assert.match(fn, /existing\.has\(signature\)/);
  assert.match(fn, /rpc\("netprofile_ux1b_upsert"/);
  assert.match(fn, /p_organization_id: context\.organizationId/);
  assert.match(fn, /p_item_id: null/);
  assert.match(fn, /p_publication_status: "draft"/);
  assert.match(fn, /status: imported \? "partial" : "error"/);
  assert.doesNotMatch(fn, /service_role|createAdminClient|network_pro|p_publication_status: "published"|checkout/i);
  assert.match(page, /stockCsvPilotEnabled=\{ssp1dStockImportPilotEnabled\(managed\.organization_id\)\}/);
});

test("SSP1.D1 pilot UI previews data and imports only after explicit user action", () => {
  assert.match(manager, /stockCsvPilotEnabled = false/);
  assert.match(manager, /stockCsvPilotEnabled \? \(/);
  assert.match(component, /data-testid="ssp1d-stock-csv-pilot"/);
  assert.match(component, /data-testid="ssp1d-csv-preview"/);
  assert.match(component, /parseStockCsvImport\(content, companyId\)/);
  assert.match(component, /onClick=\{\(\) => void saveDrafts\(\)\}/);
  assert.match(component, /await importStockPilotCsv\(companyId, csv\)/);
  assert.match(component, /Conferma e crea/);
  assert.match(component, /non invia automaticamente prezzi, clienti o disponibilità pubbliche/);
  assert.doesNotMatch(component, /localStorage|sessionStorage|fetch\(|service_role|useEffect\(/);
});
