import type {BuyerDistintaDraftLine} from "./buyer-distinta";

/** Only the material fields of an already authenticated, owner-bound snapshot.
 * No contact, price, notes, technical inference or writes. The caller must
 * establish that the saved bill is complete as a snapshot before projecting. */
type SavedLine={
  id:unknown;description:unknown;standard_code:unknown;grade_code:unknown;
  quantity_mode:unknown;quantity:unknown;bar_length_m:unknown;
};
export function projectSavedCampaignCoverage(rows:readonly SavedLine[]):BuyerDistintaDraftLine[]|null{
  const result:BuyerDistintaDraftLine[]=[];
  const seen=new Set<string>();
  const stringValue=(v:unknown)=>typeof v==="string"?v:v===null?"":null;
  const numericValue=(v:unknown)=>typeof v==="string"?v:typeof v==="number"&&Number.isFinite(v)?String(v):v===null?"":null;
  for(const row of rows){
    if(typeof row.id!=="string"||!row.id||seen.has(row.id))return null;
    const mode=row.quantity_mode;
    if(mode!=="bars"&&mode!=="meters"&&mode!=="tonnes")return null;
    const description=stringValue(row.description),standard=stringValue(row.standard_code),grade=stringValue(row.grade_code);
    const quantity=numericValue(row.quantity),barLengthM=numericValue(row.bar_length_m);
    if(description===null||standard===null||grade===null||quantity===null||barLengthM===null)return null;
    seen.add(row.id);
    result.push({id:row.id,description,standard,grade,quantityMode:mode,quantity,
      barLengthM:mode==="bars"?barLengthM:"",finish:"",weightKgM:"",targetEurT:"",note:""});
  }
  return result;
}
