import { CommercialAnalysisSatelliteShell } from "@/components/commercial-analysis-satellite-shell";

import { ExplorerWorkspace } from "@/app/(italian)/(workspace)/explorer/page";

export default async function CommercialExplorerPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <CommercialAnalysisSatelliteShell
      title="Commercial Explorer"
      description="Workspace operativo per prodotto, qualità, norma e ruolo. RFQ, offerte e ordini sono la fonte; lo storico resta evidenza e provenienza."
      testId="commercial-analysis-satellite-explorer"
    >
      <ExplorerWorkspace searchParams={searchParams} />
    </CommercialAnalysisSatelliteShell>
  );
}