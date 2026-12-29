import { notFound } from "next/navigation";

import { Expert1RequestForm } from "@/components/expert1-request-form";
import { loadDistintaLinesForExpert } from "@/app/(workspace)/rfq-hub/price-requests/actions";
import { expert1ModuleEnabled } from "@/lib/expert1-server";
import type { Expert1LineInput } from "@/lib/expert1-price-request";
import { privateNoIndexRobots } from "@/lib/seo";
import { requireWorkspaceWriteRole } from "@/lib/workspace-context";
import { appRoutes } from "@/lib/routes";

export const dynamic = "force-dynamic";
export const metadata = { title: "Chiedi il prezzo a un esperto", robots: privateNoIndexRobots };

function mapDistintaLine(line: Record<string, unknown>): Expert1LineInput {
  const mode = String(line.quantity_mode ?? "");
  return {
    product_description: String(line.description ?? ""),
    standard_code: String(line.standard_code ?? ""),
    grade_code: String(line.grade_code ?? ""),
    finish_code: String(line.finish_code ?? ""),
    quantity: String(line.quantity ?? ""),
    quantity_unit: mode === "tonnes" ? "t" : mode === "meters" ? "m" : mode === "bars" ? "bars" : "",
    length_m: line.bar_length_m == null ? "" : String(line.bar_length_m),
    weight_kg_m: line.weight_kg_m == null ? "" : String(line.weight_kg_m),
    source_line_id: String(line.id ?? ""),
    notes: "",
  };
}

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
      initialLines = loaded.lines.map((line) => mapDistintaLine(line as Record<string, unknown>));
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
      <h1 className="text-xl font-extrabold text-[var(--brand-deep)]">
        {locale === "it" ? "Chiedi il prezzo a un esperto" : "Ask an expert for a price"}
      </h1>
      <Expert1RequestForm
        locale={locale}
        initialLines={initialLines}
        sourceKind={sourceKind}
        sourceDistintaId={params.distintaId}
        sourceLabel={params.distintaId ? "Distinta" : undefined}
      />
    </div>
  );
}
