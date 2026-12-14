/** UI-only, explicit and bounded commands. No supplier mutations or dispatch. */
export type CampaignDraftCommand =
  | {kind:"search";value:string;networkCompanyId?:string}
  | {kind:"message";value:string}
  | {kind:"deadline";value:string};
export type CampaignDocumentData={
  title:string;
  materials:readonly {id:string;description:string;detail:string}[]|null;
  recipients:readonly {id:string;name:string;email:string|null}[]|null;
};
export type SupplierDocumentState={
  rfqId:string;
  query:string;
  label:string;
  state:"loading"|"unavailable"|"ready";
  count:number|null;
  rows:readonly {key:string;name:string;country:string|null;reachable:boolean;checked:boolean;networkCompanyId?:string|null}[];
};
export type DispatchDocumentState={
  rfqId:string;
  message:string;
  deadline:string;
  busy:boolean;
};
export function parseCampaignDraftCommand(input:string,phase:"suppliers"|"review"):CampaignDraftCommand|null{
  const s=input.trim();
  if(phase==="suppliers"){
    const match=/^(?:cerca (?:il )?fornitore|cerca azienda|find supplier|search supplier)(?:\s*:\s*|\s+)([^\r\n\x00-\x1f]{2,120})$/i.exec(s);
    return match&&match[1].trim().length>=2?{kind:"search",value:match[1].trim()}:null;
  }
  const message=/^(?:messaggio|message|scrivi ai fornitori|imposta il messaggio|set message)\s*:\s*([\s\S]{1,4000})$/i.exec(s);
  if(message&&message[1].trim()&&!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(message[1]))
    return {kind:"message",value:message[1].trim()};
  const deadline=/^(?:scadenza|deadline)\s*:\s*(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})$/i.exec(s);
  if(!deadline)return null;
  const value=deadline[1]+"T"+deadline[2],d=new Date(value);
  if(!Number.isFinite(d.getTime()))return null;
  const pad=(n:number)=>String(n).padStart(2,"0");
  if(d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate())+"T"+pad(d.getHours())+":"+pad(d.getMinutes())!==value)return null;
  return {kind:"deadline",value};
}


/** Presentation-only bridge to the existing, authorized RFQ picker.
 * A company name is a search hint; the canonical Network ID is the filter.
 * Neither is a recipient authorization or a command to add/send. */
export function candidateContactSearch(company:{companyId:string;name:string}):Extract<CampaignDraftCommand,{kind:"search"}>|null{
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(company.companyId))return null;
  const name=company.name.trim();
  if(name.length<2||name.length>120||/[\r\n\x00-\x1f]/.test(name))return null;
  return {kind:"search",value:name,networkCompanyId:company.companyId};
}
