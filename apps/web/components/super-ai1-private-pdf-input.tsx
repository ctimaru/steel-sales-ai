"use client";

import { useId, useRef, useState } from "react";
import { analyzePrivatePdf } from "@/app/(italian)/(workspace)/rfq-hub/distinta/private-pdf-actions";
import type { RfqAiTextDraftResult } from "@/lib/rfq-ai-free-text";

/** One explicit intake control in the existing authenticated Distinta chat. */
export function SuperAi1PrivatePdfInput({enabled,disabled,onStart,onResult,onError}:{
  enabled:boolean;disabled:boolean;onStart:()=>boolean;onResult:(r:RfqAiTextDraftResult)=>void;onError:(message:string)=>void;
}){
  const id=useId(), input=useRef<HTMLInputElement>(null), busyRef=useRef(false);
  const [file,setFile]=useState<File|null>(null),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  if(!enabled||process.env.NEXT_PUBLIC_SUPER_AI1_PRIVATE_PDF_ENABLED!=="1")return null;
  async function submit(){
    if(disabled||busyRef.current||!file||!confirmed)return;
    if(file.size<1||file.size>512*1024||!file.name.toLowerCase().endsWith(".pdf")){setError("Seleziona un PDF di massimo 512 KB.");return;}
    if(!onStart())return;
    busyRef.current=true;setBusy(true);setError("");
    try{
      const data=new FormData();data.set("file",file);data.set("buyerRequest","yes");
      const response=await analyzePrivatePdf(data);
      if(response.ok){setFile(null);setConfirmed(false);if(input.current)input.current.value="";onResult(response.result);}
      else{setError(response.error);onError(response.error);}
    }catch{const message="Lettura del PDF non disponibile. Riprova.";setError(message);onError(message);}
    finally{busyRef.current=false;setBusy(false);}
  }
  return <details className="min-w-0 rounded-lg border border-[#d1e2d6] bg-white px-2.5 py-1.5" data-testid="super-ai1-private-pdf">
    <summary className="flex min-h-9 cursor-pointer items-center text-xs font-semibold text-[#175640]">＋ Allega PDF richiesta</summary>
    <div className="max-w-full space-y-2 pb-1 text-xs text-[#315641]">
      <label htmlFor={id} className="block font-medium">PDF testuale (max 512 KB)</label>
      <input id={id} ref={input} type="file" accept=".pdf,application/pdf" disabled={disabled||busy}
        className="block w-full max-w-full text-xs" onChange={e=>{setFile(e.currentTarget.files?.[0]??null);setConfirmed(false);setError("");}}/>
      <label className="flex items-start gap-2"><input type="checkbox" checked={confirmed} disabled={disabled||busy}
        onChange={e=>setConfirmed(e.currentTarget.checked)}/>Confermo che è una richiesta di acquisto che sono autorizzato a elaborare.</label>
      <p>Anteprima privata; il file non viene salvato nella memoria commerciale. Richieste con righe esplicite, senza OCR.</p>
      {error?<p role="alert" className="text-[#974621]">{error}</p>:null}
      <button type="button" disabled={disabled||busy||!file||!confirmed} onClick={submit}
        className="min-h-11 rounded-lg bg-[#175640] px-3 font-semibold text-white disabled:opacity-50">{busy?"Lettura…":"Leggi PDF e verifica articoli"}</button>
    </div>
  </details>;
}
