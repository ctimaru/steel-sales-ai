/** C.5.E.1 — recipient-scoped read model; no AI request, mutation or
 * buyer comparison. Source is the existing validated RFQ capability portal.
 * Never pass a buyer offer-decision object to this module. */
export type NegotiationTarget = {
  line_id:string; position:number; description:string; basis:"eur_t"|"eur_m";
  value:number|string; eur_t:number|string; eur_m:number|string;
};
export type NegotiationMessage = {
  id:string; sender_role:"buyer"|"supplier"|"system";
  message_type:"message"|"clarification"|"revision_request"|"counter_target"|"bafo_request"|"reminder"|"system";
  round_no:number; body:string; request_due_at:string|null; created_at:string;
  counter_targets:NegotiationTarget[];
};
export type SupplierNegotiationPayload = {
  valid?:boolean; exists?:boolean; thread_id?:string|null; status?:string;
  active_request_type?:"clarification"|"revision"|"counter_target"|"bafo"|null;
  request_due_at?:string|null; round_no?:number; reminder_count?:number;
  can_message?:boolean; messages?:NegotiationMessage[];
};
export type SupplierOwnQuote = {
  revision_no:number; status:string;
  lines:readonly {line_id:string;response_status:string;
    normalized_eur_t:number|string|null;normalized_eur_m:number|string|null}[];
};
type Basis="eur_t"|"eur_m";
type SharedRow={lineId:string;position:number;description:string;basis:Basis;
  requested:string;own:string|null;equivalent:string|null;relation:"lower"|"higher"|"equal"|"unknown"};
const kinds={clarification:"clarification",revision:"revision_request",counter_target:"counter_target",bafo:"bafo_request"} as const;
const statuses:Record<string,string>={open:"Aperta",awaiting_supplier:"In attesa della tua risposta",
  awaiting_buyer:"In attesa del buyer",bafo_requested:"Offerta finale richiesta",bafo_received:"Offerta finale ricevuta",
  closed:"Chiusa"};
const labels={clarification:"Chiarimento richiesto",revision:"Revisione richiesta",
  counter_target:"Counter target condiviso",bafo:"Best & Final Offer richiesta"} as const;
const quoteLabels:Record<string,string>={draft:"Bozza",submitted:"Inviata",declined:"Rifiutata",superseded:"Superata"};
const positive=(x:unknown):x is number=>typeof x==="number"&&Number.isSafeInteger(x)&&x>0;
const ownProp=(x:object,k:string)=>Object.prototype.hasOwnProperty.call(x,k);
function decimal(x:unknown):string|null{
  // Existing portal JSON uses bounded NUMERIC rates as strings or numbers.
  // Never interpret null, empty, NaN or a negative amount as zero.
  if(typeof x!=="number"&&typeof x!=="string")return null;
  if(typeof x==="number"&&(!Number.isFinite(x)||x<=0))return null;
  const s=String(x);
  if(!/^\d{1,12}(?:\.\d{1,6})?$/.test(s)||/^0+(?:\.0+)?$/.test(s))return null;
  const [whole,fraction=""]=s.split(".");
  return whole.replace(/^0+(?=\d)/,"")+"."+fraction.padEnd(6,"0");
}
function micros(x:string):bigint{return BigInt(x.replace(".",""));}
function display(x:string){const [whole,fraction]=x.split(".");return whole.replace(/\B(?=(\d{3})+(?!\d))/g,".")+(fraction?", "+fraction:"");}
export function formatSupplierRate(value:unknown){
  const n=decimal(value);
  return n?display(n).replace(", ",","):"—";
}
export function supplierMessageLabel(value:NegotiationMessage["message_type"]){
  const map:Record<string,string>={message:"Messaggio",clarification:"Chiarimento",revision_request:"Revisione",
    counter_target:"Controproposta",bafo_request:"Offerta finale",reminder:"Promemoria",system:"Aggiornamento"};
  return ownProp(map,value)?map[value]:"Messaggio";
}
export function buildSupplierNegotiationView(input:{negotiation:SupplierNegotiationPayload|null;portalCanRespond:boolean;
  quote:SupplierOwnQuote|null;requestedLineIds:readonly string[]}){
  const n=input.negotiation;
  const valid=n?.valid===true;
  const messages=valid&&Array.isArray(n.messages)?n.messages:[];
  const status=valid&&typeof n.status==="string"&&ownProp(statuses,n.status)?statuses[n.status]:"Non disponibile";
  const request=valid&&n.active_request_type&&ownProp(kinds,n.active_request_type)?n.active_request_type:null;
  const round=valid&&positive(n.round_no)?n.round_no:null;
  const matching=request&&round!==null?messages.filter(m=>m.sender_role==="buyer"&&m.message_type===kinds[request]&&m.round_no===round):[];
  // A reminder, old target or system revision event cannot become a new
  // actionable request. Ambiguous source is unavailable, not guessed.
  const active=matching.length===1?matching[0]:null;
  const canMessage=valid&&n?.can_message===true&&input.portalCanRespond&&n.status!=="closed";
  const canRevise=canMessage&&active!==null&&(request==="revision"||request==="counter_target"||request==="bafo")&&
    input.quote?.status==="submitted";
  const currentQuote=input.quote&&positive(input.quote.revision_no)?{revision:input.quote.revision_no,
    status:ownProp(quoteLabels,input.quote.status)?quoteLabels[input.quote.status]:"Non disponibile"}:null;
  const sourceIds=new Set(input.requestedLineIds),seen=new Set<string>();
  const targets:SharedRow[]=[];
  let inconsistent=false;
  for(const t of active&&Array.isArray(active.counter_targets)?active.counter_targets:[]){
    if(!sourceIds.has(t.line_id)||seen.has(t.line_id)||!positive(t.position)||(t.basis!=="eur_t"&&t.basis!=="eur_m")){
      inconsistent=true;continue;
    }
    const asked=decimal(t.value),same=decimal(t.basis==="eur_t"?t.eur_t:t.eur_m);
    if(!asked||asked!==same){inconsistent=true;continue;}
    seen.add(t.line_id);
    const candidates=input.quote?.lines.filter(x=>x.line_id===t.line_id&&x.response_status==="quoted")??[];
    const ownRate=candidates.length===1?decimal(t.basis==="eur_t"?candidates[0].normalized_eur_t:candidates[0].normalized_eur_m):null;
    const eq=decimal(t.basis==="eur_t"?t.eur_m:t.eur_t);
    const relation=ownRate===null?"unknown":micros(asked)<micros(ownRate)?"lower":micros(asked)>micros(ownRate)?"higher":"equal";
    targets.push({lineId:t.line_id,position:t.position,description:t.description,basis:t.basis,
      requested:formatSupplierRate(asked),own:ownRate?formatSupplierRate(ownRate):null,equivalent:eq?formatSupplierRate(eq):null,relation});
  }
  if(request==="counter_target"&&(!active||!targets.length))inconsistent=true;
  const safeTargets=inconsistent?[]:targets.sort((a,b)=>a.position-b.position);
  return {valid,messages,status,request,requestLabel:request?labels[request]:null,active,
    dueAt:valid?n.request_due_at??null:null,round,
    canMessage,canRevise:canRevise&&!inconsistent,currentQuote,targets:safeTargets,inconsistent};
}
