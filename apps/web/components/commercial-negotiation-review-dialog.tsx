"use client";

import { useEffect, useRef } from "react";
import type { MaterialNegotiationReview } from "@/lib/commercial-negotiation-review";
import type { MaterialScenarioLine } from "@/lib/commercial-negotiation-engine";
import { formatOfferMoney as money, type DecisionLineLabel } from "@/lib/commercial-offer-view";

type Prepared=Extract<MaterialNegotiationReview,{status:"prepared"}>;
type Props={review:Prepared;lines:readonly DecisionLineLabel[];scenarioLines:readonly MaterialScenarioLine[];validUntil:string|null;onDismiss:()=>void};
const action="min-h-11 rounded-lg border px-3 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#21634e]";
const decimal=(v:string)=>v.replace(".",",");
const day=(v:string|null)=>v?v.split("-").reverse().join("/"):"Non documentata";

/** D3 private preview only. No server grant, send action, composer mutation
 * or network IO. Parent unmounts on any scope/revision/target change. */
export function CommercialNegotiationReviewDialog({review,lines,scenarioLines,validUntil,onDismiss}:Props){
  const dialog=useRef<HTMLDialogElement>(null),heading=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{
    const node=dialog.current;if(!node)return;
    const previous=document.activeElement instanceof HTMLElement?document.activeElement:null;
    node.showModal();heading.current?.focus();
    return ()=>{if(node.open)node.close();if(previous?.isConnected&&!previous.matches(":disabled"))previous.focus();};
  },[]);
  const privateData=review.buyerOnly,delta=privateData.reductionCents;
  const percent=privateData.reductionBasisPoints===null?null:(Math.abs(privateData.reductionBasisPoints)/100).toLocaleString("it-IT",{maximumFractionDigits:2})+"%";
  return <dialog ref={dialog} onCancel={event=>{event.preventDefault();onDismiss();}}
    onKeyDown={event=>{
      if(event.key!=="Tab")return;
      const buttons=Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
      if(!buttons.length)return;
      const first=buttons[0],last=buttons[buttons.length-1],active=document.activeElement;
      if(event.shiftKey&&(active===first||active===heading.current)){event.preventDefault();last.focus();}
      else if(!event.shiftKey&&(active===last||active===heading.current)){event.preventDefault();first.focus();}
    }}
    aria-labelledby="c5d3-review-title" aria-describedby="c5d3-review-status"
    data-testid="negotiation-review-dialog"
    className="fixed inset-0 m-auto max-h-[calc(100dvh_-_1.5rem)] w-[calc(100%_-_1.5rem)] max-w-[36rem] overflow-hidden rounded-xl border border-[#c7d8ce] bg-white p-0 text-[#243e32] shadow-xl backdrop:bg-black/40">
    <div className="flex max-h-[calc(100dvh_-_1.5rem)] min-w-0 flex-col">
      <header className="flex shrink-0 items-start justify-between gap-2 border-b border-[#dce6df] px-4 py-3">
        <div className="min-w-0">
          <h2 id="c5d3-review-title" ref={heading} tabIndex={-1} className="break-words text-base font-bold text-[#173f35] focus-visible:outline-2 focus-visible:outline-[#21634e]">Conferma controproposta</h2>
          <p id="c5d3-review-status" className="mt-1 text-xs leading-5 text-[#51685a]">Anteprima privata · Invio assistito non abilitato</p>
        </div>
        <button type="button" className={action+" shrink-0 border-[#c6d5cd] bg-white text-[#214f3e]"} aria-label="Chiudi anteprima" onClick={onDismiss}>Chiudi</button>
      </header>
      <div className="min-h-0 min-w-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-3">
        <section aria-label="Destinatario e revisione" data-testid="negotiation-review-recipient" className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#51685a]">Destinatario selezionato</p>
          <p className="mt-1 break-words [overflow-wrap:anywhere] text-sm font-bold text-[#173f35]">{privateData.supplierName??"Fornitore "+review.source.supplierId.slice(-6)}</p>
          <p className="mt-1 break-words [overflow-wrap:anywhere] text-xs leading-5 text-[#405e4b]">RFQ {review.source.rfqId} · Rev. {review.source.revisionNo}</p>
          <p className="text-xs leading-5 text-[#405e4b]">Validità dichiarata: {day(validUntil)} · Identità e revisione da riconfermare lato server.</p>
        </section>
        <section aria-label="Analisi privata" data-testid="negotiation-review-private" className="min-w-0 rounded-lg border border-[#c7dbce] bg-[#f3f8f4] p-3">
          <h3 className="text-xs font-bold text-[#214f3e]">Analisi privata — non condivisa</h3>
          <div className="mt-2 grid min-w-0 grid-cols-1 gap-2 min-[360px]:grid-cols-2">
            <div className="min-w-0"><p className="text-xs text-[#51685a]">Offerta originale</p><p data-testid="negotiation-review-original" className="break-words [overflow-wrap:anywhere] text-base font-bold tabular-nums text-[#173f35]">{money(privateData.originalCents)}</p></div>
            <div className="min-w-0"><p className="text-xs text-[#51685a]">Controproposta ipotetica</p><p data-testid="negotiation-review-proposed" className="break-words [overflow-wrap:anywhere] text-base font-bold tabular-nums text-[#173f35]">{money(privateData.proposedCents)}</p></div>
          </div>
          <p className="mt-2 break-words text-xs font-semibold text-[#214f3e]">{delta<0?"Aumento ipotetico":"Riduzione richiesta"}: {money(Math.abs(delta))}{percent?" · "+percent:""}</p>
          <p className="mt-1 text-xs leading-5 text-[#405e4b]">IVA, trasporto e altri oneri esclusi. Non è un risparmio o una consegna confermata.</p>
        </section>
        <section aria-label="Anteprima per il fornitore" data-testid="negotiation-review-shared" className="min-w-0">
          <h3 className="text-xs font-bold text-[#214f3e]">Informazioni destinate al fornitore</h3>
          <div className="mt-2 divide-y divide-[#dce6df] rounded-lg border border-[#dce6df] bg-white">
            {review.recipientDraft.counterTargets.map((target,index)=>{
              const line=lines.find(l=>l.id===target.lineId),normalized=scenarioLines.find(l=>l.lineId===target.lineId);
              return <article key={target.lineId} data-testid="negotiation-review-target" className="min-w-0 p-3">
                <p className="break-words [overflow-wrap:anywhere] text-xs font-semibold text-[#243e32]">{line?.title??"Riga "+(index+1)}</p>
                {line?.detail&&<p className="mt-1 break-words [overflow-wrap:anywhere] text-xs text-[#51685a]">{line.detail}</p>}
                <p className="mt-1 break-words [overflow-wrap:anywhere] text-sm font-bold tabular-nums text-[#173f35]">{decimal(target.value)} {target.basis==="eur_t"?"€/t":"€/m"}</p>
                {normalized&&<p className="mt-1 break-words [overflow-wrap:anywhere] text-xs text-[#405e4b]">Equivalenti: {decimal(normalized.normalizedEurT)} €/t · {decimal(normalized.normalizedEurM)} €/m</p>}
              </article>;
            })}
            <p className="break-words [overflow-wrap:anywhere] p-3 text-xs leading-5 text-[#243e32]">{review.recipientDraft.body}</p>
          </div>
          <p className="mt-2 text-xs leading-5 text-[#405e4b]">Nessun benchmark, confronto con concorrenti o totale interno sarà condiviso. La bozza manuale in chat non cambia.</p>
        </section>
      </div>
      <footer className="shrink-0 border-t border-[#dce6df] bg-white px-4 py-3">
        <p className="mb-2 text-xs leading-5 text-[#51685a]">Conferma non operativa: manca l'accettazione dell'autorizzazione e della consegna.</p>
        <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2">
          <button type="button" className={action+" border-[#c6d5cd] bg-white text-[#214f3e]"} onClick={onDismiss}>Torna alla simulazione</button>
          <button type="button" disabled className={action+" cursor-not-allowed border-[#c6d5cd] bg-[#e8eeea] text-[#51685a]"}>Conferma e invia</button>
        </div>
      </footer>
    </div>
  </dialog>;
}
