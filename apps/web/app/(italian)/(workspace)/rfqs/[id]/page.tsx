import { notFound } from "next/navigation";
import Link from "next/link";
import { getWorkspaceContext } from "@/lib/workspace-context";
import { canWriteOffice } from "@/lib/office-profiles";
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
      <CommercialCustomerOfferPanel rfqId={id} />
      <CommercialCustomerNegotiationWorkspace rfqId={id} />
    </div>
  );
}
