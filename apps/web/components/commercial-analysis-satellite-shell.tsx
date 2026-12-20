import type { ReactNode } from "react";

import { CommercialSectionHeader } from "@/components/commercial-section-header";
import { appRoutes } from "@/lib/routes";

/** Contenitore premium per le pagine satellite dell’hub Analisi (solo presentazione). */
export function CommercialAnalysisSatelliteShell({
  title,
  description,
  children,
  testId,
  headerAside,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  testId: string;
  headerAside?: ReactNode;
}) {
  return (
    <div className="mx-auto max-w-6xl space-y-4 pb-8" data-testid={testId}>
      <div className="space-y-3">
        <CommercialSectionHeader
          kicker="Ufficio commerciale · Analisi"
          title={title}
          description={description}
          backHref={appRoutes.commercial.analysis}
          backLabel="← Hub analisi"
        />
        {headerAside ? <div className="px-1 sm:px-2">{headerAside}</div> : null}
      </div>
      {children}
    </div>
  );
}