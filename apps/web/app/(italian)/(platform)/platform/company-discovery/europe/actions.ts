"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requirePlatformSuperadmin } from "@/lib/platform-admin";
import { createClient } from "@/lib/supabase/server";
import { operationRoute,parseOperationForm,receiptAccepted } from "@/lib/net-eu-engine1-operations";

export async function applyEuropeanDiscoveryOperation(form:FormData):Promise<void>{
  await requirePlatformSuperadmin();
  const request=parseOperationForm(form);
  if(!request)redirect(operationRoute+"?result=invalid#operations");
  let result="unavailable";
  let revision:number|undefined;
  try{
    const client=await createClient();
    const {data,error}=await client.rpc("net_eu_engine1_owner_operation",{p_request:request});
    if(error){
      const labels:Record<string,string>={"22023":"invalid","40001":"stale","55P03":"busy","42501":"denied","23505":"conflict","25001":"stale"};
      result=labels[error.code]??"unavailable";
    }else if(receiptAccepted(data,request)){
      result="recorded";revision=data.revision;
    }
  }catch{result="unavailable";}
  revalidatePath(operationRoute);
  redirect(operationRoute+"?result="+result+(revision===undefined?"":"&receipt="+revision)+"#operations");
}
