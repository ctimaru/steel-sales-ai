import { CommercialAnalysisSatelliteShell } from "@/components/commercial-analysis-satellite-shell";
import { PriceIntelligenceForm } from "@/components/price-intelligence-form";

export default function CommercialPriceIntelligencePage() {
  return (
    <CommercialAnalysisSatelliteShell
      title="Storico prezzi"
      description="Cerca l'ultimo prezzo realmente offerto e lo storico per qualità e dimensioni, con provenienza fino alla trattativa e al testo sorgente."
      testId="commercial-analysis-satellite-price-intelligence"
    >
      <PriceIntelligenceForm />
    </CommercialAnalysisSatelliteShell>
  );
}