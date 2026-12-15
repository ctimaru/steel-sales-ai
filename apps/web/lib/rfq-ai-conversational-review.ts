import {calculateBuyerDistintaLine} from "@/lib/buyer-distinta";
import type {RfqAiLineCandidate,RfqAiRawLine} from "@/lib/rfq-ai-intake-contract";
import {parseCommercialRfqLineCorrection,type CommercialRfqCorrectionResult} from "@/lib/commercial-rfq-line-correction";

export type ReviewLocale="it"|"en";
type ReviewField="standard"|"grade"|"quantity"|"quantityUnit"|"lengthMm"|"thicknessMm";
export type ReviewQuestion={index:number;candidateId:string;field:ReviewField;it:string;en:string;options?:readonly {it:string;en:string;reply:string}[]};

/** Shared human review gate, identical to the existing reviewer. */
export function canConfirmRfqAiCandidate(row:RfqAiLineCandidate):boolean{
  return row.sourceIntent === "buyer_request" &&
    row.sourceExcerpt.length > 0 &&
    row.issues.every((issue) => issue.severity !== "error") &&
    Boolean(row.proposedLine.standard && row.proposedLine.grade) &&
    calculateBuyerDistintaLine(row.proposedLine).complete;
}

const absent=(v:unknown)=>v===null||v===undefined||String(v).trim()==="";
const hasIssue=(row:RfqAiLineCandidate,...codes:RfqAiLineCandidate["issues"][number]["code"][])=>row.issues.some(x=>codes.includes(x.code));
const units=[
  {it:"Barre",en:"Bars",reply:"barre"},
  {it:"Metri",en:"Metres",reply:"metri"},
  {it:"Tonnellate",en:"Tonnes",reply:"tonnellate"}
] as const;

/** Exactly one active field and row. Never invent or copy a technical value. */
export function nextRfqReviewQuestion(candidates:readonly RfqAiLineCandidate[],rawById:Record<string,RfqAiRawLine>):ReviewQuestion|null{
  for(const [index,row] of candidates.entries()){
    if(canConfirmRfqAiCandidate(row)||row.sourceIntent!=="buyer_request"||!row.sourceExcerpt||
      hasIssue(row,"invalid_source","untrusted_document_intent","untrusted_item_role")||
      row.issues.some(i=>i.code==="parser_validation"&&i.severity==="error"))continue;
    const raw=rawById[row.candidateId]??{};
    const common={index,candidateId:row.candidateId};
    if(absent(raw.thicknessMm)&&(!absent(raw.outerDiameterMm)||(!absent(raw.widthMm)&&!absent(raw.heightMm))))
      return {...common,field:"thicknessMm",it:"Qual è lo spessore in millimetri?",en:"What is the wall thickness in millimetres?"};
    if(hasIssue(row,"missing_dimensions","ambiguous_geometry","invalid_geometry"))continue;
    if(hasIssue(row,"missing_standard","unsupported_standard"))
      return {...common,field:"standard",it:"Quale norma di produzione desideri?",en:"Which manufacturing standard do you need?",options:[
        {it:"EN 10219",en:"EN 10219",reply:"EN 10219"},{it:"EN 10210",en:"EN 10210",reply:"EN 10210"}]};
    if(hasIssue(row,"missing_grade"))
      return {...common,field:"grade",it:"Quale qualità di acciaio desideri?",en:"Which steel grade do you need?"};
    if(hasIssue(row,"missing_quantity","invalid_quantity"))
      return {...common,field:"quantity",it:hasIssue(row,"unsupported_quantity_unit")?"Quanta quantità ti serve? Indica anche l'unità, ad esempio 40 barre.":"Quanta quantità ti serve?",en:hasIssue(row,"unsupported_quantity_unit")?"How much do you need? Include the unit, for example 40 bars.":"How much do you need?"};
    if(hasIssue(row,"unsupported_quantity_unit")&&!absent(raw.quantity))
      return {...common,field:"quantityUnit",it:"La quantità è in barre, metri o tonnellate?",en:"Is the quantity in bars, metres or tonnes?",options:units};
    if(hasIssue(row,"missing_bar_length","invalid_bar_length"))
      return {...common,field:"lengthMm",it:"Quanto è lunga ogni barra, in metri?",en:"How long is each bar, in metres?"};
  }
  return null;
}
const UNIT=/^(?:barr[ae]|pezz[oi]|pz|tub[oi]|tubes?|pcs|bars?|pieces?|metri|metro|metres?|meters?|m|tonnellate|tonnellata|tonnes?|t)$/i;
const number=/^\d{1,6}(?:[.,]\d{1,3})?$/;
const toItUnit=(s:string)=>/^(?:bars?|pieces?)$/i.test(s)?"barre":/^(?:metres?|meters?)$/i.test(s)?"metri":/^tonnes?$/i.test(s)?"tonnellate":s;
const unitFor=(mode:RfqAiLineCandidate["proposedLine"]["quantityMode"])=>mode==="bars"?"barre":mode==="meters"?"metri":"tonnellate";

/** Contextual bare replies are admitted only for the active question. The
 * existing correction parser still validates numbers, limits and units. */
export function parseRfqReviewReply(message:string,candidates:readonly RfqAiLineCandidate[],rawById:Record<string,RfqAiRawLine>):CommercialRfqCorrectionResult|null{
  if(message.length>240||/[\r\n\x00-\x1f]/.test(message))return null;
  const question=nextRfqReviewQuestion(candidates,rawById);
  if(!question)return null;
  const s=message.trim().replace(/[.!?]$/,"").trim().replace(/\s+/g," ");
  const row=candidates[question.index];
  let command:string|null=null;
  if(question.field==="standard"&&/^(?:EN\s*)?102(?:10|19)$/i.test(s))command="norma EN "+s.replace(/^EN\s*/i,"");
  if(question.field==="grade"&&/^S?(?:235|275|355|420|460)(?:(?:JR|J0|J2|K2)H?|NH|NLH?|MH|MLH?|H)?$/i.test(s))command="qualità "+(s.toUpperCase().startsWith("S")?s:"S"+s);
  if(question.field==="lengthMm"&&/^\d{1,6}(?:[.,]\d{1,3})?\s*(?:m|metr[io]|metres?|meters?)?$/i.test(s))
    command="lunghezza "+s.replace(/\s*(?:m|metr[io]|metres?|meters?)$/i,"")+" m";
  if(question.field==="thicknessMm"&&/^\d{1,6}(?:[.,]\d{1,3})?\s*(?:mm|millimetr[io]|millimetres?|millimeters?)?$/i.test(s))
    command="spessore "+s.replace(/\s*(?:mm|millimetr[io]|millimetres?|millimeters?)$/i,"")+" mm";
  if(question.field==="quantity"){
    const match=/^(\d{1,6}(?:[.,]\d{1,3})?)\s*([a-z]+)$/i.exec(s);
    if(match&&UNIT.test(match[2]))command=match[1]+" "+toItUnit(match[2]);
    else if(number.test(s)&&!hasIssue(row,"unsupported_quantity_unit"))command=s+" "+unitFor(row.proposedLine.quantityMode);
  }
  if(question.field==="quantityUnit"&&UNIT.test(s)){
    const q=String(rawById[row.candidateId]?.quantity??"").trim();
    if(number.test(q))command=q+" "+toItUnit(s);
  }
  return command===null?null:parseCommercialRfqLineCorrection("riga "+(question.index+1)+": "+command,candidates.length);
}
