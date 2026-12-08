"use client";

import {useEffect,useRef} from "react";
import type {BuyerDistintaDraftLine} from "@/lib/buyer-distinta";
import type {CoverageLocale} from "@/lib/super-ai1-chat-coverage-input";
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
export function useIndustrialConversation({enabled,lines,locale,ready,allComplete}:{
  enabled:boolean;lines:readonly BuyerDistintaDraftLine[];locale:CoverageLocale;ready:boolean;allComplete:boolean;
}){
  const coverageRef=useRef<IndustrialCoverageHandle>(null);
  const pendingRef=useRef<IndustrialPending|null>(null);
  const revision=industrialRevision(lines,locale);
  const currentRevision=useRef(revision);
  currentRevision.current=revision;
  useEffect(()=>{if(!enabled)pendingRef.current=null;},[enabled]);
  const it=locale==="it";
  const text=(a:string,b:string)=>it?a:b;
  const industrialDialog:IndustrialDialogControls|undefined=enabled?{
    locale,
    matches:message=>isIndustrialDialogTurn(message,pendingRef.current),
    reset:()=>{pendingRef.current=null;},
    turn:async(message,hasProposals)=>{
      if(!ready){pendingRef.current=null;return text("La Distinta non è pronta. Completa o ripristina la bozza prima di procedere.","The bill is not ready. Complete or restore your draft first.");}
      if(hasProposals){pendingRef.current=null;return text("Prima verifica e aggiungi oppure scarta gli articoli proposti. Non eseguo analisi sulla Distinta in attesa di conferma.","Review and add or discard the proposed items first. I do not analyse an unconfirmed bill.");}
      const plan=planIndustrialTurn(message,{lines,locale,country:coverageRef.current?.country()??"",pending:pendingRef.current,allComplete});
      if(!plan)return text("Non ho riconosciuto una richiesta industriale supportata.","I did not recognise a supported industrial request.");
      pendingRef.current=plan.pending;
      if(plan.kind==="reply")return plan.message;
      if(plan.kind==="rfq"){
        // Guide only. Never invoke createRfqHub or synthesize a click.
        document.querySelector<HTMLElement>('[data-testid="distinta-choose-suppliers"]')?.focus();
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
