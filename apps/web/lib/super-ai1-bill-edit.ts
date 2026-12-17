import {calculateBuyerDistintaLine,calculateBuyerDistintaTotals,type BuyerDistintaDraftLine,type BuyerQuantityMode} from "./buyer-distinta";
import {normalizeCoverageDraft,projectCoverageDraft,type CoverageLocale} from "./super-ai1-chat-coverage-input";
import {parseReasoningRequest,estimateRequest} from "./super-ai1-industrial-reasoning";

/** UX2.A.4 — Local draft proposals only. No provider, network, save or dispatch. */
export type BillEditCommand =
  | {kind:"quantity";row:number;amount:string;unit:BuyerQuantityMode|null}
  | {kind:"thickness";row:number;amount:string}
  | {kind:"remove";row:number}
  | {kind:"double"}
  | {kind:"summary"}
  | {kind:"confirm"}
  | {kind:"cancel"};
type BillMutation = Extract<BillEditCommand,{kind:"quantity"|"thickness"|"remove"|"double"}>;
type Totals = ReturnType<typeof calculateBuyerDistintaTotals> & {rowCount:number;complete:boolean};
export type BillEditReview = {
  revision:string;
  rows:BuyerDistintaDraftLine[];
  changes:Array<{index:number;before:BuyerDistintaDraftLine;after:BuyerDistintaDraftLine|null}>;
  before:Totals;
  after:Totals;
};
export type BillEditResult = {ok:true;review:BillEditReview}|{ok:false;reason:"empty"|"row"|"amount"|"unit"|"geometry"|"incomplete"|"unchanged"};
const ordinal:Record<string,number>={primo:1,prima:1,secondo:2,seconda:2,terzo:3,terza:3,quarto:4,quarta:4,quinto:5,quinta:5,sesto:6,sesta:6,settimo:7,settima:7,ottavo:8,ottava:8,nono:9,nona:9,decimo:10,decima:10,first:1,second:2,third:3,fourth:4,fifth:5,sixth:6,seventh:7,eighth:8,ninth:9,tenth:10};
const ROW = "(?:(?:riga|articolo|tubo|row|line|item)\\s+([1-9]\\d{0,2})|(" + Object.keys(ordinal).join("|") + ")\\s+(?:articolo|tubo|riga|item|tube|row|line))";
const NUMBER="(\\d{1,8}(?:[.,]\\d{1,3})?)";
const UNITS="(barr[ae]|pezz[oi]|pz|tub[oi]|tubes?|pcs|metri|metro|m|tonnellate|tonnellata|t|bars?|pieces?|metres?|meters?|tonnes?)";
const quantity=new RegExp("^(?:porta|imposta|cambia|modifica|aumenta|riduci|set|change) (?:la |the )?(?:quantita|quantity) (?:della |del |di |dell'|of |for )?(?:il |la |the )?"+ROW+" (?:a|ad|to) "+NUMBER+"(?:\\s*"+UNITS+")?$","i");
const wall=new RegExp("^(?:porta|imposta|cambia|modifica|set|change) (?:lo |il |the )?(?:spessore|(?:wall )?thickness) (?:della |del |di |dell'|of |for )?(?:il |la |the )?"+ROW+" (?:a|ad|to) "+NUMBER+"\\s*(?:mm|millimetri|millimeters|millimetres)$","i");
const remove=new RegExp("^(?:elimina|rimuovi|cancella|remove|delete) (?:il |la |the )?"+ROW+"$","i");
const rowOf=(m:RegExpExecArray)=>m[1]?Number(m[1]):ordinal[m[2]];
const unitOf=(s:string):BuyerQuantityMode=>/^(?:m|metr[io]|metres?|meters?)$/.test(s)?"meters":/^(?:t|tonnellat[ea]|tonnes?)$/.test(s)?"tonnes":"bars";

export function parseBillEditCommand(message:string):BillEditCommand|null {
  if(message.length>240||/[\r\n\x00-\x1f]/.test(message))return null;
  const s=message.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[’‘]/g,"'").trim().replace(/[.!?]+$/,"").trim().replace(/\s+/g," ");
  if(/^(?:conferma (?:la )?modifica|applica (?:la )?modifica|confirm edit|apply edit)$/.test(s))return {kind:"confirm"};
  if(/^(?:annulla (?:la )?modifica|scarta (?:la )?modifica|cancel edit|discard edit)$/.test(s))return {kind:"cancel"};
  if(/^(?:raddoppia (?:tutte le |le )?quantita|double (?:all |the )?quantities)$/.test(s))return {kind:"double"};
  if(/^(?:quanto pesa(?: adesso| ora)?(?: la)? distinta|qual e il peso(?: totale)? della distinta|peso totale(?: della distinta)?|how much does the bill weigh(?: now)?|total (?:bill )?weight)$/.test(s))return {kind:"summary"};
  let m=quantity.exec(s);
  if(m)return {kind:"quantity",row:rowOf(m),amount:m[3],unit:m[4]?unitOf(m[4]):null};
  m=wall.exec(s);
  if(m)return {kind:"thickness",row:rowOf(m),amount:m[3]};
  m=remove.exec(s);
  return m?{kind:"remove",row:rowOf(m)}:null;
}
export function billEditRevision(lines:readonly BuyerDistintaDraftLine[],locale:CoverageLocale):string {
  return JSON.stringify([locale,lines]);
}
export function billEditTotals(lines:readonly BuyerDistintaDraftLine[]):Totals {
  const calculated=lines.map(calculateBuyerDistintaLine);
  const totals=calculateBuyerDistintaTotals(calculated);
  return {...totals,rowCount:lines.length,complete:calculated.every(x=>x.complete&&x.meters!==null&&x.tonnes!==null&&Number.isFinite(x.meters)&&Number.isFinite(x.tonnes))&&Number.isFinite(totals.totalMeters)&&Number.isFinite(totals.totalTonnes)};
}
const limits:Record<BuyerQuantityMode,number>={bars:1000000,meters:10000000,tonnes:100000};
function amount(value:string):number|null{
  const s=value.trim();
  if(!/^\d{1,8}(?:[.,]\d{1,3})?$/.test(s)||/^[1-9]\d{0,2}[.,]\d{3}$/.test(s))return null;
  const n=Number(s.replace(",","."));
  return Number.isFinite(n)&&n>0?n:null;
}
function quantityValid(value:number,unit:BuyerQuantityMode){
  return Number.isFinite(value)&&value>0&&value<=limits[unit]&&(unit!=="bars"||Number.isSafeInteger(value));
}
function quantityText(n:number){return String(Number(n.toFixed(3)));}
export function proposeBillEdit(command:BillMutation,lines:readonly BuyerDistintaDraftLine[],locale:CoverageLocale):BillEditResult{
  const fail=(reason:Extract<BillEditResult,{ok:false}>["reason"]):BillEditResult=>({ok:false,reason});
  if(!lines.length)return fail("empty");
  if(lines.length>500||new Set(lines.map(x=>x.id)).size!==lines.length)return fail("incomplete");
  if(command.kind!=="double"&&(!Number.isInteger(command.row)||command.row<1||command.row>lines.length))return fail("row");
  const rows=lines.map(x=>({...x}));
  const changes:BillEditReview["changes"]=[];
  const set=(index:number,after:BuyerDistintaDraftLine|null)=>{
    changes.push({index:index+1,before:{...lines[index]},after:after?{...after}:null});
    if(after)rows[index]=after;
  };
  if(command.kind==="double"||command.kind==="quantity"){
    const indexes=command.kind==="double"?lines.map((_,i)=>i):[command.row-1];
    for(const i of indexes){
      const line=lines[i];
      if(command.kind==="quantity"&&command.unit!==null&&command.unit!==line.quantityMode)return fail("unit");
      const n=amount(command.kind==="double"?line.quantity:command.amount);
      const next=n===null?null:command.kind==="double"?n*2:n;
      if(next===null||!quantityValid(next,line.quantityMode))return fail("amount");
      if(amount(line.quantity)===next)continue;
      const updated={...line,quantity:quantityText(next)};
      if(!calculateBuyerDistintaLine(updated).complete)return fail("incomplete");
      set(i,updated);
    }
  }else if(command.kind==="remove"){
    const i=command.row-1;
    set(i,null);
    rows.splice(i,1);
  }else{
    const i=command.row-1,line=lines[i],n=amount(command.amount);
    if(n===null||n>100)return fail("amount");
    // The existing strict coverage parser also rejects mixed geometry or
    // unspecified material. IT is only a local validation context, no search.
    const normalized=normalizeCoverageDraft(projectCoverageDraft([line],"IT",locale));
    if(!normalized.ok)return fail("geometry");
    const item=normalized.batch.items[0];
    const mm=[...item.spec.mm];
    if(mm[mm.length-1]===n)return fail("unchanged");
    mm[mm.length-1]=n;
    const parsed=parseReasoningRequest({country:"IT",spec:{...item.spec,mm},quantity:item.quantity,barLengthM:item.barLengthM,targetEurT:null});
    if(!parsed.ok)return fail("geometry");
    const estimate=estimateRequest(parsed.request);
    if(!estimate)return fail("geometry");
    const spec=parsed.request.spec;
    const label=spec.shape==="CHS"?"Tubo tondo Ø ":spec.shape==="SHS"?"Tubo quadro ":"Tubo rettangolare ";
    const updated={...line,description:label+spec.mm.map(x=>String(x).replace(".",",")).join(" × ")+" mm",weightKgM:quantityText(estimate.weightKgM)};
    if(!calculateBuyerDistintaLine(updated).complete)return fail("incomplete");
    set(i,updated);
  }
  if(!changes.length)return fail("unchanged");
  const before=billEditTotals(lines),after=billEditTotals(rows);
  if(!Number.isFinite(after.totalMeters)||!Number.isFinite(after.totalTonnes))return fail("amount");
  return {ok:true,review:{revision:billEditRevision(lines,locale),rows,changes,before,after}};
}
