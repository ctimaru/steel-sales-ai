"use server";
import { createClient } from "@/lib/supabase/server";
import { getWorkspaceContext } from "@/lib/workspace-context";
import { canWriteOffice } from "@/lib/office-profiles";
import { industrialServicePreviewEnabled,readBuyerServiceWorkspace,readProcessorServiceWorkspace } from "@/lib/industrial-service-server";
import { serviceId,type BuyerServiceWorkspace,type ProcessorServiceWorkspace,type ServiceActionResult } from "@/lib/industrial-service-api-model";
import type { ServiceLine,ServiceOffer } from "@/lib/industrial-service-quote";
const bad=(message="Operazione non eseguita. Verifica accesso e stato della richiesta."): {ok:false;message:string}=>({ok:false,message});
function payloadBounded(value:unknown,limit:number){return JSON.stringify(value).length<=limit;}
export async function loadServiceBuyer(snapshotId:string,requestId:string|null):Promise<ServiceActionResult<BuyerServiceWorkspace>>{
 if(!industrialServicePreviewEnabled())return bad();
 const ctx=await getWorkspaceContext();
 try{return {ok:true,value:await readBuyerServiceWorkspace(ctx,snapshotId,requestId)};}catch{return bad();}
}
export async function createServiceBuyer(snapshotId:string,requestId:string,lines:ServiceLine[]):Promise<ServiceActionResult<BuyerServiceWorkspace>>{
 if(!industrialServicePreviewEnabled()||!serviceId(snapshotId)||!serviceId(requestId)||!Array.isArray(lines)||lines.length<1||lines.length>200||!payloadBounded(lines,120000))return bad();
 const ctx=await getWorkspaceContext();
 if(!canWriteOffice(ctx.role,ctx.businessRole,"purchasing"))return bad("Ufficio acquisti: sola lettura.");
 try{
  const current=await readBuyerServiceWorkspace(ctx,snapshotId,null);
  if(current.archived)return bad("Ripristina prima la distinta archiviata.");
  if(current.requests.some(x=>x.id===requestId))return {ok:true,value:await readBuyerServiceWorkspace(ctx,snapshotId,requestId)};
  const db=await createClient();const r=await db.rpc("ags_service_create",{p_id:requestId,p_snapshot:snapshotId,p_lines:lines});
  if(r.error||r.data!==requestId)return bad();
  return {ok:true,value:await readBuyerServiceWorkspace(ctx,snapshotId,requestId)};
 }catch{return bad();}
}
export async function releaseServiceBuyer(snapshotId:string,requestId:string,ids:string[],confirmed:boolean):Promise<ServiceActionResult<BuyerServiceWorkspace>>{
 if(!industrialServicePreviewEnabled()||!serviceId(requestId)||confirmed!==true||!Array.isArray(ids)||ids.length<1||ids.length>10||new Set(ids).size!==ids.length||!ids.every(serviceId))return bad();
 const ctx=await getWorkspaceContext();
 if(!canWriteOffice(ctx.role,ctx.businessRole,"purchasing"))return bad("Ufficio acquisti: sola lettura.");
 try{
  const current=await readBuyerServiceWorkspace(ctx,snapshotId,requestId);
  if(current.archived||current.detail?.status!=="draft"||!current.candidatesAvailable||!ids.every(id=>current.candidates.some(c=>c.id===id)))return bad("Destinatari non più disponibili: aggiorna la selezione.");
  const db=await createClient();const r=await db.rpc("ags_service_release",{p_id:requestId,p_company_ids:ids,p_confirmed:true});
  if(r.error||r.data!==ids.length)return bad();
  return {ok:true,value:await readBuyerServiceWorkspace(ctx,snapshotId,requestId)};
 }catch{return bad();}
}
export async function revokeServiceBuyer(snapshotId:string,requestId:string,recipientId:string,confirmed:boolean):Promise<ServiceActionResult<BuyerServiceWorkspace>>{
 if(!industrialServicePreviewEnabled()||!serviceId(requestId)||!serviceId(recipientId)||confirmed!==true)return bad();
 const ctx=await getWorkspaceContext();
 if(!canWriteOffice(ctx.role,ctx.businessRole,"purchasing"))return bad();
 try{
  const current=await readBuyerServiceWorkspace(ctx,snapshotId,requestId);
  if(!current.detail?.recipients.some(r=>r.id===recipientId&&!r.revoked))return bad();
  const db=await createClient();const r=await db.rpc("ags_service_revoke",{p_request:requestId,p_recipient:recipientId});
  if(r.error||r.data!==true)return bad();
  return {ok:true,value:await readBuyerServiceWorkspace(ctx,snapshotId,requestId)};
 }catch{return bad();}
}
export async function loadServiceProcessor(recipientId:string):Promise<ServiceActionResult<ProcessorServiceWorkspace>>{
 if(!industrialServicePreviewEnabled()||!serviceId(recipientId))return bad();
 const ctx=await getWorkspaceContext();
 try{return {ok:true,value:await readProcessorServiceWorkspace(ctx,recipientId)};}catch{return bad();}
}
export async function saveServiceProcessor(recipientId:string,offer:ServiceOffer,expectedVersion:number):Promise<ServiceActionResult<ProcessorServiceWorkspace>>{
 if(!industrialServicePreviewEnabled()||!serviceId(recipientId)||!Number.isSafeInteger(expectedVersion)||expectedVersion<0||!offer||!payloadBounded(offer,120000))return bad();
 const ctx=await getWorkspaceContext();
 if(!canWriteOffice(ctx.role,ctx.businessRole,"commercial"))return bad("Ufficio commerciale: sola lettura.");
 try{
  const current=await readProcessorServiceWorkspace(ctx,recipientId);
  if(current.detail?.version!==expectedVersion)return bad("La bozza è cambiata. Riapri la richiesta.");
  const db=await createClient();const r=await db.rpc("ags_service_save",{p_recipient:recipientId,p_offer:offer,p_expected_version:expectedVersion});
  if(r.error)return bad(r.error.code==="40001"?"La bozza è cambiata. Riapri la richiesta.":undefined);
  return {ok:true,value:await readProcessorServiceWorkspace(ctx,recipientId)};
 }catch{return bad();}
}
export async function submitServiceProcessor(recipientId:string,expectedVersion:number,confirmed:boolean):Promise<ServiceActionResult<ProcessorServiceWorkspace>>{
 if(!industrialServicePreviewEnabled()||!serviceId(recipientId)||!Number.isSafeInteger(expectedVersion)||expectedVersion<0||confirmed!==true)return bad();
 const ctx=await getWorkspaceContext();
 if(!canWriteOffice(ctx.role,ctx.businessRole,"commercial"))return bad();
 try{
  const current=await readProcessorServiceWorkspace(ctx,recipientId);
  if(!current.detail||current.detail.version!==expectedVersion||!current.detail.savedDraft)return bad("La bozza salvata non è più attuale.");
  const db=await createClient();const r=await db.rpc("ags_service_submit",{p_recipient:recipientId,p_expected_version:expectedVersion,p_confirmed:true});
  if(r.error)return bad();
  return {ok:true,value:await readProcessorServiceWorkspace(ctx,recipientId)};
 }catch{return bad();}
}
