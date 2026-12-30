"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { expert1ModuleEnabled, expert1Rpc } from "@/lib/expert1-server";
import {
  detectAmbiguities,
  previewHash,
  validateRequestDraft,
  type Expert1LineInput,
} from "@/lib/expert1-price-request";
import { appRoutes } from "@/lib/routes";
import { requireWorkspaceWriteRole } from "@/lib/workspace-context";
import { createClient } from "@/lib/supabase/server";

export type Expert1ActionResult = { ok: true; id?: string; public_code?: string } | { ok: false; error: string };

function fail(error: unknown): Expert1ActionResult {
  const message = error instanceof Error ? error.message : "Operazione non riuscita";
  if (message.includes("module disabled")) return { ok: false, error: "Il modulo richieste di prezzo non è attivo." };
  return { ok: false, error: "Operazione non riuscita. Riprova senza perdere i dati inseriti." };
}

export async function createExpert1Request(form: {
  destination_mode: "delivery" | "pickup";
  destination_place: string;
  purpose?: string;
  notes?: string;
  needed_by?: string;
  source_kind: string;
  source_distinta_id?: string;
  source_label?: string;
  lines: Expert1LineInput[];
  idempotency_key: string;
  confirmed: boolean;
}): Promise<Expert1ActionResult> {
  await requireWorkspaceWriteRole(appRoutes.rfqHub.home);
  if (!(await expert1ModuleEnabled())) return { ok: false, error: "Il modulo richieste di prezzo non è attivo." };
  if (!form.confirmed) return { ok: false, error: "Conferma esplicita richiesta prima dell'invio." };
  const errors = validateRequestDraft(form);
  if (errors.length) return { ok: false, error: errors[0] };

  const payload = {
    destination_mode: form.destination_mode,
    destination_place: form.destination_place.trim(),
    purpose: form.purpose?.trim() || null,
    notes: form.notes?.trim() || null,
    needed_by: form.needed_by || null,
    source_kind: form.source_kind,
    source_distinta_id: form.source_distinta_id || null,
    source_label: form.source_label || null,
    lines: form.lines.map((line) => ({
      product_description: line.product_description.trim(),
      geometry: line.geometry?.trim() || null,
      dimensions: line.dimensions?.trim() || null,
      thickness: line.thickness?.trim() || null,
      standard_code: line.standard_code?.trim() || null,
      grade_code: line.grade_code?.trim() || null,
      finish_code: line.finish_code?.trim() || null,
      length_m: line.length_m || null,
      quantity: line.quantity,
      quantity_unit: line.quantity_unit,
      weight_kg_m: line.weight_kg_m || null,
      source_line_id: line.source_line_id || null,
      ambiguities: detectAmbiguities(line),
    })),
  };

  try {
    const result = await expert1Rpc<{ id: string; public_code: string }>("expert1_create_request", {
      p_payload: payload,
      p_idempotency_key: form.idempotency_key,
    });
    revalidatePath(appRoutes.rfqHub.priceRequests);
    if (form.source_distinta_id) revalidatePath(appRoutes.rfqHub.savedDistinta(form.source_distinta_id));
    return { ok: true, id: result.id, public_code: result.public_code };
  } catch (error) {
    return fail(error);
  }
}

export async function addExpert1Clarification(id: string, body: string, idempotencyKey: string): Promise<Expert1ActionResult> {
  await requireWorkspaceWriteRole(appRoutes.rfqHub.home);
  if (!(await expert1ModuleEnabled())) return { ok: false, error: "Il modulo richieste di prezzo non è attivo." };
  try {
    await expert1Rpc("expert1_add_clarification", {
      p_id: id,
      p_body: body,
      p_idempotency_key: idempotencyKey,
    });
    revalidatePath(appRoutes.rfqHub.priceRequest(id));
    return { ok: true, id };
  } catch (error) {
    return fail(error);
  }
}

export async function closeExpert1Request(id: string, idempotencyKey: string): Promise<Expert1ActionResult> {
  await requireWorkspaceWriteRole(appRoutes.rfqHub.home);
  try {
    await expert1Rpc("expert1_close_request", { p_id: id, p_idempotency_key: idempotencyKey });
    revalidatePath(appRoutes.rfqHub.priceRequest(id));
    return { ok: true, id };
  } catch (error) {
    return fail(error);
  }
}

export async function loadDistintaLinesForExpert(distintaId: string) {
  const context = await requireWorkspaceWriteRole(appRoutes.rfqHub.home);
  const supabase = await createClient();
  const { data: snapshot } = await supabase
    .from("buyer_distintas")
    .select("id,title,organization_id")
    .eq("id", distintaId)
    .eq("organization_id", context.organizationId)
    .maybeSingle();
  if (!snapshot) return null;
  const { data: lines } = await supabase
    .from("buyer_distinta_lines")
    .select("id,line_position,description,standard_code,grade_code,finish_code,quantity_mode,quantity,bar_length_m,weight_kg_m,note")
    .eq("distinta_id", snapshot.id)
    .order("line_position", { ascending: true })
    .limit(200);
  return { snapshot, lines: lines ?? [] };
}

export async function loadExpert1ForDistinta(distintaId: string) {
  if (!(await expert1ModuleEnabled())) return [];
  const listed = await expert1Rpc<Array<Record<string, unknown>>>("expert1_list_my_requests").catch(() => []);
  const details = await Promise.all(
    listed.slice(0, 25).map((item) =>
      expert1Rpc<Record<string, unknown>>("expert1_get_my_request", { p_id: String(item.id) }).catch(() => null),
    ),
  );
  return details.filter((item): item is Record<string, unknown> =>
    Boolean(item && String(item.source_distinta_id ?? "") === distintaId),
  );
}

export async function goToCreatedRequest(id: string) {
  redirect(appRoutes.rfqHub.priceRequest(id));
}

export { previewHash };
