import { CommercialDealCycleActions } from "@/components/commercial-deal-cycle-actions";
import { canWriteWorkspace } from "@/lib/access-policy";
import { dealCycleActions, outcomeText } from "@/lib/commercial-cycle";
import { loadSalesDealForRfq } from "@/lib/commercial-deals";
import { officeWriteDenied } from "@/lib/office-profile-guard";
import { createClient } from "@/lib/supabase/server";
import { getWorkspaceContext } from "@/lib/workspace-context";

/** Azioni COMM-CYCLE1 sulla pagina richiesta cliente (accettazione, ordine, chiusura). */
export async function CommercialSalesCyclePanel({ rfqId }: { rfqId: string }) {
  const context = await getWorkspaceContext();
  const db = await createClient();
  const deal = await loadSalesDealForRfq(db, context.organizationId, rfqId);
  if (!deal?.cycle) return null;

  const canWrite = canWriteWorkspace(context.role) && !(await officeWriteDenied("commercial"));
  const cycle = dealCycleActions(deal.cycle, deal.outcome ?? null);
  const hasActions = Boolean(cycle.primary || cycle.secondary.length || cycle.canClose || cycle.reopen);
  if (!canWrite || !hasActions) return null;

  return (
    <section
      data-testid="commercial-sales-cycle-panel"
      className="mb-4 rounded-xl border border-[#cfe3d7] bg-[#f4faf6] p-3 sm:p-4"
      aria-labelledby="commercial-sales-cycle-heading"
    >
      <p className="text-[11px] font-semibold text-[#3d6b52]">Ciclo commerciale</p>
      <h2 id="commercial-sales-cycle-heading" className="mt-1 text-base font-semibold text-[#143f30]">
        {outcomeText(deal.outcome) || deal.action}
      </h2>
      <p className="mt-0.5 text-xs text-[#52685b]">{deal.stage}</p>
      <div className="mt-3">
        <CommercialDealCycleActions {...cycle} outcome={deal.outcome ?? null} subject="La richiesta" />
      </div>
    </section>
  );
}