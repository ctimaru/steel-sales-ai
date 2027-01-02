import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const lib = (n) =>
  ts.transpileModule(read("../lib/" + n + ".ts"), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
const url = (s) => "data:text/javascript;base64," + Buffer.from(s).toString("base64");
const compile = (n, deps = {}) =>
  url(Object.entries(deps).reduce((s, [k, v]) => s.replaceAll(JSON.stringify(k), JSON.stringify(v)), lib(n)));

const docs = compile("buyer-distinta-documents");
const buyer = compile("buyer-distinta", { "@/lib/buyer-distinta-documents": docs });
const workspace = compile("distinta-prezzo-workspace", { "./buyer-distinta": buyer });
const billDocs = compile("buyer-distinta-documents");
const billBuyer = compile("buyer-distinta", { "@/lib/buyer-distinta-documents": billDocs });
const countries = compile("network-eu-countries");
const evidence = compile("super-ai1-industrial-evidence");
const mass = compile("international-tube-mass");
const intent = compile("commercial-ai-native-intent");
const agent = compile("super-ai1-agent-core", { "./commercial-ai-native-intent": intent });
const d1 = compile("super-ai1-industrial-reasoning", {
  "./super-ai1-agent-core": agent,
  "./super-ai1-industrial-evidence": evidence,
  "./international-tube-mass": mass,
  "./buyer-distinta": billBuyer,
});
const d2 = compile("super-ai1-multi-item-reasoning", {
  "./super-ai1-agent-core": agent,
  "./super-ai1-industrial-evidence": evidence,
  "./super-ai1-industrial-reasoning": d1,
});
const coverage = compile("super-ai1-chat-coverage-input", {
  "./super-ai1-industrial-evidence": evidence,
  "./super-ai1-industrial-reasoning": d1,
  "./network-eu-countries": countries,
  "./super-ai1-multi-item-reasoning": d2,
});
const billEdit = compile("super-ai1-bill-edit", {
  "./buyer-distinta": billBuyer,
  "./super-ai1-chat-coverage-input": coverage,
  "./super-ai1-industrial-reasoning": d1,
});
const conversation = compile("distinta-prezzo-conversation", {
  "./super-ai1-bill-edit": billEdit,
  "./buyer-distinta": buyer,
  "./distinta-prezzo-workspace": workspace,
});

const {
  attachPriceQuote,
  comparePriceQuotes,
  makePriceQuote,
  materialFingerprint,
  projectPriceWorkspace,
  sellingFromMargin,
  sellingFromMarkup,
} = await import(workspace);
const { interpretDistintaPrezzoTurn, isDistintaPrezzoTurn, priceAfterBillChange } = await import(conversation);
const { proposeBillEdit } = await import(billEdit);
const { calculateBuyerDistintaLine } = await import(buyer);

const line = (patch = {}) => ({
  id: "A",
  description: "Tubo rettangolare 200 × 100 × 6 mm",
  standard: "EN 10219",
  grade: "S355J2H",
  quantityMode: "bars",
  quantity: "40",
  barLengthM: "12",
  weightKgM: "26,402",
  targetEurT: "",
  finish: "",
  note: "",
  ...patch,
});

const ctx = (patch = {}) => ({
  lines: [line()],
  locale: "it",
  pending: null,
  quotes: [],
  revision: "r1",
  ...patch,
});

test("material intake and mixed commercial commands stay unclaimed", () => {
  for (const text of [
    "Mi servono 40 barre 200×100×6 S355J2H EN 10219 da 12 metri.",
    "40 tubi 200x100x6 S355J2H EN 10219",
    "riga 2: 20 barre",
    "cerca produttori\nin Italia",
    "Pianifica: confronta i fornitori",
    "Simula GPT: riga 1 spessore 8 mm",
  ]) {
    assert.equal(isDistintaPrezzoTurn(text, null), false, text);
  }
});

test("user-stated €/t converts to unit and Distinta total without inventing market quotes", () => {
  const plan = interpretDistintaPrezzoTurn("Il fornitore chiede 900 euro a tonnellata, quanto spendo?", ctx());
  assert.equal(plan.kind, "reply");
  assert.match(plan.message, /Prezzo indicato dall’utente/);
  assert.match(plan.message, /900,00 €\/t/);
  assert.match(plan.message, /Non è una quotazione di mercato/);
  const calc = calculateBuyerDistintaLine({ ...line(), targetEurT: "900" });
  assert.equal(calc.targetTotalEur !== null, true);
  assert.match(plan.message, /Totale Distinta .+ €/);
  assert.ok(plan.message.includes("€/t"));
  assert.match(plan.message, /IVA non indicata/);
  assert.equal(plan.quotes.length, 1);
  assert.equal(plan.quotes[0].kind, "user_stated");
});

test("quantity change updates the current total; thickness change does not reattribute the offer", () => {
  const spend = interpretDistintaPrezzoTurn("Il fornitore chiede 900 euro a tonnellata, quanto spendo?", ctx());
  const quotes = spend.quotes;
  const originalFp = materialFingerprint(line());
  const moreBars = line({ quantity: "80" });
  assert.equal(materialFingerprint(moreBars), originalFp);
  const qty = projectPriceWorkspace([moreBars], quotes);
  const original = projectPriceWorkspace([line()], quotes);
  assert.equal(qty.current[0].appliesToCurrent, true);
  assert.ok(qty.current[0].totalEur > original.current[0].totalEur);

  const edited = proposeBillEdit({ kind: "thickness", row: 1, amount: "8" }, [line()], "it");
  assert.equal(edited.ok, true);
  assert.notEqual(materialFingerprint(edited.review.rows[0]), originalFp);
  const afterRate = projectPriceWorkspace(edited.review.rows, quotes);
  assert.equal(afterRate.current.length, 1);
  assert.equal(afterRate.stale.length, 0);
  assert.ok(afterRate.current[0].totalEur !== original.current[0].totalEur);
  const offer = makePriceQuote({
    id: "offer-6mm",
    kind: "documented_offer",
    amount: 880,
    unit: "eur_t",
    specFingerprint: originalFp,
    source: "documented_offer",
  });
  const afterOffer = projectPriceWorkspace(edited.review.rows, [offer]);
  assert.equal(afterOffer.current.length, 0);
  assert.equal(afterOffer.stale.length, 1);
  assert.equal(afterOffer.stale[0].appliesToCurrent, false);
  assert.equal(afterOffer.stale[0].specFingerprint, originalFp);
  const summary = priceAfterBillChange([line()], edited.review.rows, [offer], "it");
  assert.match(summary, /offerta resta legata alla specifica originale/);
  assert.match(priceAfterBillChange([line()], edited.review.rows, quotes, "it"), /totale precedente non resta in vigore/i);
});

test("a €/t rate on a mixed Distinta uses the whole bill mass", () => {
  const second = line({
    id: "B",
    description: "Tubo quadro 100 × 100 × 5 mm",
    grade: "S235JRH",
    quantityMode: "meters",
    quantity: "100",
    barLengthM: "",
    weightKgM: "14,087",
  });
  const plan = interpretDistintaPrezzoTurn(
    "Il fornitore chiede 900 euro a tonnellata, quanto spendo?",
    ctx({ lines: [line(), second] }),
  );
  assert.equal(plan.kind, "reply");
  assert.match(plan.message, /Prezzo indicato dall’utente/);
  const projected = projectPriceWorkspace([line(), second], plan.quotes);
  assert.equal(projected.current.length, 1);
  const expected =
    calculateBuyerDistintaLine({ ...line(), targetEurT: "900" }).targetTotalEur +
    calculateBuyerDistintaLine({ ...second, targetEurT: "900" }).targetTotalEur;
  assert.equal(projected.current[0].totalEur, expected);
});

test("markup and margin stay distinct; ambiguous percent asks which one", () => {
  assert.equal(sellingFromMarkup(900, 10), 990);
  assert.equal(sellingFromMargin(900, 10), 1000);
  assert.notEqual(sellingFromMarkup(900, 10), sellingFromMargin(900, 10));
  const priced = interpretDistintaPrezzoTurn("Il fornitore chiede 900 euro a tonnellata, quanto spendo?", ctx());
  const ask = interpretDistintaPrezzoTurn("aggiungi 10%", ctx({ quotes: priced.quotes }));
  assert.equal(ask.kind, "reply");
  assert.equal(ask.pending.kind, "markup_vs_margin");
  assert.match(ask.message, /non sono la stessa percentuale/);
  const markup = interpretDistintaPrezzoTurn("ricarico", ctx({ pending: ask.pending, quotes: priced.quotes }));
  assert.match(markup.message, /Prezzo di vendita/);
  assert.match(markup.message, /990,00 €\/t/);
});

test("offer comparison keeps units explicit and does not invent missing terms", () => {
  const a = makePriceQuote({
    id: "a",
    kind: "documented_offer",
    amount: 880,
    unit: "eur_t",
    specFingerprint: materialFingerprint(line()),
    source: "documented_offer",
    vat: "excluded",
    transport: "unknown",
    validity: "2027-01-15",
    label: "Offerta A",
  });
  const b = makePriceQuote({
    id: "b",
    kind: "documented_offer",
    amount: 910,
    unit: "eur_t",
    specFingerprint: materialFingerprint(line()),
    source: "documented_offer",
    vat: "excluded",
    transport: "included",
    validity: null,
    label: "Offerta B",
  });
  const plan = interpretDistintaPrezzoTurn("Confronta queste due offerte.", ctx({ quotes: [a, b] }));
  assert.match(plan.message, /880,00 vs 910,00 €\/t/);
  assert.match(plan.message, /trasporto|validita/);
  assert.match(plan.message, /Nessuna aggiudicazione/);
  const cmp = comparePriceQuotes(
    projectPriceWorkspace([line()], [a]).current[0],
    projectPriceWorkspace([line()], [b]).current[0],
  );
  assert.equal(cmp.comparable, true);
  assert.ok(cmp.deltaTotalEur > 0);
});

test("Italian producer search plus RFQ draft does not send", () => {
  const plan = interpretDistintaPrezzoTurn("Cerca produttori italiani e prepara la richiesta.", ctx());
  assert.equal(plan.kind, "search");
  assert.equal(plan.country, "IT");
  assert.equal(plan.thenRfq, true);
  assert.match(plan.message, /invio resta fermo/);
});

test("thickness without a row uses the only Distinta line", () => {
  const plan = interpretDistintaPrezzoTurn("Porta lo spessore a 8 mm.", ctx());
  assert.deepEqual(plan, { kind: "bill_edit", command: { kind: "thickness", row: 1, amount: "8" } });
});

test("duplicate spend does not add a second quote", () => {
  const first = interpretDistintaPrezzoTurn("Il fornitore chiede 900 euro a tonnellata, quanto spendo?", ctx());
  const second = interpretDistintaPrezzoTurn(
    "Il fornitore chiede 900 euro a tonnellata, quanto spendo?",
    ctx({ quotes: first.quotes }),
  );
  assert.equal(attachPriceQuote(first.quotes, second.quotes[0]).length, 1);
});

test("reviewed document rows share the same Distinta price workspace", () => {
  const fromDocument = line({ id: "doc-1", note: "from private pdf review" });
  const plan = interpretDistintaPrezzoTurn("Il fornitore chiede 900 euro a tonnellata, quanto spendo?", ctx({
    lines: [fromDocument],
  }));
  assert.equal(plan.quotes[0].specFingerprint, materialFingerprint(fromDocument));
  assert.equal(projectPriceWorkspace([fromDocument], plan.quotes).current[0].appliesToCurrent, true);
});
