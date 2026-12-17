import Link from "next/link";
import { operationRoute,reasons,reviewProposal,type OperationsState,type Proposal,type Operation } from "@/lib/net-eu-engine1-operations";

const countryLabel={RO:"Romania",DE:"Germania"};
const actionLabel:Record<Operation,string>={pause:"Pausa automatica",lower_cap:"Limite ciclo automatico",set_weight:"Peso di priorità"};
const describe=(v:boolean|number)=>typeof v==="boolean"?(v?"Abilitata":"In pausa"):String(v);
const time=(v:string)=>new Intl.DateTimeFormat("it-IT",{dateStyle:"short",timeStyle:"short",timeZone:"Europe/Rome"}).format(new Date(v));
const field="min-h-10 w-full min-w-0 rounded-lg border border-[#d1dcd5] bg-white px-2 text-sm text-[#203c30] focus-visible:outline-2 focus-visible:outline-offset-2";
const btn="platform-secondary min-h-10 rounded-lg px-3 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2";
const feedback:Record<string,string>={invalid:"Richiesta non valida. Prepara una nuova anteprima.",stale:"Configurazione cambiata o conferma scaduta. Ricarica e verifica i nuovi valori.",busy:"Un ciclo o una modifica è in corso. Ripeti dopo avere aggiornato i dati.",denied:"Operazione non autorizzata.",conflict:"Identificativo già utilizzato per una richiesta diversa.",unavailable:"Esito non verificabile. Consulta il registro prima di preparare un altro comando."};
function ReasonSelect({id,initial}:{id:string;initial:keyof typeof reasons}){
  return <label className="grid gap-1 text-xs text-[#52655b]" htmlFor={id}>Motivo
    <select name="reason" id={id} defaultValue={initial} className={field}>
      {Object.entries(reasons).map(([v,l])=><option key={v} value={v}>{l}</option>)}
    </select>
  </label>;
}
function WeightForm({m}:{m:OperationsState["markets"][number]}){
  return <form method="get" action={operationRoute+"#eu-operation-review-title"} className="min-w-0 space-y-2 rounded-lg border border-[#e1e9e3] p-3" aria-label={"Peso "+countryLabel[m.country]}>
    <input type="hidden" name="op" value="set_weight"/><input type="hidden" name="country" value={m.country}/>
    <div className="flex items-start justify-between gap-2"><h3 className="text-sm font-semibold">{countryLabel[m.country]}</h3><span className="text-xs text-[#52655b]">Peso {m.weight}</span></div>
    {m.weight_allowed?<><label className="grid gap-1 text-xs text-[#52655b]">Nuovo peso
      <select name="value" className={field} defaultValue={m.weight===1?2:1}>
        {[1,2,3].filter(v=>v!==m.weight).map(v=><option key={v} value={v}>{v}</option>)}
      </select>
    </label><ReasonSelect id={"reason-"+m.country} initial="balance"/>
    <button className={btn+" w-full"} type="submit">Verifica peso</button></>:<p className="text-xs leading-5 text-[#85501e]">Mercato non autorizzato alla modifica del peso. I gate e la scadenza restano protetti.</p>}
  </form>;
}
export function EuropeanDiscoveryOperationsView({state,proposal,requested,requestId,result,receiptRevision,submit}:{state:OperationsState|null;proposal:Proposal|null;requested:boolean;requestId:string;result?:string;receiptRevision?:number;submit:(form:FormData)=>Promise<void>}){
  const review=state&&proposal?reviewProposal(state,proposal):null;
  const receipt=state?.history.find(h=>h.revision===receiptRevision);
  return <section id="operations" data-testid="eu-discovery-operations" aria-label="Gestione operativa europea" className="rounded-xl border border-[#dce5df] bg-white p-3 sm:p-4">
    <header className="flex flex-wrap items-start justify-between gap-2">
      <div><p className="text-[10px] font-bold uppercase tracking-wider text-[#527063]">Intelligent Operations · F2</p>
        <h2 className="mt-1 text-base font-semibold text-[#193e30]">Gestione operativa</h2>
        <p className="mt-1 text-xs leading-5 text-[#52655b]">Comandi del proprietario, senza aumento delle quote o attivazione dei mercati.</p></div>
      {state?<span className="text-xs text-[#52655b]">Revisione {state.revision} · {time(state.observed_at)}</span>:null}
    </header>
    {result&&Object.hasOwn(feedback,result)?<p role="status" className="mt-3 rounded-lg border border-[#eadac2] bg-[#fffbf4] p-3 text-sm text-[#714918]">{feedback[result]}</p>:null}
    {result==="recorded"?<p role="status" className="mt-3 rounded-lg border border-[#d6e5db] bg-[#f3f8f4] p-3 text-sm text-[#28533d]">{receipt?"Ricevuta registrata #"+receipt.revision+" · "+actionLabel[receipt.action]:"Consulta il registro delle modifiche per verificare la ricevuta."}</p>:null}
    {!state?<p role="status" className="mt-3 text-sm text-[#85501e]">Comandi non disponibili: il backend operativo non è ancora raggiungibile. Nessuna modifica possibile.</p>:<>
      <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        <form method="get" action={operationRoute+"#eu-operation-review-title"} aria-label="Pausa orchestratore" className="min-w-0 space-y-2 rounded-lg border border-[#e1e9e3] p-3">
          <input type="hidden" name="op" value="pause"/>
          <h3 className="text-sm font-semibold">Ciclo periodico</h3>
          <p className="text-xs text-[#52655b]">Policy: {state.periodic_enabled?"abilitata":"in pausa"}</p>
          {state.periodic_enabled?<><ReasonSelect id="reason-pause" initial="incident"/><button className={btn+" w-full"} type="submit">Prepara pausa</button></>:<p className="text-xs leading-5 text-[#52655b]">Già disabilitato. La riattivazione richiede manutenzione protetta.</p>}
        </form>
        <form method="get" action={operationRoute+"#eu-operation-review-title"} aria-label="Riduzione capacità" className="min-w-0 space-y-2 rounded-lg border border-[#e1e9e3] p-3">
          <input type="hidden" name="op" value="lower_cap"/>
          <h3 className="text-sm font-semibold">Capacità automatica</h3>
          <p className="text-xs text-[#52655b]">Limite per ciclo: {state.cycle_cap}</p>
          {state.cycle_cap>1?<><label className="grid gap-1 text-xs text-[#52655b]">Nuovo limite
            <input name="value" type="number" min={1} max={state.cycle_cap-1} step={1} required defaultValue={state.cycle_cap-1} className={field}/>
          </label><ReasonSelect id="reason-cap" initial="capacity"/><button className={btn+" w-full"} type="submit">Verifica riduzione</button></>:<p className="text-xs leading-5 text-[#52655b]">Già al minimo. Nessun aumento da questa pagina.</p>}
        </form>
        {state.markets.map(m=><WeightForm key={m.country} m={m}/>)}
      </div>
      {requested&&(!review||!proposal)?<p role="status" className="mt-3 text-sm text-[#85501e]">Anteprima non valida per lo stato corrente. Seleziona un comando consentito.</p>:null}
      {review&&proposal?<section aria-labelledby="eu-operation-review-title" data-testid="eu-operation-review" className="mt-3 rounded-lg border border-[#cbded2] bg-[#f5f9f6] p-3">
        <h3 id="eu-operation-review-title" className="text-sm font-semibold text-[#193e30]">Verifica e conferma · {actionLabel[proposal.action]}{proposal.country?" · "+countryLabel[proposal.country]:""}</h3>
        <div className="mt-2 grid grid-cols-2 gap-3 text-sm">
          <div><p className="text-xs text-[#52655b]">Valore attuale</p><p className="font-semibold">{describe(review.before)}</p></div>
          <div><p className="text-xs text-[#52655b]">Nuovo valore</p><p className="font-semibold">{describe(review.after)}</p></div>
        </div>
        <p className="mt-2 text-xs leading-5 text-[#52655b]">Motivo: {reasons[proposal.reason]}. {proposal.action==="pause"?"Blocca i prossimi cicli automatici, non i crawler nazionali già attivi.":proposal.action==="lower_cap"?"Riduce il massimo del ciclo automatico; i limiti nazionali restano invariati.":"Modifica il bilanciamento relativo, non le quote o le autorizzazioni."} Anteprima valida 5 minuti, salvo variazioni delle policy.</p>
        <form action={submit} className="mt-3 space-y-3">
          {Object.entries({action:proposal.action,country:proposal.country??"",value:proposal.value??"",reason:proposal.reason,request_id:requestId,observed_at:state.observed_at,token:state.token}).map(([k,v])=><input key={k} type="hidden" name={k} value={v}/>)}
          <label className="flex min-h-10 items-center gap-2 text-sm font-medium"><input type="checkbox" name="confirmed" value="yes" required className="size-4 shrink-0 accent-[#175640]"/>Confermo i valori mostrati</label>
          <div className="flex flex-wrap items-center gap-2"><button type="submit" className="platform-primary min-h-10 rounded-lg px-3 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2">Applica modifica</button>
            <Link href={operationRoute+"#operations"} className={btn+" inline-flex items-center"}>Annulla</Link></div>
        </form>
      </section>:null}
      <section className="mt-4 border-t border-[#e1e9e3] pt-3" aria-label="Registro delle modifiche">
        <h3 className="text-sm font-semibold">Registro modifiche</h3>
        {state.history.length===0?<p className="mt-2 text-xs text-[#52655b]">Nessuna modifica F2 registrata.</p>:<div className="mt-2 divide-y divide-[#e6ece8]">
          {state.history.map(h=><div key={h.revision} className="grid min-w-0 gap-1 py-2 text-xs sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_auto] sm:items-center">
            <div><p className="font-semibold">#{h.revision} · {actionLabel[h.action]}{h.country?" · "+countryLabel[h.country]:""}</p><p className="text-[#52655b]">{reasons[h.reason]} · Proprietario piattaforma</p></div>
            <span className="font-semibold tabular-nums">{describe(h.before)} → {describe(h.after)}</span>
            <span className="text-[#52655b]">{time(h.applied_at)}</span>
          </div>)}</div>}
        <p className="mt-2 text-[11px] text-[#52655b]">Ultime 12 ricevute F2. La manutenzione protetta e le policy nazionali non vengono modificate da questo registro.</p>
      </section>
    </>}
  </section>;
}
