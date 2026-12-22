import { notFound } from "next/navigation";

import { CommercialOrderPurchaseHandoff } from "@/components/commercial-order-purchase-handoff";
import { OperationalEntityDetail } from "@/components/operational-entity-detail";
import { getOperationalEntityData } from "@/lib/commercial-data";

export default async function OrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const entity = await getOperationalEntityData("order", id);

  if (!entity) notFound();

  return (
    <div className="mx-auto max-w-6xl pb-8">
      <OperationalEntityDetail entity={entity} presentation="commercial" />
      <CommercialOrderPurchaseHandoff orderId={id}/>
    </div>
  );
}
