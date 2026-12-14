"use client";

import {useEffect,useRef} from "react";
import type {BuyerDistintaDraftLine} from "@/lib/buyer-distinta";
import {projectCoverageDraft,type CoverageLocale} from "@/lib/super-ai1-chat-coverage-input";
import type {GenerativeChatActions,GenerativeReviewInput,ReviewedPlan} from "@/lib/super-ai1-generative-review-contract";
import {isIndustrialDialogTurn,planIndustrialTurn,industrialRevision,type IndustrialPending} from "@/lib/super-ai1-industrial-dialog";
import type {IndustrialCoverageHandle} from "./super-ai1-industrial-coverage-panel";

export type IndustrialDialogControls = {
  locale:CoverageLocale;
  matches:(message:string)=>boolean;
  reset:()=>void;
  turn:(message:string,hasProposals:boolean)=>Promise<string>;
};

/** One local conversation context for the existing intake composer. It may
 * request the existing gated read-only evidence action, never commercial writes.
 * No transcript or pending clarification crosses the server boundary. */
export function useIndustrialConversation({enabled,lines,locale,ready,allComplete,generative,revealBill}:{
  enabled:boolean;lines:readonly BuyerDistintaDraftLine[];locale:CoverageLocale;ready:boolean;allComplete:boolean;generative?:GenerativeChatActions;
  revealBill?:()=>void;
}){
  const coverageRef=useRef<IndustrialCoverageHandle>(null);
  const pendingRef=useRef<IndustrialPending|null>(null);
  const reviewRef=useRef<{input:GenerativeReviewInput;review:ReviewedPlan;revision:string}|null>(null);
  const generation=useRef(0);
  const clear=()=>{pendingRef.current=null;reviewRef.current=null;generation.current++;};
  const revision=industrialRevision(lines,locale);
  const currentRevision=useRef(revision);
  currentRevision.current=revision;
  useEffect(()=>{if(!enabled){pendingRef.current=null;reviewRef.current=null;generation.current++;}},[enabled]);
  useEffect(()=>()=>{generation.current++;reviewRef.current=null;},[]);
  const it=locale==="it";
  const text=(a:string,b:string)=>it?a:b;
  const industrialDialog:IndustrialDialogControls|undefined=enabled?{
    locale,
    matches:message=>isIndustrialDialogTurn(message,pendingRef.current)||Boolean(generative&&(/^(?:pianifica|plan)\s*:/i.test(message.trim())||/^(?:conferma piano|annulla piano|confirm plan|cancel plan)$/i.test(message.trim()))),
    reset:clear,
    turn:async(message,hasProposals)=>{
      if(!ready){clear();return text("La Distinta non è pronta. Completa o ripristina la bozza prima di procedere.","The bill is not ready. Complete or restore your draft first.");}
      if(hasProposals){clear();return text("Prima verifica e aggiungi oppure scarta gli articoli proposti. Non eseguo analisi sulla Distinta in attesa di conferma.","Review and add or discard the proposed items first. I do not analyse an unconfirmed bill.");}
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
          reviewRef.current={input,review:r.review,revision};
          const step=r.review.plan.steps[0];
          const comparison=step.tool==="propose_distinta"?step.comparison:null;
          return text("Piano proposto, non eseguito: ","Proposed plan, not executed: ")+r.review.rowCount+text(" righe; calcoli teorici; "," rows; theoretical calculation; ")+(r.review.country??text("nessun Paese","no country"))+"; "+r.review.maxEvidencePages+text(" ricerche distinte al massimo."," distinct searches at most.")+(comparison?text(" Confronto ipotetico riga "," Hypothetical comparison row ")+comparison.row+": "+comparison.wallMm+" mm.":"")+(r.review.plan.steps.some(s=>s.tool==="suggest_suppliers")?text(" Strategia fornitori da verificare."," Supplier verification strategy."):"")+text(" Controlla la Distinta e scrivi «conferma piano» oppure «annulla piano». Nessuna disponibilità o equivalenza è confermata."," Review the bill and type “confirm plan” or “cancel plan”. Availability and equivalence are not confirmed.");
        }catch{return text("Pianificazione non disponibile. Nessun nuovo tentativo automatico.","Planning unavailable. No automatic retry.");}
      }
      // A new ordinary turn abandons any pending generative review, but
      // does not change the existing deterministic clarification flow.
      reviewRef.current=null;generation.current++;
      const plan=planIndustrialTurn(message,{lines,locale,country:coverageRef.current?.country()??"",pending:pendingRef.current,allComplete});
      if(!plan)return text("Non ho riconosciuto una richiesta industriale supportata.","I did not recognise a supported industrial request.");
      pendingRef.current=plan.pending;
      if(plan.kind==="reply")return plan.message;
      if(plan.kind==="rfq"){
        // Guide only. Never invoke createRfqHub or synthesize a click.
        const focusBill=()=>document.querySelector<HTMLElement>('[data-testid="distinta-choose-suppliers"]')?.focus();
        if(revealBill){revealBill();window.requestAnimationFrame(focusBill);}else focusBill();
        return plan.message;
      }
      if(plan.kind==="sources")return coverageRef.current?.revealSources()?plan.message:
        text("Non ci sono fonti consultabili per questa analisi. Cerca prima i produttori per la Distinta attuale.","There are no sources to review for this analysis. Search producers for the current bill first.");
      if(plan.kind!=="search")return plan.message;
      const outcome=await coverageRef.current?.search(plan.country);
      if(currentRevision.current!==revision||outcome==="stale")return text("La Distinta è cambiata durante l'analisi. Ripeti la ricerca.","The bill changed during analysis. Search again.");
      if(outcome==="ready")return plan.message;
      if(outcome==="locked"||outcome==="disabled")return text("La ricerca non è autorizzata per questo profilo o territorio. Controlla l'accesso Produttori PRO.","Search is not authorised for this profile or territory. Check Producer PRO access.");
      if(outcome==="busy")return text("Una ricerca è in corso o è appena terminata. Riprova tra qualche secondo.","A search is running or has just finished. Try again shortly.");
      return text("Non ho potuto verificare le evidenze. Controlla la Distinta e riprova; non è una conferma di assenza di fornitori.","I could not verify the evidence. Review the bill and try again; this does not establish that no suppliers exist.");
    }
  }:undefined;
  return {coverageRef,industrialDialog};
}
