import { notFound } from "next/navigation";
import Link from "next/link";
import { getWorkspaceContext } from "@/lib/workspace-context";
import { canWriteOffice } from "@/lib/office-profiles";
import { createClient } from "@/lib/supabase/server";
import { appRoutes } from "@/lib/routes";
import { newRequestHref } from "@/lib/new-request-href";

import { OperationalEntityDetail } from "@/components/operational-entity-detail";
import { CommercialCustomerOfferPanel } from "@/components/commercial-customer-offer-panel";
import { CommercialCustomerNegotiationWorkspace } from "@/components/commercial-customer-negotiation-workspace";
import { getOperationalEntityData } from "@/lib/commercial-data";

export default async function RFQDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const entity = await getOperationalEntityData("rfq", id);

  if (!entity) notFound();
  const context = await getWorkspaceContext();
  const canPrepare = canWriteOffice(context.role, context.businessRole, "purchasing");

  const db = await createClient();
  const { data: links } = await db.from("comm_cycle3_customer_procurement_links")
    .select("campaign_id,buyer_rfq_campaigns(title)")
    .eq("organization_id", context.organizationId).eq("customer_rfq_id", id)
    .order("created_at", { ascending:false }).order("campaign_id", { ascending:false }).limit(25);
  const related = links ?? [];

  return (
    <div className="mx-auto max-w-6xl space-y-4 pb-8" data-testid="commercial-rfq-detail-stack">
      <OperationalEntityDetail entity={entity} presentation="commercial" />
      <section data-testid="comm-cycle3-procurement" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#cfe3d7] bg-[#f7fbf8] p-4">
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-[#173f35]">Approvvigionamento</h2>
          <p className="mt-1 text-xs text-[#52685b]">{canPrepare
            ? "Prepara la Distinta per cercare fornitori partendo dagli articoli richiesti dal cliente."
            : "L’Ufficio acquisti o la Direzione può preparare una richiesta ai fornitori."}</p>
        </div>
        {canPrepare ? <Link href={newRequestHref({ customerRfq:id })} className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-[#175640] px-4 text-sm font-semibold !text-white hover:bg-[#104632] sm:w-auto">Chiedi ai fornitori</Link> : null}
      </section>
      {related.length > 0 ? <section data-testid="comm-cycle3-linked-campaigns" className="space-y-2 rounded-xl border border-[#cfe3d7] bg-white p-4">
        <h2 className="text-sm font-bold text-[#173f35]">Ultime richieste ai fornitori collegate</h2>
        <ul className="space-y-1">
          {related.map((link) => {
            const campaign = Array.isArray(link.buyer_rfq_campaigns) ? link.buyer_rfq_campaigns[0] : link.buyer_rfq_campaigns;
            return <li key={link.campaign_id}><Link href={appRoutes.rfqHub.campaign(link.campaign_id)} className="inline-flex min-h-11 items-center text-sm font-semibold underline !text-[#175640]">{campaign?.title || "Apri richiesta ai fornitori"}</Link></li>;
          })}
        </ul>
      </section> : null}
      <CommercialCustomerOfferPanel rfqId={id} />
      <CommercialCustomerNegotiationWorkspace rfqId={id} />
    </div>
  );
}
