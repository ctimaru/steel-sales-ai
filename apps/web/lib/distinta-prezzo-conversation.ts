import type { BillEditCommand } from "./super-ai1-bill-edit";
import type { BuyerDistintaDraftLine } from "./buyer-distinta";
import {
  attachPriceQuote,
  billFingerprint,
  comparePriceQuotes,
  formatMoney,
  kindLabel,
  makePriceQuote,
  parsePriceAmount,
  projectPriceWorkspace,
  sellingFromMargin,
  sellingFromMarkup,
  type DistintaPriceKind,
  type DistintaPriceQuote,
  type DistintaPriceUnit,
} from "./distinta-prezzo-workspace";

export type PrezzoPending =
  | { kind: "markup_vs_margin"; percent: number; costEurT: number; revision: string }
  | { kind: "price_kind"; amount: number; unit: DistintaPriceUnit; revision: string }
  | { kind: "row"; intent: "thickness"; amount: string; revision: string };

export type PrezzoPlan =
  | { kind: "reply"; message: string; pending: PrezzoPending | null; quotes?: DistintaPriceQuote[] }
  | { kind: "bill_edit"; command: Extract<BillEditCommand, { kind: "thickness" }> }
  | { kind: "search"; country: string; thenRfq: boolean; message: string }
  | { kind: "rfq"; message: string };

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .trim()
    .replace(/[.?!]+$/, "")
    .replace(/\s+/g, " ");

const PRICE = "(\\d{1,6}(?:[.,]\\d{1,2})?)";
const UNIT =
  "(?:euro(?:\\s+a)?\\s+tonnellat[ae]|€\\s*\\/\\s*t|eur\\s*\\/\\s*t|euro\\s*\\/\\s*t|€\\s*a\\s*t|euro(?:\\s+al)?\\s+metro|€\\s*\\/\\s*m|eur\\s*\\/\\s*m|euro(?:\\s+a)?\\s+(?:pezzo|barra)|€\\s*\\/\\s*(?:pezzo|pz|barra)|per\\s+tonne|eur\\s*\\/\\s*tonne|€\\s*\\/\\s*metre)";

function unitOf(raw: string): DistintaPriceUnit {
  if (/m(?:etro)?|metre/.test(raw) && !/tonn/.test(raw)) return "eur_m";
  if (/pezzo|pz|barra|piece|bar\b/.test(raw)) return "eur_piece";
  return "eur_t";
}

function clean(message: string): string {
  if (typeof message !== "string" || message.length > 280 || /[\r\n\x00-\x1f]/.test(message)) return "";
  return fold(message)
    .replace(/^(?:per favore,? |please,? )|(?:,? per favore|,? please)$/g, "")
    .replace(/^(?:puoi |potresti |can you |could you )/, "")
    .trim();
}

export function isDistintaPrezzoTurn(message: string, pending: PrezzoPending | null): boolean {
  return interpretDistintaPrezzoTurn(message, {
    lines: [],
    locale: "it",
    pending,
    quotes: [],
    revision: "",
  }) !== null;
}

function firstFingerprint(lines: readonly BuyerDistintaDraftLine[]): string | null {
  if (!lines.length) return null;
  return billFingerprint(lines) || null;
}

function spendReply(
  quote: DistintaPriceQuote,
  lines: readonly BuyerDistintaDraftLine[],
  locale: "it" | "en",
): { message: string; quotes: DistintaPriceQuote[] } | null {
  const workspace = projectPriceWorkspace(lines, [quote]);
  const spend = workspace.current.find((s) => s.quoteId === quote.id);
  if (!spend) return null;
  const it = locale === "it";
  if (spend.totalEur === null) {
    return {
      message: it
        ? "Non posso calcolare l’importo: completa quantità, peso e geometria della Distinta. Non invento un totale."
        : "I cannot calculate the amount: complete quantity, mass and geometry on the bill. I will not invent a total.",
      quotes: [quote],
    };
  }
  const terms = [
    spend.missing.includes("iva") ? (it ? "IVA non indicata" : "VAT not stated") : null,
    spend.missing.includes("trasporto") ? (it ? "trasporto non indicato" : "transport not stated") : null,
    spend.missing.includes("validita") ? (it ? "validità non indicata" : "validity not stated") : null,
  ].filter(Boolean);
  const message =
    kindLabel(quote.kind, locale) +
    ": " +
    formatMoney(spend.unitEurT, locale) +
    " €/t · " +
    formatMoney(spend.unitEurM, locale) +
    " €/m" +
    (spend.unitEurPiece !== null ? " · " + formatMoney(spend.unitEurPiece, locale) + (it ? " €/pezzo" : " €/piece") : "") +
    (it ? ". Totale Distinta " : ". Bill total ") +
    formatMoney(spend.totalEur, locale) +
    " €" +
    (it ? " su " : " on ") +
    formatMoney(spend.tonnes, locale) +
    " t. " +
    (terms.length ? (it ? "Manca: " : "Missing: ") + terms.join(", ") + ". " : "") +
    (it
      ? "Non è una quotazione di mercato né un’offerta documentata, salvo diversa indicazione."
      : "This is not a market quotation or a documented offer unless stated otherwise.");
  return { message, quotes: [quote] };
}

export function interpretDistintaPrezzoTurn(
  message: string,
  ctx: {
    lines: readonly BuyerDistintaDraftLine[];
    locale: "it" | "en";
    pending: PrezzoPending | null;
    quotes: readonly DistintaPriceQuote[];
    revision: string;
  },
): PrezzoPlan | null {
  const s = clean(message);
  if (!s) return null;
  const it = ctx.locale === "it";
  const say = (a: string, b: string, pending: PrezzoPending | null = null, quotes?: DistintaPriceQuote[]): PrezzoPlan =>
    ({ kind: "reply", message: it ? a : b, pending, quotes });

  if (ctx.pending?.kind === "markup_vs_margin" && ctx.pending.revision === ctx.revision) {
    if (/^(?:ricarico|markup)$/.test(s)) {
      const sell = sellingFromMarkup(ctx.pending.costEurT, ctx.pending.percent);
      if (sell === null) return say("Percentuale di ricarico non applicabile.", "Markup percentage cannot be applied.");
      return interpretDistintaPrezzoTurn(
        it ? "prezzo di vendita " + String(sell).replace(".", ",") + " euro a tonnellata" : "selling price " + sell + " eur/t",
        { ...ctx, pending: null },
      );
    }
    if (/^(?:margine|margin)$/.test(s)) {
      const sell = sellingFromMargin(ctx.pending.costEurT, ctx.pending.percent);
      if (sell === null) return say("Percentuale di margine non applicabile.", "Margin percentage cannot be applied.");
      return interpretDistintaPrezzoTurn(
        it ? "prezzo di vendita " + String(sell).replace(".", ",") + " euro a tonnellata" : "selling price " + sell + " eur/t",
        { ...ctx, pending: null },
      );
    }
    if (/^(?:annulla|cancel)$/.test(s)) return say("Richiesta di percentuale annullata.", "Percentage request cancelled.");
    return say(
      "Ricarico e margine non sono la stessa percentuale. Scrivi «ricarico» oppure «margine».",
      "Markup and margin are not the same percentage. Reply “markup” or “margin”.",
      ctx.pending,
    );
  }

  if (ctx.pending?.kind === "price_kind" && ctx.pending.revision === ctx.revision) {
    const kind: DistintaPriceKind | null = /^(?:indicato|utente|user[- ]stated|stated)$/.test(s)
      ? "user_stated"
      : /^(?:offerta|documentata|documented)$/.test(s)
        ? "documented_offer"
        : /^(?:target|acquisto|purchase)$/.test(s)
          ? "purchase_target"
          : /^(?:vendita|selling|sell)$/.test(s)
            ? "selling_price"
            : null;
    if (kind) {
      return priceTurn(kind, ctx.pending.amount, ctx.pending.unit, ctx);
    }
    if (/^(?:annulla|cancel)$/.test(s)) return say("Chiarimento sul tipo di prezzo annullato.", "Price-kind clarification cancelled.");
    return say(
      "È un prezzo indicato da te, un’offerta documentata, un target di acquisto o un prezzo di vendita?",
      "Is this a user-stated price, a documented offer, a purchase target or a selling price?",
      ctx.pending,
    );
  }

  if (ctx.pending?.kind === "row" && ctx.pending.revision === ctx.revision) {
    const row = /^(?:riga|line|articolo|item) (\d{1,3})$/.exec(s);
    if (row) return { kind: "bill_edit", command: { kind: "thickness", row: Number(row[1]), amount: ctx.pending.amount } };
    if (/^(?:annulla|cancel)$/.test(s)) return say("Modifica di spessore annullata.", "Thickness edit cancelled.");
    return say("Su quale riga della Distinta? Scrivi «riga 1».", "Which bill row? Type “line 1”.", ctx.pending);
  }

  const compound = /^(?:cerca(?:mi)?|find|search(?: for)?)(?: i| gli| the)? (?:produttori|fornitori|producers|suppliers) (?:italiani|italian)(?: compatibili)?(?: e|,)? (?:prepara(?: la| una)? (?:richiesta|rfq)|prepare(?: the| a)? (?:request|rfq))$/.test(s);
  if (compound) {
    return {
      kind: "search",
      country: "IT",
      thenRfq: true,
      message: it
        ? "Cerco produttori in Italia sulle evidenze del Network, poi preparo la bozza RFQ sulla Distinta attuale. L’invio resta fermo finché non confermi destinatari e contenuto."
        : "I’ll search Italian producers on Network evidence, then prepare the RFQ draft on the current bill. Dispatch stays blocked until you confirm recipients and content.",
    };
  }

  if (/^(?:confronta(?: queste)?(?: due)? offerte|compare(?: these)?(?: two)? offers)$/.test(s)) {
    const projected = projectPriceWorkspace(ctx.lines, ctx.quotes);
    const comparable = projected.current.filter((row) => row.totalEur !== null);
    if (comparable.length < 2) {
      return say(
        "Servono almeno due prezzi sulla stessa specifica, con unità e totale calcolabili. I dati mancanti restano espliciti; non invento offerte.",
        "At least two prices on the same specification are required, with calculable units and totals. Missing fields stay explicit; I do not invent offers.",
      );
    }
    const [left, right] = comparable;
    const cmp = comparePriceQuotes(left, right);
    if (!cmp.sameSpec) {
      return say(
        "Le due offerte non condividono la stessa specifica della Distinta. Non le attribuisco al materiale aggiornato.",
        "The two offers do not share the current bill specification. I will not attribute them to the updated material.",
      );
    }
    const missing = cmp.missing.length
      ? (it ? " Dati mancanti: " : " Missing: ") + cmp.missing.join(", ") + "."
      : "";
    if (!cmp.comparable) {
      return say(
        "Il confronto non è determinabile: manca un totale o un’unità su una delle due." + missing,
        "The comparison cannot be determined: a total or unit is missing on one side." + missing,
      );
    }
    return say(
      "Confronto sulla specifica attuale: " +
        formatMoney(left.unitEurT) +
        " vs " +
        formatMoney(right.unitEurT) +
        " €/t; totali " +
        formatMoney(left.totalEur) +
        " vs " +
        formatMoney(right.totalEur) +
        " €. Differenza " +
        formatMoney(cmp.deltaTotalEur) +
        " €." +
        missing +
        " Nessuna aggiudicazione.",
      "Comparison on the current specification: " +
        formatMoney(left.unitEurT, "en") +
        " vs " +
        formatMoney(right.unitEurT, "en") +
        " €/t; totals " +
        formatMoney(left.totalEur, "en") +
        " vs " +
        formatMoney(right.totalEur, "en") +
        " €. Difference " +
        formatMoney(cmp.deltaTotalEur, "en") +
        " €." +
        missing +
        " No award.",
    );
  }

  const wall = /^(?:porta|imposta|cambia|set|change) (?:lo |il |the )?(?:spessore|(?:wall )?thickness)(?: (?:della |del |di |of )?(?:riga|line|articolo|item) (\d{1,3}))? (?:a|ad|to) (\d{1,3}(?:[.,]\d{1,3})?)\s*(?:mm|millimetr[oi]|millimeters?|millimetres?)?$/.exec(s);
  if (wall) {
    const amount = wall[2];
    if (wall[1]) return { kind: "bill_edit", command: { kind: "thickness", row: Number(wall[1]), amount } };
    if (ctx.lines.length === 1) return { kind: "bill_edit", command: { kind: "thickness", row: 1, amount } };
    if (!ctx.lines.length) return say("Aggiungi prima un articolo in Distinta.", "Add a bill item first.");
    return say("Su quale riga vuoi cambiare lo spessore? Scrivi «riga 1».", "Which row should change thickness? Type “line 1”.", {
      kind: "row",
      intent: "thickness",
      amount,
      revision: ctx.revision,
    });
  }

  const percent = /^(?:aggiungi|metti|applica|add|apply)(?: un| il| a)? (\d{1,3}(?:[.,]\d{1,2})?)\s*%(?:\s*(?:di )?(ricarico|margine|markup|margin))?$/.exec(s)
    ?? /^(?:con )?(ricarico|margine|markup|margin)(?: del| of)? (\d{1,3}(?:[.,]\d{1,2})?)\s*%$/.exec(s);
  if (percent) {
    const labeled = percent.length === 3 && /ricarico|margine|markup|margin/.test(percent[1] ?? "")
      ? { mode: percent[1], value: percent[2] }
      : { mode: percent[2], value: percent[1] };
    const n = parsePriceAmount(labeled.value ?? "");
    const cost = currentCostEurT(ctx);
    if (n === null || cost === null) {
      return say(
        "Serve un prezzo di costo sulla Distinta attuale prima di calcolare ricarico o margine.",
        "A cost price on the current bill is required before calculating markup or margin.",
      );
    }
    const mode = (labeled.mode ?? "").toLowerCase();
    if (mode === "ricarico" || mode === "markup") {
      const sell = sellingFromMarkup(cost, n);
      if (sell === null) return say("Ricarico non applicabile.", "Markup cannot be applied.");
      return priceTurn("selling_price", sell, "eur_t", ctx);
    }
    if (mode === "margine" || mode === "margin") {
      const sell = sellingFromMargin(cost, n);
      if (sell === null) return say("Margine non applicabile.", "Margin cannot be applied.");
      return priceTurn("selling_price", sell, "eur_t", ctx);
    }
    return say(
      "Ricarico e margine non sono la stessa percentuale. Scrivi «ricarico» oppure «margine».",
      "Markup and margin are not the same percentage. Reply “markup” or “margin”.",
      { kind: "markup_vs_margin", percent: n, costEurT: cost, revision: ctx.revision },
    );
  }

  const spend = new RegExp(
    "^(?:(?:il |the )?(?:fornitore|supplier) (?:chiede|chiede|asks?(?: for)?|offers?) |" +
      "(?:il |the )?(?:prezzo indicato|prezzo|price) (?:e |is |di |of )?|" +
      "(?:a |at )?)?" +
      PRICE +
      "\\s*" +
      UNIT +
      "(?:,? (?:quanto spendo|what(?: do)? i spend|how much(?: do i spend)?))?$",
  ).exec(s)
    ?? new RegExp("^(?:quanto spendo(?: se(?: il fornitore chiede| costa))?|how much(?: do i spend)?(?: at)?) " + PRICE + "\\s*" + UNIT + "$").exec(s);
  if (spend) {
    const amount = parsePriceAmount(spend[1]);
    const unit = unitOf(spend[0]);
    if (amount === null) return null;
    if (!ctx.lines.length) return say("Aggiungi e conferma almeno un articolo in Distinta prima del prezzo.", "Add and confirm at least one bill item before pricing.");
    return priceTurn("user_stated", amount, unit, ctx);
  }

  const target = new RegExp("^(?:target(?: di acquisto)?|purchase target) " + PRICE + "\\s*" + UNIT + "$").exec(s);
  if (target) {
    const amount = parsePriceAmount(target[1]);
    if (amount === null) return null;
    return priceTurn("purchase_target", amount, unitOf(target[0]), ctx);
  }

  const selling = new RegExp("^(?:prezzo di vendita|selling price) " + PRICE + "\\s*" + UNIT + "$").exec(s);
  if (selling) {
    const amount = parsePriceAmount(selling[1]);
    if (amount === null) return null;
    return priceTurn("selling_price", amount, unitOf(selling[0]), ctx);
  }

  const documented = new RegExp("^(?:offerta documentata|documented offer) " + PRICE + "\\s*" + UNIT + "$").exec(s);
  if (documented) {
    const amount = parsePriceAmount(documented[1]);
    if (amount === null) return null;
    return priceTurn("documented_offer", amount, unitOf(documented[0]), ctx);
  }

  if (/^quanto spendo$|^how much(?: do i spend)?$/.test(s)) {
    const projected = projectPriceWorkspace(ctx.lines, ctx.quotes);
    const current = projected.current.find((row) => row.kind === "user_stated" && row.totalEur !== null)
      ?? projected.current.find((row) => row.totalEur !== null);
    if (!current) {
      return say(
        "Indica un prezzo in €/t, €/m o €/pezzo. Distinguo prezzo indicato, offerta documentata, target e vendita.",
        "Give a price in €/t, €/m or €/piece. I distinguish user-stated, documented offer, purchase target and selling price.",
      );
    }
    const quote = projected.quotes.find((q) => q.id === current.quoteId);
    if (!quote) return null;
    const reply = spendReply(quote, ctx.lines, ctx.locale);
    return reply ? { kind: "reply", message: reply.message, pending: null, quotes: reply.quotes } : null;
  }

  return null;
}

function currentCostEurT(ctx: {
  lines: readonly BuyerDistintaDraftLine[];
  quotes: readonly DistintaPriceQuote[];
}): number | null {
  const projected = projectPriceWorkspace(ctx.lines, ctx.quotes);
  const spend =
    projected.current.find((row) => row.kind === "user_stated" && row.unitEurT !== null) ??
    projected.current.find((row) => row.kind === "documented_offer" && row.unitEurT !== null) ??
    projected.current.find((row) => row.kind === "purchase_target" && row.unitEurT !== null);
  return spend?.unitEurT ?? null;
}

function priceTurn(
  kind: DistintaPriceKind,
  amount: number,
  unit: DistintaPriceUnit,
  ctx: {
    lines: readonly BuyerDistintaDraftLine[];
    locale: "it" | "en";
    quotes: readonly DistintaPriceQuote[];
    revision: string;
  },
): PrezzoPlan {
  const fp = firstFingerprint(ctx.lines);
  const it = ctx.locale === "it";
  if (!fp) {
    return {
      kind: "reply",
      pending: null,
      message: it
        ? "Completa o allinea le specifiche della Distinta prima di attribuire un prezzo."
        : "Complete or align the bill specifications before attaching a price.",
    };
  }
  const quote = makePriceQuote({
    id: kind + ":" + unit + ":" + amount + ":" + fp.slice(0, 24),
    kind,
    amount,
    unit,
    specFingerprint: fp,
    source: kind === "documented_offer" ? "documented_offer" : kind === "purchase_target" ? "distinta_target" : "user_message",
    vat: "unknown",
    transport: "unknown",
  });
  if (!quote) {
    return {
      kind: "reply",
      pending: null,
      message: it ? "Importo o unità non validi." : "Invalid amount or unit.",
    };
  }
  const next = attachPriceQuote(ctx.quotes, quote);
  const reply = spendReply(quote, ctx.lines, ctx.locale);
  if (!reply) {
    return {
      kind: "reply",
      pending: null,
      quotes: next,
      message: it
        ? "Prezzo registrato sulla specifica attuale, ma il totale non è calcolabile. Completa le quantità."
        : "Price recorded on the current specification, but the total cannot be calculated. Complete the quantities.",
    };
  }
  return { kind: "reply", message: reply.message, pending: null, quotes: next };
}

export function priceAfterBillChange(
  before: readonly BuyerDistintaDraftLine[],
  after: readonly BuyerDistintaDraftLine[],
  quotes: readonly DistintaPriceQuote[],
  locale: "it" | "en",
): string {
  const previous = projectPriceWorkspace(before, quotes);
  const next = projectPriceWorkspace(after, quotes);
  const it = locale === "it";
  const current = next.current.find((row) => row.totalEur !== null);
  const staleCount = next.stale.length;
  const total = current
    ? (it ? " Importo attuale " : " Current amount ") + formatMoney(current.totalEur, locale) + " € (" + kindLabel(current.kind, locale) + ")."
    : next.billTargetTotalEur !== null
      ? (it ? " Target Distinta " : " Bill target ") + formatMoney(next.billTargetTotalEur, locale) + " €."
      : "";
  const stale = staleCount
    ? it
      ? " " + staleCount + (staleCount === 1 ? " offerta resta legata alla specifica originale e non è attribuita al nuovo materiale." : " offerte restano legate alla specifica originale e non sono attribuite al nuovo materiale.")
      : " " + staleCount + (staleCount === 1 ? " offer stays bound to its original specification and is not attributed to the new material." : " offers stay bound to their original specification and are not attributed to the new material.")
    : "";
  const mass =
    next.billMeters !== null && next.billTonnes !== null
      ? formatMoney(next.billMeters, locale) + " m · " + formatMoney(next.billTonnes, locale) + " t."
      : "";
  const beforeTotal = previous.current.find((row) => row.totalEur !== null)?.totalEur ?? previous.billTargetTotalEur;
  const staleTotal = beforeTotal !== null && current !== undefined && current.totalEur !== null && beforeTotal !== current.totalEur
    ? (it ? " Il totale precedente non resta in vigore sulla nuova geometria." : " The previous total does not remain in force on the new geometry.")
    : "";
  return mass + total + stale + staleTotal;
}
