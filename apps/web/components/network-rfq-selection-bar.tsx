"use client";

import {useEffect,useState,type FormEvent} from "react";
import {useRouter} from "next/navigation";
import Link from "next/link";

export type NetworkSupplierComparison={
  id:string;name:string;role:string|null;location:string|null;
  localityIndicative?:boolean;products?:string[];capabilities?:string[];
  channel:string;specStatus?:string;
};
import {
  NETWORK_RFQ_HANDOFF_MAX_SUPPLIERS,NETWORK_RFQ_RECEIVER_PATH,
  networkRfqHandoffKey,serializeNetworkRfqHandoff,
} from "@/lib/network-rfq-supplier-handoff";

/** NET-AUDIT1.3 — selection bar for the Network → RFQ handoff.
 * Row checkboxes belong to the form "network-rfq-selection" (they live in
 * server-rendered rows). Rendered only when the feature flag is on.
 * Writing the handoff never creates or sends an RFQ: the RFQ Hub asks for
 * explicit confirmation after revalidating every supplier server-side.
 */
/** Suppliers checked among the rows currently rendered. Selection is per page by design. */
function checkedSuppliers():string[]{
  return Array.from(document.querySelectorAll<HTMLInputElement>(
    'input[form="network-rfq-selection"][name="supplier"]:checked')).map(input=>input.value);
}

export function NetworkRfqSelectionBar({userId,organizationId,specSummary,comparisons=[]}:{
  userId:string;organizationId:string;specSummary?:string;comparisons?:NetworkSupplierComparison[];
}){
  const router=useRouter();
  const [selected,setSelected]=useState<string[]>([]);
  const [issue,setIssue]=useState("");
  const [showComparison,setShowComparison]=useState(false);
  const selectedDetails=comparisons.filter(company=>selected.includes(company.id));
  useEffect(()=>{
    const read=()=>setSelected(checkedSuppliers());
    document.addEventListener("change",read);
    // Codex review (#1078): page changes, chip removal or live search replace
    // the rows without a change event. Reconcile with what is on screen, so a
    // supplier that is no longer listed can never be handed to the RFQ Hub.
    const observer=new MutationObserver(read);
    observer.observe(document.body,{childList:true,subtree:true});
    read();
    return ()=>{document.removeEventListener("change",read);observer.disconnect();};
  },[]);
  if(!selected.length)return null;
  const tooMany=selected.length>NETWORK_RFQ_HANDOFF_MAX_SUPPLIERS;
  const send=()=>{
    // The DOM is the source of truth at submit time, not the last state snapshot.
    const visible=checkedSuppliers();
    setSelected(visible);
    if(!visible.length)return;
    const value=serializeNetworkRfqHandoff(visible,specSummary);
    if(!value){setIssue("Selezione non valida: massimo "+NETWORK_RFQ_HANDOFF_MAX_SUPPLIERS+" aziende.");return;}
    try{
      window.sessionStorage.setItem(networkRfqHandoffKey(userId,organizationId),value);
    }catch{
      setIssue("Il browser non consente di passare la selezione. Aggiungi i fornitori dall'RFQ Hub.");
      return;
    }
    router.push(NETWORK_RFQ_RECEIVER_PATH);
  };
  return <form id="network-rfq-selection" onSubmit={(event:FormEvent<HTMLFormElement>)=>{event.preventDefault();send();}}
    className="sticky bottom-3 z-20 mx-auto flex max-w-[720px] flex-wrap items-center justify-between gap-2 rounded-xl border border-[#b8d2c8] bg-white px-4 py-3 shadow-lg"
    data-testid="network-rfq-selection-bar" aria-live="polite">
    <p className="text-sm font-semibold text-[#173f35]">
      {selected.length} {selected.length===1?"azienda selezionata":"aziende selezionate"}
      {tooMany?<span className="ml-2 text-xs font-normal text-[#875117]">· massimo {NETWORK_RFQ_HANDOFF_MAX_SUPPLIERS}</span>:null}
    </p>
    <div className="flex items-center gap-2">
      {selectedDetails.length>=2?<button type="button" aria-expanded={showComparison}
        aria-controls="network-supplier-comparison" onClick={()=>setShowComparison(value=>!value)}
        className="ui-action ui-action-secondary inline-flex min-h-10 items-center rounded-lg px-3 text-xs font-semibold">{showComparison?"Chiudi confronto":"Confronta"}</button>:null}
      <button type="submit" disabled={tooMany}
        className="ui-action ui-action-primary inline-flex min-h-10 items-center rounded-lg px-4 text-xs font-semibold disabled:opacity-50">
        Distinta / RFQ →
      </button>
    </div>
    {showComparison&&selectedDetails.length>=2?<section id="network-supplier-comparison" data-testid="network-supplier-comparison" aria-label="Confronto fornitori selezionati" className="max-h-[40svh] w-full min-w-0 overflow-auto rounded-lg border border-[#dce8e0]">
      <table className="w-full min-w-[380px] text-left text-xs text-[#315d4a]">
        <thead className="bg-[#f4f8f5]"><tr><th scope="col" className="p-2">Azienda</th><th scope="col" className="p-2">Attività e località</th><th scope="col" className="p-2">Contatto</th></tr></thead>
        <tbody className="divide-y divide-[#e3ebe5]">{selectedDetails.slice(0,NETWORK_RFQ_HANDOFF_MAX_SUPPLIERS).map(company=><tr key={company.id}>
          <th scope="row" className="max-w-40 p-2 align-top font-semibold"><Link href={"/network/"+company.id} className="text-[#175640] underline underline-offset-2">{company.name}</Link></th>
          <td className="p-2 align-top">
            <p>{company.role||"Ruolo non disponibile"}</p><p>{company.location||"Località non disponibile"}{company.localityIndicative?" · indicativa":""}</p>
            <p>{[...(company.products||[]),...(company.capabilities||[])].join(" · ")||"Prodotti e lavorazioni non disponibili nel confronto"}</p>
            {company.specStatus?<p className="text-[11px]">{company.specStatus==="exact"?"Compatibilità dichiarata":company.specStatus==="undeclared"?"Scope non dichiarato":"Consultare lo scope nel profilo"}</p>:null}
          </td>
          <td className="p-2 align-top">{company.channel}</td>
        </tr>)}</tbody>
      </table>
      <p className="p-2 text-[11px] text-[#52615b]">Dati disponibili nelle schede, non certificazione o conferma di stock. La lista è limitata alla selezione visibile.</p>
    </section>:null}
    <p className="w-full text-[11px] text-[#52615b]">La selezione vale per i risultati mostrati. Nell&apos;RFQ Hub rivedi fornitori e distinta prima dell&apos;invio. Nessuna richiesta parte automaticamente.</p>
    {issue?<p role="alert" className="w-full text-[11px] text-[#875117]">{issue}</p>:null}
  </form>;
}
