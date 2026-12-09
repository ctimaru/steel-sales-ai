import type { BuyerDistintaDraftLine } from "./buyer-distinta";
import { EUROPE_NETWORK_COUNTRIES } from "./network-eu-countries";
import { normalizeCoverageDraft, projectCoverageDraft, type CoverageLocale } from "./super-ai1-chat-coverage-input";
import { estimateRequest, parseReasoningRequest } from "./super-ai1-industrial-reasoning";
import { MAX_REASONING_ITEMS } from "./super-ai1-multi-item-reasoning";

/** Local, bounded dialogue policy. No model, source retrieval, writer, or
 * authority issuer. Only a recognized explicit search can request D.4.A.
 * Ordinary material intake and existing numbered corrections stay canonical. */
export type IndustrialPending = {kind:"country"|"row";revision:string} |
  {kind:"thickness";revision:string;rowId:string};
export type IndustrialContext = {
  lines: readonly BuyerDistintaDraftLine[]; locale: CoverageLocale;
  country: string; pending: IndustrialPending | null; allComplete: boolean;
};
export type IndustrialPlan = {
  kind:"reply"|"sources"|"rfq"; message:string; pending:IndustrialPending|null;
} | {kind:"search";country:string;message:string;pending:null};
type Command =
  | {kind:"search";territory:string}
  | {kind:"country_reply";territory:string}
  | {kind:"alternative";row:number|null}
  | {kind:"row_reply";row:number}
  | {kind:"compare";row:number;thickness:string}
  | {kind:"thickness_reply";thickness:string}
  | {kind:"help"|"cancel"|"sources"|"rfq"|"send"|"bill_review"};

const fold=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[’‘]/g,"'").trim();
const countries=new Map<string,string>();
const english=new Intl.DisplayNames(["en"],{type:"region"});
for(const c of EUROPE_NETWORK_COUNTRIES){
  for(const name of [c.code,c.name,english.of(c.code)??c.code])countries.set(fold(name),c.code);
}
countries.set("uk","GB");countries.set("gran bretagna","GB");countries.set("czech republic","CZ");
const validCountry=(s:string)=>EUROPE_NETWORK_COUNTRIES.some(c=>c.code===s);
const countryCode=(s:string)=>countries.get(fold(s.replace(/^(?:in|nel paese)\s+/i,"")))??null;
export function industrialRevision(lines:readonly BuyerDistintaDraftLine[],locale:CoverageLocale):string {
  // Local only; never transmitted, persisted or treated as authority.
  return JSON.stringify([locale,lines]);
}
function command(message:string,pending:IndustrialPending|null):Command|null {
  if(typeof message!=="string"||message.length>240||/[\r\n\x00-\x1f]/.test(message))return null;
  const s=fold(message).replace(/[.?!]+$/,"").trim().replace(/\s+/g," ");
  if(!s)return null;
  if(/^(?:aiuto|cosa puoi fare|come funziona|help|what can you do)$/.test(s))return {kind:"help"};
  if(/^(?:annulla|cancella chiarimento|cancel)$/.test(s))return {kind:"cancel"};
  if(/^(?:(?:mostra|consulta|show|view)\s+)?(?:(?:le|the)\s+)?(?:fonti|cataloghi|sources|catalogues|catalogs)$/.test(s))return {kind:"sources"};
  if(/^(?:prepara(?: la)? rfq|prepara(?: la| una)? richiesta di offerta|scegli(?: i)? fornitori|prepare(?: the)? rfq|choose(?: the)? suppliers|select(?: the)? suppliers)$/.test(s))return {kind:"rfq"};
  if(/^(?:invia|manda|spedisci|send|dispatch)(?: la| una| the)? (?:rfq|richiesta di offerta|offerta|request)$/.test(s))return {kind:"send"};
  // Explicit read-only summary, separate from the existing evidence search.
  if(/^(?:riepiloga(?: la)? distinta|riepilogo(?: della)? distinta|controlla(?: i)? dati(?: della)? distinta|summari[sz]e(?: the)? bill(?: of materials)?|bill summary|review(?: the)? bill data)$/.test(s))return {kind:"bill_review"};
  const search=/^(?:(?:cerca|cerco|cerchiamo|cercami|trova|trovami|individua|ricerca|mostra|confronta|find|search(?: for)?|show|compare)(?: i| gli| the)? (?:produttori|fornitori|producers|suppliers)(?: (?:per (?:tutta |l'intera )?(?:la |questa )?distinta|for (?:the |this )?(?:entire )?bill(?: of materials)?))?|(?:analizza|verifica)(?: la| questa)? distinta|(?:analyse|analyze|check)(?: the| this)? bill(?: of materials)?|chi puo (?:fornire|soddisfare) (?:tutta |l'intera )?(?:la )?distinta|who can supply (?:the )?(?:entire )?bill(?: of materials)?)(?: in (.+))?$/.exec(s);
  if(search)return {kind:"search",territory:search[1]??""};
  const compare=/^(?:confronta|valuta|compare|evaluate)(?: la| the)? (?:riga|line) (\d{1,3}) (?:con(?: uno)?(?: spessore)?|with(?: a)?(?: wall)?(?: thickness)?) ([+-]?[0-9]+(?:[.,][0-9]+)?)(?:\s*mm)?$/.exec(s);
  if(compare)return {kind:"compare",row:Number(compare[1]),thickness:compare[2]};
  const compareReversed=/^(?:confronta|valuta|compare|evaluate)(?: uno| a)? (?:spessore(?: di)?|(?:wall )?thickness(?: of)?) ([+-]?[0-9]+(?:[.,][0-9]+)?)(?:\s*mm)? (?:per|for) (?:la |the )?(?:riga|line) (\d{1,3})$/.exec(s);
  if(compareReversed)return {kind:"compare",row:Number(compareReversed[2]),thickness:compareReversed[1]};
  const alternative=/^(?:(?:proponi|valuta|mostra|suggerisci|suggest|show|consider)(?: un'| una| le| delle| a| an)? )?(?:alternativ[ae](?: tecnic[ah]e?)?|alternatives?(?: technical)?|technical alternatives?)(?: (?:per |for )?(?:la |the )?(?:riga|line) (\d{1,3}))?$/.exec(s);
  if(alternative)return {kind:"alternative",row:alternative[1]?Number(alternative[1]):null};
  if(pending?.kind==="country"&&/^(?:in )?[\p{L}][\p{L} .'-]{0,59}$/u.test(s)&&
    (countryCode(s)!==null||s.startsWith("in ")||/^(?:usa|us|stati uniti|united states|cina|china)$/.test(s)||[...countries.keys()].some(n=>s.startsWith(n+" e ")||s.startsWith(n+" and "))))return {kind:"country_reply",territory:s};
  if(pending?.kind==="row"){
    const m=/^(?:(?:riga|line) )?(\d{1,3})$/.exec(s);
    if(m)return {kind:"row_reply",row:Number(m[1])};
  }
  if(pending?.kind==="thickness"){
    const m=/^(?:(?:spessore|thickness) )?([+-]?[0-9]+(?:[.,][0-9]+)?)(?:\s*mm)?$/.exec(s);
    if(m)return {kind:"thickness_reply",thickness:m[1]};
  }
  return null;
}
export function isIndustrialDialogTurn(message:string,pending:IndustrialPending|null):boolean {
  return command(message,pending)!==null;
}
function wallValue(s:string):number|null{
  if(s.length>20||!/^[0-9]+(?:[.,][0-9]{1,3})?$/.test(s)||/^[1-9]\d{0,2}[.,]\d{3}$/.test(s))return null;
  const n=Number(s.replace(",","."));
  return Number.isFinite(n)&&n>0&&n<=10000?n:null;
}
export function planIndustrialTurn(message:string,ctx:IndustrialContext):IndustrialPlan|null {
  const cmd=command(message,ctx.pending);
  if(!cmd)return null;
  const it=ctx.locale==="it",rev=industrialRevision(ctx.lines,ctx.locale);
  const say=(itText:string,enText:string,pending:IndustrialPending|null=null):IndustrialPlan=>
    ({kind:"reply",message:it?itText:enText,pending});
  const fmt=(n:number)=>n.toLocaleString(it?"it-IT":"en-GB",{maximumFractionDigits:3});
  const countryQuestion=()=>say("In quale Paese vuoi cercare i produttori? Indica un solo Paese del Network, per esempio Italia o Romania.",
    "Which country should I search for producers in? Specify one Network country, for example Italy or Romania.",{kind:"country",revision:rev});
  const rowQuestion=()=>say("Quale articolo della Distinta vuoi confrontare? Scrivi il numero della riga, per esempio «riga 2».",
    "Which bill item should I compare? Enter its row number, for example “line 2”.",{kind:"row",revision:rev});
  const continuation=cmd.kind==="country_reply"||cmd.kind==="row_reply"||cmd.kind==="thickness_reply";
  if(continuation&&ctx.pending?.revision!==rev)return say("La Distinta o la lingua è cambiata. Ripeti la richiesta per evitare di usare un contesto precedente.","The bill or language has changed. Repeat the request to avoid using stale context.");
  if(cmd.kind==="help")return say("Posso cercare produttori per la Distinta («cerca produttori in Italia»), confrontare uno spessore («confronta riga 1 con spessore 8 mm»), riepilogare la Distinta («riepiloga distinta»), mostrarti le fonti e guidarti nella preparazione RFQ. Per nuovi articoli continua a usare lo stesso campo. Nessun invio automatico.",
    "I can search producers for your bill (“find producers in Italy”), compare a wall thickness (“compare line 1 with thickness 8 mm”), summarise the bill (“bill summary”), show sources and guide RFQ preparation. Use this same field for new items. Nothing is sent automatically.");
  if(cmd.kind==="cancel")return say("Chiarimento annullato. La Distinta e le analisi non sono state modificate.","Clarification cancelled. Your bill and analyses have not changed.");
  if(cmd.kind==="sources")return {kind:"sources",pending:null,message:it?"Consulta le evidenze e apri il singolo produttore per vedere fonti, date e cataloghi ufficiali.":"Open an individual producer in the evidence panel to see sources, dates and official catalogue links."};
  if(cmd.kind==="send")return say("Non invio richieste dalla chat. Verifica gli articoli, scegli i destinatari nel percorso RFQ e conferma l'invio nella schermata dedicata.","I do not send requests from chat. Review the items, choose recipients in the RFQ workflow and confirm dispatch on the dedicated screen.");
  if(cmd.kind==="rfq")return ctx.allComplete&&ctx.lines.length>0?
    {kind:"rfq",pending:null,message:it?"La Distinta è compilata. Usa «Scegli i fornitori» per creare una bozza privata e verificare i destinatari. Nessuna RFQ è stata creata o inviata dalla chat.":"The bill is complete. Use “Choose suppliers” to create a private draft and review recipients. No RFQ was created or sent by chat."}:
    say("Completa prima tutte le righe della Distinta, poi scegli i fornitori. Non ho creato alcuna RFQ.","Complete all bill rows before choosing suppliers. No RFQ has been created.");
  if(!ctx.lines.length)return say("Aggiungi e conferma almeno un articolo nella Distinta prima di procedere.","Add and review at least one item in the bill before continuing.");
  if(cmd.kind==="bill_review"){
    if(ctx.lines.length>MAX_REASONING_ITEMS)return say("Il riepilogo analizza al massimo 12 articoli. Nessuna riga sarà esclusa in automatico.","The summary analyses at most 12 items. No row will be silently excluded.");
    // Geography-independent theoretical calculations, using the existing
    // canonical projection and parser. IT is a parser key, not a search.
    const normalized=normalizeCoverageDraft(projectCoverageDraft(ctx.lines,"IT",ctx.locale));
    if(!normalized.ok)return say(
      "Rivedi "+(normalized.rows.length?"le righe "+normalized.rows.join(", "):"i dati della Distinta")+": misura, norma EN 10219/10210, grado completo, quantità e lunghezza quando necessaria. Non mostro totali parziali.",
      "Review "+(normalized.rows.length?"rows "+normalized.rows.join(", "):"the bill data")+": dimensions, EN 10219/10210, full grade, quantity and length where required. No partial totals are shown.");
    if(!ctx.allComplete)return say("La Distinta contiene campi da completare nell'editor. Verificali prima del riepilogo; nessuna modifica applicata.","The bill has incomplete editor fields. Review them before requesting a summary; no changes applied.");
    let meters=0,tonnes=0;
    const invalid:number[]=[];
    for(const [index,item] of normalized.batch.items.entries()){
      const e=estimateRequest({country:"IT",spec:item.spec,quantity:item.quantity,barLengthM:item.barLengthM,targetEurT:null});
      if(!e){invalid.push(index+1);continue;}
      meters+=e.meters;tonnes+=e.tonnes;
    }
    if(invalid.length||![meters,tonnes].every(n=>Number.isFinite(n)&&n>0))return say(
      "Verifica tecnica necessaria"+(invalid.length?" per le righe "+invalid.join(", "):"")+". Non mostro totali parziali.",
      "Technical review required"+(invalid.length?" for rows "+invalid.join(", "):"")+". No partial totals are shown.");
    const amount=(n:number)=>n<0.001?(it?"meno di 0,001":"less than 0.001"):fmt(n);
    const count=normalized.batch.items.length;
    return say("Riepilogo teorico della Distinta: "+count+" righe · "+amount(meters)+" m · "+amount(tonnes)+" t. Calcolo dalle geometrie nominali; eventuali pesi manuali non sono utilizzati. Non conferma conformità, disponibilità o fornitori. Nessuna modifica o RFQ creata.\nProssimo passo: «cerca produttori» per verificare le evidenze oppure «prepara RFQ» per scegliere i destinatari.",
      "Theoretical bill summary: "+count+" rows · "+amount(meters)+" m · "+amount(tonnes)+" t. Calculated from nominal geometry; manual weight overrides are not used. No conformity, availability or supplier confirmation. No changes or RFQ created.\nNext step: “find producers” to review evidence or “prepare RFQ” to choose recipients.");
  }
  if(cmd.kind==="search"||cmd.kind==="country_reply"){
    if(ctx.lines.length>MAX_REASONING_ITEMS)return say("Il pilot analizza al massimo 12 articoli. Nessuna riga sarà esclusa in automatico.","The pilot analyses at most 12 items. No row will be silently excluded.");
    const country=cmd.territory?countryCode(cmd.territory):validCountry(ctx.country)?ctx.country:null;
    if(!country)return countryQuestion();
    const validated=normalizeCoverageDraft(projectCoverageDraft(ctx.lines,country,ctx.locale));
    if(!validated.ok)return say("Prima della ricerca verifica le righe "+validated.rows.join(", ")+": misura esplicita, norma EN 10219/10210, grado completo e quantità/lunghezza quando richiesta.",
      "Before searching, review rows "+validated.rows.join(", ")+": explicit dimensions, EN 10219/10210, full grade and quantity/length where required.");
    return {kind:"search",country,pending:null,message:it?"Consulta il pannello per le evidenze osservate. La ricerca è limitata e non conferma disponibilità o capacità esatte.":"Review the evidence panel for observed results. Search is limited and does not confirm availability or exact capabilities."};
  }
  const pendingRowId=ctx.pending?.kind==="thickness"?ctx.pending.rowId:null;
  const rowIndex=cmd.kind==="thickness_reply"&&pendingRowId!==null?
    ctx.lines.findIndex(l=>l.id===pendingRowId):
    cmd.kind==="alternative"&&cmd.row===null?(ctx.lines.length===1?0:-1):
    "row" in cmd&&cmd.row!==null?cmd.row-1:-1;
  if(rowIndex<0||rowIndex>=ctx.lines.length)return rowQuestion();
  const line=ctx.lines[rowIndex];
  // IT is merely the required D.1 parser key for geography-independent
  // calculations. No territory selection or evidence query is inferred.
  const norm=normalizeCoverageDraft(projectCoverageDraft([line],"IT",ctx.locale));
  if(!norm.ok)return say("Completa la riga "+(rowIndex+1)+" con geometria, norma, grado e quantità validi prima del confronto.",
    "Complete row "+(rowIndex+1)+" with valid geometry, standard, grade and quantity before comparison.");
  const item=norm.batch.items[0];
  const base={country:"IT",spec:item.spec,quantity:item.quantity,barLengthM:item.barLengthM,targetEurT:null};
  const original=estimateRequest(base);
  if(!original)return say("La geometria o la quantità richiede una verifica tecnica; non propongo una sostituzione.","Geometry or quantity requires technical review; I will not propose a substitution.");
  const mm=item.spec.mm,thickness=mm[mm.length-1];
  function variant(t:number){
    const changed=parseReasoningRequest({...base,spec:{...item.spec,mm:[...mm.slice(0,-1),t]}});
    return changed.ok?estimateRequest(changed.request):null;
  }
  const pending:IndustrialPending={kind:"thickness",revision:rev,rowId:line.id};
  if(cmd.kind==="alternative"||cmd.kind==="row_reply"){
    const sample=Math.round((thickness+1)*1000)/1000;
    const example=variant(sample);
    const originalLabel=fmt(thickness)+" mm";
    return say("Riga "+(rowIndex+1)+": spessore attuale "+originalLabel+". "+(example?"Come ipotesi di confronto posso calcolare "+fmt(sample)+" mm: ":"")+"quale spessore vuoi confrontare? È una simulazione geometrica, non una raccomandazione strutturale o un prodotto disponibile.",
      "Line "+(rowIndex+1)+": current wall "+originalLabel+". "+(example?"For a hypothetical comparison I can calculate "+fmt(sample)+" mm: ":"")+"which wall thickness should I compare? This is a geometric simulation, not a structural recommendation or an available product.",pending);
  }
  const candidate=cmd.kind==="compare"||cmd.kind==="thickness_reply"?wallValue(cmd.thickness):null;
  if(candidate===null||candidate===thickness)return say("Indica uno spessore diverso, positivo e non ambiguo in mm.","Enter a different, positive, unambiguous wall thickness in mm.",pending);
  const alt=variant(candidate);
  if(!alt)return say("Lo spessore proposto non è valido per questa geometria o quantità. Indica un altro valore; nessuna modifica applicata.","The proposed thickness is not valid for this geometry or quantity. Enter another value; no change applied.",pending);
  const label=fmt(thickness)+" → "+fmt(candidate)+" mm";
  const values=fmt(original.weightKgM)+" → "+fmt(alt.weightKgM)+" kg/m; "+fmt(original.meters)+" → "+fmt(alt.meters)+" m; "+fmt(original.tonnes)+" → "+fmt(alt.tonnes)+" t.";
  return say("Confronto teorico riga "+(rowIndex+1)+" ("+label+"), mantenendo norma, grado, ingombro, unità e quantità richieste: "+values+"\nNon applicato. Verifica progettuale, conformità e disponibilità necessarie; nessuna equivalenza o capacità produttiva confermata. Ripeti il confronto se modifichi la Distinta.",
    "Theoretical comparison of line "+(rowIndex+1)+" ("+label+"), retaining the requested standard, grade, outer dimensions, unit and quantity: "+values+"\nNot applied. Engineering, conformity and availability checks are required; no equivalence or production capability is confirmed. Repeat the comparison if the bill changes.");
}
