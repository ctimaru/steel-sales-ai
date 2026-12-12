/** Bounded, deterministic V1 text intake. No provider, persistence or dispatch. */
export type V1RfqTextRow = {
  candidateId: string;
  locator: { kind: "text_line"; line: number };
  raw: {
    sourceText: string; itemRole: "requested"; parserValidationStatus: "valid";
    outerDiameterMm: string | null; widthMm: string | null; heightMm: string | null;
    thicknessMm: string; quantity: string; quantityUnit: "BARRE" | "M" | "T";
    lengthMm: number | null; standard: string; grade: string;
  };
};

const NUMBER = /^(\d{1,6}(?:[.,]\d{1,2})?)\s*/;
const UNIT = /^(barre|barra|pezzi|pezzo|pz|tubi|tubo|bars?|pieces?|pcs|tubes?|metri|metro|metres?|meters?|ml|mt|m|tonnellate|tonnellata|tonnes?|ton|t)\b\s*/i;
const LENGTH = /^(?:da|a|lunghezza|length|long)\s+(\d{1,5}(?:[.,]\d{1,2})?)\s*(mm|metri|metro|metres?|meters?|mt|m)\b\s*/i;
const SHAPE = /^(?:(?:tub[oi]|profil[oi])\s+)?(quadr[oi]|quadrat[oi]|rettangolar[ei]|tond[oi]|circolar[ei]|square|rectangular|round)\b\s*(?:tubes?\b\s*)?/i;
const DIMENSIONS = /^(?:[\u00f8\u00d8\u2300]\s*)?(\d{1,4}(?:[.,]\d{1,2})?)\s*[x\u00d7]\s*(\d{1,4}(?:[.,]\d{1,2})?)(?:\s*[x\u00d7]\s*(\d{1,4}(?:[.,]\d{1,2})?))?\s*(?:mm\b\s*)?/i;
const STANDARD = /^EN\s*102(?:10|19)\b\s*/i;
const GRADE = /^S\s*(?:235|275|355|420|460)(?:JRH|J0H|J2H|K2H|NLH|MLH|NH|MH|JR|J0|J2|K2|H)?\b\s*/i;
const SEARCH = /^(?:cerca|trova|find|search for)\s+(?:(?:i|gli|the)\s+)?(?:produttori|fornitori|producers|suppliers)(?:\s+compatibili)?\s+in\s+(?:Italia|Italy|Europa|Europe)$/i;
const PROMPT_PREFIX = /^(?:mi servono|mi serve|vorrei|richiedo|i need|we need|please quote)\s+/i;
const decimal = (n: string) => Number(n.replace(",", "."));
const clean = (s: string) => s.replace(/^[\s,]+/, "").trim();
const failure = () => new Error("La V1 gratuita riconosce richieste esplicite di tubi: indica quantit\u00e0, forma e misure per ogni articolo. Separa gli articoli con una riga, un punto e virgola o 'e'. Il testo non \u00e8 stato importato.");

/** All-or-nothing grammar: unsupported fragments are not silently dropped.
 * Norm, grade and length may be missing, but never inherited across articles.
 * A separate final supplier-search sentence is acknowledged, never executed.
 */
export function extractV1RfqText(input: string): { rows: V1RfqTextRow[]; warnings: string[] } {
  const text = input.trim();
  if (text.length < 12 || text.length > 12000 || text.includes("\u0000")) throw failure();
  const parts = text.split(/[;\r\n]+|\.(?=\s|$)|(?:,\s*|\s+)(?:e|and)\s+(?=\d)/i).map(s => s.trim()).filter(Boolean);
  if (parts.length > 31) throw failure();
  const warnings: string[] = [];
  if (parts.length > 1 && SEARCH.test(parts[parts.length - 1])) {
    const search = parts.pop()!;
    warnings.push("Dopo aver completato e confermato le righe, scrivi di nuovo: " + search.replace(/\s+compatibili\b/i, "") + ". Nessuna ricerca o RFQ \u00e8 stata avviata.");
  }
  if (!parts.length || parts.length > 30) throw failure();
  let offset = 0;
  const rows = parts.map((quote, index): V1RfqTextRow => {
    if (quote.length > 800) throw failure();
    const at = text.indexOf(quote, offset);
    if (at < 0) throw failure();
    offset = at + quote.length;
    let rest = quote.replace(PROMPT_PREFIX, "");
    const qty = NUMBER.exec(rest);
    if (!qty || decimal(qty[1]) <= 0) throw failure();
    rest = rest.slice(qty[0].length);
    const unit = UNIT.exec(rest);
    if (unit) rest = rest.slice(unit[0].length);
    // English count before an explicitly named tube (40 square tubes) is a piece count.
    else if (!/^(?:square|rectangular|round)\s+tubes?\b/i.test(rest)) throw failure();
    const quantityUnit = unit && /^(?:metri|metro|metres?|meters?|ml|mt|m)$/i.test(unit[1]) ? "M"
      : unit && /^(?:tonnellate|tonnellata|tonnes?|ton|t)$/i.test(unit[1]) ? "T" : "BARRE";
    if (quantityUnit === "BARRE" && !Number.isInteger(decimal(qty[1]))) throw failure();
    let lengthMm: number | null = null;
    const takeLength = (match: RegExpExecArray) => {
      if (lengthMm !== null || quantityUnit !== "BARRE") throw failure();
      const n = decimal(match[1]) * (match[2].toLowerCase() === "mm" ? 1 : 1000);
      if (!Number.isFinite(n) || n <= 0) throw failure();
      lengthMm = n;
    };
    const before = LENGTH.exec(rest);
    if (before) { takeLength(before); rest = rest.slice(before[0].length); }
    rest = rest.replace(/^(?:di|of)\s+/i, "");
    const shape = SHAPE.exec(rest);
    if (!shape) throw failure();
    rest = rest.slice(shape[0].length);
    const diameterMarker = /^[\u00f8\u00d8\u2300]/.test(rest);
    const dims = DIMENSIONS.exec(rest);
    if (!dims) throw failure();
    rest = clean(rest.slice(dims[0].length));
    const round = /^(?:tond|circolar|round)/i.test(shape[1]);
    const square = /^(?:quadr|square)/i.test(shape[1]);
    if ((!round && diameterMarker) || (round && dims[3]) || (!round && !dims[3]) || (square && decimal(dims[1]) !== decimal(dims[2])) ||
        (!round && !square && decimal(dims[1]) === decimal(dims[2]))) throw failure();
    const thickness = round ? dims[2] : dims[3];
    const wall = decimal(thickness);
    if (wall <= 0 || decimal(dims[1]) <= 2 * wall || (!round && decimal(dims[2]) <= 2 * wall)) throw failure();
    let standard = "", grade = "";
    // Explicit, unique suffix fields in any order. Reject unknown or duplicate facts.
    while (rest) {
      const norm = STANDARD.exec(rest), material = GRADE.exec(rest), length = LENGTH.exec(rest);
      if (norm && !standard) { standard = norm[0].trim().toUpperCase().replace(/EN\s*/, "EN "); rest = clean(rest.slice(norm[0].length)); }
      else if (material && !grade) { grade = material[0].replace(/\s/g, "").toUpperCase(); rest = clean(rest.slice(material[0].length)); }
      else if (length) { takeLength(length); rest = clean(rest.slice(length[0].length)); }
      else throw failure();
    }
    return {
      candidateId: "v1-" + (index + 1), locator: { kind: "text_line", line: text.slice(0, at).split(/\r\n|\r|\n/).length },
      raw: { sourceText: quote, itemRole: "requested", parserValidationStatus: "valid",
        outerDiameterMm: round ? dims[1] : null, widthMm: round ? null : dims[1], heightMm: round ? null : dims[2],
        thicknessMm: thickness, quantity: qty[1], quantityUnit, lengthMm, standard, grade },
    };
  });
  return { rows, warnings };
}
