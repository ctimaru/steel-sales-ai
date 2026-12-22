import "server-only";
import { createClient } from "@/lib/supabase/server";
import { isIdentityUuid, parseIdentityReview } from "@/lib/company-identity-corrections";

export async function getIdentityCorrectionReview(org:string,company:string,cursor?:string){
  try{
    const supabase=await createClient();
    const {data,error}=await supabase.rpc("company_identity_b5b_list",{
      p_org:org,p_company:company,p_limit:10,p_before_id:isIdentityUuid(cursor)?cursor:null,
    });
    return error?null:parseIdentityReview(data);
  }catch{return null;}
}
