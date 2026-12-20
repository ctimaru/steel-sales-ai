import { CommercialDealCycleActions } from "@/components/commercial-deal-cycle-actions";
import { CommercialNegotiationNoteForm } from "@/components/commercial-negotiation-note-form";
import { canWriteWorkspace } from "@/lib/access-policy";
import { dealCycleActions } from "@/lib/commercial-cycle";
import { loadSalesDealForRfq } from "@/lib/commercial-deals";
import {
  buildNegotiationTimeline,
  formatNegotiationDay,
  negotiationDeadlines,
  offerRevisionSummaries,
  type NegotiationEventRow,
  type OfferRevisionRow,
} from "@/lib/commercial-negotiation-workspace";
import { officeWriteDenied } from "@/lib/office-profile-guard";
import { createClient } from "@/lib/supabase/server";
import { getWorkspaceContext } from "@/lib/workspace-context";

/** COMM-CYCLE2.D — trattativa sulla richiesta cliente (cronologia, scadenze, revisioni, azioni CYCLE1). */
export async function CommercialCustomerNegotiationWorkspace({ rfqId }: { rfqId: string }) {
  const context = await getWorkspaceContext();
  const db = await createClient();
  const [deal, eventsResult, offersResult, rfqMeta] = await Promise.all([
    loadSalesDealForRfq(db, context.organizationId, rfqId),
    db.from("comm_deal_events")
      .select("id,action,note,reason,changes,created_at,actor_user_id")
      .eq("organization_id", context.organizationId)
      .eq("deal_kind", "inbound-rfq")
      .eq("deal_id", rfqId)
      .order("created_at", { ascending: false })
      .limit(50),
    db.from("offers")
      .select("id,revision_no,status,valid_until,created_at")
      .eq("organization_id", context.organizationId)
      .eq("rfq_id", rfqId)
      .order("revision_no", { ascending: false }),
    db.from("rfqs").select("due_at").eq("organization_id", context.organizationId).eq("id", rfqId).maybeSingle(),
  ]);

  if (!deal && eventsResult.error && offersResult.error) return null;

  const canWrite = canWriteWorkspace(context.role) && !(await officeWriteDenied("commercial"));
  const timeline = buildNegotiationTimeline((eventsResult.data ?? []) as NegotiationEventRow[]);
  const revisions = offerRevisionSummaries((offersResult.data ?? []) as OfferRevisionRow[]);
  const latestValid = revisions.find((r) => r.status === "sent" || r.status === "accepted")?.validUntil || revisions[0]?.validUntil || null;
  const followUps = timeline.map((e) => e.followUpAt).filter((v): v is string => Boolean(v));
  const deadlines = negotiationDeadlines({
    requestDueAt: typeof rfqMeta.data?.due_at === "string" ? rfqMeta.data.due_at : null,
    offerValidUntil: latestValid || null,
    followUps,
  });

  const cycle = deal?.cycle ? dealCycleActions(deal.cycle, deal.outcome ?? null) : null;
  const hasCycleActions = Boolean(
    cycle && (cycle.primary || cycle.secondary.length || cycle.canClose || cycle.reopen),
  );
  const hasContent = timeline.length || revisions.length || deadlines.length || hasCycleActions;
  if (!hasContent && !canWrite) return null;

  return (
    <section
      data-testid="commercial-negotiation-workspace"
      className="mb-4 rounded-xl border border-[#cfe3d7] bg-[#f4faf6] p-3 sm:p-4"
      aria-labelledby="commercial-negotiation-heading"
    >
      <p className="text-[11px] font-semibold text-[#3d6b52]">Trattativa cliente</p>
      <h2 id="commercial-negotiation-heading" className="mt-1 text-base font-semibold text-[#143f30]">
        Workspace negoziazione
      </h2>

      {deadlines.length ? (
        <ul className="mt-3 flex flex-wrap gap-2" data-testid="commercial-negotiation-deadlines">
          {deadlines.map((d) => (
            <li
              key={d.label + d.isoDate}
              className={
                "rounded-full px-2.5 py-1 text-[11px] font-semibold " +
                (d.urgent ? "bg-[#fce8e4] text-[#8a2f1f]" : "bg-white text-[#3d6b52] border border-[#c9dccf]")
              }
            >
              {d.label}: {formatNegotiationDay(d.isoDate)}
              {d.urgent ? " · in scadenza" : ""}
            </li>
          ))}
        </ul>
      ) : null}

      {hasCycleActions && cycle ? (
        <div className="mt-4 rounded-lg border border-[#d8e8de] bg-white p-3" data-testid="commercial-sales-cycle-panel">
          <p className="text-[11px] font-semibold text-[#3d6b52]">Prossima azione · ciclo commerciale</p>
          <p className="mt-1 text-sm font-semibold text-[#143f30]">{deal?.action}</p>
          <p className="text-xs text-[#52685b]">{deal?.stage}</p>
          {canWrite ? (
            <div className="mt-3">
              <CommercialDealCycleActions {...cycle} outcome={deal?.outcome ?? null} subject="La richiesta" />
            </div>
          ) : null}
        </div>
      ) : null}

      {revisions.length ? (
        <div className="mt-4" data-testid="commercial-offer-revisions">
          <p className="text-xs font-semibold text-[#3d6b52]">Revisioni offerta</p>
          <ul className="mt-2 space-y-1.5">
            {revisions.map((r) => (
              <li key={r.id} className="flex flex-wrap items-baseline gap-2 text-xs text-[#143f30]">
                <span className="font-semibold">Rev. {r.revision}</span>
                <span className="rounded bg-[#eef5f0] px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-[#3d6b52]">
                  {r.status}
                </span>
                {r.validUntil ? <span className="text-[#52685b]">Validità {formatNegotiationDay(r.validUntil)}</span> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {timeline.length ? (
        <div className="mt-4" data-testid="commercial-negotiation-timeline">
          <p className="text-xs font-semibold text-[#3d6b52]">Cronologia</p>
          <ol className="mt-2 max-h-72 space-y-2 overflow-y-auto pr-1">
            {timeline.map((entry) => (
              <li key={entry.id} className="rounded-lg border border-[#e2eee6] bg-white px-3 py-2 text-xs">
                <TimelineEntryBody entry={entry} />
              </li>
            ))}
          </ol>
        </div>
      ) : (
        <p className="mt-4 text-xs text-[#52685b]">Nessun evento in cronologia ancora.</p>
      )}

      {canWrite ? <CommercialNegotiationNoteForm rfqId={rfqId} /> : null}
    </section>
  );
}

function TimelineEntryBody({ entry }: { entry: ReturnType<typeof buildNegotiationTimeline>[number] }) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold text-[#143f30]">{entry.label}</span>
        <time className="text-[#52685b]" dateTime={entry.at}>
          {formatNegotiationDay(entry.at)}
        </time>
        {entry.followUpAt ? (
          <span className="rounded bg-[#fff8e8] px-1.5 py-0.5 text-[10px] font-medium text-[#7a5a12]">
            Follow-up {formatNegotiationDay(entry.followUpAt)}
          </span>
        ) : null}
      </div>
      {entry.detail ? <p className="mt-1 whitespace-pre-wrap text-[#2d4a3c]">{entry.detail}</p> : null}
    </>
  );
}