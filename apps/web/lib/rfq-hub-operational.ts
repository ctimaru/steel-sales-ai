import type { RfqHubRowFacts, RfqHubRowState } from "./rfq-hub-rows";

const WEEK = 7 * 24 * 60 * 60 * 1000;

type ReadResult = { data: readonly unknown[] | null; error: unknown; count: number | null };

// PostgREST may return a successful but truncated page. Do not equate it with
// a complete set of campaigns, recipients, offers or orders.
export function rfqHubReadComplete(result: ReadResult): boolean {
  return !result.error && Array.isArray(result.data) &&
    Number.isSafeInteger(result.count) && result.count === result.data.length;
}

export type OperationalRow = {
  action: string;
  priority: boolean;
  needsSuppliers: boolean;
  toSend: boolean;
  hasOffers: boolean;
  deadline: "none" | "upcoming" | "overdue" | "later" | "unknown";
};

export function rfqHubOperationalRow(
  facts: RfqHubRowFacts,
  state: RfqHubRowState,
  dataComplete: boolean,
  canOperate: boolean,
  now: number,
): OperationalRow {
  const neutral: OperationalRow = {
    action: "Apri", priority: false, needsSuppliers: false, toSend: false,
    hasOffers: false, deadline: "none",
  };
  if (facts.archived) return neutral;
  if (!dataComplete) return { ...neutral, deadline: "unknown" };
  const status = facts.campaign?.status;
  const collecting = status === "launched" || status === "collecting";
  const preparation = status === "draft" || status === "ready";
  const needsSuppliers = !facts.campaign || (preparation && state.target === "step2");
  const toSend = preparation && state.target === "step3";
  const hasOffers = collecting && facts.respondedCount > 0;
  let deadline: OperationalRow["deadline"] = "none";
  if (collecting && facts.campaign?.due_at) {
    const due = Date.parse(facts.campaign.due_at);
    deadline = !Number.isFinite(due) || !Number.isFinite(now) ? "unknown"
      : due <= now ? "overdue" : due <= now + WEEK ? "upcoming" : "later";
  }
  const priority = facts.attention?.urgent === true;
  let action = "Apri";
  if (canOperate) {
    if (toSend) action = "Prepara invio";
    else if (preparation && needsSuppliers) action = "Scegli fornitori";
    else if (hasOffers) action = "Confronta offerte";
    else if (facts.attention) action = "Verifica attività";
    else if (collecting) action = "Segui risposte";
    else if (status === "awarded") action = "Consulta ordine";
  }
  return { action, priority, needsSuppliers, toSend, hasOffers, deadline };
}

// All operational counts are explicitly for the current page; one row per
// Distinta and its latest RFQ. A missing read must not produce reassuring zeroes.
export function rfqHubOperationalSummary(rows: readonly OperationalRow[], dataComplete: boolean) {
  if (!dataComplete) return {
    needsSuppliers: null, toSend: null, withOffers: null, upcoming: null, overdue: null,
  };
  const deadlinesKnown = rows.every((row) => row.deadline !== "unknown");
  return {
    needsSuppliers: rows.filter((row) => row.needsSuppliers).length,
    toSend: rows.filter((row) => row.toSend).length,
    withOffers: rows.filter((row) => row.hasOffers).length,
    upcoming: deadlinesKnown ? rows.filter((row) => row.deadline === "upcoming").length : null,
    overdue: deadlinesKnown ? rows.filter((row) => row.deadline === "overdue").length : null,
  };
}
