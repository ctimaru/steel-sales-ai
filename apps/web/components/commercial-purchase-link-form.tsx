"use client";
import { useActionState } from "react";
import { linkCustomerOrderToPurchaseDraft } from "@/app/(italian)/(workspace)/commercial/cycle3-order-actions";

export function CommercialPurchaseLinkForm({orderId,draftId}:{orderId:string;draftId:string}) {
  const [state,action,pending]=useActionState(linkCustomerOrderToPurchaseDraft,{ok:false,message:""});
  return <form action={action} aria-busy={pending} className="space-y-1">
    <input type="hidden" name="order_id" value={orderId}/>
    <input type="hidden" name="draft_id" value={draftId}/>
    <button type="submit" disabled={pending || state.ok}
      className="inline-flex min-h-11 items-center rounded-lg border border-[#7a9585] bg-white px-3 text-sm font-semibold text-[#175640] disabled:opacity-60">
      {pending ? "Collego…" : "Collega questa bozza"}
    </button>
    {state.message ? <p role={state.ok ? "status" : "alert"} className="text-xs text-[#315c49]">{state.message}</p> : null}
  </form>;
}
