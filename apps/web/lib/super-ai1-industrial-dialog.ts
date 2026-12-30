import type { BuyerDistintaDraftLine } from "./buyer-distinta";
import { EUROPE_NETWORK_COUNTRIES } from "./network-eu-countries";
import { normalizeCoverageDraft, normalizeExploratoryCoverageDraft, projectCoverageDraft, type CoverageLocale } from "./super-ai1-chat-coverage-input";
import { estimateRequest, parseReasoningRequest } from "./super-ai1-industrial-reasoning";
import { MAX_REASONING_ITEMS } from "./super-ai1-multi-item-reasoning";

/** Local, bounded dialogue policy. No model, source retrieval, writer, or
 * authority issuer. Only a recognized explicit search can request D.4.A.
 * Ordinary material intake and existing numbered corrections stay canonical. */
export type IndustrialPending = {kind:"country";revision:string;broaden?:true} | {kind:"row";revision:string} |
  {kind:"broader_offer";revision:string;country:"IT"} |
  {kind:"thickness";revision:string;rowId:string};
export type IndustrialContext = {
  lines: readonly BuyerDistintaDraftLine[]; locale: CoverageLocale;
  country: string; pending: IndustrialPending | null; allComplete: boolean; allowExploratory?:boolean; producerSearchOnly?:boolean;
};
export type IndustrialPlan = {
  kind:"reply"|"sources"|"rfq"|"expert"; message:string; pending:IndustrialPending|null;
} | {kind:"search";country:string;message:string;pending:null;broaden?:true};
type Command =
  | {kind:"search"|"broaden"|"broader_accept";territory:string}
  | {kind:"country_reply";territory:string}
  | {kind:"alternative";row:number|null}
  | {kind:"row_reply";row:number}
  | {kind:"compare";row:number;thickness:string}
  | {kind:"thickness_reply";thickness:string}
  | {kind:"help"|"cancel"|"sources"|"rfq"|"send"|"clarify_options"|"expert"|"price"};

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
/** Compose bounded, read-only discovery intents in the saved RFQ context.
 * Optional courtesy, an explicit material reference and a country are separate
 * slots. Never interpret a negative, mixed-action or unknown country as a tool call.
 * A short geographic follow-up stays bound to an existing clarification if present.
 */
function campaignDiscoveryIntent(input:string,pending:IndustrialPending|null):Command|null {
  const clean=input.replace(/^(?:per favore,?\s+|please\s+)/,"").replace(/(?:,\s*|\s+)(?:per favore|please)$/,"").trim();
  // A positive answer is meaningful only for a current, specific offer.
  if(pending?.kind==="broader_offer"&&/^(?:si(?: grazie)?|va bene|certo|procedi|yes(?: please)?|sure|go ahead)$/.test(clean))
    return {kind:"broader_accept",territory:pending.country};
  const broaden=/^(?:(?:amplia|allarga|estendi|ampliamo|allarghiamo|estendiamo)(?: la)? ricerca|(?:cerca|cerchiamo)(?: anche)? (?:altri produttori|produttori potenziali)|(?:broaden|expand|widen)(?: the)? search|find other producers)(?: in (.+))?$/.exec(clean);
  if(broaden&&(!broaden[1]||countryCode(broaden[1])!==null))return {kind:"broaden",territory:broaden[1]??""};
  const follow=/^(?:(?:e|anche|proviamo|cerchiamo)(?: anche)? in|(?:and|also|what about|try) in) (.+)$/.exec(clean);
  if(follow&&countryCode(follow[1])!==null&&!/^[a-z]{2}$/.test(follow[1])){
    return {kind:pending?.kind==="country"?"country_reply":"search",territory:follow[1]};
  }
  return null;
}

// Explicit questions share the same bounded read-only search before and after
// saving a bill. Broader discovery and standalone country replies remain
// campaign-specific. Never guess a territory from unsupported adjectives.
const producerCountryAdjectives=new Map<string,string>([
  ["italiano","IT"],["italiana","IT"],["italiani","IT"],["italiane","IT"],["italian","IT"],
  ["tedesco","DE"],["tedesca","DE"],["tedeschi","DE"],["tedesche","DE"],["german","DE"],
  ["francese","FR"],["francesi","FR"],["french","FR"],
  ["rumeno","RO"],["rumena","RO"],["rumeni","RO"],["rumene","RO"],["romeno","RO"],["romena","RO"],["romeni","RO"],["romene","RO"],["romanian","RO"],
  ["spagnolo","ES"],["spagnola","ES"],["spagnoli","ES"],["spagnole","ES"],["spanish","ES"],
  ["polacco","PL"],["polacca","PL"],["polacchi","PL"],["polacche","PL"],["polish","PL"],
  ["austriaco","AT"],["austriaca","AT"],["austriaci","AT"],["austriache","AT"],["austrian","AT"],
  ["svizzero","CH"],["svizzera","CH"],["svizzeri","CH"],["svizzere","CH"],["swiss","CH"],
  ["britannico","GB"],["britannica","GB"],["britannici","GB"],["britanniche","GB"],["british","GB"],
  ["olandese","NL"],["olandesi","NL"],["dutch","NL"],
  ["belga","BE"],["belgi","BE"],["belghe","BE"],["belgian","BE"],
  ["ceco","CZ"],["ceca","CZ"],["cechi","CZ"],["ceche","CZ"],["czech","CZ"],
  ["turco","TR"],["turca","TR"],["turchi","TR"],["turche","TR"],["turkish","TR"],
  ["portoghese","PT"],["portoghesi","PT"],["portuguese","PT"],
  ["svedese","SE"],["svedesi","SE"],["swedish","SE"],
  ["slovacco","SK"],["slovacca","SK"],["slovacchi","SK"],["slovacche","SK"],["slovak","SK"],
  ["ungherese","HU"],["ungheresi","HU"],["hungarian","HU"],
]);
function producerQuestionIntent(input:string):Command|null {
  const clean=input.replace(/^(?:per favore,?\s+|please\s+)/,"").replace(/(?:,\s*|\s+)(?:per favore|please)$/,"").trim();
  // Only current, explicitly reviewed material can reach the existing planner.
  const body=clean.replace(/ (?:per (?:questi tubi|questo materiale|questa misura|questa distinta|la mia distinta)|for (?:these tubes|this material|this size|this bill|my bill))$/,"");
  const territory=/^(.*) in ([\p{L}][\p{L} .'-]{0,59})$/u.exec(body);
  const explicit=territory?countryCode(territory[2]):null;
  if(territory&&!explicit)return null;
  const question=territory?territory[1]:body;
  const advice=/^(?:quali|che)(?: sono (?:i|gli))? (?:produttor[ei]|fornitor[ei])(?: ([\p{L}]+))?? (?:(?:mi|ci) )?(?:consigli|consiglieresti|suggerisci|suggeriresti)$/u.exec(question)
    ??/^which(?: ([\p{L}]+))? (?:producers?|suppliers?) (?:would you recommend|do you recommend|would you suggest|do you suggest)$/u.exec(question)
    ??/^(?:mi|ci) (?:consigli|consiglieresti|suggerisci|suggeriresti) (?:un |dei |delle |i |gli |qualche |alcuni |alcune )?(?:produttor[ei]|fornitor[ei])(?: ([\p{L}]+))?$/u.exec(question)
    ??/^(?:can|could|would) you (?:recommend|suggest)(?: me)? (?:some |a |the )?(?:([\p{L}]+) )?(?:producers?|suppliers?)$/u.exec(question);
  if(advice){
    const adjective=advice[1];
    const compatible=adjective==="compatibili"||adjective==="compatibile"||adjective==="compatible";
    const inferred=adjective&&!compatible?producerCountryAdjectives.get(adjective):undefined;
    if(adjective&&!inferred&&!compatible)return null;
    if(inferred&&explicit&&inferred!==explicit)return null;
    return {kind:"search",territory:inferred??explicit??""};
  }
  const request=/^(?:(?:mi )?(?:puoi|potresti) (?:cercare|trovare|individuare|suggerire|mostrare)(?:mi)?|(?:mi )?(?:trovi|cerchi|suggerisci)|(?:can|could|would) you (?:find|search for|suggest|show)(?: me)?)(?: (?:dei|delle|i|gli|qualche|alcuni|alcune|some|the))? (?:produttor[ei]|fornitor[ei]|producers?|suppliers?)(?: compatibil[ei])?(?: (?:che (?:produce|producono|fabbrica|fabbricano|fornisce|forniscono) (?:questi tubi|questa misura|questo materiale)|for (?:these tubes|this material|this size|this bill)))?$/;
  const maker=/^(?:chi (?:produce|fabbrica|fornisce|puo fornire|potrebbe fornirci) (?:questi tubi|questa misura|questo materiale|la distinta)|chi li produce|quali aziende (?:producono|fabbricano|forniscono) (?:questi tubi|questa misura|questo materiale)|a chi (?:posso|possiamo) chiedere (?:un'offerta|un preventivo)|who (?:makes|manufactures|supplies|can supply) (?:these tubes|this material|this size|this bill)|who can (?:we|i) ask for (?:a quote|an offer))$/;
  return request.test(question)||maker.test(question)?{kind:"search",territory:territory?.[2]??""}:null;
}
function command(message:string,pending:IndustrialPending|null,allowStandaloneCountry=false):Command|null {
  if(typeof message!=="string"||message.length>240||/[\r\n\x00-\x1f]/.test(message))return null;
  const s=fold(message).replace(/[.?!]+$/,"").trim().replace(/\s+/g," ");
  if(!s)return null;
  if(allowStandaloneCountry){
    const natural=campaignDiscoveryIntent(s,pending);
    if(natural)return natural;
  }
  const producerQuestion=producerQuestionIntent(s);
  if(producerQuestion)return producerQuestion;
  if(/^(?:ci sono (?:altre )?alternative|hai (?:altre )?alternative|quali altre alternative (?:abbiamo|ci sono)|(?:are there|do we have) (?:any )?(?:other )?alternatives|any other (?:options|alternatives))$/.test(s))return {kind:"clarify_options"};
  // In the saved RFQ supplier phase, one explicit country name is a fresh
  // read-only discovery request even after a reload or opening another tab.
  // Bare ISO codes still need a pending question; do not revive stale state.
  if(allowStandaloneCountry&&(!pending||pending.kind==="broader_offer")&&countryCode(s)!==null&&
    !/^[a-z]{2}$/.test(s.replace(/^(?:in|nel paese)\s+/,"")))return {kind:"search",territory:s};
  if(/^(?:aiuto|cosa puoi fare|come funziona|help|what can you do)$/.test(s))return {kind:"help"};
  if(/^(?:annulla|cancella chiarimento|cancel)$/.test(s))return {kind:"cancel"};
  if(/^(?:(?:mostra|consulta|show|view)\s+)?(?:(?:le|the)\s+)?(?:fonti|cataloghi|sources|catalogues|catalogs)$/.test(s))return {kind:"sources"};
  if(/^(?:prepara(?: la)? rfq|prepara(?: la| una)? richiesta di offerta|scegli(?: i)? fornitori|prepare(?: the)? rfq|choose(?: the)? suppliers|select(?: the)? suppliers)$/.test(s))return {kind:"rfq"};
  if(/^(?:invia|manda|spedisci|send|dispatch)(?: la| una| the)? (?:rfq|richiesta di offerta|offerta|request)$/.test(s))return {kind:"send"};
  if(/^(?:chiedi(?: una| la)? valutazione(?: a un esperto)?|chiedi(?: il)? prezzo a un esperto|ask (?:an )?expert(?: for (?:a )?(?:price|valuation))?|ask for (?:a )?valuation)$/.test(s))return {kind:"expert"};
  if(/^(?:quanto potrebbero costare|quanto costa(?:no)?|quanto potrebbe costare|how much (?:could|would) (?:they|it) cost|what (?:could|would) (?:they|it) cost)$/.test(s))return {kind:"price"};
  // Common natural phrasing for Italy. Full-string match keeps mixed
  // material requests and commercial send instructions outside this branch.
  if(/^(?:cerca(?:mi)?|cerco|cerchiamo|trova(?:mi)?|individua|ricerca|find|search(?: for)?|show)(?: i| gli| the)? (?:produttori|fornitori|producers|suppliers) (?:italiani(?: compatibili)?|compatibili italiani|italian(?: suppliers)?|compatibili in italia)$/.test(s))
    return {kind:"search",territory:"Italia"};
  const search=/^(?:(?:cerca|cerco|cerchiamo|cercami|trova|trovami|individua|ricerca|mostra|confronta|find|search(?: for)?|show|compare)(?: i| gli| the)? (?:produttori|fornitori|producers|suppliers)(?: compatibili)?(?: (?:per (?:tutta |l'intera )?(?:la |questa )?distinta|for (?:the |this )?(?:entire )?bill(?: of materials)?))?|(?:analizza|verifica)(?: la| questa)? distinta|(?:analyse|analyze|check)(?: the| this)? bill(?: of materials)?|chi puo (?:fornire|soddisfare) (?:tutta |l'intera )?(?:la )?distinta|who can supply (?:the )?(?:entire )?bill(?: of materials)?)(?: in (.+))?$/.exec(s);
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

/** Campaign preparation may reuse technical discovery, not local bill edits
 * or commercial preparation/execution commands. */
export function isIndustrialProducerSearchTurn(message:string,pending:IndustrialPending|null):boolean{
  const c=command(message,pending?.kind==="country"||pending?.kind==="broader_offer"?pending:null,pending===null||pending.kind==="country"||pending.kind==="broader_offer");
  return Boolean(c&&(c.kind==="search"||c.kind==="broaden"||c.kind==="broader_accept"||c.kind==="country_reply"||c.kind==="sources"||
    (c.kind==="cancel"&&(pending?.kind==="country"||pending?.kind==="broader_offer"))));
}
function wallValue(s:string):number|null{
  if(s.length>20||!/^[0-9]+(?:[.,][0-9]{1,3})?$/.test(s)||/^[1-9]\d{0,2}[.,]\d{3}$/.test(s))return null;
  const n=Number(s.replace(",","."));
  return Number.isFinite(n)&&n>0&&n<=10000?n:null;
}
export function planIndustrialTurn(message:string,ctx:IndustrialContext):IndustrialPlan|null {
  const cmd=command(message,ctx.pending,ctx.producerSearchOnly===true);
  if(!cmd)return null;
  const it=ctx.locale==="it",rev=industrialRevision(ctx.lines,ctx.locale);
  const say=(itText:string,enText:string,pending:IndustrialPending|null=null):IndustrialPlan=>
    ({kind:"reply",message:it?itText:enText,pending});
  const fmt=(n:number)=>n.toLocaleString(it?"it-IT":"en-GB",{maximumFractionDigits:3});
  const countryQuestion=(broaden=false)=>say("In quale Paese vuoi cercare i produttori?",
    "Which country should I search for producers in?",{kind:"country",revision:rev,...(broaden?{broaden:true as const}:{})});
  const rowQuestion=()=>say("Quale articolo della Distinta vuoi confrontare? Scrivi il numero della riga, per esempio «riga 2».",
    "Which bill item should I compare? Enter its row number, for example “line 2”.",{kind:"row",revision:rev});
  const continuation=cmd.kind==="country_reply"||cmd.kind==="row_reply"||cmd.kind==="thickness_reply"||cmd.kind==="broader_accept";
  if(continuation&&ctx.pending?.revision!==rev)return say("La Distinta o la lingua è cambiata. Ripeti la richiesta per evitare di usare un contesto precedente.","The bill or language has changed. Repeat the request to avoid using stale context.");
  if(cmd.kind==="broader_accept"&&(ctx.pending?.kind!=="broader_offer"||ctx.country!==ctx.pending.country))
    return say("La ricerca è cambiata. Vuoi ampliare quella in Italia?","The search has changed. Would you like to broaden the search in Italy?");
  if(cmd.kind==="clarify_options")return say("Intendi altri produttori o una variante tecnica? Per confrontare altri produttori nella richiesta, completa la Distinta e scegli i fornitori. Non ho modificato nulla.","Do you mean other producers or a technical alternative? To compare other producers in your request, complete the bill and choose suppliers. Nothing has changed.");
  if(cmd.kind==="help")return say("Posso cercare produttori per la Distinta («cerca produttori in Italia»), chiedere una valutazione all'esperto («chiedi una valutazione»), confrontare uno spessore, mostrarti le fonti e guidarti nella RFQ. Non invento prezzi. Nessun invio automatico.",
    "I can search producers for your bill (“find producers in Italy”), ask for an expert valuation (“ask for a valuation”), compare a wall thickness, show sources and guide the RFQ. I do not invent prices. Nothing is sent automatically.");
  if(cmd.kind==="cancel")return say("Chiarimento annullato. La Distinta e le analisi non sono state modificate.","Clarification cancelled. Your bill and analyses have not changed.");
  if(cmd.kind==="sources")return {kind:"sources",pending:null,message:it?"Consulta le evidenze e apri il singolo produttore per vedere fonti, date e cataloghi ufficiali.":"Open an individual producer in the evidence panel to see sources, dates and official catalogue links."};
  if(cmd.kind==="send")return say("Non invio richieste dalla chat. Verifica gli articoli, scegli i destinatari nel percorso RFQ e conferma l'invio nella schermata dedicata.","I do not send requests from chat. Review the items, choose recipients in the RFQ workflow and confirm dispatch on the dedicated screen.");
  if(cmd.kind==="price")return say("Non indico prezzi automatici. Se vuoi un'indicazione, chiedi una valutazione all'esperto dalla Distinta; per un prezzo vincolante procedi con i fornitori. Nessun importo è stato inventato.",
    "I do not give automatic prices. For an indication, ask for an expert valuation from the bill; for a binding price, proceed with suppliers. No amount was invented.");
  if(cmd.kind==="expert"){
    if(!ctx.lines.length)return say("Aggiungi e conferma almeno un articolo nella Distinta prima di chiedere una valutazione.","Add and review at least one item in the bill before asking for a valuation.");
    const preview=ctx.lines.map((line,index)=>`${index+1}. ${line.description.trim()||"(articolo)"} · ${line.quantity} ${line.quantityMode}`).join("\n");
    const missing=ctx.allComplete?"":(it?" Completa prima le righe incomplete.":" Complete incomplete rows first.");
    return {kind:"expert",pending:null,message:it?
      "Posso preparare una richiesta di valutazione con gli articoli già in Distinta. Anteprima:\n"+preview+"\nManca solo zona di consegna o ritiro. Usa «Chiedi una valutazione», rivedi il riepilogo e conferma l'invio. Non invento prezzi e non invio nulla dalla chat."+missing:
      "I can prepare an expert valuation with the items already in the bill. Preview:\n"+preview+"\nOnly the delivery or pickup area is still needed. Use “Ask for a valuation”, review the summary and confirm. I do not invent prices and I do not send anything from chat."+missing};
  }
  if(cmd.kind==="rfq")return ctx.allComplete&&ctx.lines.length>0?
    {kind:"rfq",pending:null,message:it?"La Distinta è compilata. Usa «Scegli i fornitori» per creare una bozza privata e verificare i destinatari. Nessuna RFQ è stata creata o inviata dalla chat.":"The bill is complete. Use “Choose suppliers” to create a private draft and review recipients. No RFQ was created or sent by chat."}:
    say("Completa prima tutte le righe della Distinta, poi scegli i fornitori. Non ho creato alcuna RFQ.","Complete all bill rows before choosing suppliers. No RFQ has been created.");
  if(!ctx.lines.length)return say("Aggiungi e conferma almeno un articolo nella Distinta prima di procedere.","Add and review at least one item in the bill before continuing.");
  if(cmd.kind==="search"||cmd.kind==="country_reply"||cmd.kind==="broaden"||cmd.kind==="broader_accept"){
    if(ctx.lines.length>MAX_REASONING_ITEMS)return say("Il pilot analizza al massimo 12 articoli. Nessuna riga sarà esclusa in automatico.","The pilot analyses at most 12 items. No row will be silently excluded.");
    const country=cmd.territory?countryCode(cmd.territory):validCountry(ctx.country)?ctx.country:null;
    const broaden=cmd.kind==="broaden"||cmd.kind==="broader_accept"||(cmd.kind==="country_reply"&&ctx.pending?.kind==="country"&&ctx.pending.broaden===true);
    if(!country)return countryQuestion(broaden);
    if(broaden){
      if(!ctx.producerSearchOnly||country!=="IT")return say("La ricerca più ampia è disponibile per l'Italia. Possiamo cercare normalmente nel Paese che hai scelto.","Broader discovery is available for Italy. We can run a normal search in your chosen country.");
      const exploration=normalizeExploratoryCoverageDraft(projectCoverageDraft(ctx.lines,country,ctx.locale),true);
      if(!exploration.ok)return exploration.reason==="line_limit"
        ?say("Posso ampliare la ricerca per un massimo di quattro articoli alla volta, senza escludere righe.","I can broaden a search for up to four items at a time, without omitting rows.")
        :say("Prima di ampliare la ricerca, controlliamo le misure e i dati degli articoli nella Distinta.","Before broadening the search, let's check the sizes and item details in the bill.");
      return {kind:"search",country,pending:null,broaden:true,message:it?"Cerco anche produttori da verificare, lasciando invariata la Distinta.":"I'll look for additional producers to check, keeping the bill unchanged."};
    }
    const validated=normalizeCoverageDraft(projectCoverageDraft(ctx.lines,country,ctx.locale));
    if(!validated.ok){
      if(ctx.allowExploratory&&ctx.lines.some(l=>/^S(?:235|275|355|420|460)$/i.test(l.grade.trim()))){
        const exploration=normalizeExploratoryCoverageDraft(projectCoverageDraft(ctx.lines,country,ctx.locale));
        if(exploration.ok)return {kind:"search",country,pending:null,message:it?
          "Ho consultato le evidenze. Trovi l’esito nel documento: è una ricerca esplorativa, non una conferma della misura, del grado completo o della disponibilità.":
          "I checked the evidence. See the document for the results: this is exploratory, not confirmation of the exact size, full grade or availability."};
        if(exploration.reason==="line_limit")return say("La ricerca esplorativa esamina al massimo quattro articoli alla volta. Nessuna riga è stata esclusa: restringi la distinta o completa i gradi.","Exploratory search reviews up to four items at a time. No row was omitted: narrow the bill or complete the grades.");
      }
      const generic=validated.rows.filter(i=>/^S(?:235|275|355|420|460)$/i.test(ctx.lines[i-1]?.grade?.trim()??""));
      const details=generic.map(i=>ctx.lines[i-1].grade.trim().toUpperCase()+" ("+i+")").join(", ");
      return say("Prima della ricerca verifica le righe "+validated.rows.join(", ")+": misura esplicita, norma EN 10219/10210, grado completo e quantità/lunghezza quando richiesta."+
        (generic.length?" Il grado "+details+" indica soltanto la classe di resistenza. Per una verifica tecnica precisa serve la variante richiesta: non ne attribuisco una automaticamente. Puoi mantenere la classe indicata e passare alla scelta dei fornitori per una ricerca esplorativa, se il tuo accesso lo consente.":""),
        "Before searching, review rows "+validated.rows.join(", ")+": explicit dimensions, EN 10219/10210, full grade and quantity/length where required."+
        (generic.length?" Grade "+details+" identifies only the strength class. An exact technical check requires the requested subgrade; I will not assume one. You can keep the stated class and choose suppliers for an exploratory search, if your access permits it.":""));
    }
    return {kind:"search",country,pending:null,message:it?"Ho consultato le evidenze. Trovi i risultati nel documento; disponibilità e capacità esatte restano da verificare.":"I checked the evidence. See the document for the results; availability and exact capabilities still need verification."};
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
