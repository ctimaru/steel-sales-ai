"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { canAdministerCompany } from "@/lib/access-policy";
import { appRoutes } from "@/lib/routes";
import { canChangeSalesRdoAssignee, salesRdoInput, salesRdoUuid } from "@/lib/sales-rdo-intake";
import { canManageSalesRdo, salesRdoPeople } from "@/lib/sales-rdo-team";
import { createClient } from "@/lib/supabase/server";
import { getWorkspaceContext } from "@/lib/workspace-context";

export type SalesRdoActionState = { error?: string; notice?: string };
const denied = { error: "Il tuo profilo può consultare Vendite ma non modificare le RdO." };
const inactive = ["closed_won", "closed_lost", "cancelled"];

export async function registerSalesRdo(_previous: SalesRdoActionState, form: FormData): Promise<SalesRdoActionState> {
  const ctx = await getWorkspaceContext();
  if (!canManageSalesRdo(ctx)) return denied;
  const input = salesRdoInput(form);
  if (!input) return { error: "Verifica cliente, oggetto, canale e descrizione." };

  const db = await createClient();
  const [{ data: company, error: companyError }, people] = await Promise.all([
    db.from("companies").select("id").eq("organization_id", ctx.organizationId).eq("id", input.companyId).maybeSingle(),
    input.assignee && input.assignee !== ctx.userId ? salesRdoPeople(db, ctx) : Promise.resolve([]),
  ]);
  if (companyError || !company) return { error: "Il cliente non è disponibile in questa azienda." };
  if (input.assignee && input.assignee !== ctx.userId && !people.some(person => person.id === input.assignee)) {
    return { error: "L’assegnatario non è più disponibile per Vendite." };
  }

  const record = {
    id: input.id, organization_id: ctx.organizationId, owner_id: ctx.userId, created_by_user_id: ctx.userId,
    company_id: company.id, deal_label: input.title, notes: input.notes,
    assigned_to_user_id: input.assignee, status: "new", requested_at: new Date().toISOString(),
  };
  const { data, error } = await db.from("rfqs").insert(record).select("id").single();
  if (error?.code === "23505") {
    // Same form twice: reopen only that exact record; never overwrite another request.
    const replay = await db.from("rfqs").select("id").eq("organization_id", ctx.organizationId)
      .eq("created_by_user_id", ctx.userId).eq("company_id", company.id).eq("deal_label", input.title)
      .eq("notes", input.notes).eq("id", input.id).maybeSingle();
    if (replay.data?.id === input.id) redirect(appRoutes.commercial.rfq(input.id));
  }
  if (error || data?.id !== input.id) return { error: "Salvataggio non confermato. Controlla la lista prima di riprovare." };
  revalidatePath(appRoutes.commercial.home);
  redirect(appRoutes.commercial.rfq(input.id));
}

export async function assignSalesRdo(_previous: SalesRdoActionState, form: FormData): Promise<SalesRdoActionState> {
  const ctx = await getWorkspaceContext();
  if (!canManageSalesRdo(ctx)) return denied;
  const id = form.get("rfq_id"), expected = form.get("expected_assignee"), assignee = form.get("assignee");
  if (!salesRdoUuid(id) || !(expected === "" || salesRdoUuid(expected)) || !(assignee === "" || salesRdoUuid(assignee))) {
    return { error: "Dati di assegnazione non validi." };
  }
  const db = await createClient();
  const { data: current, error } = await db.from("rfqs").select("id,status,assigned_to_user_id")
    .eq("id", id).eq("organization_id", ctx.organizationId).maybeSingle();
  if (error || !current || inactive.includes(current.status)) return { error: "La RdO non è disponibile per l’assegnazione." };
  const before = current.assigned_to_user_id as string | null;
  const next = assignee || null;
  if (before !== (expected || null)) return { error: "L’assegnazione è cambiata. Ricarica la pagina." };
  if (!canChangeSalesRdoAssignee({ admin: canAdministerCompany(ctx.role), actorId: ctx.userId, assignedTo: before, nextAssignee: next })) {
    return { error: "Per riassegnare la RdO a un collega serve la Direzione aziendale." };
  }
  if (next && next !== ctx.userId && !(await salesRdoPeople(db, ctx)).some(person => person.id === next)) {
    return { error: "L’assegnatario non è più disponibile per Vendite." };
  }
  let update = db.from("rfqs").update({ assigned_to_user_id: next }).eq("organization_id", ctx.organizationId)
    .eq("id", id).eq("status", current.status);
  // Compare-and-swap prevents two colleagues taking the same request at once.
  update = before === null ? update.is("assigned_to_user_id", null) : update.eq("assigned_to_user_id", before);
  const result = await update.select("id").maybeSingle();
  if (result.error || result.data?.id !== id) return { error: "Assegnazione non salvata. Ricarica e verifica lo stato." };
  revalidatePath(appRoutes.commercial.home);
  revalidatePath(appRoutes.commercial.rfq(id));
  return { notice: next ? "Assegnazione salvata." : "RdO lasciata da assegnare." };
}
