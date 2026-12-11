"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { sendSupplierNegotiationMessage, startSupplierQuoteRevision } from "@/app/(public)/rfq/respond/[token]/actions";
import { buildSupplierNegotiationView, formatSupplierRate, supplierMessageLabel,
  type SupplierNegotiationPayload, type SupplierOwnQuote } from "@/lib/commercial-supplier-negotiation-view";
export type { SupplierNegotiationPayload } from "@/lib/commercial-supplier-negotiation-view";

function formatDateTime(value:string|null|undefined){
  if(!value)return "—";
  const date=new Date(value);
  if(!Number.isFinite(date.getTime()))return "—";
  return new Intl.DateTimeFormat("it-IT",{timeZone:"Europe/Rome",dateStyle:"medium",timeStyle:"short"}).format(date);
}
const action="inline-flex min-h-11 items-center justify-center rounded-lg border px-3 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#21634e]";
const primary=action+" border-[#173f35] bg-[#173f35] text-white disabled:cursor-not-allowed disabled:border-[#c6d5cd] disabled:bg-[#e8eeea] disabled:text-[#51685a]";
const secondary=action+" border-[#c6d5cd] bg-white text-[#214f3e]";
export function RfqSupplierNegotiation({token,negotiation,quote,portalCanRespond,requestedLineIds}:{
  token:string;negotiation:SupplierNegotiationPayload|null;quote:SupplierOwnQuote|null;
  portalCanRespond:boolean;requestedLineIds:readonly string[];
}){
  const router=useRouter(), lock=useRef(false);
  const [hydrated,setHydrated]=useState(false);
  const [message,setMessage]=useState(""),[feedback,setFeedback]=useState<string|null>(null);
  const [uncertain,setUncertain]=useState(false),[openedRevision,setOpenedRevision]=useState<number|null>(null);
  const [pending,startTransition]=useTransition();
  useEffect(()=>{setHydrated(true);},[]);
  const model=buildSupplierNegotiationView({negotiation,portalCanRespond,quote,requestedLineIds});
  const ready=hydrated&&!pending&&!uncertain;
  function sendMessage(){
    if(!ready||!model.canMessage||!message.trim()||lock.current)return;
    lock.current=true;setFeedback(null);
    const draft=message;
    startTransition(async()=>{
      try{
        const result=await sendSupplierNegotiationMessage(token,draft);
        if(!result.ok){setFeedback(result.error??"Invio non riuscito.");return;}
        setMessage(current=>current===draft?"":current);
        setFeedback("Messaggio registrato nella trattativa.");router.refresh();
      }catch{setUncertain(true);setFeedback("Esito non verificato. Aggiorna la pagina prima di riprovare.");}
      finally{lock.current=false;}
    });
  }
  function openRevision(){
    if(!ready||!model.canRevise||!quote||openedRevision===quote.revision_no||lock.current)return;
    lock.current=true;setFeedback(null);
    const revision=quote.revision_no;
    startTransition(async()=>{
      try{
        const result=await startSupplierQuoteRevision(token);
        if(!result.ok){setFeedback(result.error??"Non è stato possibile aprire la revisione.");return;}
        setOpenedRevision(revision);
        setFeedback("Nuova revisione aperta. Aggiorna la tua offerta nel modulo.");router.refresh();
      }catch{setUncertain(true);setFeedback("Esito non verificato. Aggiorna la pagina prima di riprovare.");}
      finally{lock.current=false;}
    });
  }
  return <section aria-label="Trattativa privata" data-testid="supplier-negotiation-workspace"
    data-supplier-negotiation-ready={hydrated?"true":"false"} inert={!hydrated} aria-busy={!hydrated||pending}
    className="min-w-0 overflow-hidden rounded-xl border border-[#cddbd6] bg-white">
    <header className="flex flex-wrap items-start justify-between gap-2 border-b border-[#e5ebe8] px-4 py-3">
      <div className="min-w-0">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-[#1a5144]">Trattativa privata</p>
        <h2 className="mt-1 text-base font-bold text-[#173f35]">Chiarimenti e negoziazione</h2>
        <p className="mt-1 text-xs leading-5 text-[#52615b]">Solo la tua offerta e le informazioni condivise dal buyer.</p>
      </div>
      <span data-testid="supplier-negotiation-status" className="rounded-md border border-[#d6e5dc] bg-[#edf5f2] px-2 py-1 text-xs font-semibold text-[#173f35]">{model.status}</span>
    </header>
    {model.currentQuote&&<div data-testid="supplier-negotiation-own-quote" className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e5ebe8] px-4 py-2 text-xs">
      <span className="font-semibold text-[#405e4b]">La tua offerta · Rev. {model.currentQuote.revision}</span>
      <span className="text-[#52615b]">{model.currentQuote.status}</span>
    </div>}
    {!model.valid?<p className="px-4 py-3 text-sm text-[#52615b]">Trattativa non disponibile. Ricarica la pagina per verificare lo stato.</p>:
      model.requestLabel?<div data-testid="supplier-active-request" className="space-y-3 border-b border-[#dce6df] bg-[#f3f8f4] px-4 py-3">
        <div>
          <p className="text-xs font-semibold text-[#405e4b]">Richiesta attiva{model.round?" · Turno "+model.round:""}</p>
          <h3 className="mt-1 break-words text-sm font-bold text-[#173f35]">{model.request==="counter_target"?"Counter target condiviso":model.requestLabel}</h3>
          {model.dueAt?<p className="mt-1 text-xs font-semibold text-[#405e4b]">Risposta entro {formatDateTime(model.dueAt)}</p>:<p className="mt-1 text-xs text-[#52615b]">Nessuna nuova scadenza indicata nella trattativa.</p>}
          {model.active&&<p className="mt-2 whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-sm leading-5 text-[#35423d]">{model.active.body}</p>}
          {(!model.active||model.inconsistent)&&<p className="mt-2 text-xs font-semibold text-[#7b5e2b]">Dettaglio della richiesta non verificabile. Consulta la cronologia o aggiorna la pagina.</p>}
        </div>
        {model.targets.length>0&&<div className="space-y-2" aria-label="Target esplicitamente condivisi">
          {model.targets.map(t=><article key={t.lineId} data-testid="supplier-active-target" className="min-w-0 rounded-lg border border-[#cfe1da] bg-white p-3">
            <p className="text-xs font-semibold text-[#405e4b]">Riga {t.position}</p>
            <p className="mt-1 break-words [overflow-wrap:anywhere] text-xs font-semibold text-[#243e32]">{t.description}</p>
            <div className="mt-2 grid grid-cols-1 gap-2 min-[360px]:grid-cols-2">
              <div className="min-w-0"><p className="text-xs text-[#52615b]">La tua offerta</p><p data-testid="supplier-target-own-rate" className="break-words [overflow-wrap:anywhere] text-sm font-bold tabular-nums text-[#173f35]">{t.own? t.own+" "+(t.basis==="eur_t"?"€/t":"€/m"):"Non quotata"}</p></div>
              <div className="min-w-0"><p className="text-xs text-[#52615b]">Target richiesto</p><p data-testid="supplier-target-requested-rate" className="break-words [overflow-wrap:anywhere] text-sm font-bold tabular-nums text-[#21634e]">{t.requested} {t.basis==="eur_t"?"€/t":"€/m"}</p></div>
            </div>
            <p className="mt-1 break-words text-xs text-[#405e4b]">{t.relation==="lower"?"Target inferiore alla tua offerta.":t.relation==="higher"?"Target superiore alla tua offerta.":t.relation==="equal"?"Target uguale alla tua offerta.":"Nessun prezzo confrontabile."}
              {t.equivalent?" Equivalente richiesto: "+t.equivalent+" "+(t.basis==="eur_t"?"€/m":"€/t")+".":""}</p>
          </article>)}
          <p className="text-xs leading-5 text-[#52615b]">Il target è una richiesta, non un prezzo accettato. Verifica costi, disponibilità e condizioni prima di aggiornare l'offerta.</p>
        </div>}
        <div className="flex flex-wrap items-center gap-2">
          {model.canRevise&&<button type="button" onClick={openRevision} disabled={!ready||openedRevision===quote?.revision_no} className={primary}>{pending?"Apertura…":model.request==="bafo"?"Apri revisione BAFO":"Apri revisione offerta"}</button>}
          {portalCanRespond&&quote?.status==="draft"&&model.active&&!model.inconsistent&&<a href="#rfq-supplier-offer" className={secondary}>Continua la revisione</a>}
          <a href="#rfq-supplier-offer" className={secondary}>Vedi la tua offerta</a>
        </div>
      </div>:negotiation?.status==="bafo_received"?<p className="border-b border-[#cfe1da] bg-[#edf5f2] px-4 py-3 text-sm font-semibold text-[#173f35]">Best &amp; Final Offer ricevuta dal buyer.</p>:null}
    {model.messages.length>0?<details className="border-b border-[#e5ebe8] px-4 py-3">
      <summary className="cursor-pointer rounded-sm text-sm font-semibold text-[#214f3e] focus-visible:outline-2 focus-visible:outline-[#21634e]">Cronologia trattativa · {model.messages.length}</summary>
      <div className="mt-3 space-y-2">
        {model.messages.map(item=><article key={item.id} className={"min-w-0 rounded-lg border p-3 "+(item.sender_role==="buyer"?"border-[#cfe1da] bg-[#f3f8f6]":item.sender_role==="supplier"?"ml-4 border-[#dce2df] bg-white":"border-[#e8e3d6] bg-[#fffaf1]")}>
          <div className="flex flex-wrap items-center justify-between gap-1">
            <p className="text-xs font-semibold text-[#52615b]">{item.sender_role==="buyer"?"Buyer":item.sender_role==="supplier"?"Tu":"Sistema"} · {supplierMessageLabel(item.message_type)}</p>
            <span className="text-xs text-[#52615b]">{formatDateTime(item.created_at)}</span>
          </div>
          <p className="mt-2 whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-sm leading-5 text-[#35423d]">{item.body}</p>
          {(item.counter_targets??[]).map(t=><div key={t.line_id} className="mt-2 min-w-0 rounded-md border border-[#cfe1da] bg-white px-2 py-2 text-xs">
            <p className="break-words [overflow-wrap:anywhere] font-semibold text-[#405e4b]">Riga {t.position} · {t.description}</p>
            <p className="mt-1 break-words [overflow-wrap:anywhere] tabular-nums text-[#173f35]">{formatSupplierRate(t.eur_t)} €/t · {formatSupplierRate(t.eur_m)} €/m</p>
          </div>)}
        </article>)}
      </div>
    </details>:model.valid?<p className="px-4 py-3 text-xs text-[#52615b]">Nessun messaggio nella trattativa.</p>:null}
    {model.canMessage?<div className="bg-[#fbfcfb] px-4 py-3">
      <label className="block text-xs font-semibold text-[#52615b]">Scrivi al buyer
        <textarea value={message} onChange={event=>setMessage(event.target.value)} maxLength={4000} rows={2}
          disabled={!ready} placeholder="Chiedi un chiarimento o rispondi alla richiesta…"
          className="mt-2 w-full min-w-0 rounded-lg border border-[#cfd8d4] bg-white px-3 py-2 text-sm text-[#1d2824] focus-visible:outline-2 focus-visible:outline-[#21634e]"/>
      </label>
      <button type="button" onClick={sendMessage} disabled={!ready||!message.trim()} className={primary+" mt-2"}>{pending?"Operazione in corso…":"Invia messaggio"}</button>
    </div>:model.valid?<p className="px-4 py-3 text-xs font-semibold text-[#52615b]">Trattativa in sola lettura.</p>:null}
    {feedback&&<p role="status" className="break-words border-t border-[#e5ebe8] px-4 py-2 text-xs font-semibold text-[#405e4b]">{feedback}</p>}
  </section>;
}
