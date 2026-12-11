import type { StrategicAgenda } from "@/lib/net-eu-engine1-reasoning";

const labels={budget_not_configured:"AI non attiva nella console · percorso protetto",no_findings:"Nessuna segnalazione da valutare",invalid_input:"Evidenze non disponibili o non valide",stale:"Evidenze da aggiornare",no_choice:"Nessuna scelta utile per il modello",reservation_unavailable:"Prenotazione di spesa non disponibile",provider_unavailable:"Provider non disponibile",invalid_output:"Risposta AI non verificata",settlement_unverified:"Contabilizzazione non verificata",validated:"Sequenza AI validata"} as const;
const time=(x:string|null)=>x?new Intl.DateTimeFormat("it-IT",{dateStyle:"short",timeStyle:"short",timeZone:"Europe/Rome"}).format(new Date(x)):"—";
export function EuropeanStrategicAgendaView({agenda}:{agenda:StrategicAgenda}){
 const names=new Map(agenda.items.map(f=>[f.id,f.title]));
 return <section id="reasoning" data-testid="eu-strategic-agenda" aria-label="Agenda strategica europea" className="min-w-0 rounded-xl border border-[#dce5df] bg-white p-3 sm:p-4">
  <header className="flex flex-wrap items-start justify-between gap-2">
   <div><p className="text-[10px] font-bold uppercase tracking-wider text-[#527063]">European AI Reasoning Engine · G2</p>
   <h2 className="mt-1 text-base font-semibold text-[#193e30]">Agenda strategica</h2>
   <p className="mt-1 text-xs leading-5 text-[#52655b]">Sequenza delle verifiche e collegamenti tra specialisti, senza esecuzione automatica.</p></div>
   <div className="text-xs text-[#52655b]"><p className="font-semibold">{labels[agenda.state]}</p><p>{agenda.mode==="model"?"Ordine proposto dal modello":"Ordine deterministico"}</p></div>
  </header>
  {agenda.items.length===0?<p className="mt-3 text-xs leading-5 text-[#52655b]">Nessuna agenda verificabile da mostrare. Consultare lo stato delle fonti nel pannello specialisti.</p>:<>
   <div className="mt-3 grid gap-3 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
    <section aria-label="Sequenza prioritaria" className="min-w-0">
     <h3 className="text-xs font-semibold text-[#193e30]">Ordine delle verifiche</h3>
     <ol className="mt-2 divide-y divide-[#e6ece8] rounded-lg border border-[#e1e9e3] px-3">
      {agenda.items.map((f,i)=><li key={f.id} className="flex min-w-0 items-start gap-2 py-2">
       <span className="min-w-5 text-xs font-semibold tabular-nums text-[#52655b]">{i+1}.</span>
       <div className="min-w-0 flex-1"><div className="flex flex-wrap items-baseline gap-1.5"><span className={f.priority==="P0"?"text-[11px] font-bold text-[#85501e]":"text-[11px] font-semibold text-[#52655b]"}>{f.priority}</span><p className="text-xs font-semibold text-[#193e30]">{f.title}</p></div>
       <p className="mt-0.5 text-xs leading-5 text-[#52655b]">{f.recommendation}</p></div>
      </li>)}
     </ol>
    </section>
    <section aria-label="Coordinamento specialisti" className="min-w-0 rounded-lg border border-[#e1e9e3] p-3">
     <h3 className="text-xs font-semibold text-[#193e30]">Coordinamento tra specialisti</h3>
     {agenda.connections.length===0?<p className="mt-2 text-xs leading-5 text-[#52655b]">Nessun collegamento verificabile selezionato.</p>:<div className="mt-2 space-y-3">
      {agenda.connections.map(c=><article key={c.id} className="min-w-0 border-b border-[#e6ece8] pb-2 last:border-b-0"><p className="text-xs font-semibold text-[#213d31]">{c.findingIds.map(id=>names.get(id)).join(" ↔ ")}</p><p className="mt-1 text-xs leading-5 text-[#52655b]">{c.explanation}</p></article>)}
     </div>}
     <p className="mt-2 text-[11px] leading-5 text-[#52655b]">Collegamenti da approfondire, non prove di causalità. Nessuna modifica di priorità P0/P1/P2.</p>
    </section>
   </div>
   <p className="mt-2 text-[11px] leading-5 text-[#52655b]">Evidenze: {time(agenda.observedAt)} · valide fino alle {time(agenda.validUntil)}. {agenda.omitted>0?agenda.omitted+" segnalazioni non incluse da G1; valutazione non esaustiva. ":""}<a href="#specialists" className="font-semibold text-[#175640] underline underline-offset-4">Consulta evidenze e limiti G1</a>.</p>
  </>}
  <p className="mt-2 text-[11px] leading-5 text-[#52655b]">{agenda.mode==="rules"?"Modalità deterministica. Nessun risultato del modello è utilizzato in questa agenda.":"Ordine e collegamenti selezionati dal modello; motivazioni e dati provengono dalle evidenze originali."} Nessun comando operativo, nuova autorizzazione o modifica delle quote.</p>
 </section>;
}
