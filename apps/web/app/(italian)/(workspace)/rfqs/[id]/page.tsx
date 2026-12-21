import { notFound } from "next/navigation";
import Link from "next/link";
import { getWorkspaceContext } from "@/lib/workspace-context";
import { canWriteOffice } from "@/lib/office-profiles";
import { createClient } from "@/lib/supabase/server";
import { appRoutes } from "@/lib/routes";
import { canAdministerCompany } from "@/lib/access-policy";
import { canManageSalesRdo, salesRdoPeople } from "@/lib/sales-rdo-team";
import { SalesRdoAssignmentForm } from "@/components/sales-rdo-form";
import { readLinkedMaterialComparison } from "@/lib/comm-cycle3-comparison-reader";
import { selectLinkedComparison, summarizeLinkedComparison } from "@/lib/comm-cycle3-comparison-summary";
import { isMarginSource } from "@/lib/comm-cycle3-margin";
import { formatOfferMoney, offerKey, offerLabel } from "@/lib/commercial-offer-view";
import { newRequestHref } from "@/lib/new-request-href";

import { OperationalEntityDetail } from "@/components/operational-entity-detail";
import { CommercialCustomerOfferPanel } from "@/components/commercial-customer-offer-panel";
import { CommercialCustomerNegotiationWorkspace } from "@/components/commercial-customer-negotiation-workspace";
import { getOperationalEntityData } from "@/lib/commercial-data";

export default async function RFQDetailPage({
  params, searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ confronto?: string | string[] }>;
}) {
  const { id } = await params;
  const entity = await getOperationalEntityData("rfq", id);

  if (!entity) notFound();
  const context = await getWorkspaceContext();
  const canPrepare = canWriteOffice(context.role, context.businessRole, "purchasing");

  const db = await createClient();
  const salesWrite = canManageSalesRdo(context);
  const salesAdmin = canAdministerCompany(context.role);
  const { data: assignment, error: assignmentError } = await db.from("rfqs").select("id,assigned_to_user_id,status,notes,source_message_id")
    .eq("organization_id", context.organizationId).eq("id", id).maybeSingle();
  const assignedTo = assignment?.assigned_to_user_id as string | null | undefined;
  const canAssign = salesWrite && !!assignment && !assignmentError &&
    !["closed_won", "closed_lost", "cancelled"].includes(assignment.status) &&
    (salesAdmin || assignedTo === null || assignedTo === context.userId);
  const manualNotes = !assignmentError && assignment?.source_message_id === null &&
    typeof assignment.notes === "string" && assignment.notes.startsWith("Canale di ricezione: ")
    ? assignment.notes : null;
  const salesPeople = canAssign ? await salesRdoPeople(db, context) : [];
  const { data: links } = await db.from("comm_cycle3_customer_procurement_links")
    .select("campaign_id,buyer_rfq_campaigns!inner(id,title,status,source_distinta_id,owner_user_id,organization_id)")
    .eq("organization_id", context.organizationId).eq("customer_rfq_id", id)
    .order("created_at", { ascending:false }).order("campaign_id", { ascending:false }).limit(25);
  const related = (links ?? []).flatMap(link => {
    const campaign = Array.isArray(link.buyer_rfq_campaigns) ? link.buyer_rfq_campaigns[0] : link.buyer_rfq_campaigns;
    return campaign?.id === link.campaign_id && campaign.organization_id === context.organizationId ? [{ campaign_id:link.campaign_id, campaign }] : [];
  });
  const selected = selectLinkedComparison(related, (await searchParams)?.confronto);
  const preparation = selected?.campaign.status === "draft" || selected?.campaign.status === "ready";
  const decision = selected && !preparation ? await readLinkedMaterialComparison(db, selected.campaign, context) : null;
  const summary = summarizeLinkedComparison(decision ?? undefined);
  const summaryReason = summary.state !== "ready" || !summary.reason ? null : ({
    few:"Meno di due offerte complete e in corso di validità.",
    terms:"Condizioni di resa o pagamento diverse o non dichiarate.",
    tie:"Più offerte hanno lo stesso totale netto.",
    conditions:"Quantità minima, tempi o altre condizioni da verificare.",
  })[summary.reason];

  return (
    <div className="mx-auto max-w-6xl space-y-4 pb-8" data-testid="commercial-rfq-detail-stack">
      <OperationalEntityDetail entity={entity} presentation="commercial" />
      {manualNotes && <section data-testid="sales-rdo-manual-notes" className="rounded-xl border border-[#cfe3d7] bg-white p-4">
        <h2 className="text-sm font-bold text-[#173f35]">Descrizione ricevuta</h2>
        <p className="mt-1 whitespace-pre-wrap break-words text-sm text-[#3f564a]">{manualNotes}</p>
      </section>}
      {assignment && !assignmentError && (
        <section className="rounded-xl border border-[#cfe3d7] bg-white p-4" aria-labelledby="sales-rdo-owner">
          <h2 id="sales-rdo-owner" className="text-sm font-bold text-[#173f35]">Responsabile della RdO</h2>
          <p className="mt-1 text-sm text-[#3f564a]">{assignedTo === context.userId ? "Assegnata a te" : assignedTo ?
            (salesPeople.find(person => person.id === assignedTo)?.label ?? "Assegnata a un collega") : "Da assegnare"}</p>
          {canAssign && <SalesRdoAssignmentForm id={id} current={assignedTo ?? null} people={salesPeople} admin={salesAdmin} />}
        </section>
      )}
      <section data-testid="comm-cycle3-procurement" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#cfe3d7] bg-[#f7fbf8] p-4">
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-[#173f35]">Approvvigionamento</h2>
          <p className="mt-1 text-xs text-[#52685b]">{canPrepare
            ? "Prepara la Distinta per cercare fornitori partendo dagli articoli richiesti dal cliente."
            : "L’Ufficio acquisti o la Direzione può preparare una richiesta ai fornitori."}</p>
        </div>
        {canPrepare ? <Link href={newRequestHref({ customerRfq:id })} className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-[#175640] px-4 text-sm font-semibold !text-white hover:bg-[#104632] sm:w-auto">Chiedi ai fornitori</Link> : null}
      </section>
      {related.length > 0 ? <section id="confronto-fornitori" data-testid="comm-cycle3-linked-campaigns" className="space-y-3 rounded-xl border border-[#cfe3d7] bg-white p-4">
        <h2 className="text-sm font-bold text-[#173f35]">Confronto offerte fornitori</h2>
        {related.length > 1 ? <p className="text-xs text-[#52685b]">Scegli una richiesta. Le offerte di Distinte diverse non vengono confrontate tra loro.</p> : null}
        {related.length > 1 || !selected ? <ul className="flex flex-wrap gap-2">
          {related.map(({ campaign_id, campaign }) => <li key={campaign_id}>
            <Link aria-current={campaign_id === selected?.campaign_id ? "true" : undefined}
              href={appRoutes.commercial.rfq(id) + "?confronto=" + encodeURIComponent(campaign_id) + "#confronto-fornitori"}
              className="inline-flex min-h-11 items-center rounded-lg border border-[#9db3a6] px-3 text-sm font-semibold !text-[#175640] aria-[current=true]:bg-[#eaf5ee]">
              {campaign.title || "Richiesta ai fornitori"}
            </Link>
          </li>)}
        </ul> : null}
        {selected ? <div className="space-y-2 rounded-lg bg-[#f4faf6] p-3 text-sm text-[#315c49]" data-testid="comm-cycle3-comparison-summary">
          <p className="font-semibold">{selected.campaign.title || "Richiesta ai fornitori"}</p>
          {preparation ? <p>La richiesta non è ancora partita.</p> :
            summary.state === "unavailable" ? <p>Riepilogo non disponibile per questa richiesta o per il tuo profilo.</p> :
            summary.state === "empty" ? <p>Nessuna offerta disponibile al confronto.</p> : <>
              <p>{summary.received} {summary.received === 1 ? "offerta ricevuta" : "offerte ricevute"} · {summary.comparable} complete e valide per il confronto al prezzo netto.</p>
              {summary.best ? <p><strong>Miglior totale netto materiale:</strong> {summary.best.supplier} · {formatOfferMoney(summary.best.netCents)}. IVA, trasporto e altri oneri non inclusi.</p> :
                <p>Nessuna migliore proposta indicata. {summaryReason}</p>}
            </>}
          <Link href={appRoutes.rfqHub.campaign(selected.campaign_id) + (preparation ? "" : "#confronto-offerte")}
            className="inline-flex min-h-11 items-center font-semibold underline !text-[#175640]">
            {preparation ? "Apri richiesta ai fornitori" : "Apri confronto completo RFQH5"}
          </Link>
        </div> : null}
      </section> : null}
      <CommercialCustomerOfferPanel rfqId={id} marginSource={selected && decision?.status === "ready" ? {
        campaignId:selected.campaign_id,
        offers:decision.offers.filter(isMarginSource).map(o=>({key:offerKey(o),label:offerLabel(o) + " · revisione " + o.revisionNo})),
      } : undefined} />
      <CommercialCustomerNegotiationWorkspace rfqId={id} />
    </div>
  );
}
