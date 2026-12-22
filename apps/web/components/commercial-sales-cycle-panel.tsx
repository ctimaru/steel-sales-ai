import { CommercialDealCycleActions } from "@/components/commercial-deal-cycle-actions";
import { canWriteWorkspace } from "@/lib/access-policy";
import { dealCycleActions, outcomeText } from "@/lib/commercial-cycle";
import { loadSalesDealForRfq } from "@/lib/commercial-deals";
import { officeWriteDenied } from "@/lib/office-profile-guard";
import { createClient } from "@/lib/supabase/server";
import { getWorkspaceContext } from "@/lib/workspace-context";

import premium from "./commercial-premium.module.css";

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
      className={"mb-4 border border-[#bfd0c5] bg-gradient-to-br from-[#f9fcfa] via-white to-[#f0f7f3] p-3 sm:p-4 " + premium.workspacePanel}
      aria-labelledby="commercial-sales-cycle-heading"
    >
      <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#3d6b52]">Ciclo commerciale</p>
      <h2 id="commercial-sales-cycle-heading" className="mt-1 text-lg font-bold tracking-tight text-[#0f2e23]">
        {outcomeText(deal.outcome) || deal.action}
      </h2>
      <p className="mt-0.5 text-xs text-[#52685b]">{deal.stage}</p>
      <div className="mt-3">
        <CommercialDealCycleActions {...cycle} outcome={deal.outcome ?? null} subject="La richiesta" />
      </div>
    </section>
  );
}