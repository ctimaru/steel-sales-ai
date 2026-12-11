/** Read-only projection for the private purchasing workspace.
 * One opportunity per RFQ; drafts never dilute the observed response rate.
 */
export type RelationshipEvent = {
  rfq_id: string;
  sent_at: string | null;
  responded_at: string | null;
};

function stamp(value: string | null): number | null {
  if (!value) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : null;
}

export function supplierRelationship(events: readonly RelationshipEvent[], complete: boolean) {
  const unknown = { sent: null, responded: null, ratePct: null, meanHours: null, lastResponseAt: null };
  if (!complete) return unknown;
  const sent = new Set<string>();
  const responseByRfq = new Map<string, { at: number; hours: number }>();
  let lastResponse: number | null = null;
  for (const event of events) {
    if (!event.rfq_id) return unknown;
    const start = stamp(event.sent_at);
    const end = stamp(event.responded_at);
    if ((event.sent_at && start === null) || (event.responded_at && end === null)) return unknown;
    if (start === null) continue;
    sent.add(event.rfq_id);
    if (end === null) continue;
    if (end < start) return unknown;
    lastResponse = lastResponse === null ? end : Math.max(lastResponse, end);
    const previous = responseByRfq.get(event.rfq_id);
    if (!previous || end < previous.at || (end === previous.at && end - start < previous.hours * 3600000)) {
      responseByRfq.set(event.rfq_id, { at: end, hours: (end - start) / 3600000 });
    }
  }
  const responses = [...responseByRfq.values()];
  return {
    sent: sent.size,
    responded: responses.length,
    ratePct: sent.size ? Math.round(1000 * responses.length / sent.size) / 10 : null,
    meanHours: responses.length ? responses.reduce((sum, r) => sum + r.hours, 0) / responses.length : null,
    lastResponseAt: lastResponse === null ? null : new Date(lastResponse).toISOString(),
  };
}

export function supplierResponseDuration(hours: number | null): string {
  if (hours === null || !Number.isFinite(hours) || hours < 0) return "—";
  if (hours < 1) return Math.round(hours * 60) + " min";
  if (hours < 24) return hours.toLocaleString("it-IT", { maximumFractionDigits: 1 }) + " h";
  return (hours / 24).toLocaleString("it-IT", { maximumFractionDigits: 1 }) + " gg";
}

export function supplierHistoryCoverage(history: readonly RelationshipEvent[], total: unknown): boolean {
  // The canonical detail RPC returns at most 50 history rows. A truncated
  // window must not be used as if it were the lifetime response denominator.
  return Number.isSafeInteger(total) && total === new Set(history.map(row => row.rfq_id)).size
    && history.length < 50;
}
