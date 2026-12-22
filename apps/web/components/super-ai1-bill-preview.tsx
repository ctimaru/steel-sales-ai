"use client";

import {calculateBuyerDistintaLine,calculateBuyerDistintaTotals,type BuyerDistintaDraftLine} from "@/lib/buyer-distinta";
import type {RfqAiTextDraftResult} from "@/lib/rfq-ai-free-text";
import {canConfirmRfqAiCandidate,nextRfqReviewQuestion,type ReviewLocale} from "@/lib/rfq-ai-conversational-review";

/** Presentation only: one compact document; unapproved rows never enter
 * the canonical confirmed totals. No editing or commercial actions. */
export function SuperAi1BillPreview({title,lines,proposals,locale,saved}:{title:string;lines:BuyerDistintaDraftLine[];proposals:RfqAiTextDraftResult|null;locale:ReviewLocale;saved:boolean}){
  const it=locale==="it",tr=(a:string,b:string)=>it?a:b;
  const fmt=(n:number|null)=>n===null||!Number.isFinite(n)?"—":new Intl.NumberFormat(it?"it-IT":"en-GB",{maximumFractionDigits:3}).format(n);
  const candidates=proposals?.candidates??[];
  const calculated=lines.map(calculateBuyerDistintaLine);
  const totals=calculateBuyerDistintaTotals(calculated);
  const proposed=candidates.map(row=>({row,calc:calculateBuyerDistintaLine(row.proposedLine),ready:canConfirmRfqAiCandidate(row)}));
  const allMeters=proposed.length>0&&proposed.every(x=>x.row.sourceIntent==="buyer_request"&&x.calc.meters!==null&&Number.isFinite(x.calc.meters)&&!x.row.issues.some(i=>i.code==="invalid_quantity"||i.code==="unsupported_quantity_unit"||i.code==="invalid_bar_length"));
  const allTonnes=proposed.length>0&&proposed.every(x=>x.ready&&x.calc.tonnes!==null&&Number.isFinite(x.calc.tonnes));
  const candidateTotals=calculateBuyerDistintaTotals(proposed.map(x=>x.calc));
  const question=proposals?nextRfqReviewQuestion(candidates,proposals.rawById):null;
  const unit=(row:BuyerDistintaDraftLine,quantity:number)=>row.quantityMode==="bars"
    ? (quantity===1?tr("barra","bar"):tr("barre","bars"))
    : row.quantityMode==="meters"?"m":"t";
  const detail=(line:BuyerDistintaDraftLine)=>[line.standard,line.grade,line.quantityMode==="bars"&&line.barLengthM?line.barLengthM+" m":""].filter(Boolean).join(" · ");
  const rows=lines.map((line,i)=>({key:"confirmed-"+line.id,line,calc:calculated[i],pending:false,ready:calculated[i].complete,number:i+1}));
  const display=[...rows,...proposed.map((x,i)=>({key:"proposal-"+x.row.candidateId,line:x.row.proposedLine,calc:x.calc,pending:true,ready:x.ready,number:i+1}))];
  return <section data-testid="super-ai1-clean-bill" aria-label={tr("Anteprima Distinta di sola lettura","Read-only bill preview")} className="min-w-0">
    <header className="px-2 pb-3 pt-1">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-[#52685b]">{tr("Documento privato","Private document")}</p>
      <h2 className="mt-1 break-words text-base font-semibold tracking-tight text-[#173f35]">{title||tr("Distinta","Bill")}</h2>
      <p className="mt-1 text-xs text-[#52685b]">{saved?tr("Salvata","Saved"):tr("In preparazione","In preparation")} · {display.length} {display.length===1?tr("articolo","item"):tr("articoli","items")}</p>
    </header>
    {!display.length?<p className="rounded-xl border border-dashed border-[#cbded3] bg-white p-3 text-sm leading-6 text-[#52685b]" data-testid="distinta-empty-hint">{tr("Gli articoli compariranno qui mentre dialoghi con l'assistente.","Items will appear here as you talk to the assistant.")}</p>:null}
    {display.length>0?<ol className="divide-y divide-[#dce5df] rounded-xl border border-[#d5e1d9] bg-white" aria-label={tr("Articoli del documento","Document items")}>
      {display.map(item=><li key={item.key} className="min-w-0 px-3 py-3" data-status={item.pending?(item.ready?"review":"missing"):item.ready?"confirmed":"missing"}>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-[#52685b]">{item.pending?tr("Proposta","Proposal")+" ":tr("Articolo","Item")+" "}{item.number}</p>
            <p className="mt-0.5 break-words text-sm font-semibold leading-5 text-[#173f35]">{item.line.description||tr("Geometria da definire","Geometry to specify")}</p>
            {detail(item.line)?<p className="mt-1 break-words text-xs text-[#52685b]">{detail(item.line)}</p>:null}
          </div>
          <div className="shrink-0 text-right">
            <p className="text-sm font-semibold tabular-nums text-[#173f35]">{item.calc.quantity===null?"—":fmt(item.calc.quantity)+" "+unit(item.line,item.calc.quantity)}</p>
            <p className="mt-1 text-xs tabular-nums text-[#52685b]">{item.ready?fmt(item.calc.tonnes)+" t":tr("Peso da definire","Weight pending")}</p>
          </div>
        </div>
        <p className={"mt-2 text-[11px] font-medium "+(!item.ready?"text-[#79511e]":"text-[#175640]")}>{item.pending?(item.ready?tr("Da confermare","Awaiting confirmation"):!item.line.standard?tr("Norma da definire","Standard pending"):tr("Da completare","Incomplete")):item.ready?tr("In distinta","In bill"):tr("Da completare","Incomplete")}</p>
      </li>)}
    </ol>:null}
    {lines.length?<div className="mt-3 border-t border-[#cbded3] px-2 pt-3" data-testid="super-ai1-confirmed-totals">
      <p className="text-xs font-medium text-[#52685b]">{tr("Totali delle righe in distinta","Confirmed bill totals")}{calculated.some(x=>!x.complete)?" · "+tr("Parziali","Partial"):""}</p>
      <p className="mt-1 text-lg font-semibold tabular-nums text-[#173f35]">{calculated.some(x=>x.meters!==null)?fmt(totals.totalMeters):"—"} m <span className="font-normal text-[#7a9585]">·</span> {calculated.some(x=>x.tonnes!==null)?fmt(totals.totalTonnes):"—"} t</p>
    </div>:null}
    {proposed.length?<div className="mt-3 border-t border-[#cbded3] px-2 pt-3" data-testid="super-ai1-proposed-totals">
      <p className="text-xs font-medium text-[#52685b]">{tr("Proposte non ancora inserite","Unapproved proposals")}</p>
      <p className="mt-1 text-base font-semibold tabular-nums text-[#173f35]">{allMeters?fmt(candidateTotals.totalMeters)+" m":tr("Lunghezza da definire","Length pending")} {allTonnes?" · "+fmt(candidateTotals.totalTonnes)+" t":""}</p>
      <p className="mt-1 text-xs text-[#52685b]">{question?tr("In attesa della tua risposta nella chat.","Waiting for your answer in chat."):tr("Non incluse nei totali confermati.","Not included in confirmed totals.")}</p>
    </div>:null}
    <p className="mt-4 px-2 text-[11px] text-[#52685b]">{tr("Si aggiorna durante la conversazione.","Updates as you chat.")}</p>
  </section>;
}
