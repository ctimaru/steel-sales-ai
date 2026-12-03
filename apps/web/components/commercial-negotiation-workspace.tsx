"use client";

import { useEffect, useRef, useState } from "react";
import type { Reason } from "@/lib/commercial-offer-decision";
import type { MaterialTarget, NegotiationObjective, NegotiationOpportunity } from "@/lib/commercial-negotiation-engine";
import { formatOfferMoney as money, offerLabel, type CommercialOfferView } from "@/lib/commercial-offer-view";
import { materialScenarioAvailability, negotiationViewKey, privateMaterialScenario, privateNegotiationAnalysis, selectedNegotiationOffer } from "@/lib/commercial-negotiation-view";

const objectives: readonly {id:NegotiationObjective;label:string}[]=[
  {id:"price",label:"Prezzo"},{id:"delivery",label:"Consegna"},{id:"coverage",label:"Copertura"},{id:"conditions",label:"Condizioni"},
];
const button="min-h-11 rounded-lg border px-3 py-2 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#21634e] disabled:opacity-50";
const field="min-h-11 w-full min-w-0 rounded-lg border border-[#c6d5cd] bg-white px-2 py-2 text-sm text-[#203c30] focus-visible:outline-2 focus-visible:outline-[#21634e]";
const reasons:Record<Reason,string>={
  partial_coverage:"Copertura parziale",no_coverage:"Nessuna copertura",missing_price:"Prezzo mancante",invalid_data:"Dati non coerenti",missing_response:"Risposta mancante",expired:"Validità scaduta",validity_unknown:"Validità non documentata",revision_pending:"Revisione in corso",historical:"Revisione storica",declined:"Offerta declinata",revoked:"Accesso revocato",lead_unknown:"Tempi da verificare",delivery_date_past:"Data di consegna trascorsa",terms_missing:"Resa o pagamento da verificare",moq_unknown:"Minimo d'ordine non documentato",moq_unmet:"Minimo d'ordine non soddisfatto",target_incomplete:"Target incompleto",service_terms_unavailable:"Condizioni lavorazioni non documentate",
};
const failures:Record<string,string>={
  scope_unavailable:"La richiesta non è confrontabile.",revision_unavailable:"La revisione selezionata non è più disponibile.",inactive_offer:"La revisione non è attuale o è scaduta.",incomplete_offer:"Serve un'offerta completa senza minimo d'ordine non soddisfatto.",validity_unknown:"La validità dell'offerta non è documentata.",source_mismatch:"Quantità, peso o prezzi di origine non sono coerenti. Aggiorna il confronto.",invalid_target:"Inserisci un prezzo positivo, senza separatori delle migliaia e con massimo sei decimali.",unsafe_total:"Importo non calcolabile in modo sicuro.",
};
const failure=(reason:string|null|undefined)=>reason?failures[reason]??"Scenario non disponibile.":"Dati di origine non sufficienti per la simulazione.";
const terms=(value:NegotiationOpportunity["terms"])=>value==="same_declared"?"Resa e pagamento dichiarati uguali; da verificare.":value==="different"?"Rese o pagamenti differenti: non è un confronto del costo consegnato.":value==="unknown"?"Condizioni non completamente documentate.":null;
const percent=(bp:number|null)=>bp===null?"":(Math.abs(bp)/100).toLocaleString("it-IT",{maximumFractionDigits:2})+"%";
const day=(date:string|null)=>date?date.split("-").reverse().join("/"):"Non documentata";
const rate=(value:number|string|null)=>value===null?"Non disponibile":String(value).replace(".",",");
type Entry={basis:MaterialTarget["basis"];value:string};
type State={key:string;objective:NegotiationObjective;expanded:boolean;entries:Record<string,Entry>};
function initial(key:string):State{return {key,objective:"price",expanded:false,entries:{}};}

/** All interactive state is local and reset on exact view/revision changes. */
export function useCommercialNegotiation(view:CommercialOfferView,supplierId:string|null) {
  const key=negotiationViewKey(view,supplierId);
  const [stored,setStored]=useState<State>(()=>initial(key));
  const state=stored.key===key?stored:initial(key);
  if(stored.key!==key)setStored(state);
  const change=(patch:Partial<Omit<State,"key">>)=>setStored(current=>({...(current.key===key?current:initial(key)),...patch}));
  const offer=selectedNegotiationOffer(view,supplierId);
  const analysis=privateNegotiationAnalysis(view,supplierId,state.objective);
  const availability=materialScenarioAvailability(view,supplierId);
  const targets:MaterialTarget[]=offer?offer.lines.flatMap(line=>{
    const entry=state.entries[line.id];
    return entry&&entry.value!==""?[{lineId:line.id,basis:entry.basis,value:entry.value}]:[];
  }):[];
  const scenario=state.expanded&&targets.length?privateMaterialScenario(view,supplierId,targets):null;
  return {view,offer,analysis,availability,scenario,state,targets,
    choose:(objective:NegotiationObjective)=>change({objective}),
    open:()=>change({expanded:true}),
    close:()=>change({expanded:false,entries:{}}),
    edit:(lineId:string,entry:Entry)=>setStored(current=>{
      const active=current.key===key?current:initial(key);
      return {...active,entries:{...active.entries,[lineId]:entry}};
    }),
  };
}
type Model=ReturnType<typeof useCommercialNegotiation>;

function Opportunity({item,view}:{item:NegotiationOpportunity;view:CommercialOfferView}) {
  const title=item.kind==="net_price_gap"?"Scostamento netto osservato":item.kind==="lead_days_gap"?"Differenza nei tempi dichiarati":item.kind==="delivery_date_gap"?"Differenza nelle date dichiarate":item.kind==="coverage_gap"?"Righe da completare":"Condizioni da chiarire";
  const evidence=item.sources.map(ref=>view.decision?.material.offers.find(o=>o.quoteId===ref.quoteId&&o.revisionNo===ref.revisionNo&&o.supplierId===ref.supplierId)).filter(o=>o!==undefined);
  return <article className="min-w-0 rounded-lg border border-[#dce6df] bg-white p-3" data-testid="negotiation-opportunity">
    <h3 className="text-xs font-bold text-[#214f3e]">{title}</h3>
    {item.differenceCents!==null&&<p className="mt-1 break-words text-lg font-bold tabular-nums text-[#173f35]">{money(item.differenceCents)}</p>}
    {item.differenceDays!==null&&<p className="mt-1 text-lg font-bold tabular-nums text-[#173f35]">{item.differenceDays} giorni</p>}
    {item.selectedDate&&item.benchmarkDate&&<p className="mt-1 text-sm font-semibold text-[#173f35]">{day(item.selectedDate)} → {day(item.benchmarkDate)}</p>}
    {item.kind==="net_price_gap"&&<p className="mt-1 text-xs leading-5 text-[#405e4b]">Differenza rispetto al minore prezzo netto confrontabile. Non rappresenta uno sconto ottenibile.</p>}
    {item.lineIds.length>0&&<ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-[#405e4b]">{item.lineIds.map(id=><li className="break-words [overflow-wrap:anywhere]" key={id}>{view.materialLines.find(l=>l.id===id)?.title??"Riga della Distinta"}</li>)}</ul>}
    {item.reasons.length>0&&<p className="mt-1 text-xs leading-5 text-[#405e4b]">{item.reasons.map(r=>reasons[r]).join(" · ")}</p>}
    {terms(item.terms)&&<p className="mt-1 text-xs leading-5 text-[#51685a]">{terms(item.terms)}</p>}
    {evidence.length>0&&<div className="mt-2 border-t border-[#e2eae4] pt-2 text-xs leading-5 text-[#405e4b]"><span className="font-semibold">Revisioni consultate</span>{evidence.map(o=><p key={o.quoteId+":"+o.revisionNo} className="break-words [overflow-wrap:anywhere]">{offerLabel(o)} · rev. {o.revisionNo}</p>)}</div>}
  </article>;
}
export function CommercialNegotiationInsights({model}:{model:Model}) {
  const {offer,analysis,availability,state,view}=model;
  return <section id="rfqc1-negotiation-insights" aria-labelledby="negotiation-heading" data-testid="commercial-negotiation-insights" className="min-w-0 scroll-mt-24 border-b border-[#dce6df] bg-[#f3f6f4] p-3 sm:px-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 id="negotiation-heading" className="text-sm font-bold text-[#173f35]">Copilota negoziazione</h2>
      <span className="rounded-full border border-[#c7dbce] bg-white px-2 py-1 text-[11px] font-semibold text-[#21634e]">Analisi privata</span>
    </div>
    {!offer?<p className="mt-2 text-xs leading-5 text-[#51685a]">Seleziona un fornitore con un'offerta verificabile. Nessun dato stimato.</p>:<>
      <div className="mt-2 min-w-0 rounded-lg border border-[#d5e4d9] bg-white p-2.5" data-testid="negotiation-selected-offer">
        <p className="break-words [overflow-wrap:anywhere] text-xs font-semibold text-[#243e32]">{offerLabel(offer)} · Rev. {offer.revisionNo}</p>
        <div className="mt-1 flex flex-wrap items-baseline justify-between gap-1"><strong className="break-words tabular-nums text-lg text-[#173f35]">{money(offer.fullTotalCents)}</strong><span className="text-xs text-[#405e4b]">{offer.fullLines}/{offer.requestedLines} righe complete</span></div>
        <p className="mt-1 text-xs text-[#51685a]">Netto completo · {offer.leadDays===null?"Tempi da verificare":offer.leadDays+" gg dichiarati"} · {offer.validity==="current"?"Valida fino al "+day(offer.validityUntil):offer.validity==="expired"?"Scaduta":"Validità da verificare"}</p>
      </div>
      <div role="group" aria-label="Obiettivo negoziazione" className="mt-2 grid grid-cols-2 gap-1.5 sm:flex sm:flex-wrap">{objectives.map(o=><button type="button" key={o.id} aria-pressed={state.objective===o.id} onClick={()=>model.choose(o.id)} className={button+" "+(state.objective===o.id?"border-[#709d83] bg-[#e2f0e8] text-[#173f35]":"border-[#cbd9d0] bg-white text-[#315844]")}>{o.label}</button>)}</div>
      <div aria-live="polite" className="mt-2 space-y-2" data-testid="negotiation-opportunities">
        {analysis?.status==="ready"?analysis.opportunities.length?analysis.opportunities.map((item,i)=><Opportunity key={item.kind+":"+i} item={item} view={view}/>):<p className="rounded-lg border border-[#dce6df] bg-white p-2.5 text-xs leading-5 text-[#405e4b]">Nessuno scostamento documentato per questo obiettivo. Verifica le condizioni prima di negoziare.</p>:<p className="rounded-lg border border-[#dce6df] bg-white p-2.5 text-xs leading-5 text-[#51685a]">{failure(analysis?.reason)}</p>}
      </div>
      <div className="mt-2 flex min-w-0 flex-col items-start gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <button id="negotiation-open-scenario" type="button" aria-controls="rfqc1-negotiation-scenario" aria-expanded={state.expanded} disabled={availability?.status!=="hypothetical"} className={button+" w-full whitespace-normal border-[#21634e] bg-[#21634e] text-white sm:w-auto"} onClick={model.open}>Simula controproposta</button>
        {availability?.status!=="hypothetical"&&<p className="w-full min-w-0 break-words [overflow-wrap:anywhere] text-xs leading-5 text-[#51685a] sm:flex-1 sm:basis-40" data-testid="negotiation-scenario-unavailable">{failure(availability?.reason)}</p>}
      </div>
      <p className="mt-2 text-[11px] leading-5 text-[#51685a]">Evidenze al {view.decision?.asOfDate??"—"} (UTC) · Solo consultazione, nessun invio.</p>
    </>}
  </section>;
}
export function CommercialNegotiationScenario({model}:{model:Model}) {
  const {offer,state,scenario,view}=model;
  const heading=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{if(state.expanded)heading.current?.focus();},[state.expanded]);
  function cancel(){model.close();document.getElementById("negotiation-open-scenario")?.focus();}
  return <section id="rfqc1-negotiation-scenario" aria-labelledby="negotiation-scenario-heading" data-testid="commercial-negotiation-scenario" className="min-w-0 scroll-mt-20 rounded-lg border border-[#d5e4d9] bg-[#f7faf8] p-3">
    <div className="flex flex-wrap items-center justify-between gap-1"><h2 ref={heading} tabIndex={-1} id="negotiation-scenario-heading" className="text-sm font-bold text-[#173f35] focus-visible:outline-2 focus-visible:outline-[#21634e]">Controproposta privata</h2>{state.expanded&&<button type="button" className={button+" border-[#c6d5cd] bg-white text-[#214f3e]"} onClick={cancel}>Annulla</button>}</div>
    <p className="mt-1 text-xs leading-5 text-[#51685a]">Simulazione locale · Nessuna bozza inviata</p>
    {offer&&<p className="mt-2 break-words [overflow-wrap:anywhere] text-xs font-semibold text-[#405e4b]">{offerLabel(offer)} · Rev. {offer.revisionNo}</p>}
    {!state.expanded?<p className="mt-2 text-xs leading-5 text-[#405e4b]">Imposta un target per articolo dal copilota. Le righe senza target mantengono il prezzo originale.</p>:offer&&<>
      <div className="mt-2 rounded-lg border border-[#dce6df] bg-white p-2.5"><p className="text-xs text-[#51685a]">Offerta netta attuale</p><p className="mt-1 break-words text-lg font-bold tabular-nums text-[#173f35]">{money(offer.fullTotalCents)}</p></div>
      <div className="mt-2 space-y-2">{offer.lines.map((line,i)=>{
        const entry=state.entries[line.id]??{basis:"eur_t" as const,value:""};
        const label=view.materialLines.find(l=>l.id===line.id);
        const result=scenario?.status==="hypothetical"?scenario.lines.find(l=>l.lineId===line.id):null;
        return <div key={line.id} className="min-w-0 rounded-lg border border-[#dce6df] bg-white p-2.5" data-testid="negotiation-target-row" data-line-id={line.id}>
          <p className="break-words [overflow-wrap:anywhere] text-xs font-semibold text-[#243e32]">{label?.title??"Riga "+(i+1)}</p>
          {label?.detail&&<p className="mt-0.5 break-words text-[11px] text-[#51685a]">{label.detail}</p>}
          <p className="mt-1 break-words text-xs text-[#405e4b]">Attuale: {rate(line.normalizedEurT)} €/t · {rate(line.normalizedEurM)} €/m</p>
          <div className="mt-2 grid min-w-0 grid-cols-[minmax(0,1fr)_80px] gap-1.5">
            <label className="min-w-0 text-[11px] font-semibold text-[#405e4b]">Target<input aria-label={"Target riga "+(i+1)} className={field+" mt-1"} type="text" inputMode="decimal" maxLength={19} value={entry.value} placeholder="Invariato" onChange={event=>model.edit(line.id,{...entry,value:event.target.value})}/></label>
            <label className="min-w-0 text-[11px] font-semibold text-[#405e4b]">Unità<select aria-label={"Unità target "+(i+1)} className={field+" mt-1"} value={entry.basis} onChange={event=>model.edit(line.id,{basis:event.target.value==="eur_m"?"eur_m":"eur_t",value:""})}><option value="eur_t">€/t</option><option value="eur_m">€/m</option></select></label>
          </div>
          {result&&<p className="mt-1 break-words text-xs leading-5 text-[#405e4b]">{rate(result.normalizedEurT)} €/t · {rate(result.normalizedEurM)} €/m<br/><strong className="tabular-nums">{money(result.proposedCents)}</strong></p>}
        </div>;
      })}</div>
      <div aria-live="polite" className="mt-2">
        {scenario?.status==="hypothetical"?<div className="rounded-lg border border-[#c7dbce] bg-[#e8f3eb] p-3" data-testid="negotiation-scenario-result">
          <p className="text-xs font-semibold text-[#315844]">Totale netto ipotetico</p>
          <p className="mt-1 break-words text-xl font-bold tabular-nums text-[#173f35]" data-testid="negotiation-proposed-total">{money(scenario.proposedCents)}</p>
          <p className="mt-1 break-words text-xs font-semibold text-[#243e32]">{scenario.reductionCents!==null&&scenario.reductionCents<0?"Aumento ipotetico":"Riduzione richiesta"}: {money(scenario.reductionCents===null?null:Math.abs(scenario.reductionCents))} {percent(scenario.reductionBasisPoints)}</p>
        </div>:<p className="text-xs leading-5 text-[#51685a]" data-testid="negotiation-scenario-feedback">{scenario?failure(scenario.reason):"Inserisci almeno un target esplicito."}</p>}
      </div>
      <p className="mt-2 text-xs leading-5 text-[#405e4b]">IVA, trasporto e altri oneri esclusi. Consegna e accettazione non confermate. L'invio assistito non è abilitato.</p>
    </>}
  </section>;
}
