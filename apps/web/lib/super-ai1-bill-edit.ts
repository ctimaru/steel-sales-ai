import {calculateBuyerDistintaLine,calculateBuyerDistintaTotals,type BuyerDistintaDraftLine,type BuyerQuantityMode} from "./buyer-distinta";
import {normalizeExploratoryCoverageDraft,projectCoverageDraft,type CoverageLocale} from "./super-ai1-chat-coverage-input";
import {estimateRequest} from "./super-ai1-industrial-reasoning";

/** UX2.A.4 — Local draft proposals only. No provider, network, save or dispatch. */
export type BillEditCommand =
  | {kind:"quantity";row:number;amount:string;unit:BuyerQuantityMode|null}
  | {kind:"increase";row:number;amount:string;unit:BuyerQuantityMode|null}
  | {kind:"half";row:number}
  | {kind:"grade";row:number|null;grade:string}
  | {kind:"undo"}
  | {kind:"thickness";row:number;amount:string}
  | {kind:"remove";row:number}
  | {kind:"double"}
  | {kind:"summary"}
  | {kind:"confirm"}
  | {kind:"cancel"};
type BillMutation = Extract<BillEditCommand,{kind:"quantity"|"increase"|"half"|"grade"|"thickness"|"remove"|"double"}>;
type Totals = ReturnType<typeof calculateBuyerDistintaTotals> & {rowCount:number;complete:boolean};
export type BillEditReview = {
  revision:string;
  rows:BuyerDistintaDraftLine[];
  changes:Array<{index:number;before:BuyerDistintaDraftLine;after:BuyerDistintaDraftLine|null}>;
  before:Totals;
  after:Totals;
};
export type BillEditResult = {ok:true;review:BillEditReview}|{ok:false;reason:"empty"|"row"|"amount"|"unit"|"geometry"|"incomplete"|"unchanged"|"ambiguousRow"};
const ordinal:Record<string,number>={ultimo:-1,ultima:-1,last:-1,primo:1,prima:1,secondo:2,seconda:2,terzo:3,terza:3,quarto:4,quarta:4,quinto:5,quinta:5,sesto:6,sesta:6,settimo:7,settima:7,ottavo:8,ottava:8,nono:9,nona:9,decimo:10,decima:10,first:1,second:2,third:3,fourth:4,fifth:5,sixth:6,seventh:7,eighth:8,ninth:9,tenth:10};
const ITEM="(?:riga|articolo|tubo|row|line|item|tube)";
const ROW="(?:"+ITEM+"\\s+([1-9]\\d{0,2})|("+Object.keys(ordinal).join("|")+")(?:\\s+"+ITEM+")?)";
const ARTICLE="(?:il |la |the |l')?";
const OF="(?:della |del |di |dell'|of |for )?";
const NUMBER="(\\d{1,8}(?:[.,]\\d{1,3})?)";
const UNITS="(barr[ae]|pezz[oi]|pz|tub[oi]|tubes?|pcs|metri|metro|m|tonnellate|tonnellata|t|bars?|pieces?|metres?|meters?|tonnes?)";
const ACTION="(?:porta|imposta|cambia|modifica|aumenta|riduci|metti|set|change)";
const DEST="(?:a|ad|to)";
const GRADE="(s(?:235|275|355|420|460)(?:jrh|j0h|j2h|k2h|nh|nlh|mh|mlh)?)";
const re=(pattern:string)=>new RegExp("^"+pattern+"$","i");
const quantity=re(ACTION+" (?:(?:la |the )?(?:quantita|quantity) "+OF+")?"+ARTICLE+ROW+" "+DEST+" "+NUMBER+"(?:\\s*"+UNITS+")?");
const wall=re(ACTION+" (?:lo |il |the )?(?:spessore|(?:wall )?thickness) "+OF+ARTICLE+ROW+" "+DEST+" "+NUMBER+"\\s*(?:mm|millimetr[oi]|millimeters?|millimetres?)");
const remove=re("(?:elimina|rimuovi|cancella|togli|remove|delete) "+ARTICLE+ROW);
const half=re("(?:dimezza|dividi a meta|riduci a meta|halve|cut in half) (?:(?:la |the )?(?:quantita|quantity) "+OF+")?"+ARTICLE+ROW);
const increase=re("(?:aggiungi|somma|add) (?:(?:altri |altre |another )?"+NUMBER+"(?:\\s*"+UNITS+")?) (?:alla |al |a |all'|to )"+ARTICLE+ROW);
const increaseBy=re("(?:aumenta|incrementa|increase) "+ARTICLE+ROW+" (?:di|by) "+NUMBER+"(?:\\s*"+UNITS+")?");
const grade=re("(?:cambia|modifica|imposta|porta|change|set) (?:la |il |the )?(?:qualita|grado|grade)(?: "+OF+ARTICLE+ROW+")? (?:in|"+DEST+") "+GRADE);
const rowOf=(m:RegExpExecArray,offset=1)=>m[offset]?Number(m[offset]):ordinal[m[offset+1]];
const unitOf=(s:string):BuyerQuantityMode=>/^(?:m|metr[io]|metres?|meters?)$/.test(s)?"meters":/^(?:t|tonnellat[ea]|tonnes?)$/.test(s)?"tonnes":"bars";
const unitOrNull=(value:string|undefined)=>value?unitOf(value):null;
function clean(message:string){
  return message.length>240||/[\r\n\x00-\x1f]/.test(message)?"":
    message.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[’‘]/g,"'").trim().replace(/[.!?]+$/,"").trim().replace(/\s+/g," ")
      .replace(/^(?:per favore,? |please,? )|(?:,? per favore|,? please)$/g,"")
      .replace(/^(?:puoi |potresti |can you |could you )/,"")
      .replace(/^(portare|impostare|cambiare|modificare|aumentare|ridurre|mettere|eliminare|rimuovere|togliere|aggiungere|dimezzare|raddoppiare|annullare|calcolare|confermare)\b/,token=>({
        portare:"porta",impostare:"imposta",cambiare:"cambia",modificare:"modifica",aumentare:"aumenta",ridurre:"riduci",mettere:"metti",eliminare:"elimina",rimuovere:"rimuovi",togliere:"togli",aggiungere:"aggiungi",dimezzare:"dimezza",raddoppiare:"raddoppia",annullare:"annulla",calcolare:"calcola",confermare:"conferma",
      })[token]??token);
}
export function parseBillEditRowReply(message:string):number|null{
  const match=re(ARTICLE+ROW).exec(clean(message));
  return match?rowOf(match):null;
}
export function parseBillEditCommand(message:string,pending=false):BillEditCommand|null {
  const s=clean(message);
  if(pending&&/^(?:si|va bene|applica|confermo|yes|apply)$/.test(s))return {kind:"confirm"};
  if(pending&&/^(?:no|non applicare|lascia com'e|discard)$/.test(s))return {kind:"cancel"};
  if(/^(?:conferma (?:la )?modifica|applica (?:la )?modifica|confirm edit|apply edit)$/.test(s))return {kind:"confirm"};
  if(/^(?:annulla (?:la )?modifica|scarta (?:la )?modifica|cancel edit|discard edit)$/.test(s))return {kind:"cancel"};
  if(/^(?:annulla l'ultima modifica|torna alla distinta precedente|ripristina la distinta precedente|undo (?:the )?last (?:edit|change))$/.test(s))return {kind:"undo"};
  if(/^(?:raddoppia (?:tutte le |le )?quantita|raddoppia tutto|double (?:all |the )?quantities)$/.test(s))return {kind:"double"};
  if(/^(?:calcola(?:mi)? (?:il )?peso (?:complessivo|totale)(?: della distinta)?|quanto pesa(?: adesso| ora)?(?:(?: la)? distinta| in tutto| tutto)?|qual e il peso(?: totale| complessivo)? della distinta|peso (?:totale|complessivo)(?: della distinta)?|how much does the bill weigh(?: now)?|(?:calculate (?:the )?)?total (?:bill )?weight)$/.test(s))return {kind:"summary"};
  let m=quantity.exec(s);
  if(m)return {kind:"quantity",row:rowOf(m),amount:m[3],unit:unitOrNull(m[4])};
  m=wall.exec(s);
  if(m)return {kind:"thickness",row:rowOf(m),amount:m[3]};
  m=remove.exec(s);
  if(m)return {kind:"remove",row:rowOf(m)};
  m=half.exec(s);
  if(m)return {kind:"half",row:rowOf(m)};
  m=increase.exec(s);
  if(m)return {kind:"increase",row:rowOf(m,3),amount:m[1],unit:unitOrNull(m[2])};
  m=increaseBy.exec(s);
  if(m)return {kind:"increase",row:rowOf(m),amount:m[3],unit:unitOrNull(m[4])};
  m=grade.exec(s);
  return m?{kind:"grade",row:m[1]||m[2]?rowOf(m):null,grade:m[3].toUpperCase()}:null;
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
  const target=command.kind==="double"?null:command.row===-1?lines.length:
    command.row===null&&lines.length===1?1:command.row;
  if(command.kind!=="double"&&target===null)return fail("ambiguousRow");
  if(target!==null&&(!Number.isInteger(target)||target<1||target>lines.length))return fail("row");
  const rows=lines.map(x=>({...x}));
  const changes:BillEditReview["changes"]=[];
  const set=(index:number,after:BuyerDistintaDraftLine|null)=>{
    changes.push({index:index+1,before:{...lines[index]},after:after?{...after}:null});
    if(after)rows[index]=after;
  };
  if(command.kind==="double"||command.kind==="quantity"||command.kind==="increase"||command.kind==="half"){
    const indexes=command.kind==="double"?lines.map((_,i)=>i):[target!-1];
    for(const i of indexes){
      const line=lines[i];
      if((command.kind==="quantity"||command.kind==="increase")&&command.unit!==null&&command.unit!==line.quantityMode)return fail("unit");
      const old=calculateBuyerDistintaLine(line).quantity;
      const n=command.kind==="quantity"||command.kind==="increase"?amount(command.amount):old;
      const next=n===null?null:command.kind==="double"?n*2:command.kind==="half"?n/2:
        command.kind==="increase"?old===null?null:old+n:n;
      if(next===null||!quantityValid(next,line.quantityMode))return fail("amount");
      if(old===next)continue;
      const precise=Number(next.toFixed(9));
      if(!quantityValid(precise,line.quantityMode)||
         Math.abs(next-precise)>Number.EPSILON*Math.max(1,next)*4)return fail("amount");
      const updated={...line,quantity:String(precise)};
      if(!calculateBuyerDistintaLine(updated).complete)return fail("incomplete");
      set(i,updated);
    }
  }else if(command.kind==="remove"){
    const i=target!-1;
    set(i,null);
    rows.splice(i,1);
  }else if(command.kind==="grade"){
    const i=target!-1,line=lines[i];
    if(line.grade.trim().toUpperCase()===command.grade)return fail("unchanged");
    if(!/^S(?:235|275|355|420|460)(?:JRH|J0H|J2H|K2H|NH|NLH|MH|MLH)?$/.test(command.grade))return fail("geometry");
    const updated={...line,grade:command.grade};
    // A strength class is a draft label only. Do not copy a subgrade or
    // manufacture conformity; nominal carbon-steel mass is unchanged.
    if(!normalizeExploratoryCoverageDraft(projectCoverageDraft([updated],"IT",locale),true).ok)return fail("geometry");
    if(!calculateBuyerDistintaLine(updated).complete)return fail("incomplete");
    set(i,updated);
  }else{
    const i=target!-1,line=lines[i],n=amount(command.amount);
    if(n===null||n>100)return fail("amount");
    // Geometry-only calculation uses the same canonical estimate as intake;
    // a bare steel class is never promoted to an exact procurement grade.
    const normalized=normalizeExploratoryCoverageDraft(projectCoverageDraft([line],"IT",locale),true);
    if(!normalized.ok)return fail("geometry");
    const item=normalized.batch.items[0];
    const mm=[...item.spec.mm];
    if(mm[mm.length-1]===n)return fail("unchanged");
    mm[mm.length-1]=n;
    const calculated=calculateBuyerDistintaLine(line);
    const q=calculated.quantity;
    const length=line.quantityMode==="bars"?calculated.barLengthM:null;
    if(q===null||!quantityValid(q,line.quantityMode)||(line.quantityMode==="bars"&&(length===null||length>100)))return fail("amount");
    const spec={...item.spec,mm};
    const estimate=estimateRequest({country:"IT",spec,quantity:{unit:line.quantityMode,value:q},barLengthM:length,targetEurT:null});
    if(!estimate)return fail("geometry");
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
