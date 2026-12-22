import "server-only";
import { canWriteOffice } from "@/lib/office-profiles";
import { getWorkspaceContext } from "@/lib/workspace-context";
import { createClient } from "@/lib/supabase/server";
import { guidedTubeMassKgM } from "@/lib/buyer-tube-guidance";
import { CUSTOMER_RFQ_UUID, customerRfqToDistinta } from "@/lib/comm-cycle3-distinta";

export async function loadCustomerRfqDistinta(rfqId: string) {
  const context = await getWorkspaceContext();
  if (typeof rfqId !== "string" || !CUSTOMER_RFQ_UUID.test(rfqId) || !canWriteOffice(context.role, context.businessRole, "purchasing"))
    return { ok:false as const, issue:"Richiesta non disponibile per il tuo profilo Acquisti." };
  const db = await createClient();
  const { data: request, error: requestError } = await db.from("rfqs").select("id")
    .eq("organization_id", context.organizationId).eq("id", rfqId).maybeSingle();
  if (requestError || !request) return { ok:false as const, issue:"Richiesta non disponibile." };
  // Only technical structured data; do not read company, price, contact, raw text or commercial notes.
  const { data: rows, error } = await db.from("rfq_lines")
    .select("id,requested_quantity,quantity_unit,requested_standard,requested_grade,canonical_product_key")
    .eq("organization_id", context.organizationId).eq("rfq_id", rfqId)
    .order("created_at", { ascending:true }).order("id", { ascending:true }).limit(501);
  if (error || !rows) return { ok:false as const, issue:"Non è stato possibile leggere gli articoli della richiesta." };
  return customerRfqToDistinta(rows, guidedTubeMassKgM);
}
