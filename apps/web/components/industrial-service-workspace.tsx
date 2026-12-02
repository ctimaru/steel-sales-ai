"use client";
import { useId, useState } from "react";
import type { ServiceLine, ServiceOffer, ServicePriceLine, ServiceUnit } from "../lib/industrial-service-quote";
import { combinedJobCost } from "../lib/industrial-service-quote";
import { prepareServiceOffer, savedServiceOfferKey, validateServiceRequest, serviceQuantityLabel, type SavedServiceDraft, type ServiceFormRow } from "../lib/industrial-service-workspace-model";

export type MaterialReference = {
  id: string; description: string; standard?: string | null; grade?: string | null;
  quantityLabel: string;
};
type CapabilityOption = { key: string; label: string };
type Revision = { id: string; revisionNo: number; fullServiceTotalCents: number | null; quotedSubtotalCents: number };
const unitLabel: Record<ServiceUnit,string> = {piece:"pezzi",lot:"lotti",hour:"ore",meter:"metri"};
const rateLabel: Record<ServiceUnit,string> = {piece:"€/pezzo",lot:"€/lotto",hour:"€/ora",meter:"€/metro"};
const field = "mt-1 min-h-10 w-full min-w-0 rounded-lg border border-[#bfd0c5] bg-white px-2.5 py-2 text-sm text-[#173f35] outline-none focus:border-[#175640] focus:ring-2 focus:ring-[#175640]/15";
const label = "block min-w-0 text-xs font-semibold text-[#405e4b]";
const primary = "min-h-11 rounded-lg bg-[#175640] px-4 py-2 text-sm font-semibold text-white hover:bg-[#104632] disabled:cursor-not-allowed disabled:opacity-50";
const secondary = "min-h-11 rounded-lg border border-[#bfd0c5] bg-white px-3 py-2 text-sm font-semibold text-[#175640] hover:bg-[#f0f8f3] disabled:opacity-50";
const money = (c:number|null) => c===null ? "—" : (c/100).toLocaleString("it-IT",{style:"currency",currency:"EUR"});
const panel="min-w-0 rounded-xl border border-[#d7e7dd] bg-white p-3 sm:p-4";
function MaterialList({materials}:{materials:readonly Omit<MaterialReference,"id">[]}) {
  return <ul className="divide-y divide-[#e2ebe5]">
    {materials.map((m,i)=><li key={i} className="grid gap-1 py-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
      <div className="min-w-0"><p className="break-words text-sm font-semibold text-[#173f35]">{m.description}</p><p className="text-xs text-[#566b5f]">{[m.standard,m.grade].filter(Boolean).join(" · ")}</p></div>
      <span className="break-words text-xs font-semibold text-[#405e4b]">{m.quantityLabel}</span>
    </li>)}
  </ul>;
}
export function IndustrialServiceDraftPanel({snapshotId,materials,capabilities,lines,onChange,onSaveDraft,canWrite,pending,error,showMaterials=true}:{
  snapshotId:string; materials:readonly MaterialReference[]; capabilities:readonly CapabilityOption[];
  lines:readonly ServiceLine[]; onChange:(lines:ServiceLine[])=>void;
  onSaveDraft:(request:{sourceSnapshotId:string;materialOwnership:"customer_supplied";lines:readonly ServiceLine[]})=>void;
  canWrite:boolean;pending:boolean;error?:string|null;showMaterials?:boolean;
}) {
  const titleId=useId();
  const editable=canWrite&&!pending;
  const valid=validateServiceRequest({snapshotId,lineIds:materials.map(m=>m.id)},lines)&&lines.every(l=>capabilities.some(c=>c.key===l.capabilityKey));
  const patch=(id:string,next:Partial<ServiceLine>)=>onChange(lines.map(l=>l.id===id?{...l,...next}:l));
  const add=()=>onChange([...lines,{id:crypto.randomUUID(),kind:"operation",capabilityKey:"",description:"",unit:"piece",quantity:"",sourceLineIds:[]}]);
  return <section aria-labelledby={titleId} data-testid="industrial-service-draft" className="space-y-3">
    <header className="flex flex-wrap items-center justify-between gap-2">
      <div className="min-w-0"><h2 id={titleId} className="text-base font-bold text-[#173f35]">Commessa industriale</h2><p className="text-xs text-[#566b5f]">Una distinta, due componenti di costo.</p></div>
      <span className="rounded-full bg-[#eef5f0] px-2.5 py-1 text-[11px] font-semibold text-[#175640]">Bozza privata</span>
    </header>
    {showMaterials&&<section className={panel} aria-label="Materiali">
      <div className="flex flex-wrap items-center justify-between gap-1"><h3 className="text-sm font-bold text-[#173f35]">Materiali</h3><span className="text-xs text-[#566b5f]">Forniti dal committente · sola lettura</span></div>
      <MaterialList materials={materials}/>
    </section>}
    <section className={panel} aria-label="Lavorazioni">
      <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-bold text-[#173f35]">Lavorazioni</h3>{canWrite&&<button type="button" className={secondary} disabled={!editable||!materials.length||!capabilities.length||lines.length>=200} onClick={add}>+ Lavorazione</button>}</div>
      {!lines.length&&<p className="mt-2 text-sm text-[#566b5f]">Aggiungi le operazioni da quotare, senza modificare la distinta dei materiali.</p>}
      <div className="mt-2 space-y-3">
      {lines.map((l,i)=><fieldset key={l.id} data-testid="industrial-service-operation-row" disabled={!editable} className="min-w-0 rounded-lg border border-[#e2ebe5] bg-[#f9fcfa] p-3">
        <legend className="px-1 text-xs font-semibold text-[#3b7257]">Operazione {i+1}</legend>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <label className={label}>Tipo<select aria-label="Tipo" className={field} value={l.kind} onChange={e=>patch(l.id,e.target.value==="setup"?{kind:"setup",unit:"lot"}:{kind:"operation"})}><option value="operation">Lavorazione</option><option value="setup">Attrezzaggio</option></select></label>
          <label className={label}>Competenza<select aria-label="Competenza" className={field} value={l.capabilityKey} onChange={e=>patch(l.id,{capabilityKey:e.target.value})}><option value="">Seleziona</option>{capabilities.map(c=><option key={c.key} value={c.key}>{c.label}</option>)}</select></label>
          <label className={label}>Quantità<input aria-label="Quantità" className={field} inputMode="decimal" value={l.quantity} onChange={e=>patch(l.id,{quantity:e.target.value})}/></label>
          <label className={label}>Unità<select aria-label="Unità" className={field} value={l.unit} disabled={!editable||l.kind==="setup"} onChange={e=>patch(l.id,{unit:e.target.value as ServiceUnit})}>{Object.entries(unitLabel).map(([v,t])=><option key={v} value={v}>{t}</option>)}</select></label>
          <label className={label+" sm:col-span-2 lg:col-span-4"}>Descrizione operativa<textarea aria-label="Descrizione operativa" rows={2} maxLength={1000} className={field} value={l.description} onChange={e=>patch(l.id,{description:e.target.value})} placeholder="Operazione, quote e tolleranze da confermare"/></label>
        </div>
        <p className="mt-2 text-xs font-semibold text-[#405e4b]">Materiali collegati (selezione esplicita)</p>
        <div className="mt-1 grid gap-1 sm:grid-cols-2">
          {materials.map(m=><label key={m.id} className="flex min-h-10 min-w-0 items-center gap-2 rounded-md border border-[#e2ebe5] bg-white px-2 text-xs text-[#173f35]"><input type="checkbox" checked={l.sourceLineIds.includes(m.id)} onChange={e=>patch(l.id,{sourceLineIds:e.target.checked?[...l.sourceLineIds,m.id]:l.sourceLineIds.filter(id=>id!==m.id)})}/><span className="min-w-0 break-words">{m.description}</span></label>)}
        </div>
        {canWrite&&<button type="button" className="mt-2 min-h-10 rounded-md px-2 text-xs font-semibold text-[#8c431e]" disabled={!editable} onClick={()=>onChange(lines.filter(x=>x.id!==l.id))}>Rimuovi operazione {i+1}</button>}
      </fieldset>)}
      </div>
      <p className="mt-3 text-xs text-[#566b5f]">Il salvataggio non condivide dati con i terzisti. La selezione e la conferma dei destinatari sono un passaggio separato.</p>
      {canWrite&&<button className={primary+" mt-2"} type="button" disabled={!editable||!valid} onClick={()=>onSaveDraft({sourceSnapshotId:snapshotId,materialOwnership:"customer_supplied",lines})}>{pending?"Salvataggio…":"Salva bozza lavorazioni"}</button>}
      {!canWrite&&<p className="mt-2 text-xs text-[#566b5f]">Consultazione in sola lettura.</p>}
      {error&&<p role="alert" className="mt-2 text-xs text-[#982f21]">{error}</p>}
    </section>
  </section>;
}
export function IndustrialServiceOfferPanel({lines,materials,rows,onChange,version,savedDraft,revisions,onSave,onSubmit,canWrite,pending,error,materialsByLine}:{
  lines:readonly ServicePriceLine[];materials:readonly Omit<MaterialReference,"id">[];
  rows:readonly ServiceFormRow[];onChange:(rows:ServiceFormRow[])=>void;
  version:number;savedDraft:SavedServiceDraft|null;revisions:readonly Revision[];materialsByLine?:Readonly<Record<string,readonly Omit<MaterialReference,"id">[]>>;
  onSave:(offer:ServiceOffer,expectedVersion:number)=>void;onSubmit:(expectedVersion:number,confirmed:true)=>void;
  canWrite:boolean;pending:boolean;error?:string|null;
}) {
  const titleId=useId();
  const [confirmedKey,setConfirmedKey]=useState<string|null>(null);
  const prepared=prepareServiceOffer(lines,rows);
  const key=savedServiceOfferKey(lines,prepared?.offer??null,version,savedDraft);
  const confirmed=key!==null&&confirmedKey===key;
  const editable=canWrite&&!pending;
  const edit=(id:string,patch:Partial<ServiceFormRow>)=>{
    setConfirmedKey(null);
    onChange(rows.map(r=>r.lineId===id?{...r,...patch}:r));
  };
  return <section aria-labelledby={titleId} data-testid="industrial-service-offer" className="space-y-3">
    <header><h2 id={titleId} className="text-base font-bold text-[#173f35]">Offerta lavorazioni</h2><p className="text-xs text-[#566b5f]">Solo il perimetro di lavorazione condiviso dal committente.</p></header>
    <section className={panel} aria-label="Materiali forniti dal committente"><h3 className="text-sm font-bold text-[#173f35]">Materiali · conto lavoro</h3><MaterialList materials={materials}/></section>
    <section className={panel} aria-label="Quotazione">
      <h3 className="text-sm font-bold text-[#173f35]">Quotazione servizi</h3>
      <div className="mt-2 space-y-2">{lines.map((l,i)=>{
        const r=rows.find(r=>r.lineId===l.id);
        const priced=prepared?.pricing.lines.find(x=>x.lineId===l.id);
        if(!r)return <p key={l.id} role="alert" className="text-xs text-[#982f21]">Risposta non disponibile.</p>;
        return <fieldset key={l.id} data-testid="industrial-service-quote-row" disabled={!editable} className="min-w-0 rounded-lg border border-[#e2ebe5] bg-[#f9fcfa] p-3">
          <legend className="px-1 text-xs font-semibold text-[#3b7257]">Riga {i+1}</legend>
          <p className="break-words text-sm font-semibold text-[#173f35]">{l.description}</p>
          <p className="text-xs text-[#566b5f]">Richiesta: {serviceQuantityLabel(l.quantity,l.unit)} · {rateLabel[l.unit]}</p>
          {materialsByLine?.[l.id]?.length?<details className="mt-1 text-xs text-[#405e4b]"><summary className="cursor-pointer">Materiali collegati alla lavorazione</summary><MaterialList materials={materialsByLine[l.id]}/></details>:null}
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            <label className={label}>Risposta<select aria-label="Risposta" value={r.status} className={field} onChange={e=>edit(l.id,{status:e.target.value as ServiceFormRow["status"]})}><option value="unanswered">Da compilare</option><option value="quoted">Quoto</option><option value="not_available">Non disponibile</option></select></label>
            <label className={label}>Quantità offerta<input aria-label="Quantità offerta" className={field} inputMode="decimal" disabled={!editable||r.status!=="quoted"} value={r.quantity} onChange={e=>edit(l.id,{quantity:e.target.value})}/></label>
            <label className={label}>Prezzo ({rateLabel[l.unit]})<input aria-label={"Prezzo ("+rateLabel[l.unit]+")"} className={field} inputMode="decimal" disabled={!editable||r.status!=="quoted"} value={r.rateEur} onChange={e=>edit(l.id,{rateEur:e.target.value})}/></label>
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-1 text-xs"><span className="text-[#566b5f]">{priced?.coverage==="full"?"Copertura completa":priced?.coverage==="partial"?"Copertura parziale":priced?.coverage==="none"?"Non disponibile":"Da completare"}</span><strong className="tabular-nums text-[#173f35]">{money(priced?.amountCents??null)}</strong></div>
        </fieldset>;
      })}</div>
      <div className="mt-3 border-t border-[#e2ebe5] pt-3" aria-live="polite">
        <p className="flex justify-between gap-2 text-sm text-[#405e4b]"><span>Subtotale quotato</span><strong>{money(prepared?.pricing.quotedSubtotalCents??null)}</strong></p>
        <p className="mt-1 flex justify-between gap-2 text-sm font-bold text-[#173f35]"><span>Totale servizio completo</span><span>{money(prepared?.pricing.fullServiceTotalCents??null)}</span></p>
        {prepared&&prepared.pricing.fullServiceTotalCents===null&&<p className="mt-1 text-xs font-semibold text-[#8c511c]">Offerta parziale: non confrontabile come totale completo.</p>}
        <p className="mt-1 text-xs text-[#566b5f]">Importi netti, esclusi IVA e trasporto. Il prezzo del materiale non è incluso.</p>
      </div>
      {canWrite&&<div className="mt-3 space-y-2">
        <button type="button" className={secondary} disabled={!editable||!prepared||key!==null} onClick={()=>{if(prepared){setConfirmedKey(null);onSave(prepared.offer,version);}}}>Salva bozza</button>
        <label className="flex min-h-10 items-center gap-2 text-xs text-[#405e4b]"><input type="checkbox" disabled={!editable||key===null} checked={confirmed} onChange={e=>setConfirmedKey(e.target.checked?key:null)}/>Ho verificato la bozza salvata e intendo condividerla con il committente.</label>
        <button type="button" className={primary} disabled={!editable||!confirmed} onClick={()=>{if(confirmed){setConfirmedKey(null);onSubmit(version,true);}}}>Conferma offerta</button>
      </div>}
      {error&&<p role="alert" className="mt-2 text-xs text-[#982f21]">{error}</p>}
    </section>
    <section className={panel} aria-label="Storico revisioni"><h3 className="text-sm font-bold text-[#173f35]">Revisioni condivise</h3>{!revisions.length?<p className="mt-1 text-xs text-[#566b5f]">Nessuna offerta ancora confermata.</p>:<ul className="mt-1 divide-y divide-[#e2ebe5]">{[...revisions].sort((a,b)=>b.revisionNo-a.revisionNo).map(v=><li key={v.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"><span>Revisione {v.revisionNo}</span><strong className="text-[#173f35]">{v.fullServiceTotalCents===null?money(v.quotedSubtotalCents)+" · parziale":money(v.fullServiceTotalCents)}</strong></li>)}</ul>}</section>
  </section>;
}
/** Buyer-only: caller passes explicit complete material/processing amounts for the same scope. */
export function IndustrialServiceCostSummary({materialCents,serviceCents}:{materialCents:number|null;serviceCents:number|null}) {
  const total=combinedJobCost(materialCents,serviceCents);
  return <section className={panel} aria-label="Totale commessa">
    <h3 className="text-sm font-bold text-[#173f35]">Riepilogo commessa</h3>
    <dl className="mt-2 space-y-2 text-sm"><div className="flex justify-between gap-2"><dt>Materiali</dt><dd className="font-semibold">{money(materialCents)}</dd></div><div className="flex justify-between gap-2"><dt>Lavorazioni</dt><dd className="font-semibold">{money(serviceCents)}</dd></div><div className="flex justify-between gap-2 border-t border-[#e2ebe5] pt-2 font-bold text-[#175640]"><dt>Totale netto</dt><dd>{money(total)}</dd></div></dl>
    {total===null&&<p className="mt-1 text-xs text-[#8c511c]">Manca un costo completo e confermato.</p>}
  </section>;
}
