import Link from "next/link";
import { notFound } from "next/navigation";

import { Expert1RequestForm } from "@/components/expert1-request-form";
import { loadDistintaLinesForExpert } from "@/app/(workspace)/rfq-hub/price-requests/actions";
import { expert1ModuleEnabled } from "@/lib/expert1-server";
import { mapSavedDistintaLineToExpert } from "@/lib/expert1-distinta-bridge";
import type { Expert1LineInput } from "@/lib/expert1-price-request";
import { privateNoIndexRobots } from "@/lib/seo";
import { requireWorkspaceWriteRole } from "@/lib/workspace-context";
import { appRoutes } from "@/lib/routes";

export const dynamic = "force-dynamic";
export const metadata = { title: "Chiedi una valutazione", robots: privateNoIndexRobots };

export default async function Expert1NewRequestPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireWorkspaceWriteRole(appRoutes.rfqHub.home);
  if (!(await expert1ModuleEnabled())) notFound();
  const params = await searchParams;
  const locale = params.lang === "en" ? "en" : "it";
  let initialLines: Expert1LineInput[] | undefined;
  let sourceKind = params.source ?? "direct";
  if (params.distintaId) {
    const loaded = await loadDistintaLinesForExpert(params.distintaId);
    if (loaded) {
      initialLines = loaded.lines.map((line) => mapSavedDistintaLineToExpert(line as { id: string } & Record<string, unknown>));
      sourceKind = "distinta";
    }
  } else if (params.product) {
    initialLines = [{
      product_description: params.product,
      dimensions: params.dimensions ?? "",
      thickness: params.thickness ?? "",
      standard_code: params.standard ?? "",
      grade_code: params.grade ?? "",
      quantity: params.quantity ?? "",
      quantity_unit: (params.unit as Expert1LineInput["quantity_unit"]) || "",
      length_m: params.length ?? "",
      weight_kg_m: params.kgm ?? "",
      geometry: params.geometry ?? "",
    }];
    sourceKind = params.source ?? "calculator";
  }

  return (
    <div className="space-y-4 pb-10">
      <p className="text-xs font-semibold text-[var(--text-secondary)]">
        <Link href={params.distintaId ? appRoutes.rfqHub.savedDistinta(params.distintaId) : appRoutes.rfqHub.createDistinta} className="underline">
          {locale === "it" ? "Apri la Distinta" : "Open the bill"}
        </Link>
        {locale === "it" ? " — la valutazione resta sul documento originale." : " — the valuation stays on the original bill."}
      </p>
      <h1 className="text-xl font-extrabold text-[var(--brand-deep)]">
        {locale === "it" ? "Chiedi una valutazione" : "Ask for a valuation"}
      </h1>
      <Expert1RequestForm
        locale={locale}
        initialLines={initialLines}
        sourceKind={sourceKind}
        sourceDistintaId={params.distintaId}
        sourceLabel={params.distintaId ? "Distinta" : undefined}
        lockedFromDistinta={Boolean(params.distintaId && initialLines?.length)}
      />
    </div>
  );
}
