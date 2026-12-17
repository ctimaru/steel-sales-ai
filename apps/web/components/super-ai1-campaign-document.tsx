"use client";

import type {CampaignSummary,ContinuityLocale} from "@/lib/super-ai1-commercial-continuity";
import type {CampaignDocumentData,DispatchDocumentState,SupplierDocumentState} from "@/lib/super-ai1-campaign-document";

/** UI readback only: authorised server rows plus the canonical forms'
 * current local draft. Never presents the draft as a verified email. */
export function SuperAi1CampaignDocument({data,summary,suppliers,dispatch,locale,fullPreview=false}:{data:CampaignDocumentData;summary:CampaignSummary;suppliers:SupplierDocumentState|null;dispatch:DispatchDocumentState|null;locale:ContinuityLocale;fullPreview?:boolean}){
  const it=locale==="it",tr=(a:string,b:string)=>it?a:b;
  const fmt=(n:number|null)=>n===null||!Number.isFinite(n)?"—":new Intl.NumberFormat(it?"it-IT":"en-GB",{maximumFractionDigits:3}).format(n);
  const review=summary.phase==="review";
  const deadline=review&&dispatch?.deadline?new Date(dispatch.deadline):null;
  const draft=review?dispatch?.message:data.draftMessage;
  return <section data-testid="super-ai1-commercial-document" aria-label={tr("Documento commerciale di sola lettura","Read-only commercial document")} className="min-w-0 space-y-4 break-words">
    <div className="rounded-xl border border-[#d5e1d9] bg-white p-3">
      <p className="text-xs font-medium text-[#52685b]">{tr("Distinta associata","Attached bill")}</p>
      {summary.lineCount===null||summary.totalMeters===null||summary.totalTonnes===null?<p className="mt-1 text-sm text-[#79511e]">{tr("Riepilogo non disponibile","Summary unavailable")}</p>:<>
        <p className="mt-1 text-lg font-semibold tabular-nums text-[#173f35]">{fmt(summary.totalMeters)} m · {fmt(summary.totalTonnes)} t</p>
        <p className="mt-1 text-xs text-[#52685b]">{summary.lineCount} {summary.lineCount===1?tr("articolo","item"):tr("articoli","items")}</p>
      </>}
      {data.materials?.length?<ul className="mt-2 divide-y divide-[#dce5df] border-t border-[#dce5df]">
        {(fullPreview?data.materials:data.materials.slice(0,3)).map(line=><li key={line.id} className="py-2"><p className="text-xs font-semibold text-[#173f35]">{line.description}</p><p className="mt-0.5 text-xs text-[#52685b]">{line.detail}</p></li>)}
      </ul>:null}
      {!fullPreview&&data.materials&&data.materials.length>3?<p className="mt-2 text-xs text-[#52685b]">{tr("Altri articoli nei dettagli della Distinta: ","More items in the bill details: ")}{data.materials.length-3}</p>:null}
    </div>
    {!review&&suppliers?<section className="space-y-2 px-2">
      <p className="text-sm font-semibold text-[#173f35]">{suppliers.query?tr("Risultati della ricerca","Search results"):suppliers.label}</p>
      {suppliers.query?<p className="text-xs text-[#52685b]">{suppliers.query}</p>:null}
      {suppliers.state==="loading"?<p className="text-xs text-[#52685b]">{tr("Ricerca in corso…","Loading…")}</p>:suppliers.state==="unavailable"?<p className="text-xs text-[#79511e]">{tr("Risultati non disponibili","Results unavailable")}</p>:<>
        <p className="text-xs text-[#52685b]">{suppliers.count??"—"} {suppliers.count===1?tr("risultato","result"):tr("risultati","results")}</p>
        <p className="text-xs text-[#52685b]">{tr("Consulta i contatti in Destinatari; non sono una conferma di compatibilità tecnica.","See the contacts in Recipients; they do not establish technical compatibility.")}</p>
      </>}
    </section>:null}
    <section className="px-2">
      <h3 className="text-sm font-semibold text-[#173f35]">{tr("Destinatari aggiunti","Added recipients")}{data.recipients!==null?" · "+data.recipients.length:""}</h3>
      {data.recipients===null?<p className="mt-1 text-xs text-[#79511e]">{tr("Elenco non disponibile","Recipient list unavailable")}</p>:data.recipients.length===0?<p className="mt-1 text-xs text-[#52685b]">{tr("Nessun fornitore aggiunto.","No supplier added.")}</p>:<ul className="mt-2 divide-y divide-[#dce5df] rounded-xl border border-[#d5e1d9] bg-white">
        {data.recipients.map(row=><li key={row.id} className="px-3 py-2"><p className="text-sm font-medium text-[#173f35]">{row.name}</p><p className={"mt-0.5 break-all text-xs "+(row.email?"text-[#52685b]":"text-[#79511e]")}>{row.email||tr("Email mancante","Email missing")}</p></li>)}
      </ul>}
    </section>
    {review||fullPreview?<section className="space-y-2 border-t border-[#d5e1d9] px-2 pt-3" data-testid="super-ai1-request-draft-preview">
      <h3 className="text-sm font-semibold text-[#173f35]">{review?tr("Messaggio e scadenza","Message and deadline"):tr("Bozza del testo","Draft message")}</h3>
      <p className="text-xs text-[#52685b]">{deadline&&Number.isFinite(deadline.getTime())?deadline.toLocaleString(it?"it-IT":"en-GB",{dateStyle:"medium",timeStyle:"short"}):tr("Scadenza da definire","Deadline pending")}</p>
      <p className="whitespace-pre-wrap break-words rounded-xl border border-[#d5e1d9] bg-white p-3 text-sm leading-6 text-[#173f35]">{draft||tr("Messaggio da preparare","Message pending")}</p>
      <p className="text-[11px] leading-5 text-[#52685b]">{review?tr("Bozza del messaggio. Controlla i destinatari e conferma solo in Verifica RFQ.","Message draft. Review recipients and confirm only in Review RFQ."):tr("Testo della bozza, non inviato. Completa destinatari e scadenza prima della verifica RFQ.","Unsent draft text. Complete recipients and deadline before RFQ review.")}</p>
    </section>:null}
  </section>;
}
