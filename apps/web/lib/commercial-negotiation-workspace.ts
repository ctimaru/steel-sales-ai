// COMM-CYCLE2.D — negotiation workspace (pure): timeline labels, deadlines,
// revision summaries. Events live in public.comm_deal_events (single ledger).

export type NegotiationEventRow = {
  id?: string;
  action?: string;
  note?: string | null;
  reason?: string | null;
  changes?: unknown;
  created_at?: string | null;
  actor_user_id?: string | null;
};

export type OfferRevisionRow = {
  id: string;
  revision_no: number;
  status: string;
  valid_until: string | null;
  created_at: string | null;
};

const ACTION_LABELS: Record<string, string> = {
  take_charge: "Presa in carico",
  offer_sent: "Offerta inviata",
  offer_accepted: "Offerta accettata",
  order_registered: "Ordine registrato",
  order_confirmed: "Ordine confermato",
  order_status: "Avanzamento ordine",
  close_lost: "Chiusa come non conclusa",
  reopen: "Trattativa riaperta",
  offer_prepared: "Offerta preparata",
  offer_revised: "Nuova revisione offerta",
  offer_edited: "Bozza offerta salvata",
  negotiation_note: "Nota interna",
  negotiation_counter: "Controproposta",
};

function followUpFromChanges(changes: unknown): string | null {
  if (!Array.isArray(changes)) return null;
  for (const entry of changes) {
    if (!entry || typeof entry !== "object") continue;
    const row = entry as { field?: unknown; value?: unknown };
    if (row.field === "follow_up_at" && typeof row.value === "string") return row.value;
  }
  return null;
}

export type NegotiationTimelineEntry = {
  id: string;
  at: string;
  label: string;
  detail: string;
  followUpAt: string | null;
  kind: "negotiation" | "cycle" | "offer";
};

export function buildNegotiationTimeline(events: NegotiationEventRow[]): NegotiationTimelineEntry[] {
  return (events ?? [])
    .filter((e) => e && typeof e.action === "string")
    .map((e) => {
      const action = e.action as string;
      const label = ACTION_LABELS[action] ?? action;
      const followUpAt = followUpFromChanges(e.changes);
      const detail = typeof e.note === "string" && e.note.trim() ? e.note.trim() : "";
      const kind: NegotiationTimelineEntry["kind"] =
        action.startsWith("negotiation_") ? "negotiation"
        : action.startsWith("offer_") ? "offer" : "cycle";
      return {
        id: String(e.id ?? action + (e.created_at ?? "")),
        at: typeof e.created_at === "string" ? e.created_at : "",
        label,
        detail,
        followUpAt,
        kind,
      };
    })
    .filter((e) => e.at)
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

export type DeadlineHint = {
  label: string;
  isoDate: string;
  urgent: boolean;
};

export function negotiationDeadlines(input: {
  requestDueAt: string | null;
  offerValidUntil: string | null;
  followUps: readonly string[];
  now?: number;
}): DeadlineHint[] {
  const now = input.now ?? Date.now();
  const window = 7 * 86_400_000;
  const hints: DeadlineHint[] = [];
  const push = (label: string, iso: string | null) => {
    if (!iso) return;
    const day = iso.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return;
    const t = Date.parse(day + "T12:00:00Z");
    if (!Number.isFinite(t)) return;
    hints.push({ label, isoDate: day, urgent: t <= now + window });
  };
  push("Scadenza richiesta", input.requestDueAt);
  push("Validità offerta", input.offerValidUntil);
  for (const raw of input.followUps) push("Follow-up trattativa", raw);
  return hints.sort((a, b) => a.isoDate.localeCompare(b.isoDate));
}

export function formatNegotiationDay(iso: string): string {
  const day = iso.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return "—";
  return day.split("-").reverse().join("/");
}

export function offerRevisionSummaries(rows: OfferRevisionRow[]) {
  return [...rows]
    .sort((a, b) => (b.revision_no || 0) - (a.revision_no || 0))
    .map((r) => ({
      id: r.id,
      revision: r.revision_no || 1,
      status: r.status,
      validUntil: r.valid_until?.slice(0, 10) ?? "",
      at: r.created_at ?? "",
    }));
}

export { ACTION_LABELS as negotiationActionLabels };