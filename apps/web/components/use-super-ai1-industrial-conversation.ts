"use client";

import {useEffect,useRef,useState} from "react";
import {parseBillEditCommand,parseBillEditRowReply,proposeBillEdit,billEditTotals,billEditRevision,type BillEditReview,type BillEditCommand} from "@/lib/super-ai1-bill-edit";
import type {BuyerDistintaDraftLine} from "@/lib/buyer-distinta";
import {
  interpretDistintaPrezzoTurn,
  isDistintaPrezzoTurn,
  priceAfterBillChange,
  type PrezzoPending,
} from "@/lib/distinta-prezzo-conversation";
import type {DistintaPriceQuote} from "@/lib/distinta-prezzo-workspace";
import {projectCoverageDraft,type CoverageLocale} from "@/lib/super-ai1-chat-coverage-input";
import {calculateGenerativePlan,decodeGenerativePlan,GENERATIVE_PLAN_VERSION,normalizeGenerativeInput} from "@/lib/super-ai1-generative-plan";
import type {GenerativeChatActions,GenerativeReviewInput,ReviewedPlan} from "@/lib/super-ai1-generative-review-contract";
import {isIndustrialDialogTurn,isIndustrialProducerSearchTurn,planIndustrialTurn,industrialRevision,type IndustrialPending} from "@/lib/super-ai1-industrial-dialog";
import type {IndustrialCoverageHandle} from "./super-ai1-industrial-coverage-panel";
import type {ProducerDecisionList} from "@/lib/super-ai1-campaign-document";

const simulation = /^(?:simula|simulate)\s+gpt\b/i;
const planning = /^(?:pianifica|plan)\s*:/i;

// Both the offline scenario and an authenticated plan use the same local math.
// No model-provided masses, lookup, review token or bill mutation here.
function previewMass(input:GenerativeReviewInput, rawPlan:unknown):string|null {
  const parsed=normalizeGenerativeInput(input);
  if(!parsed.ok)return null;
  const tools=input.country ? ["propose_distinta","find_industrial_evidence","suggest_suppliers"] : ["propose_distinta"];
  const plan=decodeGenerativePlan(JSON.stringify(rawPlan),input.rows.length,input.country,tools);
  if(plan?.kind!=="plan")return null;
  const first=plan.steps[0];
  if(first?.tool!=="propose_distinta")return null;
  const result=calculateGenerativePlan(parsed.input.batch,first);
  if(!result)return null;
  const it=input.locale==="it";
  const fmt=new Intl.NumberFormat(it?"it-IT":"en-GB",{maximumFractionDigits:3});
  const total=(it?"Peso teorico originale ":"Original theoretical mass ")+fmt.format(result.totals.tonnes)+" t.";
  const c=result.comparison;
  if(!c||!first.comparison)return total;
  const difference=c.alternative.tonnes-c.original.tonnes;
  return total+(it?" Riga ":" Row ")+first.comparison.row+" · "+fmt.format(c.originalWallMm)+" → "+fmt.format(c.alternativeWallMm)+" mm · "+
    fmt.format(c.original.tonnes)+" → "+fmt.format(c.alternative.tonnes)+" t. "+
    (it?"Totale ipotetico ":"Hypothetical total ")+fmt.format(result.totals.tonnes+difference)+" t. "+
    (it?"Serve una verifica tecnica. Distinta invariata.":"Engineering review required. Bill unchanged.");
}

export type IndustrialDialogControls = {
  locale:CoverageLocale;
  matches:(message:string)=>boolean;
  reset:(keepDraftHistory?:boolean)=>void;
  hasBroaderOffer?:()=>boolean;
  billEditPending?:boolean;
  turn:(message:string,hasProposals:boolean)=>Promise<string>;
};

/** One local conversation context for the existing intake composer. It may
 * request gated read-only evidence or propose local draft changes. Never commercial writes.
 * No transcript or pending clarification crosses the server boundary. */
export function useIndustrialConversation({enabled,lines,locale,ready,allComplete,generative,revealBill,applyBillEdit,producerSearchOnly=false,allowExploratory=producerSearchOnly,onProducerRecommendation}:{
  enabled:boolean;lines:readonly BuyerDistintaDraftLine[];locale:CoverageLocale;ready:boolean;allComplete:boolean;generative?:GenerativeChatActions;
  revealBill?:()=>void;
  applyBillEdit?:(review:BillEditReview)=>boolean;
  producerSearchOnly?:boolean;
  allowExploratory?:boolean;
  onProducerRecommendation?:(recommendation:ProducerDecisionList)=>void;
}){
  const coverageRef=useRef<IndustrialCoverageHandle>(null);
  const pendingRef=useRef<IndustrialPending|null>(null);
  const reviewRef=useRef<{input:GenerativeReviewInput;review:ReviewedPlan;revision:string}|null>(null);
  const generation=useRef(0);
  const [billReview,setBillReview]=useState<BillEditReview|null>(null);
  const billReviewRef=useRef<BillEditReview|null>(null);
  const pendingBillRow=useRef<{command:Extract<BillEditCommand,{kind:"grade"}>;revision:string}|null>(null);
  const billUndo=useRef<BillEditReview|null>(null);
  const priceQuotesRef=useRef<DistintaPriceQuote[]>([]);
  const [priceQuotes,setPriceQuotes]=useState<DistintaPriceQuote[]>([]);
  const prezzoPending=useRef<PrezzoPending|null>(null);
  const publishQuotes=(quotes:DistintaPriceQuote[])=>{priceQuotesRef.current=quotes;setPriceQuotes(quotes);};
  const publishBillReview=(review:BillEditReview|null)=>{
    billReviewRef.current=review;
    setBillReview(review);
  };
  const clear=()=>{pendingBillRow.current=null;pendingRef.current=null;reviewRef.current=null;prezzoPending.current=null;generation.current++;publishBillReview(null);};
  const revision=industrialRevision(lines,locale);
  const currentRevision=useRef(revision);
  currentRevision.current=revision;
  useEffect(()=>{if(!enabled){billUndo.current=null;pendingBillRow.current=null;pendingRef.current=null;reviewRef.current=null;prezzoPending.current=null;priceQuotesRef.current=[];generation.current++;billReviewRef.current=null;setBillReview(null);setPriceQuotes([]);}},[enabled]);
  useEffect(()=>()=>{generation.current++;reviewRef.current=null;},[]);
  const it=locale==="it";
  const text=(a:string,b:string)=>it?a:b;
  const currentBillReview=enabled&&billReview?.revision===billEditRevision(lines,locale)?billReview:null;
  const draftRevision=billEditRevision(lines,locale);
  const editTurn=(message:string):BillEditCommand|null=>{
    if(!applyBillEdit)return null;
    const review=billReviewRef.current;
    const direct=parseBillEditCommand(message,Boolean(review&&review.revision===draftRevision));
    if(direct)return direct;
    const pending=pendingBillRow.current;
    const row=pending?parseBillEditRowReply(message):null;
    return pending&&pending.revision===draftRevision&&row!==null?{...pending.command,row}:null;
  };
  const industrialDialog:IndustrialDialogControls|undefined=enabled?{
    locale,
    matches:message=>producerSearchOnly?isIndustrialProducerSearchTurn(message,pendingRef.current):simulation.test(message.trim())||planning.test(message.trim())||Boolean(editTurn(message))||isDistintaPrezzoTurn(message,prezzoPending.current)||isIndustrialDialogTurn(message,pendingRef.current)||Boolean(generative&&/^(?:conferma piano|annulla piano|confirm plan|cancel plan)$/i.test(message.trim())),
    reset:(keepDraftHistory=false)=>{if(!keepDraftHistory)billUndo.current=null;clear();},
    hasBroaderOffer:()=>producerSearchOnly&&pendingRef.current?.kind==="broader_offer"&&pendingRef.current.revision===revision&&coverageRef.current?.country()===pendingRef.current.country,
    billEditPending:Boolean(currentBillReview),
    turn:async(message,hasProposals)=>{
      if(producerSearchOnly&&!isIndustrialProducerSearchTurn(message,pendingRef.current))return text("Questa ricerca consulta solo evidenze tecniche dei produttori.","This search only consults technical producer evidence.");
      if(!ready){clear();return text("La Distinta non è pronta. Completa o ripristina la bozza prima di procedere.","The bill is not ready. Complete or restore your draft first.");}
      if(hasProposals){clear();return text("Prima verifica e aggiungi oppure scarta gli articoli proposti. Non eseguo analisi sulla Distinta in attesa di conferma.","Review and add or discard the proposed items first. I do not analyse an unconfirmed bill.");}
      if(!producerSearchOnly&&simulation.test(message.trim())){
        clear();
        const match=/^(?:simula|simulate)\s+gpt(?:\s*:\s*(?:riga|row)\s+(\d{1,2})\s+(?:spessore|wall|thickness)\s+(\d{1,3}(?:[.,]\d{1,3})?)\s*mm)?$/i.exec(message.trim());
        if(!match)return text("Esempio di simulazione locale · Simula GPT: riga 1 spessore 8 mm","Local example · Simulate GPT: row 1 wall 8 mm");
        const comparison=match[1]?{row:Number(match[1]),wallMm:Number(match[2].replace(",","."))}:null;
        const summary=allComplete&&previewMass({
          objective:message.trim(),locale,country:null,rows:projectCoverageDraft(lines,"IT",locale).rows
        },{version:GENERATIVE_PLAN_VERSION,kind:"plan",steps:[{tool:"propose_distinta",comparison}]});
        return text("Simulazione locale senza API. ","Local simulation without API calls. ")+
          (summary||text("Verifica le righe della Distinta e indica uno spessore alternativo valido.","Check the bill rows and choose a valid alternative thickness."));
      }
      const requestedPlan=planning.test(message.trim());
      if(requestedPlan&&!generative){
        clear();
        return text("GPT non disponibile. Prova «Simula GPT» per il peso teorico della Distinta.","GPT unavailable. Try “Simulate GPT” for the theoretical mass of the bill.");
      }
      const prezzo=requestedPlan?null:interpretDistintaPrezzoTurn(message,{
        lines,locale:locale==="en"?"en":"it",pending:prezzoPending.current,quotes:priceQuotesRef.current,revision:draftRevision,
      });
      const edit=requestedPlan?null:editTurn(message)??(prezzo?.kind==="bill_edit"?prezzo.command:null);
      const fmtBill=(n:number)=>new Intl.NumberFormat(it?"it-IT":"en-GB",{maximumFractionDigits:3}).format(n);
      const totalText=(totals:ReturnType<typeof billEditTotals>)=>
        fmtBill(totals.totalMeters)+" m · "+fmtBill(totals.totalTonnes)+" t";
      if(edit){
        if(edit.kind==="summary"){
          const totals=billEditTotals(lines);
          if(!totals.rowCount)return text("La Distinta è vuota.","The bill is empty.");
          return (totals.complete?text("Peso e lunghezza della Distinta attuale: ","Current bill weight and length: "):text("Totali parziali delle righe calcolabili: ","Partial totals from calculable rows: "))+totalText(totals)+
            (totals.complete?text(". Valori calcolati sui dati della bozza, non pesi di consegna.",". Values calculated from the draft, not delivered weight."):text(". Alcuni articoli sono incompleti.",". Some items are incomplete."));
        }
        if(edit.kind==="confirm"){
          const review=billReviewRef.current;
          clear();
          if(!review||review.revision!==billEditRevision(lines,locale))
            return text("La proposta non è più valida. Ripeti la modifica sulla Distinta attuale.","The proposal is no longer valid. Request the edit on the current bill.");
          if(!applyBillEdit?.(review))return text("Modifica non applicata: controlla lo stato della bozza e riprova.","Edit not applied. Review the draft and try again.");
          billUndo.current={
            revision:billEditRevision(review.rows,locale),
            rows:lines.map(row=>({...row})),
            changes:review.changes.map(change=>({...change,before:change.after??change.before,after:change.before})),
            before:review.after,after:review.before,
          };
          const priceNote=priceAfterBillChange(lines,review.rows,priceQuotesRef.current,it?"it":"en");
          return text("Distinta aggiornata. ","Bill updated. ")+priceNote;
        }
        if(edit.kind==="undo"){
          const undo=billUndo.current;
          if(billReviewRef.current?.revision===draftRevision)
            return text("Prima applica o scarta la modifica in anteprima.","Apply or discard the proposed edit first.");
          if(!undo||undo.revision!==draftRevision){
            billUndo.current=null;
            return text("Non trovo una modifica della chat da annullare sulla Distinta attuale.","There is no chat edit to undo on the current bill.");
          }
          if(!applyBillEdit?.(undo))return text("Non sono riuscita a ripristinare la bozza. La Distinta è invariata.","I could not restore the draft. The bill is unchanged.");
          billUndo.current=null;
          clear();
          return text("Ultima modifica annullata.","Last edit undone.");
        }
        if(edit.kind==="cancel"){clear();return text("Modifica annullata. Distinta invariata.","Edit cancelled. Bill unchanged.");}
        clear();
        // Full-string local command; no model, persistence or network involved.
        const proposal=proposeBillEdit(edit,lines,locale);
        if(!proposal.ok){
          if(edit.kind==="grade"&&proposal.reason==="ambiguousRow")
            pendingBillRow.current={command:edit,revision:draftRevision};
          const reasons={
            ambiguousRow:text("Su quale articolo vuoi impostare "+(edit.kind==="grade"?edit.grade:"questa qualità")+"?","Which item should I update?"),
            empty:text("Aggiungi almeno un articolo prima di modificare la Distinta.","Add at least one item before editing."),
            row:text("Indica il numero di un articolo presente nella Distinta.","Specify an existing item number."),
            amount:text("La quantità o lo spessore non è valido o è ambiguo. Controlla il valore.","The amount or thickness is invalid or ambiguous. Check the value."),
            unit:text("La riga usa un'altra unità. Modificala nell'editor per evitare conversioni implicite.","The item uses another unit. Change it in the editor to avoid implicit conversion."),
            geometry:text("Non posso verificare questa modifica tecnica con i dati della riga. Controlla geometria, norma, qualità e dimensioni nell'editor.","I cannot verify this technical edit with the current item data. Check geometry, standard, grade and dimensions in the editor."),
            incomplete:text("Completa i dati tecnici e commerciali della riga prima di modificare la quantità.","Complete the item data before changing its quantity."),
            unchanged:text("Il valore è già quello richiesto. Nessuna modifica necessaria.","The value is already as requested. No change needed.")
          };
          return reasons[proposal.reason];
        }
        publishBillReview(proposal.review);revealBill?.();
        return text("Ho preparato la modifica nell’anteprima. Vuoi applicarla?","The edit is ready in the preview. Apply it?");
      }
      // A different request abandons the unconfirmed local edit.
      pendingBillRow.current=null;
      publishBillReview(null);
      if(prezzo?.kind==="reply"){
        prezzoPending.current=prezzo.pending;
        if(prezzo.quotes)publishQuotes(prezzo.quotes);
        return prezzo.message;
      }
      if(prezzo?.kind==="rfq"){
        prezzoPending.current=null;
        const focusBill=()=>document.querySelector<HTMLElement>('[data-testid="distinta-choose-suppliers"]')?.focus();
        if(revealBill){revealBill();window.requestAnimationFrame(focusBill);}else focusBill();
        return prezzo.message;
      }
      if(prezzo?.kind==="search"){
        prezzoPending.current=null;
        const focusBill=()=>document.querySelector<HTMLElement>('[data-testid="distinta-choose-suppliers"]')?.focus();
        const rfqNote=prezzo.thenRfq
          ? text(" Usa «Scegli i fornitori» per la bozza sulla revisione corrente. Destinatari e contenuto restano da confermare. Nessun invio."," Use “Choose suppliers” for a draft on the current revision. Recipients and content still need confirmation. Nothing is sent.")
          : "";
        if(!allComplete||!lines.length)return text("Completa prima tutte le righe della Distinta, poi cerca i produttori. Non ho creato alcuna RFQ.","Complete all bill rows before searching producers. No RFQ has been created.");
        const outcome=await coverageRef.current?.search(prezzo.country);
        if(currentRevision.current!==revision||outcome==="stale")return text("La Distinta è cambiata durante l'analisi. Ripeti la ricerca.","The bill changed during analysis. Search again.");
        if(prezzo.thenRfq){if(revealBill){revealBill();window.requestAnimationFrame(focusBill);}else focusBill();}
        if(typeof outcome==="object"&&outcome.status==="ready")return outcome.reply+rfqNote;
        if(outcome==="locked"||outcome==="disabled")return text("Non posso cercare produttori in questo Paese con il tuo accesso attuale.","I can’t search for producers in this country with your current access.")+rfqNote;
        if(outcome==="busy")return text("Una ricerca è in corso o è appena terminata. Riprova tra qualche secondo.","A search is running or has just finished. Try again shortly.");
        return prezzo.message+rfqNote;
      }
      const selectedCountry=coverageRef.current?.country()||null;
      const cleanMessage=message.trim();
      if(generative&&/^(?:annulla piano|cancel plan)$/i.test(cleanMessage)){
        clear();return text("Piano annullato. Nessuna ricerca eseguita.","Plan cancelled. No search executed.");
      }
      if(generative&&/^(?:conferma piano|confirm plan)$/i.test(cleanMessage)){
        const p=reviewRef.current;clear();const run=generation.current;
        if(!p||p.revision!==revision||p.input.country!==selectedCountry)return text("Non c'è un piano valido per la Distinta attuale. Richiedi una nuova proposta.","No valid plan for the current bill. Request a new proposal.");
        try{
          const r=await generative.confirm(p.input,p.review);
          if(run!==generation.current||currentRevision.current!==revision||(coverageRef.current?.country()||null)!==selectedCountry)
            return text("La Distinta o il territorio sono cambiati. Risultato non mostrato.","The bill or territory has changed. Result not shown.");
          if(r.status!=="ready_for_review")return text("Conferma non disponibile o già utilizzata. Nessuna nuova chiamata al modello eseguita.","Confirmation unavailable or already used. No new model call was made.");
          if(r.coverage&&selectedCountry&&!coverageRef.current?.showReviewedCoverage(selectedCountry,r.coverage))
            return text("Il contesto è cambiato. Risultato non mostrato.","The context changed. Result not shown.");
          const fmt=(n:number)=>new Intl.NumberFormat(it?"it-IT":"en-GB",{maximumFractionDigits:3}).format(n);
          const totals=r.calculation.totals;
          const comparison=r.calculation.comparison;
          const calc=text("Totali teorici delle righe originali: ","Theoretical totals for original rows: ")+fmt(totals.meters)+" m · "+fmt(totals.tonnes)+" t.";
          const compare=comparison?text(" Confronto ipotetico di spessore: "," Hypothetical wall comparison: ")+fmt(comparison.originalWallMm)+" → "+fmt(comparison.alternativeWallMm)+" mm; "+fmt(comparison.original.weightKgM)+" → "+fmt(comparison.alternative.weightKgM)+" kg/m. "+text("Non applicato. Verifica ingegneristica necessaria.","Not applied. Engineering review required."):"";
          const strategy=r.strategy?text(" Strategia da verificare: "," Verification strategy: ")+r.strategy.singleCompanyCandidates.length+text(" candidati su tutte le righe; "," candidates with clues on all rows; ")+r.strategy.splitVerificationCandidates.length+text(" candidati per ricerca distribuita; "," split verification candidates; ")+r.strategy.uncoveredLineIds.length+text(" righe non coperte. Consulta le evidenze nel pannello. Disponibilità non confermata."," uncovered rows. Review the panel evidence. Availability is not confirmed."):"";
          return calc+compare+strategy+text(" Nessuna modifica o RFQ inviata."," No changes or RFQ sent.");
        }catch{return text("Esecuzione non disponibile. Nessun nuovo tentativo automatico.","Execution unavailable. No automatic retry.");}
      }
      const objective=generative?/^(?:pianifica|plan)\s*:\s*(.*)$/i.exec(cleanMessage)?.[1]?.trim():undefined;
      if(generative&&/^(?:pianifica|plan)\s*:/i.test(cleanMessage)){
        clear();const run=generation.current;
        if(!objective||objective.length>1000||!allComplete||!lines.length||lines.length>12)return text("Completa la Distinta e indica un obiettivo di massimo 1000 caratteri. Usa soltanto il caso sintetico autorizzato.","Complete the bill and enter an objective of up to 1000 characters. Use only the approved synthetic case.");
        const input:GenerativeReviewInput={objective,locale,country:selectedCountry,rows:projectCoverageDraft(lines,selectedCountry??"IT",locale).rows};
        try{
          const r=await generative.preview(input);
          if(run!==generation.current||currentRevision.current!==revision||(coverageRef.current?.country()||null)!==selectedCountry)
            return text("La Distinta o il territorio sono cambiati. Piano non riutilizzabile.","The bill or territory has changed. Plan cannot be reused.");
          if(r.status==="needs_clarification"){
            const fields={objective:text("obiettivo","objective"),country:text("Paese","country"),row:text("riga","row"),thickness:text("spessore","wall thickness"),engineering_review:text("verifica ingegneristica","engineering review")};
            return text("Serve un chiarimento: ","Clarification required: ")+fields[r.field]+text(". Nessuna ricerca avviata.",". No search started.");
          }
          if(r.status!=="waiting_review")return text("Pianificatore non disponibile per questo caso pilota o budget. Puoi usare la ricerca e i confronti esistenti. Nessun nuovo tentativo automatico.","Planner unavailable for this pilot case or budget. Use existing search and comparison tools. No automatic retry.");
          const summary=previewMass(input,r.review.plan);
          if(!summary||r.review.rowCount!==input.rows.length||r.review.country!==selectedCountry)
            return text("Piano non verificabile sulla Distinta. Nessuna ricerca avviata.","Plan cannot be verified against this bill. No search started.");
          reviewRef.current={input,review:r.review,revision};
          return text("Piano proposto, non eseguito: ","Proposed plan, not executed: ")+r.review.rowCount+text(" righe; calcoli teorici; "," rows; theoretical calculation; ")+(r.review.country??text("nessun Paese","no country"))+"; "+r.review.maxEvidencePages+text(" ricerche distinte al massimo."," distinct searches at most.")+" "+summary+(r.review.plan.steps.some(s=>s.tool==="suggest_suppliers")?text(" Strategia fornitori da verificare."," Supplier verification strategy."):"")+text(" Controlla la Distinta e scrivi «conferma piano» oppure «annulla piano». Nessuna disponibilità o equivalenza è confermata."," Review the bill and type “confirm plan” or “cancel plan”. Availability and equivalence are not confirmed.");
        }catch{return text("Pianificazione non disponibile. Nessun nuovo tentativo automatico.","Planning unavailable. No automatic retry.");}
      }
      // A new ordinary turn abandons any pending generative review, but
      // does not change the existing deterministic clarification flow.
      reviewRef.current=null;generation.current++;
      const plan=planIndustrialTurn(message,{lines,locale,country:coverageRef.current?.country()??"",pending:pendingRef.current,allComplete,allowExploratory,producerSearchOnly});
      if(!plan)return text("Non ho riconosciuto una richiesta industriale supportata.","I did not recognise a supported industrial request.");
      const offer=pendingRef.current,turnId=generation.current;
      pendingRef.current=plan.pending;
      if(plan.kind==="reply")return plan.message;
      if(plan.kind==="rfq"||plan.kind==="expert"){
        // Guide only. Never invoke createRfqHub or synthesize a click.
        const testId=plan.kind==="expert"?"distinta-ask-valuation":"distinta-choose-suppliers";
        const focusBill=()=>document.querySelector<HTMLElement>('[data-testid="'+testId+'"]')?.focus();
        if(revealBill){revealBill();window.requestAnimationFrame(focusBill);}else focusBill();
        return plan.message;
      }
      if(plan.kind==="sources")return coverageRef.current?.revealSources()?plan.message:
        text("Non ci sono fonti consultabili per questa analisi. Cerca prima i produttori per la Distinta attuale.","There are no sources to review for this analysis. Search producers for the current bill first.");
      if(plan.kind!=="search")return plan.message;
      const outcome=plan.broaden?await coverageRef.current?.search(plan.country,true):await coverageRef.current?.search(plan.country);
      if(currentRevision.current!==revision||outcome==="stale")return text("La Distinta è cambiata durante l'analisi. Ripeti la ricerca.","The bill changed during analysis. Search again.");
      if(typeof outcome==="object"&&outcome.status==="ready"){
        if(producerSearchOnly&&outcome.recommendation&&turnId===generation.current)onProducerRecommendation?.(outcome.recommendation);
        if(producerSearchOnly&&plan.country==="IT"&&outcome.offerBroaderSearch)
          pendingRef.current={kind:"broader_offer",revision,country:"IT"};
        return outcome.reply;
      }
      if(outcome==="locked"||outcome==="disabled")return text("Non posso cercare produttori in questo Paese con il tuo accesso attuale.","I can’t search for producers in this country with your current access.");
      // Preserve the question, never schedule a retry. Only a fresh reply can
      // request another lookup, subject to the same access and cooldown checks.
      if(outcome==="busy"&&producerSearchOnly&&plan.broaden&&offer?.kind==="broader_offer"&&
        turnId===generation.current&&offer.revision===revision&&coverageRef.current?.country()===offer.country){
        pendingRef.current=offer;
        return text("Attendi qualche secondo, poi rispondi di nuovo «sì» per ampliare la ricerca in Italia.",
          "Wait a few seconds, then reply “yes” again to broaden the search in Italy.");
      }
      if(outcome==="busy")return text("Una ricerca è in corso o è appena terminata. Riprova tra qualche secondo.","A search is running or has just finished. Try again shortly.");
      return text("Non sono riuscito a completare la ricerca. Possiamo riprovare, ma per ora non posso dirti se ci siano produttori adatti.","I couldn’t complete the search. We can try again, but for now I can’t tell you whether there are suitable producers.");
    }
  }:undefined;
  return {coverageRef,industrialDialog,billEditReview:currentBillReview,priceQuotes};
}
