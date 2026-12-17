import Link from "next/link";
import { activityLabel,yieldPercent,type NativeMetrics,type OperationalIntelligence } from "@/lib/net-eu-engine1-intelligence";

const n=(x:number|null|undefined)=>x==null?"—":x.toLocaleString("it-IT");
const time=(x:string|null|undefined)=>x?new Intl.DateTimeFormat("it-IT",{dateStyle:"short",timeStyle:"short",timeZone:"Europe/Rome"}).format(new Date(x)):"—";
const pct=(x:number|null)=>x===null?"—":x.toLocaleString("it-IT",{maximumFractionDigits:1})+"%";
const duration=(x:number|null|undefined)=>x==null?"—":x<60?n(x)+" s":n(Math.floor(x/60))+" min "+n(x%60)+" s";
const panel="min-w-0 rounded-lg border border-[#dce5df] bg-white p-3";
const muted="text-xs leading-5 text-[#52655b]";
function Pair({label,value}:{label:string;value:string}){
 return <div className="min-w-0 border-b border-[#edf1ee] pb-1.5"><dt className="text-[11px] leading-4 text-[#52655b]">{label}</dt><dd className="mt-0.5 text-sm font-semibold tabular-nums text-[#213d31]">{value}</dd></div>;
}
function Native({metrics:m,observed}:{metrics:NativeMetrics|null;observed:string}){
 if(!m)return <p className="mt-2 text-xs leading-5 text-[#85501e]">Registro tentativi nativo non disponibile in questo ambiente.</p>;
 return <>
  <p className="mt-2 text-xs font-medium text-[#52655b]">{activityLabel(m.last_finished_at,observed)}</p>
  <dl className="mt-2 grid grid-cols-2 gap-2">
   <Pair label="Prese in carico · 24h" value={n(m.claimed_24h)}/>
   <Pair label="Esiti registrati · 24h" value={n(m.finished_24h)}/>
   <Pair label="Evidenza supportata" value={n(m.supported_24h)+" · "+pct(yieldPercent(m.supported_24h,m.finished_24h))}/>
   <Pair label="Fonte irraggiungibile / lease scaduta" value={n(m.failures_24h)}/>
   <Pair label="Durata mediana presa in carico → esito" value={duration(m.median_seconds_24h)}/>
   <Pair label="Limite tentativi UTC / giorno" value={n(m.daily_cap)}/>
  </dl>
  <p className={"mt-2 "+muted}>Policy {m.policy_active?"autorizzata":"non attiva"} · scadenza {time(m.expires_at)}.</p>
  <p className={muted}>Ultima presa in carico: {time(m.last_claim_at)} · ultimo esito: {time(m.last_finished_at)}. Durata su {n(m.duration_samples_24h)} esiti temporizzati.</p>
  <p className={"mt-1 "+muted}>Evidenza supportata non equivale a verifica dei diritti o autorizzazione alla pubblicazione.</p>
 </>;
}
export function EuropeanOperationalIntelligenceView({data}:{data:OperationalIntelligence|null}){
 const it=data?.italy,ro=data?.romania,de=data?.germany;
 const q=it?.queue,r=it?.runs,v=it?.reviews,p=it?.publications;
 const progress=data?Math.min(100,data.stock.IT/15000*100):null;
 const timeline=p?.history??ro?.publications?.history??null;
 return <section data-testid="eu-operational-intelligence" id="intelligence" aria-label="Operational Intelligence nazionale" className="min-w-0 rounded-xl border border-[#dce5df] bg-white p-3 sm:p-4">
  <header className="flex flex-wrap items-start justify-between gap-2">
   <div><p className="text-[10px] font-bold uppercase tracking-wider text-[#527063]">Operational Intelligence · F3</p>
   <h2 className="mt-1 text-base font-semibold text-[#193e30]">Rendimento e attività nazionale</h2>
   <p className={muted}>Registri effettivi dell&apos;ambiente corrente, indipendenti dall&apos;orchestratore europeo.</p></div>
   <p className={muted}>Rilevazione: {time(data?.observed_at)} (Roma)</p>
  </header>
  {!data?<p role="status" className="mt-3 rounded-lg border border-[#eadac2] bg-[#fffbf4] p-3 text-sm text-[#714918]">Intelligence nazionale non disponibile. I dati mancanti non vengono mostrati come zero.</p>:<>
   <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
    {([{key:"IT",name:"Italia",pub:p},{key:"RO",name:"Romania",pub:ro?.publications},{key:"DE",name:"Germania",pub:null}] as const).map(m=>
     <div key={m.key} className={panel}>
      <div className="flex items-start justify-between gap-2"><h3 className="text-sm font-semibold">{m.name}</h3><span className="text-[11px] font-semibold text-[#52655b]">{m.key}</span></div>
      <p className="mt-1 text-xl font-semibold tabular-nums text-[#193e30]">{n(data.stock[m.key])} <span className="text-xs font-medium text-[#52655b]">pubblicate</span></p>
      <p className={"mt-1 "+muted}>Ricevute di pubblicazione · 24h: <strong>{n(m.pub?.companies_24h)}</strong></p>
      {m.key==="IT"?<><div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#e7eee9]" aria-hidden="true"><div className="h-full rounded-full bg-[#347a57]" style={{width:progress+"%"}}/></div><p className={"mt-1 "+muted}>{pct(progress)} di 15.000 · {n(Math.max(0,15000-data.stock.IT))} mancanti</p></>:m.key==="DE"?<p className={muted}>Nessun registro pubblicazioni attribuibile disponibile.</p>:<p className={muted}>Ricevute del registro RO, non attribuite al motore EU.</p>}
     </div>)}
   </div>
   <div className={"mt-3 "+panel}>
    <div className="flex flex-wrap items-center justify-between gap-2">
     <h3 className="text-sm font-semibold">Italia · pipeline indipendente</h3>
     <Link href="/platform/company-discovery/scale15k" className="text-xs font-semibold text-[#175640] underline underline-offset-4">Monitor Italia</Link>
    </div>
    <div className="mt-3 grid gap-3 xl:grid-cols-3">
     <section aria-label="Alimentazione SEED1">
      <h4 className="text-xs font-semibold">01 · Alimentazione e capacità</h4>
      {q?<><dl className="mt-2 grid grid-cols-2 gap-2">
       <Pair label="Domini in attesa" value={n(q.waiting)}/><Pair label="In lavorazione" value={n(q.claimed)}/>
       <Pair label="Domini presi in carico · 24h" value={n(q.claimed_domains_24h)}/>
       <Pair label="Domini oggi / cap Roma" value={n(q.claimed_domains_today)+" / "+n(q.daily_cap)}/>
       <Pair label="Fonti indice abilitate" value={n(q.enabled_sources)}/>
       <Pair label="Capacità residua indicativa" value={n(Math.max(0,q.daily_cap-q.claimed_domains_today))}/>
      </dl>
      {q.policy_active&&q.waiting===0?<p className="mt-2 text-xs font-semibold text-[#85501e]">Coda vuota: verificare alimentazione.</p>:q.policy_active&&q.waiting<Math.max(0,q.daily_cap-q.claimed_domains_today)?<p className="mt-2 text-xs text-[#85501e]">Domini in attesa inferiori alla capacità giornaliera residua.</p>:null}
      <p className={"mt-2 "+muted}>Policy {q.policy_active?"autorizzata":"non attiva"} · scadenza {time(q.expires_at)}. Ultima raccolta registrata: {time(q.last_harvest_at)}. Ultima presa in carico: {time(q.last_claim_at)}.</p>
      <p className={muted}>Conteggio per dominio, non numero di tentativi.</p></>:<p className={"mt-2 "+muted}>Registro SEED1 non disponibile.</p>}
     </section>
     <section aria-label="Rendimento discovery">
      <h4 className="text-xs font-semibold">02 · Discovery</h4>
      {r?<><dl className="mt-2 grid grid-cols-2 gap-2">
       <Pair label="Cicli completati · 24h" value={n(r.completed_runs_24h)}/><Pair label="Altri cicli conclusi · 24h" value={n(r.other_finished_runs_24h)}/>
       <Pair label="Candidature registrate" value={n(r.candidates_24h)}/><Pair label="Saltati" value={n(r.skipped_24h)}/>
       <Pair label="Errori riportati" value={n(r.errors_24h)}/><Pair label="Match esatti" value={n(r.exact_matches_24h)}/>
       <Pair label="Durata mediana ciclo" value={duration(r.median_seconds_24h)}/><Pair label="Cicli temporizzati" value={n(r.duration_samples_24h)}/>
      </dl><p className={"mt-2 "+muted}>{activityLabel(r.last_finished_at,data.observed_at)} · ultimo ciclo concluso: {time(r.last_finished_at)}.</p></>:<p className={"mt-2 "+muted}>Registro cicli SEED1 non disponibile.</p>}
     </section>
     <section aria-label="Verifica e pubblicazione Italia">
      <h4 className="text-xs font-semibold">03 · Verifica e pubblicazione</h4>
      {v?<><dl className="mt-2 grid grid-cols-2 gap-2">
       <Pair label="Revisioni AUTO2 · 24h" value={n(v.reviews_24h)}/><Pair label="Identità supportata" value={n(v.supported_24h)+" · "+pct(yieldPercent(v.supported_24h,v.reviews_24h))}/>
       <Pair label="Richiede verifica" value={n(v.needs_human_24h)}/><Pair label="Bloccate" value={n(v.blocked_24h)}/>
      </dl><p className={"mt-2 "+muted}>Ultima revisione: {time(v.last_review_at)}. Esiti di revisione, non aziende distinte.</p></>:<p className={"mt-2 "+muted}>Registro revisioni AUTO2 non disponibile.</p>}
      {p?<><dl className="mt-2 grid grid-cols-2 gap-2"><Pair label="AUTO1 · 24h" value={n(p.auto1_24h)}/><Pair label="AUTO3 · 24h" value={n(p.auto3_24h)}/><Pair label="Ricevute AUTO3 oggi / cap Roma" value={n(p.auto3_today_receipts)+" / "+n(p.auto3_daily_cap)}/><Pair label="Policy AUTO3" value={p.auto3_policy_active?"Autorizzata":"Non attiva"}/></dl><p className={"mt-2 "+muted}>Ultima pubblicazione: {time(p.last_publication_at)} · scadenza {time(p.auto3_expires_at)}.</p></>:<p className={"mt-2 "+muted}>Registro pubblicazioni IT non disponibile.</p>}
     </section>
    </div>
   </div>
   <div className="mt-3 grid gap-2 xl:grid-cols-2">
    <section className={panel} aria-label="Verifiche Romania"><h3 className="text-sm font-semibold">Romania · verifiche nazionali</h3>
     <Native metrics={ro?.native??null} observed={data.observed_at}/>
     {ro?.legacy_evidence?<div className="mt-3 border-t border-[#e6ece8] pt-2"><p className="text-xs font-semibold">Registro storico per seed (non tentativi)</p><p className={muted}>{n(ro.legacy_evidence.records_24h)} record aggiornati · {n(ro.legacy_evidence.supported_24h)} supportati · ultimo controllo {time(ro.legacy_evidence.last_checked_at)}.</p></div>:null}
    </section>
    <section className={panel} aria-label="Verifiche Germania"><h3 className="text-sm font-semibold">Germania · verifiche nazionali</h3><Native metrics={de?.native??null} observed={data.observed_at}/></section>
   </div>
   <section className={"mt-3 "+panel} aria-label="Produttività pubblicazioni sette giorni">
    <h3 className="text-sm font-semibold">Produttività · ricevute di pubblicazione</h3>
    <p className={muted}>7 giorni di calendario Europe/Rome · oggi parziale · aziende distinte per giorno e registro.</p>
    {timeline?<div className="mt-3 space-y-2 text-xs">
      <div className="grid grid-cols-[48px_minmax(0,1fr)_minmax(0,1fr)] gap-2 font-semibold text-[#52655b]"><span>Giorno</span><span>Italia · AUTO1/3</span><span>Romania · link</span></div>
      {timeline.map((d,i)=><div key={d.day} className="grid grid-cols-[48px_minmax(0,1fr)_minmax(0,1fr)] items-center gap-2">
       <span className="tabular-nums">{d.day.slice(8)}/{d.day.slice(5,7)}</span>
       {[p?.history,ro?.publications?.history].map((h,j)=><div key={j} className="flex min-w-0 items-center gap-2">
        {h?<><div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-[#e7eee9]" aria-hidden="true"><div className="h-full rounded-full bg-[#347a57]" style={{width:h[i].companies/Math.max(1,...h.map(x=>x.companies))*100+"%"}}/></div><strong className="tabular-nums">{n(h[i].companies)}</strong></>:<span>—</span>}
       </div>)}
      </div>)}
      <p className={muted}>Scala separata per registro. Le ricevute non dimostrano pubblicazioni attribuibili all&apos;orchestratore EU.</p>
    </div>:<p className={"mt-2 "+muted}>Nessun registro storico disponibile.</p>}
   </section>
   <div className="mt-3 grid gap-2 sm:grid-cols-2">
    <div className={panel}><h3 className="text-sm font-semibold">Stato infrastruttura</h3><p className={"mt-1 "+muted}>Telemetria Railway/GitHub non collegata. Le attività registrate sopra dimostrano esiti osservati, non disponibilità in tempo reale dei servizi.</p></div>
    <div className={panel}><h3 className="text-sm font-semibold">Costi fatturati</h3><p className="mt-1 text-sm font-semibold text-[#52655b]">Non disponibili</p><p className={muted}>Nessun consuntivo attribuibile. Le stime non vengono presentate come spesa reale o costo per azienda.</p></div>
   </div>
  </>}
 </section>;
}
