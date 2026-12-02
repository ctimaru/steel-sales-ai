import "server-only";
import { createClient } from "@/lib/supabase/server";
import { networkLabelIt } from "@/lib/network-taxonomy-it";
import type { WorkspaceContext } from "@/lib/workspace-context";
import { getSavedNetworkCompanies } from "@/lib/network";
import { decodeBuyerIndex,decodeBuyerDetail,decodeServiceCandidates,decodeProcessorInbox,decodeProcessorDetail,serviceId,type BuyerServiceWorkspace,type ProcessorServiceWorkspace } from "@/lib/industrial-service-api-model";
export function industrialServiceLocalPreview(){
 return process.env.INDUSTRIAL_SERVICE_LOCAL_PREVIEW==="1"&&process.env.VERCEL!=="1"
   &&process.env.NEXT_PUBLIC_SUPABASE_URL==="http://127.0.0.1:54321"
   &&process.env.NEXT_PUBLIC_SITE_URL==="http://127.0.0.1:3000";
}
export async function readBuyerServiceWorkspace(ctx:WorkspaceContext,snapshotId:string,requestId?:string|null):Promise<BuyerServiceWorkspace>{
 if(!industrialServiceLocalPreview()||!serviceId(snapshotId))throw new Error("Service preview unavailable");
 const db=await createClient();
 const index=await db.rpc("ags_service_buyer_index",{p_org:ctx.organizationId,p_snapshot:snapshotId});
 if(index.error)throw new Error("Service index unavailable");
 const decoded=decodeBuyerIndex(index.data);
 const result:BuyerServiceWorkspace={...decoded,capabilities:decoded.capabilities.map(c=>({...c,label:networkLabelIt(c.key,c.label)})),detail:null,candidates:[],candidatesAvailable:false};
 const selected=requestId===undefined?decoded.requests[0]?.id:requestId;
 if(!selected)return result;
 if(!decoded.requests.some(r=>r.id===selected))throw new Error("Service request unavailable in current workspace");
 const detail=await db.rpc("ags_service_buyer_read",{p_id:selected});
 if(detail.error)throw new Error("Service request unavailable");
 result.detail=decodeBuyerDetail(detail.data);
 if(result.detail.id!==selected||result.detail.sourceSnapshotId!==snapshotId)throw new Error("Service source mismatch");
 // Resolve only the already authorized recipient IDs against the current private shortlist.
 if(result.detail.status==="released"&&result.detail.recipients.length){
   const saved=await getSavedNetworkCompanies(ctx.organizationId).catch(()=>[]);
   const names=new Map(saved.filter(x=>x.company?.publication_status==="published").map(x=>[x.network_company_id,x.company.trading_name?.trim()||x.company.legal_name]));
   result.detail.recipients=result.detail.recipients.map(r=>({...r,companyName:names.get(r.companyId)||undefined}));
 }
 if(result.detail.status==="draft"&&!decoded.archived){
   const eligible=await db.rpc("ags_service_candidates",{p_org:ctx.organizationId,p_request:selected});
   if(!eligible.error){result.candidates=decodeServiceCandidates(eligible.data);result.candidatesAvailable=true;}
 }
 return result;
}
export async function readProcessorServiceWorkspace(ctx:WorkspaceContext,recipientId?:string):Promise<ProcessorServiceWorkspace>{
 if(!industrialServiceLocalPreview())throw new Error("Service preview unavailable");
 const db=await createClient();
 const index=await db.rpc("ags_service_processor_index",{p_org:ctx.organizationId});
 if(index.error)throw new Error("Service inbox unavailable");
 const inbox=decodeProcessorInbox(index.data);
 if(!recipientId)return {inbox,detail:null};
 if(!inbox.some(r=>r.id===recipientId))throw new Error("Service request unavailable in current workspace");
 const result=await db.rpc("ags_service_processor_read",{p_recipient:recipientId});
 if(result.error)throw new Error("Service invitation unavailable");
 const detail=decodeProcessorDetail(result.data);
 if(detail.recipientId!==recipientId||detail.requestId!==inbox.find(r=>r.id===recipientId)?.requestId)throw new Error("Service invitation mismatch");
 return {inbox,detail};
}
