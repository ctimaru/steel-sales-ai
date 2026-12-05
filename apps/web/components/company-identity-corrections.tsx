"use client";

import { useActionState, useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { identityFields,identityLabels,identityStatus,identityReason,identityInitial,
  type IdentityField,type IdentityReview,type IdentityCorrection,type IdentityActionState } from "@/lib/company-identity-corrections";

type Action=(state:IdentityActionState,form:FormData)=>Promise<IdentityActionState>;
const button="inline-flex min-h-11 items-center justify-center rounded-lg border border-[#c5d5ce] px-3 py-2 text-sm font-medium text-[#1a5144] hover:bg-[#edf5f2] disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1a5144]";
const input="mt-1 min-h-11 w-full min-w-0 rounded-lg border border-[#c5d5ce] bg-white px-3 py-2 text-sm text-[#34453e] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#1a5144]";
const label="block min-w-0 text-xs font-medium text-[#52645b]";
const date=(v:string)=>new Intl.DateTimeFormat("it-IT",{dateStyle:"medium",timeStyle:"short",timeZone:"Europe/Rome"}).format(new Date(v));

function CorrectionForm({action,company,operation,correction,children,submit}:{action:Action;company:string;operation:string;correction?:string;children?:ReactNode;submit:string}){
  const [state,dispatch,pending]=useActionState(action,identityInitial);
  const [key,setKey]=useState("");
  const router=useRouter();
  useEffect(()=>{setKey(crypto.randomUUID());},[]);
  useEffect(()=>{if(state.status==="success"){router.refresh();setKey(crypto.randomUUID());}},[state,router]);
  return <form action={dispatch} className="min-w-0 space-y-2">
    <input type="hidden" name="company" value={company}/>
    <input type="hidden" name="operation" value={operation}/>
    <input type="hidden" name="request_key" value={key}/>
    {correction?<input type="hidden" name="correction" value={correction}/>:null}
    <fieldset disabled={pending||!key} className="min-w-0 space-y-2">
      {children}
      <button className={button} disabled={pending||!key}>{pending?"Registrazione…":submit}</button>
    </fieldset>
    {state.message?<p role={state.status==="error"?"alert":"status"} className="break-words text-xs leading-5 text-[#52645b]">{state.message}</p>:null}
  </form>;
}

function Proposal({action,company,review}:{action:Action;company:string;review:IdentityReview}){
  const [field,setField]=useState<IdentityField>("legal_name");
  const [kind,setKind]=useState("owner_declaration");
  const [value,setValue]=useState("");
  const [old,setOld]=useState<string|null>(review.current.legal_name);
  return <details className="rounded-lg border border-[#dce7df] bg-white p-3">
    <summary className="cursor-pointer font-semibold text-sm text-[#1a5144]">Proponi una correzione</summary>
    <div className="mt-3">
      <CorrectionForm company={company} operation="submit" action={action} submit="Registra proposta">
        <label className={label}>Dato da correggere
          <select className={input} name="field" value={field} onChange={e=>{const next=e.target.value as IdentityField;setField(next);setOld(review.current[next]);setValue("");}}>
            {identityFields.map(f=><option key={f} value={f}>{identityLabels[f]}</option>)}
          </select>
        </label>
        <p className="break-words text-xs text-[#52645b]">Valore di partenza: <strong>{old??"Non presente"}</strong></p>
        {old!==review.current[field]?<p role="status" className="text-xs text-[#52645b]">Il valore attuale è cambiato. <button type="button" className="underline" onClick={()=>setOld(review.current[field])}>Aggiorna il confronto</button></p>:null}
        <input type="hidden" name="expected_old" value={old??""}/>
        <input type="hidden" name="expected_null" value={String(old===null)}/>
        <label className={label}>Nuovo valore
          <input name="proposed" className={input} required minLength={2} maxLength={field==="legal_name"?255:128} value={value} onChange={e=>setValue(e.target.value)}/>
        </label>
        <label className={label}>Provenienza
          <select name="source_kind" className={input} value={kind} onChange={e=>setKind(e.target.value)}>
            <option value="owner_declaration">Dichiarazione aziendale</option>
            <option value="first_party_reference">Riferimento al sito ufficiale</option>
          </select>
        </label>
        {kind==="first_party_reference"?<label className={label}>Pagina HTTPS del sito ufficiale<input type="url" name="source_url" className={input} maxLength={500} required/></label>:<input type="hidden" name="source_url" value=""/>}
        <label className={label}>Nota (facoltativa)<textarea className={input} name="note" maxLength={400} rows={2}/></label>
        <p className="text-xs leading-5 text-[#52645b]">Non inserire dati personali, password o documenti riservati. La proposta non modifica subito l’identità pubblica.</p>
      </CorrectionForm>
    </div>
  </details>;
}
function HistoryItem({item,company,action}:{item:IdentityCorrection;company:string;action:Action}){
  const terminal=item.application!=="not_applied"||item.status==="withdrawn";
  const refresh=item.refresh;
  return <article className="min-w-0 space-y-2 rounded-lg border border-[#dce7df] bg-white p-3">
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h3 className="text-sm font-semibold text-[#253c34]">{identityLabels[item.field]}</h3>
      <span className="rounded-md bg-[#edf3ef] px-2 py-1 text-xs font-medium text-[#34453e]">{identityStatus[terminal&&item.application!=="not_applied"?item.application:item.status]}</span>
    </div>
    <div className="grid min-w-0 gap-2 sm:grid-cols-2 text-sm">
      <div className="min-w-0 break-words [overflow-wrap:anywhere]"><p className="text-xs text-[#52645b]">Prima</p>{item.previous??"Non presente"}</div>
      <div className="min-w-0 break-words [overflow-wrap:anywhere]"><p className="text-xs text-[#52645b]">Proposto</p>{item.proposed}</div>
    </div>
    <p className="text-xs text-[#52645b]">{item.sourceKind==="owner_declaration"?"Dichiarazione aziendale":"Riferimento prima parte"} · <time dateTime={item.createdAt}>{date(item.createdAt)}</time></p>
    {item.assessment?<p className="text-xs leading-5 text-[#52645b]">Ultima valutazione archiviata: <strong>{identityStatus[item.assessment.status]}</strong> · {date(item.assessment.at)}. Non attesta lo stato attuale.</p>:null}
    {refresh?<div className="rounded-md bg-[#f3f6f4] p-2 text-xs leading-5">
      <p className="font-semibold">{identityStatus[refresh.status]}{refresh.historical?" · storico":""}</p>
      {refresh.reason?<p>{identityReason[refresh.reason]??"Esito registrato."}</p>:null}
      <p>{refresh.recordedAt?date(refresh.recordedAt):date(refresh.requestedAt)}</p>
      {refresh.sourceUrl?<p className="break-words [overflow-wrap:anywhere]">Fonte: {refresh.sourceUrl}</p>:null}
      <p>La verifica non autorizza automaticamente un aggiornamento.</p>
    </div>:null}
    <details className="text-xs leading-5 text-[#43524c]">
      <summary className="cursor-pointer py-2 font-semibold text-[#1a5144]">Storico · {item.events.length+item.history.length} eventi</summary>
      {item.sourceUrl?<p className="break-words [overflow-wrap:anywhere]">Riferimento dichiarato: {item.sourceUrl}</p>:null}
      {item.note?<p className="break-words [overflow-wrap:anywhere]">{item.note}</p>:null}
      <ol className="space-y-2 border-l border-[#dce7df] pl-3">
        {item.events.map((ev,i)=><li key={i}><strong>{identityStatus[ev.kind]}</strong> · <time dateTime={ev.at}>{date(ev.at)}</time>{ev.note?<p className="break-words [overflow-wrap:anywhere]">{ev.note}</p>:null}</li>)}
        {item.history.map((ev,i)=><li key={"application:"+i}><strong>{identityStatus[ev.action]}</strong> · <time dateTime={ev.at}>{date(ev.at)}</time><p className="break-words [overflow-wrap:anywhere]">{ev.before} → {ev.after}</p></li>)}
      </ol>
    </details>
    {!terminal&&item.field==="legal_name"&&item.status==="pending_verification"&&(!refresh||refresh.historical)?
      <CorrectionForm company={company} operation="refresh" correction={item.id} action={action} submit="Richiedi verifica"/>:null}
    {!terminal?<details className="border-t border-[#e5ebe7] pt-2">
      <summary className="cursor-pointer py-1 text-xs font-semibold text-[#1a5144]">Aggiorna dichiarazione</summary>
      <div className="mt-2">
        <CorrectionForm company={company} operation="decide" correction={item.id} action={action} submit="Registra decisione">
          <label className={label}>Decisione<select name="decision" className={input}>
            <option value="owner_supported">Conferma dichiarazione</option><option value="owner_disputed">Contesta</option><option value="owner_withdrawn">Ritira definitivamente</option>
          </select></label>
          <label className={label}>Motivazione<textarea name="note" className={input} minLength={12} maxLength={400} rows={2} required/></label>
        </CorrectionForm>
      </div>
    </details>:null}
  </article>;
}
export function CompanyIdentityCorrections({company,review,action}:{company:string;review:IdentityReview|null;action:Action}){
  return <section aria-label="Correzioni identità aziendale" data-testid="company-identity-corrections" className="min-w-0 space-y-3 rounded-xl border border-[#dce7df] bg-[#fafcfb] p-3 sm:p-4">
    <h2 className="text-sm font-semibold text-[#253c34]">Correzioni dei dati identificativi</h2>
    <p className="text-xs leading-5 text-[#52645b]">Proposte, fonti e storico delle decisioni. Separati dalla pubblicazione del profilo.</p>
    {!review?<p role="status" className="text-xs text-[#52645b]">Il servizio di correzione non è disponibile per questo profilo. Gli altri dati restano gestibili.</p>:<>
      <Proposal action={action} company={company} review={review}/>
      {review.corrections.length===0?<p className="text-xs text-[#52645b]">Nessuna proposta registrata.</p>:review.corrections.map(item=><HistoryItem key={item.id} item={item} company={company} action={action}/>)}
      {review.nextCursor?<a className="inline-block py-2 text-xs font-semibold text-[#1a5144] underline" href={"/network/manage?identityBefore="+review.nextCursor+"#overview"}>Correzioni precedenti</a>:null}
      <a className="inline-block py-2 text-xs font-semibold text-[#1a5144] underline" href="/network/manage#overview">Ultime correzioni</a>
    </>}
  </section>;
}
