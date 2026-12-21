"use server";

import { revalidatePath } from "next/cache";
import { canWriteOffice } from "@/lib/office-profiles";
import { officeWriteDenied } from "@/lib/office-profile-guard";
import { createClient } from "@/lib/supabase/server";
import { getWorkspaceContext } from "@/lib/workspace-context";
import { appRoutes } from "@/lib/routes";
import { CUSTOMER_RFQ_UUID } from "@/lib/comm-cycle3-distinta";
import { hasConfirmedCustomerOrder } from "@/lib/comm-cycle3-order-handoff";

export type PurchaseLinkState = { ok:boolean; message:string };
const denied = { ok:false, message:"Collegamento non disponibile. Verifica che l’ordine sia confermato e la bozza ancora libera." };

export async function linkCustomerOrderToPurchaseDraft(_previous:PurchaseLinkState, form:FormData):Promise<PurchaseLinkState> {
  const orderId=form.get("order_id"), draftId=form.get("draft_id");
  if (typeof orderId !== "string" || typeof draftId !== "string" ||
      !CUSTOMER_RFQ_UUID.test(orderId) || !CUSTOMER_RFQ_UUID.test(draftId)) return denied;
  const context=await getWorkspaceContext();
  if (!canWriteOffice(context.role,context.businessRole,"purchasing") || await officeWriteDenied("purchasing")) return denied;
  const db=await createClient();
  const org=context.organizationId;
  const [{data:order,error:orderError},{data:draft,error:draftError}]=await Promise.all([
    db.from("orders").select("id,rfq_id,status").eq("organization_id",org).eq("id",orderId).maybeSingle(),
    db.from("buyer_purchase_order_drafts").select("id,rfq_id,owner_user_id")
      .eq("organization_id",org).eq("id",draftId).maybeSingle(),
  ]);
  if (orderError || draftError || !order || !hasConfirmedCustomerOrder(order) || !draft || draft.owner_user_id !== context.userId) return denied;
  const {data:link,error:linkError}=await db.from("comm_cycle3_customer_procurement_links")
    .select("campaign_id").eq("organization_id",org).eq("customer_rfq_id",order.rfq_id).eq("campaign_id",draft.rfq_id).maybeSingle();
  if (linkError || !link) return denied;
  // Canonical RPC rechecks scope, state and collision in the transaction and writes the audit event.
  const {data,error}=await db.rpc("comm_cycle3_link_customer_order",{p_po_draft_id:draftId,p_order_id:orderId});
  if (error || data?.po_draft_id !== draftId || data?.commercial_order_id !== orderId) return denied;
  revalidatePath(appRoutes.commercial.order(orderId));
  revalidatePath(appRoutes.rfqHub.campaign(draft.rfq_id));
  return {ok:true,message:"Bozza collegata all’ordine cliente. Nessun ordine fornitore emesso o inviato."};
}
