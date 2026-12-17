"use server";

import {commercialPreviewMode} from "@/lib/super-ai1-e1b2-staging-mode";
import {prepareStagingCommercialPreview,type CommercialPreviewInput,type TrustedCommercialPreview} from "@/lib/rfqh3-commercial-preview.server";
import {prepareStagingTrustedRfqReview,confirmStagingTrustedRfqReview,type TrustedStagingReview} from "@/lib/rfqh3-staging-review.server";

export async function prepareTrustedBuyerRfqReview(input:{rfqId:string;dueAt:string|null;buyerMessage:string|null;expectedSupplierIds:string[]}):Promise<{ok:true;review:TrustedStagingReview}|{ok:false;error:string}>{
  try{if(commercialPreviewMode())throw Error("TCI_PREVIEW_ONLY");return {ok:true,review:await prepareStagingTrustedRfqReview(input)};}
  catch{return {ok:false,error:"Impossibile preparare una revisione verificata. Aggiorna la RFQ e controlla i destinatari."};}
}
export async function confirmTrustedBuyerRfqReview(operationId:string,revision:string):Promise<{ok:true;status:string}|{ok:false;error:string}>{
  try{if(commercialPreviewMode())throw Error("TCI_PREVIEW_ONLY");return {ok:true,status:await confirmStagingTrustedRfqReview(operationId,revision)};}
  catch{return {ok:false,error:"La conferma non è più valida o l'esito non è verificabile. Aggiorna la RFQ prima di riprovare."};}
}

export async function prepareCommercialBuyerRfqPreview(input:CommercialPreviewInput):Promise<{ok:true;preview:TrustedCommercialPreview}|{ok:false;error:string}>{
  try{return {ok:true,preview:await prepareStagingCommercialPreview(input)};}
  catch(error){
    // Report only a fixed category. Never expose raw database errors, input,
    // identifiers, addresses, tokens or secrets to the browser or CI log.
    const allowed=["TCI_PREVIEW_DISABLED","TCI_PREVIEW_INPUT","TCI_PREVIEW_AUTH","TCI_PREVIEW_RPC_DENIED",
      "TCI_PREVIEW_REJECTED","TCI_PREVIEW_PROJECTION","TCI_PREVIEW_SIZE"];
    const code=error instanceof Error&&allowed.includes(error.message)?error.message:"TCI_PREVIEW_ACTION";
    return {ok:false,error:"Anteprima non disponibile. Verifica sessione, autorizzazione temporanea e destinatari. Nessuna richiesta è stata inviata. ("+code+")"};
  }
}
