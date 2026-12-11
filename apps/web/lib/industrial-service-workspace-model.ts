/** UI-only validation; never a substitute for the guarded SQL API. */
import { priceServiceOffer, priceServiceRows, type ServiceLine, type ServiceOffer, type ServicePriceLine, type ServiceSource, type ServiceUnit } from "./industrial-service-quote.ts";

export type ServiceFormRow = { lineId: string; status: "unanswered" | "quoted" | "not_available"; quantity: string; rateEur: string };
export type SavedServiceDraft = { version: number; offer: ServiceOffer };
export function validateServiceRequest(source: ServiceSource, lines: readonly ServiceLine[]) {
  try {
    priceServiceOffer(source,{sourceSnapshotId:source.snapshotId,materialOwnership:"customer_supplied",lines},
      {currency:"EUR",responses:lines.map(l=>({lineId:l.id,status:"not_available"}))});
    return true;
  } catch { return false; }
}
export function initialServiceRows(lines: readonly ServicePriceLine[], saved: ServiceOffer | null): ServiceFormRow[] {
  return lines.map(line=>{
    const row=saved?.responses.find(r=>r.lineId===line.id);
    return row?.status==="quoted" ? {lineId:line.id,status:"quoted",quantity:row.quantity,rateEur:row.rateEur} :
      row?.status==="not_available" ? {lineId:line.id,status:"not_available",quantity:"",rateEur:""} :
      {lineId:line.id,status:"unanswered",quantity:"",rateEur:""};
  });
}
export function prepareServiceOffer(lines: readonly ServicePriceLine[], rows: readonly ServiceFormRow[]) {
  try {
    if(rows.length!==lines.length||new Set(rows.map(r=>r.lineId)).size!==rows.length) return null;
    const responses: ServiceOffer["responses"][number][]=[];
    for (const l of lines) {
      const row=rows.find(r=>r.lineId===l.id);
      if(!row||row.status==="unanswered") return null;
      responses.push(row.status==="not_available" ? {lineId:l.id,status:"not_available"} :
        {lineId:l.id,status:"quoted",unit:l.unit,quantity:row.quantity,rateEur:row.rateEur});
    }
    const offer: ServiceOffer={currency:"EUR",responses};
    return {offer,pricing:priceServiceRows(lines,offer)};
  } catch { return null; }
}
// Normalize only after exact decimal validation, without floating-point equality.
function decimalKey(v:string) {
  const [whole,fraction=""]=v.replace(",",".").split(".");
  return (whole.replace(/^0+(?=\d)/,"")||"0")+"."+fraction.replace(/0+$/,"");
}
export function serviceOfferKey(lines: readonly ServicePriceLine[], offer: ServiceOffer): string | null {
  try {
    priceServiceRows(lines,offer);
    return JSON.stringify([...offer.responses].sort((a,b)=>a.lineId.localeCompare(b.lineId)).map(r=>
      r.status==="not_available"?[r.lineId,r.status]:[r.lineId,r.status,r.unit,decimalKey(r.quantity),decimalKey(r.rateEur)]));
  } catch { return null; }
}
export function savedServiceOfferKey(lines: readonly ServicePriceLine[], offer: ServiceOffer | null, version: number, saved: SavedServiceDraft | null): string | null {
  if(!offer||!saved||!Number.isSafeInteger(version)||version<0||saved.version!==version)return null;
  const actual=serviceOfferKey(lines,offer),expected=serviceOfferKey(lines,saved.offer);
  return actual!==null&&actual===expected ? version+":"+actual : null;
}

/** Display only: retain exact canonical decimals in API payloads. */
export function serviceQuantityLabel(quantity:string,unit:ServiceUnit){
  const one=Number(quantity.replace(",", "."))===1;
  const names:Record<ServiceUnit,[string,string]>={piece:["pezzo","pezzi"],lot:["lotto","lotti"],hour:["ora","ore"],meter:["metro","metri"]};
  return quantity.replace(".",",")+" "+names[unit][one?0:1];
}
export function serviceCountLabel(count:number,singular:string,plural:string){return count+" "+(count===1?singular:plural);}
