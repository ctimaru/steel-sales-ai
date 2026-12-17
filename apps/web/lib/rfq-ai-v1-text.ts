/** Bounded, deterministic V1 text intake. No provider, persistence or dispatch.
 * UX2.A.3: accept ordinary request language, never guess technical facts. */
export type V1RfqTextRow = {
  candidateId: string;
  locator: { kind: "text_line"; line: number };
  raw: {
    sourceText: string; itemRole: "requested"; parserValidationStatus: "valid";
    outerDiameterMm: string | null; widthMm: string | null; heightMm: string | null;
    thicknessMm: string; quantity: string | null; quantityUnit: "BARRE" | "M" | "T" | null;
    lengthMm: number | null; standard: string; grade: string;
  };
};
type QuantityUnit = V1RfqTextRow["raw"]["quantityUnit"];

const NUMBER = /^(\d{1,6}(?:[.,]\d{1,2})?)\s*/;
const UNIT = /^(barre|barra|pezzi|pezzo|pz|tubi|tubo|bars?|pieces?|pcs|tubes?|metri|metro|metres?|meters?|ml|mt|m|tonnellate|tonnellata|tonnes?|ton|t)\b\s*/i;
const LENGTH = /^(?:da|a|lunghezza(?:\s+di)?|length(?:\s+of)?|long|lungh[ieo]|di\s+lunghezza)\s*:?\s*(\d{1,5}(?:[.,]\d{1,2})?)\s*(mm|millimetri|millimetro|metri|metro|metres?|meters?|mt|m)\b(?:\s+(?:ciascun[oaie]|cadauno|each|l['’]una)\b)?\s*/i;
const SHAPE = /^(?:(?:tub[oi]|profil[oi])\s+)?(quadr[oi]|quadrat[oi]|rettangolar[ei]|tond[oi]|circolar[ei]|square|rectangular|round|SHS|RHS|CHS)\b\s*(?:tubes?\b\s*)?/i;
const DIMENSIONS = /^(?:[\u00f8\u00d8\u2300]\s*)?(\d{1,4}(?:[.,]\d{1,2})?)\s*[x\u00d7*]\s*(\d{1,4}(?:[.,]\d{1,2})?)(?:\s*[x\u00d7*]\s*(\d{1,4}(?:[.,]\d{1,2})?))?\s*(?:(?:mm|millimetri|millimetro)\b\s*)?/i;
// Explicit shop-floor wording for OD and wall, both expressed in millimetres.
const ROUND_DESCRIPTION = /^(?:di\s+)?diametro(?:\s+esterno)?\s+(\d{1,4}(?:[.,]\d{1,2})?)(?:\s*mm\b)?(?:\s*,\s*|\s+)(?:(?:e|con)\s+)?spessore\s+(\d{1,4}(?:[.,]\d{1,2})?)(?:\s*mm\b)?(?=\s|,|$)\s*/i;
const STANDARD = /^(?:(?:norma|secondo|conforme\s+a|standard)\s*:?\s*)?EN\s*102(?:10|19)\b\s*/i;
const GRADE = /^(?:(?:qualit[aà]|grado|in(?:\s+acciaio)?|acciaio|grade|steel)\s*:?\s*)?S\s*(?:235|275|355|420|460)(?:\s*(?:JRH|J0H|J2H|K2H|NLH|MLH|NH|MH|JR|J0|J2|K2|H))?\b\s*/i;
const SEARCH = /^(?:cerca(?:mi)?|trova(?:mi)?|individua|find|search for)\s+(?:(?:i|gli|the)\s+)?(?:produttori|fornitori|producers|suppliers)(?:\s+(?:(?:italiani|italian)(?:\s+compatibili)?|compatibili\s+italiani|compatibili\s+in\s+(?:Italia|Italy|Europa|Europe)|in\s+(?:Italia|Italy|Europa|Europe)|compatibili))?$/i;
const REQUEST_PREFIX = /^(?:(?:per favore|please)[,\s]+)?(?:(?:preparami|prepara|fammi|crea|componi|genera|predisponi|prepare|create|build)\s+(?:(?:una|la|un|il|a|the)\s+)?(?:distinta(?:\s+(?:base|materiali))?|bill(?:\s+of\s+materials)?|lista\s+materiali)\s*(?:per|con|di|for|with|:)\s*|(?:mi servono|mi serve|mi servirebbero|mi occorrono|mi occorre|avrei bisogno di|ho bisogno di|vorrei|vorremmo|richiedo|cerco|cerchiamo|i need|we need|please quote|aggiungi(?: anche)?|inserisci(?: anche)?)\s+)/i;
const ITEM_SEPARATOR = /,\s+(?=\d{1,6}(?:[.,]\d{1,2})?\s+(?:barre|barra|pezzi|pezzo|pz|tubi|tubo|bars?|pieces?|pcs|tubes?|metri|metro|metres?|meters?|ml|mt|m|tonnellate|tonnellata|tonnes?|ton|t)\b\s+(?:(?:di|of)\s+)?(?:(?:tub[oi]|profil[oi]|tubes?)\s+)?(?:(?:quadr[oi]|quadrat[oi]|rettangolar[ei]|tond[oi]|circolar[ei]|square|rectangular|round|SHS|RHS|CHS)\s+)?(?:[\u00f8\u00d8\u2300]\s*)?\d{1,4}(?:[.,]\d{1,2})?\s*[x\u00d7*]\s*\d)|[;\r\n]+|\.(?=\s|$)|(?:,\s*|\s+)(?:e(?:\s+(?:poi|anche))?|and(?:\s+also)?|poi|anche|oltre a|inoltre|aggiungi(?: anche)?)\s+(?=\d|(?:tub[oi]|profil[oi]|quadr[oi]|quadrat[oi]|rettangolar[ei]|tond[oi]|circolar[ei]|square|rectangular|round|SHS|RHS|CHS)\b)|,\s*(?=\d{1,6}(?:[.,]\d{1,2})?\s+(?:(?:barre|barra|pezzi|pz|tubi|tubo|metri|tonnellate|bars|pieces|tubes|meters|metres|tonnes)\s+)?(?:di\s+)?(?:(?:tub[oi]|profil[oi])\s+)?(?:quadr[oi]|quadrat[oi]|rettangolar[ei]|tond[oi]|circolar[ei]|square|rectangular|round|SHS|RHS|CHS)\b)|(?:,\s*|\s+e\s+|\s+and\s+)(?=(?:cerca(?:mi)?|trova(?:mi)?|individua|find|search for)\s+(?:(?:i|gli|the)\s+)?(?:produttori|fornitori|producers|suppliers)\b)/gi;
const decimal = (n: string) => Number(n.replace(",", "."));
const clean = (s: string) => s.replace(/^[\s,]+/, "").trim();
const failure = () => new Error("Non riesco a distinguere con certezza gli articoli. Indica forma e misure; se un dato manca, posso lasciarlo da completare. Nessuna riga è stata importata.");
const quantityKind = (unit: string): QuantityUnit =>
  /^(?:metri|metro|metres?|meters?|ml|mt|m)$/i.test(unit) ? "M" :
  /^(?:tonnellate|tonnellata|tonnes?|ton|t)$/i.test(unit) ? "T" : "BARRE";

/** All-or-nothing grammar: unsupported fragments are not silently dropped.
 * Explicit shape or bounded tube-trade shorthand and valid dimensions are required.
 * Missing amount, unit, norm, grade or length remain unanswered. Never inherit another row's facts.
 * A separate final supplier-search sentence is acknowledged, never executed.
 */
export function extractV1RfqText(input: string): { rows: V1RfqTextRow[]; warnings: string[] } {
  const text = input.trim();
  if (text.length < 12 || text.length > 12000 || text.includes("\u0000")) throw failure();
  const parts: string[] = [];
  let start = 0;
  for (const separator of text.matchAll(ITEM_SEPARATOR)) {
    const at = separator.index;
    const item = text.slice(start, at).trim();
    // "Aggiungi anche" is a request prefix before the first quantity.
    const head = item + separator[0];
    if (REQUEST_PREFIX.exec(head)?.[0] === head) continue;
    // In "12,5 metri di tubo quadro" the fractional part also looks like
    // a new item. Protect only a leading quantity, never a preceding grade
    // or standard (e.g. "EN 10219,5 metri ..."). Keep source offsets intact.
    if (separator[0] === "," && /\d/.test(text[at - 1]) &&
        /^\d{1,2}\s/.test(text.slice(at + 1)) &&
        /^\d{1,6}$/.test(item.replace(REQUEST_PREFIX, ""))) continue;
    if (item) parts.push(item);
    start = at + separator[0].length;
  }
  const last = text.slice(start).trim();
  if (last) parts.push(last);
  if (parts.length > 31) throw failure();
  const warnings: string[] = [];
  if (parts.length > 1 && SEARCH.test(parts[parts.length - 1])) {
    const search = parts.pop()!;
    const canonical = search
      .replace(/\s+compatibili\b/ig, "")
      .replace(/\s+(?:italiani|italian)$/i, /\b(?:find|search for)\b/i.test(search) ? " in Italy" : " in Italia");
    warnings.push("Dopo aver completato e confermato le righe, scrivi di nuovo: " + canonical + ". Nessuna ricerca o RFQ è stata avviata.");
  }
  if (!parts.length || parts.length > 30) throw failure();
  let offset = 0;
  const rows = parts.map((quote, index): V1RfqTextRow => {
    if (quote.length > 800) throw failure();
    const at = text.indexOf(quote, offset);
    if (at < 0) throw failure();
    offset = at + quote.length;
    let rest = quote.replace(REQUEST_PREFIX, "");
    let quantity: string | null = null;
    let quantityUnit: QuantityUnit = null;
    let lengthMm: number | null = null;
    const takeQuantity = (number: string, unit: QuantityUnit) => {
      if (quantity !== null || !unit || decimal(number) <= 0 ||
          (unit === "BARRE" && !Number.isInteger(decimal(number))) ||
          (lengthMm !== null && unit !== "BARRE")) throw failure();
      quantity = number;
      quantityUnit = unit;
    };
    const takeLength = (match: RegExpExecArray) => {
      if (lengthMm !== null || (quantityUnit !== null && quantityUnit !== "BARRE")) throw failure();
      const n = decimal(match[1]) * (/^(?:mm|millimetr[oi])$/i.test(match[2]) ? 1 : 1000);
      if (!Number.isFinite(n) || n <= 0) throw failure();
      lengthMm = n;
    };
    // Dimensions may precede the quantity: do not consume the OD as a count.
    const qty = DIMENSIONS.test(rest) ? null : NUMBER.exec(rest);
    if (qty) {
      rest = rest.slice(qty[0].length);
      const unit = UNIT.exec(rest);
      if (unit) {
        takeQuantity(qty[1], quantityKind(unit[1]));
        rest = rest.slice(unit[0].length);
      } else if (SHAPE.test(rest)) {
        // A count directly followed by a named tube section is a piece count.
        takeQuantity(qty[1], "BARRE");
      } else throw failure();
    }
    const before = LENGTH.exec(rest);
    if (before) { takeLength(before); rest = rest.slice(before[0].length); }
    rest = rest.replace(/^(?:di|of)\s+/i, "");
    const shape = SHAPE.exec(rest);
    const tubeNoun = !shape ? /^(?:tub[oi]|tubes?)\s+/i.exec(rest) : null;
    if (shape || tubeNoun) rest = rest.slice((shape ?? tubeNoun)![0].length).replace(/^(?:(?:di\s+)?(?:sezione|misura|dimensioni)|(?:of\s+)?size)\s*:?\s*/i, "");
    const describedRound = ROUND_DESCRIPTION.exec(rest);
    const diameterMarker = Boolean(describedRound) || /^[\u00f8\u00d8\u2300]/.test(rest);
    const dims = describedRound ?? DIMENSIONS.exec(rest);
    if (!dims) throw failure();
    // In the tube-only workspace a quantity with explicit unit and a
    // two-number section denotes a provisional OD x wall interpretation.
    // Bare triples still need a named shape (or explicit tube noun).
    if (!shape && Boolean(dims[3]) && !tubeNoun) throw failure();
    rest = clean(rest.slice(dims[0].length));
    const round = shape ? /^(?:tond|circolar|round|CHS)/i.test(shape[1]) : !dims[3];
    const square = shape ? /^(?:quadr|square|SHS)/i.test(shape[1]) : Boolean(dims[3]) && decimal(dims[1]) === decimal(dims[2]);
    if ((!round && diameterMarker) || (round && dims[3]) || (!round && !dims[3]) || (square && decimal(dims[1]) !== decimal(dims[2])) ||
        (!round && !square && decimal(dims[1]) === decimal(dims[2]))) throw failure();
    const thickness = round ? dims[2] : dims[3];
    const wall = decimal(thickness);
    if (wall <= 0 || decimal(dims[1]) <= 2 * wall || (!round && decimal(dims[2]) <= 2 * wall)) throw failure();
    let standard = "", grade = "";
    // Explicit, unique suffix fields in any order. Reject unknown or duplicate facts.
    while (rest) {
      const norm = STANDARD.exec(rest), material = GRADE.exec(rest), length = LENGTH.exec(rest);
      const suffixQty = /^(?:quantit[aà]\s*:?\s*)?(\d{1,6}(?:[.,]\d{1,2})?)\s*/i.exec(rest);
      const suffixUnit = suffixQty ? UNIT.exec(rest.slice(suffixQty[0].length)) : null;
      if (norm && !standard) { standard = norm[0].match(/EN\s*102(?:10|19)/i)![0].toUpperCase().replace(/EN\s*/, "EN "); rest = clean(rest.slice(norm[0].length)); }
      else if (material && !grade) { grade = material[0].match(/S\s*(?:235|275|355|420|460)(?:\s*(?:JRH|J0H|J2H|K2H|NLH|MLH|NH|MH|JR|J0|J2|K2|H))?/i)![0].replace(/\s/g, "").toUpperCase(); rest = clean(rest.slice(material[0].length)); }
      else if (length) { takeLength(length); rest = clean(rest.slice(length[0].length)); }
      else if (suffixQty && suffixUnit && quantity === null) {
        takeQuantity(suffixQty[1], quantityKind(suffixUnit[1]));
        rest = clean(rest.slice(suffixQty[0].length + suffixUnit[0].length));
      } else throw failure();
    }
    // A bare two-number section needs an explicit quantity unit somewhere
    // in the request, or an explicit tube/diameter marker.
    if (!shape && !quantityUnit && !diameterMarker && !tubeNoun) throw failure();
    return {
      candidateId: "v1-" + (index + 1), locator: { kind: "text_line", line: text.slice(0, at).split(/\r\n|\r|\n/).length },
      raw: { sourceText: quote, itemRole: "requested", parserValidationStatus: "valid",
        outerDiameterMm: round ? dims[1] : null, widthMm: round ? null : dims[1], heightMm: round ? null : dims[2],
        thicknessMm: thickness, quantity, quantityUnit, lengthMm, standard, grade },
    };
  });
  return { rows, warnings };
}
