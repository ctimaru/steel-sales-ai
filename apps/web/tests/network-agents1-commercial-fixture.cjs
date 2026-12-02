/** NETWORK-AGENTS1.C.1 — deterministic synthetic AI response, local-only. */
"use strict";
const base = require("./comm-rfq-ux3a-local-fixture.cjs");
const marker = "NETWORK-AGENTS1.C1 LOCAL QA";
const specs = [["quadro","100x100x5"],["rettangolare","120x80x4"]];
const lines = specs.map(([form, dimensions], i) => ({
  ...base.lines[i],
  sourceText: "20 barre da 3 metri di tubo " + form + " " + dimensions + " S355J2H EN 10219",
  quantity: "20", lengthMm: "3000", standard: "EN 10219", grade: "S355J2H",
}));
const text = marker + "\n" + lines.map(row=>row.sourceText).join("\n");
module.exports = Object.freeze({ marker, lines, text, title: "NETWORK-AGENTS1.C1 LOCAL 40 TUBI" });
