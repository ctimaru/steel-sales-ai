"use server";

import { revalidatePath } from "next/cache";

import { requirePlatformConsoleContext } from "@/lib/platform-admin";
import { expert1ModuleEnabled, expert1Rpc } from "@/lib/expert1-server";
import {
  lineAmount,
  previewHash,
  validateResponseDraft,
  type Expert1RecommendationInput,
  type Expert1ResponseLineInput,
} from "@/lib/expert1-price-request";
import { appRoutes } from "@/lib/routes";

export type Expert1StaffResult = { ok: true } | { ok: false; error: string };

async function requireExpertConsole() {
  const context = await requirePlatformConsoleContext();
  if (!(await expert1ModuleEnabled())) throw new Error("module disabled");
  const allowed =
    context.is_platform_owner ||
    context.permissions.includes("price_requests.queue") ||
    context.permissions.includes("price_requests.work");
  if (!allowed) throw new Error("not authorized");
  return context;
}

function fail(error: unknown): Expert1StaffResult {
  const message = error instanceof Error ? error.message : "";
  if (message.includes("module disabled")) return { ok: false, error: "Modulo disattivato." };
  if (message.includes("Version conflict") || message.includes("40001")) {
    return { ok: false, error: "La pratica è stata aggiornata. Ricarica prima di continuare." };
  }
  if (message.includes("not found") || message.includes("Not authorized") || message.includes("42501")) {
    return { ok: false, error: "Accesso non disponibile per questa pratica." };
  }
  return { ok: false, error: "Operazione non riuscita. I dati della bozza restano disponibili." };
}

export async function takeExpert1Request(id: string, version: number, key: string): Promise<Expert1StaffResult> {
  try {
    await requireExpertConsole();
    await expert1Rpc("expert1_take_request", {
      p_id: id, p_expected_version: version, p_idempotency_key: key,
    });
    revalidatePath(appRoutes.platform.priceRequest(id));
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function assignExpert1Request(
  id: string, assignee: string, assignmentVersion: number, key: string,
): Promise<Expert1StaffResult> {
  try {
    const context = await requireExpertConsole();
    if (!context.is_platform_owner) return { ok: false, error: "Solo il titolare può assegnare." };
    await expert1Rpc("expert1_assign_request", {
      p_id: id,
      p_assignee: assignee,
      p_expected_assignment_version: assignmentVersion,
      p_idempotency_key: key,
    });
    revalidatePath(appRoutes.platform.priceRequest(id));
    revalidatePath(appRoutes.platform.priceRequests);
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function sendExpert1StaffMessage(
  id: string, body: string, visibility: "requester" | "internal", key: string,
): Promise<Expert1StaffResult> {
  try {
    await requireExpertConsole();
    await expert1Rpc("expert1_staff_message", {
      p_id: id, p_body: body, p_visibility: visibility, p_idempotency_key: key,
    });
    revalidatePath(appRoutes.platform.priceRequest(id));
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function saveExpert1Draft(id: string, payload: unknown): Promise<Expert1StaffResult> {
  try {
    await requireExpertConsole();
    await expert1Rpc("expert1_save_draft", {
      p_id: id, p_payload: payload, p_preview_hash: previewHash(payload),
    });
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function sendExpert1Response(input: {
  id: string;
  version: number;
  key: string;
  previewConfirmed: boolean;
  preview_hash: string;
  requestLines: Array<{
    id: string;
    quantity: string | number;
    quantity_unit: string;
    length_m?: string | number | null;
    weight_kg_m?: string | number | null;
  }>;
  lines: Expert1ResponseLineInput[];
  recommendations: Expert1RecommendationInput[];
}): Promise<Expert1StaffResult> {
  try {
    await requireExpertConsole();
    if (!input.previewConfirmed) return { ok: false, error: "Apri l'anteprima identica alla vista cliente prima di inviare." };
    const errors = validateResponseDraft({ lines: input.lines, recommendations: input.recommendations });
    if (errors.length) return { ok: false, error: errors[0] };

    const computed = input.lines.map((line) => {
      const source = input.requestLines.find((row) => row.id === line.request_line_id);
      const min = line.valuation_kind === "deepen" ? null : lineAmount({
        quantity: source?.quantity ?? "",
        quantity_unit: source?.quantity_unit ?? "",
        length_m: source?.length_m,
        weight_kg_m: source?.weight_kg_m,
        price: line.price_min,
        price_unit: line.price_unit,
      });
      const maxPrice = line.valuation_kind === "range" ? line.price_max : line.price_min;
      const max = line.valuation_kind === "deepen" ? null : lineAmount({
        quantity: source?.quantity ?? "",
        quantity_unit: source?.quantity_unit ?? "",
        length_m: source?.length_m,
        weight_kg_m: source?.weight_kg_m,
        price: maxPrice,
        price_unit: line.price_unit,
      });
      return {
        ...line,
        price_max: line.valuation_kind === "point" ? line.price_min : line.price_max,
        weight_kg: min?.weightKg ?? null,
        amount_min: min?.amount ?? null,
        amount_max: max?.amount ?? null,
        conversion_note: min?.conversion ?? max?.conversion ?? null,
      };
    });

    const payload = {
      preview_hash: input.preview_hash,
      lines: computed,
      recommendations: input.recommendations,
    };
    if (previewHash({ lines: input.lines, recommendations: input.recommendations }) !== input.preview_hash) {
      return { ok: false, error: "Le modifiche successive richiedono una nuova anteprima." };
    }

    await expert1Rpc("expert1_send_response", {
      p_id: input.id,
      p_payload: payload,
      p_preview_hash: input.preview_hash,
      p_expected_version: input.version,
      p_idempotency_key: input.key,
    });
    revalidatePath(appRoutes.platform.priceRequest(input.id));
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function searchExpert1Companies(query: string) {
  await requireExpertConsole();
  return expert1Rpc<Array<{ id: string; name: string; country_code: string }>>(
    "expert1_search_published_companies",
    { p_query: query },
  );
}

export async function setExpert1ModuleEnabled(enabled: boolean, reason: string): Promise<Expert1StaffResult> {
  try {
    const context = await requirePlatformConsoleContext();
    if (!context.is_platform_owner) return { ok: false, error: "Solo il titolare può attivare il modulo." };
    await expert1Rpc("expert1_set_module_enabled", { p_enabled: enabled, p_reason: reason });
    revalidatePath(appRoutes.platform.priceRequests);
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}
