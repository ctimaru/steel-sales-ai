"use server";

import { revalidatePath } from "next/cache";
import { requireWorkspaceAdmin } from "@/lib/workspace-context";
import { getManagedNetworkCompany } from "@/lib/network";
import { createClient } from "@/lib/supabase/server";
import { isIdentityUuid, isIdentityField, identityReason, type IdentityActionState } from "@/lib/company-identity-corrections";

export async function identityCorrectionAction(_previous:IdentityActionState,form:FormData):Promise<IdentityActionState>{
  const context=await requireWorkspaceAdmin();
  const managed=await getManagedNetworkCompany();
  const company=form.get("company"),key=form.get("request_key"),operation=form.get("operation");
  if(!managed||managed.organization_id!==context.organizationId||managed.network_company_id!==company||
     !isIdentityUuid(company)||!isIdentityUuid(key))return {status:"error",message:"Accesso al profilo o richiesta non disponibile."};
  const scope={p_org:context.organizationId,p_company:company};
  let rpc:string,params:Record<string,unknown>;
  if(operation==="submit"){
    const field=form.get("field"),value=form.get("proposed"),old=form.get("expected_old"),kind=form.get("source_kind"),url=form.get("source_url"),note=form.get("note");
    if(!isIdentityField(field)||typeof value!=="string"||value.trim().length<2||value.trim().length>(field==="legal_name"?255:128)||
       typeof old!=="string"||old.length>255||!["owner_declaration","first_party_reference"].includes(String(kind))||
       typeof url!=="string"||url.length>500||typeof note!=="string"||note.length>400)
       return {status:"error",message:"Controlla i valori e la provenienza della correzione."};
    rpc="company_identity_b23_submit";
    params={...scope,p_request_key:key,p_field:field,p_expected_old:form.get("expected_null")==="true"?null:old,
      p_new:value,p_source_kind:kind,p_source_url:url.trim()||null,p_note:note.trim()||null};
  }else if(operation==="decide"){
    const id=form.get("correction"),decision=form.get("decision"),note=form.get("note");
    if(!isIdentityUuid(id)||!["owner_supported","owner_disputed","owner_withdrawn"].includes(String(decision))||
      typeof note!=="string"||note.trim().length<12||note.trim().length>400)
      return {status:"error",message:"Indica la decisione e una motivazione di almeno 12 caratteri."};
    rpc="company_identity_b23_decide";params={...scope,p_correction:id,p_event_key:key,p_decision:decision,p_note:note};
  }else if(operation==="refresh"){
    const id=form.get("correction");
    if(!isIdentityUuid(id))return {status:"error",message:"Proposta non disponibile."};
    rpc="company_identity_b5b_request";params={...scope,p_correction:id,p_request:key};
  }else{return {status:"error",message:"Operazione non disponibile."};}
  try{
    const supabase=await createClient();
    const {data,error}=await supabase.rpc(rpc,params);
    if(error){
      if(error.code==="42501")return {status:"error",message:"L’autorizzazione al profilo non è più attiva."};
      if(error.code==="40001")return {status:"error",message:"I dati sono cambiati. Aggiorna il profilo e verifica il valore precedente."};
      if(error.code==="54000")return {status:"error",message:"Limite giornaliero raggiunto."};
      return {status:"error",message:"Operazione non registrata. Controlla se esiste già una proposta aperta o aggiorna il profilo."};
    }
    if(!data||typeof data!=="object")return {status:"error",message:"Ricevuta non disponibile. Controlla lo storico prima di riprovare."};
    if(operation==="refresh"){
      if(data.contract!=="company-identity-b5b-request-v1")return {status:"error",message:"Ricevuta non confermata."};
      if(data.status==="held")return {status:"held",message:identityReason[String(data.reason)]??"La proposta non è idonea alla verifica diretta."};
      if(!["requested","historical_receipt"].includes(data.status)||!isIdentityUuid(data.request_id))return {status:"error",message:"Ricevuta non confermata."};
      revalidatePath("/network/manage");
      return {status:"success",message:data.status==="requested"?"Richiesta registrata. Nessuna verifica esterna è stata ancora eseguita.":"Richiesta già registrata. Consulta lo storico."};
    }
    if(data.contract!=="company-identity-b23-v1"||!isIdentityUuid(data.correction_id)||!isIdentityUuid(data.event_id))
      return {status:"error",message:"Ricevuta non confermata. Controlla lo storico."};
    revalidatePath("/network/manage");
    return {status:"success",message:operation==="submit"?"Proposta registrata. I dati pubblici non sono stati modificati.":"Decisione registrata nello storico."};
  }catch{return {status:"error",message:"Impossibile confermare l’operazione. Controlla lo storico prima di riprovare."};}
}
