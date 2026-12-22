"use client";

import { useActionState, useState } from "react";
import { previewCustomerMarkup, type MarginPreview } from "@/app/(italian)/(workspace)/commercial/cycle3-margin-actions";

export type CustomerMarginSource = { campaignId: string; offers: {key:string; label:string}[] };

export function CommercialMarginDraftPreview({rfqId, offerId, version, source, canApply, apply}:{
  rfqId:string; offerId:string; version:number; source:CustomerMarginSource; canApply:boolean;
  apply:(preview:MarginPreview)=>void;
}) {
  const [preview, action, pending] = useActionState(previewCustomerMarkup, {message:""});
  const [changed, setChanged] = useState(false);
  const bound = !changed && preview.offerId === offerId && preview.editVersion === version;
  return <section className="mt-4 space-y-3 rounded-xl border border-[#bdd2c4] bg-[#f4faf6] p-3" data-testid="comm-cycle3-margin-preview">
    <h3 className="text-sm font-bold text-[#173f35]">Usa un’offerta fornitore come base</h3>
    <p className="text-xs text-[#52685b]">Il ricarico si aggiunge al costo netto materiale, non al prezzo finale. IVA, trasporto e altri oneri restano esclusi. Solo prezzi di vendita nella bozza cliente.</p>
    {!canApply ? <p className="text-xs text-[#796443]">La bozza ha già prezzi oppure è in modifica: non verrà sovrascritto nulla.</p> : null}
    <form action={action} onSubmit={()=>setChanged(false)} onChange={()=>setChanged(true)} aria-busy={pending}>
      <fieldset disabled={pending || !canApply} className="grid gap-2 sm:grid-cols-2">
      <input type="hidden" name="rfq_id" value={rfqId}/>
      <input type="hidden" name="offer_id" value={offerId}/>
      <input type="hidden" name="version" value={version}/>
      <input type="hidden" name="campaign_id" value={source.campaignId}/>
      <label className="text-xs font-semibold text-[#405e4b] sm:col-span-2">Revisione fornitore
        <select name="source_offer" required defaultValue="" className="mt-1 min-h-11 w-full rounded-lg border border-[#9db3a6] bg-white px-2 text-sm text-[#173f35]">
          <option value="" disabled>Seleziona un’offerta valida e completa</option>
          {source.offers.map(o=><option key={o.key} value={o.key}>{o.label}</option>)}
        </select>
      </label>
      <label className="text-xs font-semibold text-[#405e4b]">Tipo di ricarico
        <select name="markup_mode" className="mt-1 min-h-11 w-full rounded-lg border border-[#9db3a6] bg-white px-2 text-sm text-[#173f35]">
          <option value="percent">Percentuale sul costo</option>
          <option value="per-tonne">Euro per tonnellata</option>
        </select>
      </label>
      <label className="text-xs font-semibold text-[#405e4b]">Valore del ricarico
        <input required name="markup_value" inputMode="decimal" maxLength={11} placeholder="Es. 10" className="mt-1 min-h-11 w-full rounded-lg border border-[#9db3a6] bg-white px-2 text-sm text-[#173f35]"/>
      </label>
      <button type="submit" disabled={pending || !canApply} className="min-h-11 rounded-lg bg-[#175640] px-4 text-sm font-semibold text-white disabled:opacity-60 sm:justify-self-start">{pending ? "Calcolo…" : "Calcola anteprima"}</button>
      </fieldset>
    </form>
    {!changed && preview.message ? <p role="status" className="text-xs text-[#315c49]">{preview.message}</p> : null}
    {bound && preview.rates?.length ? <div className="space-y-2">
      <ul className="list-inside list-disc text-xs text-[#315c49]">
        {preview.rates.map((row,i)=><li key={row.line_id}>Riga {i+1}: {row.rate} €/t</li>)}
      </ul>
      <button type="button" disabled={pending || !canApply} onClick={()=>apply(preview)}
        className="min-h-11 rounded-lg border border-[#7a9585] bg-white px-4 text-sm font-semibold text-[#175640] disabled:opacity-60">Applica alla bozza</button>
    </div> : null}
  </section>;
}
