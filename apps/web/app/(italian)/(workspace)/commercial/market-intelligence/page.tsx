import { CommercialAnalysisSatelliteShell } from "@/components/commercial-analysis-satellite-shell";
import {
  MarketIntelligenceDashboard,
  MarketIntelligenceRefreshForm,
} from "@/app/(italian)/(workspace)/market-intelligence/page";

export default async function CommercialMarketIntelligencePage() {
  return (
    <CommercialAnalysisSatelliteShell
      title="Segnali di mercato"
      description="Indicatori esterni ufficiali per il contesto dei prezzi commerciali, separati dai prezzi interni in €/m o €/t."
      testId="commercial-analysis-satellite-market-intelligence"
      headerAside={<MarketIntelligenceRefreshForm />}
    >
      <MarketIntelligenceDashboard />
    </CommercialAnalysisSatelliteShell>
  );
}