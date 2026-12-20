"use server";

import { revalidatePath } from "next/cache";

import { canWriteWorkspace } from "@/lib/access-policy";
import { officeWriteDenied } from "@/lib/office-profile-guard";
import { appRoutes } from "@/lib/routes";
import { createClient } from "@/lib/supabase/server";
import { getWorkspaceContext } from "@/lib/workspace-context";

import type { CycleActionState } from "./cycle-actions";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KINDS = ["note", "counter"] as const;

function friendly(message: string | undefined): string {
  const text = message ?? "";
  if (text.includes("office_profile_read_only")) {
    return "Il tuo profilo consulta le vendite in sola lettura: serve il profilo Ufficio commerciale.";
  }
  const match = text.match(/comm_cycle2d: ([^\n]+)/);
  if (match) return match[1].charAt(0).toUpperCase() + match[1].slice(1) + ".";
  if (text.includes("Could not find the function") || text.includes("comm_cycle2d_log")) {
    return "Registrazione note non ancora attiva sul database: la cronologia resta in sola lettura.";
  }
  return "Non è stato possibile salvare la voce. Riprova.";
}

/** COMM-CYCLE2.D — nota interna o controproposta sulla stessa tabella comm_deal_events. */
export async function applyNegotiationLogAction(_previous: CycleActionState, formData: FormData): Promise<CycleActionState> {
  const rfqId = String(formData.get("rfq_id") ?? "");
  const entryKind = String(formData.get("entry_kind") ?? "");
  const note = String(formData.get("note") ?? "").trim().slice(0, 500);
  const followUpRaw = String(formData.get("follow_up_at") ?? "").trim();
  const followUpAt = followUpRaw && /^\d{4}-\d{2}-\d{2}$/.test(followUpRaw) ? `${followUpRaw}T12:00:00Z` : null;

  if (!UUID.test(rfqId) || !(KINDS as readonly string[]).includes(entryKind) || !note) {
    return { status: "error", message: "Compila il testo della voce." };
  }

  const context = await getWorkspaceContext();
  if (!canWriteWorkspace(context.role)) return { status: "error", message: "Il tuo ruolo consulta senza modificare." };
  const denied = await officeWriteDenied("commercial");
  if (denied) return { status: "error", message: denied };

  const db = await createClient();
  const { error } = await db.rpc("comm_cycle2d_log", {
    p_organization_id: context.organizationId,
    p_rfq_id: rfqId,
    p_entry_kind: entryKind,
    p_note: note,
    p_follow_up_at: followUpAt,
  });
  if (error) return { status: "error", message: friendly(error.message) };

  revalidatePath(appRoutes.commercial.home);
  revalidatePath(appRoutes.commercial.rfq(rfqId));
  return {
    status: "done",
    message: entryKind === "counter" ? "Controproposta registrata." : "Nota interna registrata.",
  };
}