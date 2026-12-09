"use server";

import {prepareLocalTrustedRfqReview,confirmLocalTrustedRfqReview,type LocalTrustedReview} from "@/lib/rfqh3-local-review.server";

export async function prepareTrustedBuyerRfqReview(input:{rfqId:string;dueAt:string|null;buyerMessage:string|null;expectedSupplierIds:string[]}):Promise<{ok:true;review:LocalTrustedReview}|{ok:false;error:string}>{
  try{return {ok:true,review:await prepareLocalTrustedRfqReview(input)};}
  catch{return {ok:false,error:"Impossibile preparare una revisione verificata. Aggiorna la RFQ e controlla i destinatari."};}
}
export async function confirmTrustedBuyerRfqReview(operationId:string,revision:string):Promise<{ok:true;status:string}|{ok:false;error:string}>{
  try{return {ok:true,status:await confirmLocalTrustedRfqReview(operationId,revision)};}
  catch{return {ok:false,error:"La conferma non è più valida o l'esito non è verificabile. Aggiorna la RFQ prima di riprovare."};}
}
