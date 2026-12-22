/** C.4.D: bounded, deterministic analysis of already authorized RFQ facts.
 * No IO, provider, mutation, prompt execution, or authorization. All questions stay local.
 */
import type { DecisionSide, OfferFact, Reason } from "./commercial-offer-decision.ts";
import { formatOfferMoney as money, offerKey, offerLabel, type CommercialOfferView } from "./commercial-offer-view.ts";

export type AssistantScope = "material" | "service";
export type AssistantIntent = "price" | "days" | "date" | "coverage" | "tradeoff" | "missing" | "negotiate" | "combine" | "objective";
export type AssistantAnswer = Readonly<{
  status: "answer" | "clarify" | "unavailable";
  title: string;
  details: readonly string[];
  sources: readonly Readonly<{ key: string; label: string }> [];
}>;
export const offerQuestions = [
  { intent:"price", text:"Quale offerta completa costa meno?" },
  { intent:"days", text:"Quale offerta ha i tempi pi\u00f9 rapidi?" },
  { intent:"date", text:"Quale offerta ha la data di consegna pi\u00f9 vicina?" },
  { intent:"coverage", text:"Quale offerta copre pi\u00f9 quantit\u00e0?" },
  { intent:"tradeoff", text:"Quanto costa in pi\u00f9 la consegna rapida?" },
  { intent:"missing", text:"Quali righe mancano?" },
  { intent:"negotiate", text:"Quali condizioni posso negoziare?" },
  { intent:"combine", text:"Come confronto materiali e lavorazioni?" },
] as const;
const normalized = (s:string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[?'’.,!]/g," ").replace(/\s+/g," ").trim();
const exact: readonly [AssistantIntent, RegExp][] = [
  ["price", /^(?:qual e l offerta completa che costa meno|quale offerta(?: completa)? costa meno|qual e il prezzo(?: netto)? piu basso|quale offerta e piu economica|qual e l offerta piu economica|chi ha il prezzo piu basso)$/],
  ["days", /^(?:quale offerta ha i tempi piu rapidi|quale offerta consegna prima|qual e la consegna piu rapida|quali sono i tempi piu rapidi)$/],
  ["date", /^(?:qual e la prima data di consegna|quale offerta ha la data di consegna piu vicina)$/],
  ["coverage", /^(?:quale offerta copre piu quantita|quale offerta ha la copertura migliore|chi copre tutta la richiesta)$/],
  ["tradeoff", /^(?:quanto costa in piu la consegna rapida|confronta prezzo e tempi|quanto costa consegnare prima|quanto costa anticipare la consegna)$/],
  ["missing", /^(?:quali righe mancano|cosa manca|perche l offerta e parziale|perche non posso confrontare queste offerte)$/],
  ["negotiate", /^(?:quali condizioni (?:posso|devo) negoziare|cosa posso negoziare|quali condizioni mancano|quali condizioni devo verificare)$/],
  ["combine", /^(?:come confronto materiali e lavorazioni|qual e il totale materiale e lavorazioni|quanto costano materiali e lavorazioni)$/],
  ["objective", /^(?:qual e l offerta migliore|quale offerta mi consigli|quale offerta mi conviene|qual e la migliore offerta)$/],
];
export function parseOfferQuestion(question:unknown):AssistantIntent|null {
  if(typeof question!=="string"||question.length>240)return null;
  const q=normalized(question);
  return exact.find(([,p])=>p.test(q))?.[0]??null;
}
const reasons:Record<Reason,string>={
  partial_coverage:"Chiedere la copertura delle quantit\u00e0 o operazioni residue.",no_coverage:"Verificare la disponibilit\u00e0 delle righe richieste.",missing_price:"Richiedere un prezzo esplicito per le righe mancanti.",invalid_data:"Aggiornare il confronto: i dati non sono coerenti.",missing_response:"Richiedere una risposta per le righe senza offerta.",expired:"Richiedere una nuova validit\u00e0 prima di considerare questa offerta.",validity_unknown:"Confermare la data di validit\u00e0.",revision_pending:"Attendere o confermare la nuova revisione.",historical:"Consultare la revisione attuale, se disponibile.",declined:"L'offerta \u00e8 declinata: non trattarla come disponibile.",revoked:"L'accesso \u00e8 revocato: conservare solo come storico.",lead_unknown:"Confermare i tempi per tutte le righe.",delivery_date_past:"Confermare una nuova data di consegna.",terms_missing:"Chiarire resa, pagamento e oneri esclusi.",moq_unknown:"Confermare il minimo d'ordine.",moq_unmet:"Verificare un minimo d'ordine compatibile con la richiesta.",target_incomplete:"Completare il target prima di valutare lo scostamento.",service_terms_unavailable:"Chiedere validit\u00e0, consegna, pagamento e trasporto delle lavorazioni: non sono strutturati nell'offerta."
};
const result=(status:AssistantAnswer["status"],title:string,details:readonly string[]=[],offers:readonly OfferFact[]=[]):AssistantAnswer=>({status,title,details,sources:[...new Map(offers.map(o=>[offerKey(o),{key:offerKey(o),label:offerLabel(o)+" - Rev. "+o.revisionNo}])).values()]});
const label=(o:OfferFact)=>offerLabel(o)+" (rev. "+o.revisionNo+")";
const winners=(side:DecisionSide,basis:keyof DecisionSide["rankings"])=>side.rankings[basis].filter(r=>r.rank===1).flatMap(r=>side.offers.filter(o=>offerKey(o)===offerKey(r)));
const netNote="Importi netti quotati: IVA, trasporto e altri oneri esclusi. Non \u00e8 un costo consegnato n\u00e9 un'aggiudicazione.";
function explainTerms(side:DecisionSide):string {
  return side.termsComparison==="different"?"Le rese o le condizioni di pagamento dichiarate differiscono.":side.termsComparison==="unknown"?"Alcune condizioni commerciali non sono documentate.":"Verificare le condizioni commerciali prima di decidere.";
}
function coverageText(o:OfferFact):string {
  if(o.coveragePct===null)return "copertura non verificata";
  if(o.coverageBasis==="complete_operations")return o.fullLines+"/"+o.requestedLines+" operazioni complete";
  const pct=o.coverage==="partial"&&o.coveragePct>=99.995?"<100":o.coveragePct.toLocaleString("it-IT",{maximumFractionDigits:2});
  return pct+"% delle tonnellate; "+o.fullLines+"/"+o.requestedLines+" righe complete";
}
/** Reference is an explicit revision choice, never inferred from supplier text or prompt IDs. */
export function answerOfferQuestion(view:CommercialOfferView,question:unknown,scope:AssistantScope,referenceKey:string|null=null):AssistantAnswer {
  const intent=parseOfferQuestion(question);
  if(!intent)return result("clarify","Domanda non riconosciuta.",["Usa una delle domande suggerite. L'analisi \u00e8 privata, non invia messaggi e non esegue azioni."]);
  const d=view.decision;
  if(!d)return result("unavailable","Confronto non disponibile per questa RFQ.");
  if(scope!=="material"&&scope!=="service")return result("unavailable","Ambito non disponibile.");
  if(intent==="combine"&&view.serviceState==="disabled")return result("unavailable","Le lavorazioni non sono disponibili in questo ambiente.",["Non considero il costo delle lavorazioni pari a zero."]);
  if(intent==="combine")return result("clarify","Scegli le revisioni nel confronto Combinazione.",["Serve una richiesta lavorazioni condivisa sulla stessa Distinta e la conferma esplicita del perimetro.","Il totale sar\u00e0 disponibile nel pannello solo se entrambe le offerte sono complete e compatibili. Nessuna somma automatica."]);
  if(scope==="service"&&(view.serviceState!=="selected"||!view.selectedRequestId||view.selectedRequestId!==d.serviceRequestId))return result("unavailable","Lavorazioni non disponibili per il confronto selezionato.",["Apri una richiesta condivisa autorizzata nel pannello, se disponibile."]);
  const side=scope==="material"?d.material:d.service;
  if(side.status!=="ready")return result("unavailable",side.status==="empty"?"Nessuna offerta da confrontare.":"Dati del confronto non disponibili o non coerenti.",["Aggiorna il confronto; non uso dati stimati."]);
  const ref=referenceKey===null?null:side.offers.find(o=>offerKey(o)===referenceKey);
  if(referenceKey!==null&&!ref)return result("unavailable","Revisione non pi\u00f9 disponibile.",["Aggiorna il confronto e seleziona nuovamente l'offerta."]);
  if(intent==="objective")return result("clarify","Non esiste un'unica offerta migliore.",["Scegli prezzo netto, giorni dichiarati, data di consegna o copertura. Verifica anche le condizioni."]);
  if(intent==="missing"||intent==="negotiate"){
    if(!ref)return result("clarify","Seleziona l'offerta e la revisione da analizzare.",["Non scelgo automaticamente un fornitore per la negoziazione."]);
    if(ref.lifecycle==="invalid"||ref.reasons.includes("invalid_data"))return result("unavailable","Dati della revisione non coerenti.",["Aggiorna il confronto."],[ref]);
    const details:string[]=[];
    if(intent==="missing"){
      details.push(coverageText(ref));
      const labels=scope==="material"?view.materialLines:view.serviceLines;
      const missing=ref.lines.filter(l=>l.coverage!=="full"||l.amountCents===null);
      if(missing.length){for(const l of missing.slice(0,8)){const name=labels.find(x=>x.id===l.id)?.title??"Riga non identificata";details.push(name+": "+(l.coverage==="partial"?"parziale":l.coverage==="none"?"non coperta":"da verificare")+(l.amountCents===null?", importo non disponibile":""));}if(missing.length>8)details.push("Altre "+(missing.length-8)+" righe nel confronto dettagliato.");}
      if(!missing.length&&ref.coverage==="full")details.push("Le righe risultano coperte; questo non prova disponibilit\u00e0 o condizioni di consegna.");
    }
    details.push(...new Set(ref.reasons.map(r=>reasons[r])));
    if(intent==="negotiate"){
      if(ref.advisory==="excluded")details.unshift("Revisione non selezionabile: nessuna proposta operativa su questa offerta.");
      else {if(ref.targetDeltaCents!==null)details.push("Scostamento dal target completo: "+money(ref.targetDeltaCents)+" (dato comparativo, non proposta automatica).");if(ref.incoterm)details.push("Resa dichiarata: "+ref.incoterm);if(ref.paymentTerms)details.push("Pagamento dichiarato: "+ref.paymentTerms);details.push("Verificare trasporto, oneri e condizioni definitive; eventuali richieste vanno preparate nel flusso fornitore.");}
    }
    return result("answer",label(ref),details.length?details:["Nessuna ulteriore evidenza disponibile."],[ref]);
  }
  if(ref)return result("clarify","Per il confronto globale scegli Tutte le offerte.",["La selezione di una singola revisione serve per righe mancanti e negoziazione."]);
  if(intent==="tradeoff"){
    const cheap=winners(side,"currentNetPrice"),fast=winners(side,"leadDays");
    if(cheap.length!==1||fast.length!==1||cheap[0].fullTotalCents===null||fast[0].fullTotalCents===null||cheap[0].leadDays===null||fast[0].leadDays===null)return result("unavailable","Differenza prezzo/tempi non determinabile univocamente.",["Servono due riferimenti completi, con validit\u00e0 e tempi documentati, senza pari merito. Non stimo i dati mancanti."],[...cheap,...fast].slice(0,6));
    const a=cheap[0],b=fast[0];
    const delta=b.fullTotalCents!-a.fullTotalCents!,days=a.leadDays!-b.leadDays!;
    return result("answer",offerKey(a)===offerKey(b)?"La stessa offerta risulta prima per prezzo e giorni.":money(delta)+" di differenza netta per "+days+" giorni dichiarati in meno.",[label(a)+": "+money(a.fullTotalCents)+", "+a.leadDays+" giorni.",label(b)+": "+money(b.fullTotalCents)+", "+b.leadDays+" giorni.",explainTerms(side),netNote],[a,b]);
  }
  const basis=intent==="price"?(side.rankings.currentNetPrice.length?"currentNetPrice":"netPriceBenchmark"):intent==="days"?"leadDays":intent==="date"?"deliveryDate":"coverage";
  const best=winners(side,basis);
  if(!best.length)return result("unavailable","Nessuna offerta classificabile per questo criterio.",["Non converto dati mancanti in zero e non considero offerte scadute o revocate come attuali."]);
  const title=basis==="currentNetPrice"?"Prezzo netto completo con validit\u00e0 documentata":basis==="netPriceBenchmark"?"Benchmark netto condizionato, non offerta pronta":basis==="leadDays"?"Tempi dichiarati per tutte le righe":basis==="deliveryDate"?"Prima data documentata per tutte le righe":"Migliore copertura documentata";
  const rows=best.slice(0,6);
  const details=rows.map(o=>label(o)+": "+(intent==="price"?money(o.fullTotalCents):intent==="days"?o.leadDays+" giorni":intent==="date"?o.deliveryDate:coverageText(o))+(o.advisory!=="candidate"?" - condizioni da verificare":"")+(o.moq==="unmet"?"; minimo d'ordine non soddisfatto":"")+(o.validity==="unknown"?"; validit\u00e0 non documentata":""));
  if(best.length>1)details.push(best.length+" offerte a pari merito; nessuna scelta automatica.");
  if(best.length>rows.length)details.push("Altri "+(best.length-rows.length)+" pari merito nel pannello.");
  details.push(explainTerms(side));if(intent==="price")details.push(netNote);
  return result("answer",title,details,rows);
}
