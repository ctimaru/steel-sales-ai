import type { AiBudget } from "@/lib/net-eu-engine1-ai-budget";
const names={unconfigured:"Non autorizzato",paused:"In pausa",revoked:"Autorizzazione revocata",expired:"Autorizzazione o attestazione scaduta",exhausted:"Limite raggiunto",held:"Prenotazione da riconciliare",overrun:"Costo oltre la riserva · bloccato",authorized:"Autorizzato per manutenzione protetta"} as const;
const dollars=(v:number)=>new Intl.NumberFormat("it-IT",{style:"currency",currency:"USD",minimumFractionDigits:2,maximumFractionDigits:6}).format(v/1e6);
const time=(x:string|null)=>x?new Intl.DateTimeFormat("it-IT",{dateStyle:"short",timeStyle:"short",timeZone:"Europe/Rome"}).format(new Date(x)):"—";
function Metric({label,value}:{label:string;value:string}){
 return <div className="min-w-0 rounded-lg border border-[#e1e9e3] p-2"><p className="text-[11px] leading-4 text-[#52655b]">{label}</p><p className="mt-1 break-words text-sm font-semibold tabular-nums text-[#193e30]">{value}</p></div>;
}
export function EuropeanAiBudgetView({state:s}:{state:AiBudget|null}){
 const remaining=s?Math.max(0,s.monthly_cap_microusd-s.month_confirmed_microusd-s.month_reserved_microusd):null;
 return <section id="ai-budget" data-testid="eu-ai-budget" aria-label="Budget e controllo AI" className="min-w-0 rounded-xl border border-[#dce5df] bg-white p-3 sm:p-4">
  <header className="flex flex-wrap items-start justify-between gap-2">
   <div><p className="text-[10px] font-bold uppercase tracking-wider text-[#527063]">AI Budget &amp; Controlled Activation · G2.B</p>
   <h2 className="mt-1 text-base font-semibold text-[#193e30]">Controllo dei costi AI</h2>
   <p className="text-xs leading-5 text-[#52655b]">Pilot staging · GPT-5.4 Mini · nessuna inferenza al caricamento della pagina.</p></div>
   <p className="text-xs font-semibold text-[#52655b]">{s?names[s.state]:"Registro non disponibile"}</p>
  </header>
  {!s?<p className="mt-3 text-xs leading-5 text-[#85501e]">Non è disponibile un consuntivo del registro. Nessun costo o saldo viene presentato come zero.</p>:<>
   <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
    <Metric label="Prenotazioni oggi · UTC" value={s.daily_attempts+" / "+(s.daily_cap||"—")}/>
    <Metric label="Tetto mensile autorizzato" value={s.monthly_cap_microusd?dollars(s.monthly_cap_microusd):"Non attivo"}/>
    <Metric label="Costi provider riconciliati · mese" value={dollars(s.month_confirmed_microusd)}/>
    <Metric label="Disponibilità contabile mensile" value={s.monthly_cap_microusd?dollars(remaining!):"—"}/>
   </div>
   <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
    <Metric label="Importo impegnato · mese" value={dollars(s.month_reserved_microusd)}/>
    <Metric label="Richieste non riconciliate · tutte" value={s.unresolved+" · "+dollars(s.unresolved_microusd)}/>
    <Metric label="Impegnato / consuntivo nel pilot" value={dollars(s.trial_booked_microusd)+" / "+(s.trial_cap_microusd?dollars(s.trial_cap_microusd):"—")}/>
   </div>
   {s.unresolved>0?<p className="mt-2 text-xs font-medium leading-5 text-[#85501e]">Nuova inferenza bloccata fino alla riconciliazione verificata. La scadenza non libera una richiesta già presa in carico.</p>:null}
   <p className="mt-2 text-[11px] leading-5 text-[#52655b]">Rilevato {time(s.observed_at)} · scadenza pilot {time(s.expires_at)} · attestazione fino a {time(s.attested_until)}. Consuntivi provider arrotondati per eccesso al micro-dollaro; non equivalgono alla fattura complessiva della piattaforma.</p>
  </>}
  <p className="mt-2 border-t border-[#e6ece8] pt-2 text-[11px] leading-5 text-[#52655b]">Perimetro previsto: massimo 5 prenotazioni al giorno UTC, 5 USD/mese e 5 USD per pilot, riserva di 0,025 USD per richiesta. Sono limiti contabili applicativi, non una garanzia del costo fatturato dal provider. Attivazione e riconciliazione soltanto tramite manutenzione protetta.</p>
 </section>;
}
