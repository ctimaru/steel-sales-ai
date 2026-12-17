import type { OperationalRow } from "./rfq-hub-operational";
import type { RfqHubRowFacts, RfqHubView } from "./rfq-hub-rows";

// The bounded read is complete or unavailable. Never filter a single paginated
// result and pretend it is the entire purchasing history.
export const RFQ_HUB_SEARCH_LIMIT = 200;
export const RFQ_HUB_SEARCH_BATCH = 50;
export const PROCUREMENT_FILTERS = [
  ["", "Tutti gli stati"], ["fornitori", "Fornitori da scegliere"],
  ["da-inviare", "Da inviare"], ["in-attesa", "In attesa di offerte"],
  ["offerte", "Con offerte"], ["aggiudicate", "Aggiudicate"],
  ["chiuse", "Chiuse o annullate"], ["scadenze", "In scadenza (7 giorni)"],
  ["scadute", "Termini superati"],
] as const;
export const PROCUREMENT_SORTS = [
  ["data", "Più recenti"], ["priorita", "Priorità"], ["scadenza", "Scadenza"],
] as const;
export type ProcurementFilter = typeof PROCUREMENT_FILTERS[number][0];
export type ProcurementSort = typeof PROCUREMENT_SORTS[number][0];
export type ProcurementCriteria = {
  query: string; filter: ProcurementFilter; sort: ProcurementSort; field: "all" | "nome";
};
export function parseProcurementCriteria(raw: { q?: unknown; stato?: unknown; ordine?: unknown; campo?: unknown }, view: RfqHubView): ProcurementCriteria {
  const query = typeof raw.q === "string" ? raw.q.trim().slice(0, 80) : "";
  const filter = view !== "archiviate" && PROCUREMENT_FILTERS.some(([value]) => value === raw.stato)
    ? raw.stato as ProcurementFilter : "";
  const sort = view !== "archiviate" && PROCUREMENT_SORTS.some(([value]) => value === raw.ordine)
    ? raw.ordine as ProcurementSort : "data";
  return { query, filter, sort, field: raw.campo === "nome" ? "nome" : "all" };
}
export function procurementNeedsIndex(criteria: ProcurementCriteria): boolean {
  return Boolean((criteria.query && criteria.field === "all") || criteria.filter || criteria.sort !== "data");
}
export function procurementHref(view: RfqHubView, criteria: ProcurementCriteria, page = 1): string {
  const parsed = parseProcurementCriteria({ q: criteria.query, stato: criteria.filter, ordine: criteria.sort, campo: criteria.field }, view);
  const params = new URLSearchParams();
  if (view !== "attive") params.set("vista", view);
  if (parsed.query) params.set("q", parsed.query);
  if (parsed.field === "nome" && parsed.query) params.set("campo", "nome");
  if (parsed.filter) params.set("stato", parsed.filter);
  if (parsed.sort !== "data") params.set("ordine", parsed.sort);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return "/rfq-hub" + (query ? "?" + query : "");
}

// Prepared for an authorized future AI adapter: explicit, allowlisted
// criteria, not executable SQL and no provider dependency. Search is literal.
export function procurementNormalize(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("it-IT")
    .replace(/(\d)\s*[x×]\s*(?=\d)/g, "$1x")
    .replace(/(\d),(?=\d)/g, "$1.")
    .replace(/\ben\s*(?=\d)/g, "en")
    .replace(/\s+/g, " ").trim();
}
export function procurementMatchesText(fields: readonly string[], query: string): boolean {
  const tokens = procurementNormalize(query).split(" ").filter(Boolean);
  const values = fields.map(procurementNormalize);
  return tokens.every(token => values.some(value => {
    // A technical dimension must not match a longer size (4 vs 40 mm).
    if (/^\d+(?:\.\d+)?x\d/.test(token)) {
      return value.split(/[^\d.x]+/).includes(token);
    }
    return value.includes(token);
  }));
}
type SearchRow = {
  distinta: { id: string; title: string; created_at: string };
  campaign: { due_at: string | null } | null;
  facts: RfqHubRowFacts;
  operational: OperationalRow;
  complete: boolean;
};
export function procurementMatchesStage(row: SearchRow, filter: ProcurementFilter): boolean {
  if (!filter) return true;
  if (!row.complete || row.facts.archived) return false;
  const { operational: o } = row;
  const status = row.facts.campaign?.status;
  switch (filter) {
    case "fornitori": return o.needsSuppliers;
    case "da-inviare": return o.toSend;
    case "in-attesa": return (status === "launched" || status === "collecting") && !o.hasOffers;
    case "offerte": return o.hasOffers;
    case "aggiudicate": return status === "awarded";
    case "chiuse": return status === "closed" || status === "cancelled";
    case "scadenze": return o.deadline === "upcoming";
    case "scadute": return o.deadline === "overdue";
  }
}
function deadlineValue(row: SearchRow): number {
  const status = row.facts.campaign?.status;
  if (row.facts.archived || (status !== "launched" && status !== "collecting")) return Infinity;
  const parsed = Date.parse(row.campaign?.due_at ?? "");
  return Number.isFinite(parsed) ? parsed : Infinity;
}
function priorityRank(row: SearchRow): number {
  if (row.operational.priority) return 0;
  if (row.operational.deadline === "overdue") return 1;
  if (row.operational.deadline === "upcoming") return 2;
  if (row.facts.attention || row.operational.hasOffers) return 3;
  if (row.operational.needsSuppliers || row.operational.toSend) return 4;
  return 5;
}
export function procurementSortRows<T extends SearchRow>(rows: readonly T[], sort: ProcurementSort): T[] {
  return [...rows].sort((a, b) => {
    const byDate = Date.parse(b.distinta.created_at) - Date.parse(a.distinta.created_at)
      || b.distinta.id.localeCompare(a.distinta.id);
    if (sort === "data") return byDate;
    const rank = sort === "priorita" ? priorityRank(a) - priorityRank(b) : 0;
    return rank || (deadlineValue(a) - deadlineValue(b)) || byDate;
  });
}
export function procurementPage<T>(rows: readonly T[], requested: number, pageSize: number) {
  const total = rows.length;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(1, requested), pages);
  return { total, pages, page, rows: rows.slice((page - 1) * pageSize, page * pageSize) };
}
