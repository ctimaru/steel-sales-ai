import { notFound } from "next/navigation";

import { OperationalEntityDetail } from "@/components/operational-entity-detail";
import { CommercialCustomerOfferPanel } from "@/components/commercial-customer-offer-panel";
import { CommercialSalesCyclePanel } from "@/components/commercial-sales-cycle-panel";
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
    <>
      <CommercialSalesCyclePanel rfqId={id} />
      <CommercialCustomerOfferPanel rfqId={id} />
      <OperationalEntityDetail entity={entity} />
    </>
  );
}
