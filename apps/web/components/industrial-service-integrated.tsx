"use client";
import Link from "next/link";
import { useEffect,useState,useRef,useTransition } from "react";
import { IndustrialServiceDraftPanel,IndustrialServiceOfferPanel,type MaterialReference } from "./industrial-service-workspace";
import type { ServiceLine,ServiceOffer } from "@/lib/industrial-service-quote";
import { networkLabelIt } from "@/lib/network-taxonomy-it";
import { initialServiceRows,serviceQuantityLabel,serviceCountLabel,type ServiceFormRow } from "@/lib/industrial-service-workspace-model";
import type { BuyerServiceWorkspace,ProcessorServiceWorkspace,ServiceActionResult,ServiceMaterial,ScopedServiceLine } from "@/lib/industrial-service-api-model";
import { loadServiceBuyer,createServiceBuyer,releaseServiceBuyer,revokeServiceBuyer,loadServiceProcessor,saveServiceProcessor,submitServiceProcessor } from "@/app/(italian)/(workspace)/commercial/service-actions";
const box="min-w-0 rounded-xl border border-[#d7e7dd] bg-white p-3 sm:p-4";
const button="min-h-11 rounded-lg bg-[#175640] px-3 py-2 text-sm font-semibold text-white disabled:opacity-50";
const secondary="min-h-11 rounded-lg border border-[#bfd0c5] bg-white px-3 py-2 text-xs font-semibold text-[#175640] disabled:opacity-50";
const money=(c:number|null)=>c===null?"—":(c/100).toLocaleString("it-IT",{style:"currency",currency:"EUR"});
const date=(v:string)=>new Intl.DateTimeFormat("it-IT",{dateStyle:"short",timeZone:"Europe/Rome"}).format(new Date(v));
function materialView(m:ServiceMaterial){return {description:m.position+". "+m.description,standard:m.standard,grade:[m.grade,m.finish].filter(Boolean).join(" · "),quantityLabel:m.quantityLabel};}
function ScopeReview({lines}:{lines:ScopedServiceLine[]}){
 return <ul className="divide-y divide-[#e2ebe5]" data-testid="industrial-service-disclosure">{lines.map(l=><li key={l.id} className="py-2">
 <p className="break-words text-sm font-semibold text-[#173f35]">{l.description}</p><p className="text-xs text-[#566b5f]">{l.kind==="setup"?"Attrezzaggio":"Lavorazione"} · {networkLabelIt(l.capabilityKey,"Lavorazione dichiarata")} · {serviceQuantityLabel(l.quantity,l.unit)}</p>
 <ul className="mt-1 space-y-1 pl-3 text-xs text-[#405e4b]">{l.materials.map((m,i)=><li key={i}>{m.position}. {m.description} · {[m.standard,m.grade,m.finish,m.quantityLabel].filter(Boolean).join(" · ")}</li>)}</ul></li>)}</ul>;
}
export function IndustrialServiceBuyerWorkspace({snapshotId,materials,initial,canWrite}:{snapshotId:string;materials:MaterialReference[];initial:BuyerServiceWorkspace;canWrite:boolean}){
 const [data,setData]=useState(initial),[lines,setLines]=useState<ServiceLine[]>([]),[selected,setSelected]=useState<string[]>([]),[confirmed,setConfirmed]=useState(false),[revoke,setRevoke]=useState<string|null>(null),[error,setError]=useState<string|null>(null),[pending,start]=useTransition();
 const draftId=useRef<string|null>(null);
 const run=(action:()=>Promise<ServiceActionResult<BuyerServiceWorkspace>>)=>start(async()=>{
  setError(null);
  try{const r=await action();if(!r.ok){setError(r.message);return;}setData(r.value);setSelected([]);setConfirmed(false);setRevoke(null);}catch{setError("Operazione non verificabile. Aggiorna la pagina.");}
 });
 const reset=()=>{setData({...data,detail:null,candidates:[],candidatesAvailable:false});setLines([]);setSelected([]);setConfirmed(false);setRevoke(null);setError(null);draftId.current=null;};
 const detail=data.detail,edit=canWrite&&!data.archived;
 return <section id="lavorazioni" aria-label="Lavorazioni collegate alla distinta" data-testid="industrial-service-buyer-workspace" className={box+" space-y-3"}>
  <header className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-base font-bold text-[#173f35]">Lavorazioni</h2><p className="text-xs text-[#566b5f]">Conto lavoro · la distinta dei materiali non cambia.</p></div>
   {edit&&detail&&<button type="button" disabled={pending} className={secondary} onClick={reset}>+ Nuova richiesta</button>}</header>
  {data.requests.length>0&&<label className="block text-xs font-semibold text-[#405e4b]">Richieste collegate (ultime 30)<select aria-label="Richieste collegate" disabled={pending} className="mt-1 block min-h-11 w-full rounded-lg border border-[#bfd0c5] bg-white px-2 text-sm" value={detail?.id??""} onChange={e=>{const id=e.target.value;if(id)run(()=>loadServiceBuyer(snapshotId,id));else reset();}}><option value="">Nuova richiesta</option>{data.requests.map((r,i)=><option key={r.id} value={r.id}>{date(r.createdAt)} · {serviceCountLabel(r.lineCount,"operazione","operazioni")} · {r.status==="draft"?"Bozza":"Condivisa"} · {i+1}</option>)}</select></label>}
  {detail===null?(edit?<IndustrialServiceDraftPanel snapshotId={snapshotId} materials={materials} capabilities={data.capabilities} lines={lines} onChange={next=>{setLines(next);draftId.current=null;}} showMaterials={false} canWrite={edit} pending={pending} onSaveDraft={r=>{draftId.current??=crypto.randomUUID();const id=draftId.current;run(()=>createServiceBuyer(snapshotId,id,[...r.lines]));}}/>:<p className="text-xs text-[#566b5f]">Distinta in sola lettura. Non è possibile preparare nuove lavorazioni.</p>):<>
   <div className="rounded-lg border border-[#e2ebe5] p-3"><p className="text-xs font-semibold text-[#175640]">{detail.status==="draft"?"Bozza salvata · nessuna condivisione":"Perimetro condiviso"}</p><ScopeReview lines={detail.lines}/></div>
   {detail.status==="draft"?<div className="space-y-2" data-testid="industrial-service-recipient-review">
     <h3 className="text-sm font-bold text-[#173f35]">Terzisti selezionati dal Network</h3>
     <p className="text-xs text-[#566b5f]">Solo aziende salvate da te, collegate a un'organizzazione attiva e con tutte le competenze dichiarate richieste. Capacità da confermare dal fornitore.</p>
     {!data.candidatesAvailable?<p role="status" className="text-xs text-[#8c511c]">Disponibilità dei destinatari non verificabile con l'accesso corrente.</p>:data.candidates.length===0?<p className="text-xs text-[#566b5f]">Nessun terzista idoneo nella tua shortlist.</p>:<div className="divide-y divide-[#e2ebe5]">{data.candidates.map(c=><label key={c.id} className="flex min-h-11 items-center gap-2 text-sm text-[#173f35]"><input type="checkbox" disabled={!edit||pending||(!selected.includes(c.id)&&selected.length>=10)} checked={selected.includes(c.id)} onChange={e=>{setConfirmed(false);setSelected(old=>e.target.checked?[...old,c.id]:old.filter(x=>x!==c.id));}}/><span className="min-w-0 break-words">{c.name} · {c.country}</span></label>)}</div>}
     <div className="flex flex-wrap gap-2"><Link href="/network?role=processor_service_provider" className={secondary+" inline-flex items-center"}>Cerca terzisti nel Network</Link><button type="button" className={secondary} disabled={pending} onClick={()=>run(()=>loadServiceBuyer(snapshotId,detail.id))}>Aggiorna shortlist</button></div>
     <label className="flex min-h-11 gap-2 items-center text-xs text-[#405e4b]"><input type="checkbox" disabled={!edit||pending||selected.length===0} checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{selected.length===1?"Confermo il destinatario":"Confermo i "+selected.length+" destinatari"} e la condivisione esclusiva delle operazioni e dei materiali mostrati sopra. Nessun invio email.</label>
     <button type="button" className={button} disabled={!edit||pending||!confirmed||selected.length===0} onClick={()=>run(()=>releaseServiceBuyer(snapshotId,detail.id,selected,confirmed))}>Conferma richiesta lavorazioni</button>
    </div>:<section aria-label="Offerte ricevute" className="space-y-2"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-bold text-[#173f35]">Offerte ricevute · lavorazioni</h3><button type="button" className={secondary} disabled={pending} onClick={()=>run(()=>loadServiceBuyer(snapshotId,detail.id))}>Aggiorna offerte</button></div>
      {detail.recipients.map((r,i)=><article key={r.id} className="rounded-lg border border-[#e2ebe5] p-3" data-testid="industrial-service-received-offer"><div className="flex flex-wrap items-center justify-between gap-2"><Link href={"/network/"+r.companyId} className="text-sm font-semibold text-[#175640] underline">{r.companyName??("Terzista "+(i+1)+" · profilo")}</Link><span className="text-xs text-[#566b5f]">{r.revoked?"Accesso revocato":serviceCountLabel(r.revisions.length,"revisione","revisioni")}</span></div>
        {r.revisions.length===0?<p className="mt-1 text-xs text-[#566b5f]">Nessuna offerta condivisa.</p>:<ul className="mt-1 divide-y divide-[#e2ebe5]">{[...r.revisions].sort((a,b)=>b.revisionNo-a.revisionNo).map(v=><li key={v.id} className="py-2 text-xs"><div className="flex flex-wrap items-center justify-between gap-2"><span>Rev. {v.revisionNo} · {date(v.submittedAt)} · {v.coveredLines}/{v.requestedLines} righe complete</span><strong className="text-[#173f35]">{v.fullServiceTotalCents===null?money(v.quotedSubtotalCents)+" · parziale":money(v.fullServiceTotalCents)}</strong></div><details className="mt-1"><summary className="cursor-pointer text-[#405e4b]">Dettaglio prezzi</summary>{v.offer.responses.map(line=><p key={line.lineId} className="mt-1 break-words">{detail.lines.find(l=>l.id===line.lineId)?.description} · {line.status==="not_available"?"Non disponibile":serviceQuantityLabel(line.quantity,line.unit)+" × "+line.rateEur.replace(".",",")+" €/unità"}</p>)}</details></li>)}</ul>}
        {canWrite&&!r.revoked&&(revoke===r.id?<div className="mt-2 flex flex-wrap gap-2"><button type="button" className={secondary} disabled={pending} onClick={()=>run(()=>revokeServiceBuyer(snapshotId,detail.id,r.id,true))}>Conferma revoca accesso</button><button type="button" className={secondary} onClick={()=>setRevoke(null)}>Annulla</button></div>:<button type="button" className={secondary+" mt-2"} disabled={pending} onClick={()=>setRevoke(r.id)}>Revoca accesso</button>)}
      </article>)}
      <p className="text-xs text-[#566b5f]">Importi netti del servizio. Nessuna aggiudicazione automatica; costi materiali separati.</p>
    </section>}
  </>}
  {pending&&<p role="status" className="text-xs text-[#566b5f]">Operazione in corso…</p>}{error&&<p role="alert" className="text-xs text-[#982f21]">{error}</p>}
 </section>;
}
export function IndustrialServiceProcessorInbox({initial,canWrite}:{initial:ProcessorServiceWorkspace;canWrite:boolean}){
 const [ready,setReady]=useState(false);
 useEffect(()=>{setReady(true);},[]);
 const [data,setData]=useState(initial),[rows,setRows]=useState<ServiceFormRow[]>([]),[error,setError]=useState<string|null>(null),[pending,start]=useTransition();
 const run=(action:()=>Promise<ServiceActionResult<ProcessorServiceWorkspace>>)=>start(async()=>{
  setError(null);try{const r=await action();if(!r.ok){setError(r.message);return;}setData(r.value);setRows(r.value.detail?initialServiceRows(r.value.detail.lines,r.value.detail.savedDraft?.offer??null):[]);}catch{setError("Operazione non verificabile. Aggiorna la pagina.");}
 });
 const detail=data.detail;
 if(!data.inbox.length)return null;
 return <section id="richieste-lavorazioni" aria-label="Richieste lavorazioni ricevute" data-testid="industrial-service-processor-inbox" data-service-ready={ready?"true":"false"} aria-busy={!ready||pending} className={box+" space-y-3"}>
  <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-base font-bold text-[#173f35]">Richieste lavorazioni ricevute</h2><span className="text-xs text-[#566b5f]">{data.inbox.length} recenti · conto lavoro</span></div>
  <label className="block text-xs font-semibold text-[#405e4b]">Richiesta<select aria-label="Richiesta" className="mt-1 block min-h-11 w-full rounded-lg border border-[#bfd0c5] bg-white px-2 text-sm" disabled={!ready||pending} value={detail?.recipientId??""} onChange={e=>{if(!ready||pending)return;const id=e.target.value;if(id)run(()=>loadServiceProcessor(id));else{setData({...data,detail:null});setRows([]);}}}><option value="">Apri una richiesta</option>{data.inbox.map((r,i)=><option key={r.id} value={r.id}>{date(r.releasedAt)} · {serviceCountLabel(r.lineCount,"operazione","operazioni")} · {serviceCountLabel(r.revisionCount,"revisione","revisioni")} · {i+1}</option>)}</select></label>
  {detail&&<IndustrialServiceOfferPanel key={detail.recipientId+":"+detail.version} lines={detail.lines} materials={detail.lines.flatMap(l=>l.materials.map(materialView)).filter((m,i,all)=>all.findIndex(x=>JSON.stringify(x)===JSON.stringify(m))===i)} materialsByLine={Object.fromEntries(detail.lines.map(l=>[l.id,l.materials.map(materialView)]))} rows={rows} onChange={setRows} version={detail.version} savedDraft={detail.savedDraft} revisions={detail.revisions} canWrite={canWrite} pending={pending} error={error} onSave={(offer:ServiceOffer,version:number)=>run(()=>saveServiceProcessor(detail.recipientId,offer,version))} onSubmit={(version:number,confirmed:true)=>run(()=>submitServiceProcessor(detail.recipientId,version,confirmed))}/>}
  {error&&!detail&&<p role="alert" className="text-xs text-[#982f21]">{error}</p>}
 </section>;
}
