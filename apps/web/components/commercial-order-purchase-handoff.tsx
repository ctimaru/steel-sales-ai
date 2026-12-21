import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getWorkspaceContext } from "@/lib/workspace-context";
import { canWriteOffice } from "@/lib/office-profiles";
import { appRoutes } from "@/lib/routes";
import { hasConfirmedCustomerOrder, purchaseDraftLinkState } from "@/lib/comm-cycle3-order-handoff";
import { CommercialPurchaseLinkForm } from "@/components/commercial-purchase-link-form";

export async function CommercialOrderPurchaseHandoff({orderId}:{orderId:string}) {
  const context=await getWorkspaceContext();
  const db=await createClient();
  const org=context.organizationId;
  const {data:order,error}=await db.from("orders").select("id,rfq_id,status")
    .eq("organization_id",org).eq("id",orderId).maybeSingle();
  if (error || !order || !hasConfirmedCustomerOrder(order)) return null;
  const {data:links,error:linkError}=await db.from("comm_cycle3_customer_procurement_links")
    .select("campaign_id,buyer_rfq_campaigns!inner(id,title,status,organization_id,owner_user_id)")
    .eq("organization_id",org).eq("customer_rfq_id",order.rfq_id)
    .order("created_at",{ascending:false}).order("campaign_id",{ascending:false}).limit(25);
  if (linkError) return null;
  const campaigns=(links ?? []).flatMap(l=>{
    const c=Array.isArray(l.buyer_rfq_campaigns) ? l.buyer_rfq_campaigns[0] : l.buyer_rfq_campaigns;
    return c?.id===l.campaign_id && c.organization_id===org && c.status!=="cancelled" ? [c] : [];
  });
  const result=campaigns.length ? await db.from("buyer_purchase_order_drafts")
    .select("id,rfq_id,owner_user_id,po_draft_ref,status,commercial_order_id")
    .eq("organization_id",org).in("rfq_id",campaigns.map(c=>c.id)).order("po_draft_ref",{ascending:true}).limit(100) : null;
  const drafts=result?.data ?? [];
  const canWrite=canWriteOffice(context.role,context.businessRole,"purchasing");
  return <section data-testid="comm-cycle3-order-handoff" className="mt-4 space-y-3 rounded-xl border border-[#cfe3d7] bg-[#f7fbf8] p-4">
    <h2 className="text-sm font-bold text-[#173f35]">Ordina al fornitore</h2>
    <p className="text-xs text-[#52685b]">Apri la richiesta di acquisto o collega una bozza già preparata. L’emissione è un passaggio separato.</p>
    {!campaigns.length ? <Link href={appRoutes.commercial.rfq(order.rfq_id)} className="inline-flex min-h-11 items-center text-sm font-semibold underline !text-[#175640]">Apri la richiesta cliente e prepara l’acquisto</Link> : null}
    {result?.error ? <p role="status" className="text-sm text-[#52685b]">Bozze non verificabili in questo momento.</p> : null}
    {campaigns.map(c=>{
      const fromCampaign=drafts.filter(d=>d.rfq_id===c.id);
      const hasDraft=fromCampaign.some(d=>d.status!=="cancelled");
      const preparation=c.status==="draft" || c.status==="ready";
      return <article key={c.id} className="space-y-2 rounded-lg border border-[#dce8df] bg-white p-3">
        <h3 className="text-sm font-semibold text-[#173f35]">{c.title || "Richiesta ai fornitori"}</h3>
        <Link href={appRoutes.rfqHub.campaign(c.id)+(preparation ? "" : hasDraft ? "#ordine-fornitore" : "#rfqc1-advanced")}
          className="inline-flex min-h-11 items-center text-sm font-semibold underline !text-[#175640]">
          {hasDraft ? "Apri ordine fornitore RFQH9" : preparation ? "Apri richiesta ai fornitori" : "Apri aggiudicazione e ordini"}
        </Link>
        {fromCampaign.filter(d=>d.status!=="cancelled").map(d=>{
          const state=purchaseDraftLinkState(d,orderId);
          return <div key={d.id} className="space-y-1 border-t border-[#e2ebe5] pt-2">
            <p className="text-xs font-semibold text-[#315c49]">{d.po_draft_ref}{state==="linked" ? " · collegata a questo ordine" : state==="other" ? " · già collegata a un altro ordine" : ""}</p>
            {state==="linkable" && canWrite && d.owner_user_id===context.userId ?
              <CommercialPurchaseLinkForm orderId={orderId} draftId={d.id}/> : null}
          </div>;
        })}
      </article>;
    })}
  </section>;
}
