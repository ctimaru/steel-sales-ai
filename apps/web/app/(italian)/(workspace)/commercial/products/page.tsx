import { CommercialAnalysisSatelliteShell } from "@/components/commercial-analysis-satellite-shell";
import { ProductsCatalogBody } from "@/app/(italian)/(workspace)/products/page";

export default async function CommercialProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  return (
    <CommercialAnalysisSatelliteShell
      title="Product 360"
      description="Un prodotto e tutta la sua storia: richieste, offerte, ordini, consegne, prezzi, quantità e documenti originali."
      testId="commercial-analysis-satellite-products"
    >
      <ProductsCatalogBody searchParams={searchParams} />
    </CommercialAnalysisSatelliteShell>
  );
}