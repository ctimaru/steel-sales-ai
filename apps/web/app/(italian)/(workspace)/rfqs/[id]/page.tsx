import { notFound } from "next/navigation";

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

  return (
    <div className="mx-auto max-w-6xl space-y-4 pb-8" data-testid="commercial-rfq-detail-stack">
      <OperationalEntityDetail entity={entity} presentation="commercial" />
      <CommercialCustomerOfferPanel rfqId={id} />
      <CommercialCustomerNegotiationWorkspace rfqId={id} />
    </div>
  );
}
