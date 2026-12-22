"use server";

import {getWorkspaceContext} from "@/lib/workspace-context";
import {billingDb} from "@/lib/netpro-billing-reconcile.server";

import {netProBillingEnabled} from "@/lib/netpro-billing-stripe.server";

export type CheckoutConfirmResult={
  status:"active"|"pending"|"not_found"|"unavailable";paidUntil?:string;
};

/** This is not a success signal. It only observes the webhook-confirmed local billing state. */
export async function confirmNetworkProCheckout(sessionId:string):Promise<CheckoutConfirmResult>{
  if(!netProBillingEnabled())return {status:"unavailable"};
  if(typeof sessionId!=="string"||!/^cs_[A-Za-z0-9_]{8,150}$/.test(sessionId))
    return {status:"not_found"};
  const context=await getWorkspaceContext();
  if(context.role!=="admin"||context.onboardingStatus==="suspended")return {status:"not_found"};
  try{
    const {data,error}=await billingDb().from("network_pro_checkout_intents")
      .select("status,paid_until")
      .eq("stripe_checkout_session_id",sessionId)
      .eq("organization_id",context.organizationId)
      .eq("created_by",context.userId)
      .maybeSingle();
    if(error||!data)return {status:"not_found"};
    return data.status==="paid"&&typeof data.paid_until==="string"&&Date.parse(data.paid_until)>Date.now()
      ?{status:"active",paidUntil:data.paid_until}
      :{status:"pending"};
  }catch{
    return {status:"unavailable"};
  }
}
