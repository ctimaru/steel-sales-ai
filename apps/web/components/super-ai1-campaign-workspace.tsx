"use client";

import {useCallback,useEffect,useRef,useState,type ReactNode} from "react";
import {useRouter} from "next/navigation";
import {useSuperAi1Continuity} from "./super-ai1-continuity-provider";
import {recordMatches,sameScope,answerCampaignConversation,type ContinuityBinding,type CampaignSummary} from "@/lib/super-ai1-commercial-continuity";
import styles from "./super-ai1-workspace.module.css";
import {CampaignUiContext} from "./super-ai1-campaign-ui-context";
import {SuperAi1CampaignDocument} from "./super-ai1-campaign-document";
import {IndustrialCoveragePanel} from "./super-ai1-industrial-coverage-panel";
import {useIndustrialConversation} from "./use-super-ai1-industrial-conversation";
import {analyzeIndustrialDistinta,analyzeIndustrialCandidates} from "@/app/(italian)/(workspace)/rfq-hub/distinta/industrial-coverage-actions";
import type {BuyerDistintaDraftLine} from "@/lib/buyer-distinta";
import {candidateContactSearch,parseCampaignDraftCommand,type CampaignDraftCommand,type CampaignDocumentData,type SupplierDocumentState,type DispatchDocumentState} from "@/lib/super-ai1-campaign-document";

type Props={binding:ContinuityBinding;summary:CampaignSummary;document:CampaignDocumentData;step2Href:string;step3Href:string;children:ReactNode;producerLines?:readonly BuyerDistintaDraftLine[]|null};

/** Same private assistant across steps 2/3, using the existing supplier picker
 * and dispatch review as the contextual panel, never a second RFQ editor. */
export function SuperAi1CampaignWorkspace(props:Props){
  const context=useSuperAi1Continuity();
  const router=useRouter();
  const [value,setValue]=useState("");
  const [previewState,setPreviewState]=useState<"auto"|"open"|"closed">("auto");
  const [supplierDocument,setSupplierDocument]=useState<SupplierDocumentState|null>(null);
  const [dispatchDocument,setDispatchDocument]=useState<DispatchDocumentState|null>(null);
  const handler=useRef<((command:CampaignDraftCommand)=>boolean)|null>(null);
  const register=useCallback((next:(command:CampaignDraftCommand)=>boolean)=>{
    handler.current=next;
    return ()=>{if(handler.current===next)handler.current=null;};
  },[]);
  const bridge={rfqId:props.binding.rfqId,publishSuppliers:setSupplierDocument,publishDispatch:setDispatchDocument,register};
  const threadRef=useRef<HTMLDivElement>(null);
  const follow=useRef(true);
  const record=recordMatches(context?.record??null,props.binding)?context!.record:null;
  const turns=record?.turns??[];
  const locale=record?.locale??"it";
  const it=locale==="it",tr=(a:string,b:string)=>it?a:b;
  const producerEnabled=Boolean(context&&sameScope(context.scope,props.binding)&&props.summary.phase==="suppliers"&&props.producerLines!=null);
  const producerLines=producerEnabled?props.producerLines??[]:[];
  const [producerOpen,setProducerOpen]=useState(false);
  const [producerPending,setProducerPending]=useState(false);
  const producerLock=useRef(false);
  const producerAlive=useRef(true);
  const producerContextKey=JSON.stringify([props.binding,props.summary.phase,locale,producerLines,producerEnabled]);
  const producerContextRef=useRef(producerContextKey);
  producerContextRef.current=producerContextKey;
  useEffect(()=>{producerAlive.current=true;return()=>{producerAlive.current=false;};},[]);
  const {coverageRef,industrialDialog:producerDialog}=useIndustrialConversation({
    enabled:producerEnabled,lines:producerLines,locale,ready:producerEnabled,allComplete:true,producerSearchOnly:true
  });
  const lastId=turns[turns.length-1]?.id;
  useEffect(()=>{
    const el=threadRef.current;
    if(el&&follow.current)el.scrollTop=el.scrollHeight;
  },[lastId,props.summary.phase]);
  if(!context||!sameScope(context.scope,props.binding))return props.children;

  function checkProducerContact(company:{companyId:string;name:string}){
    if(!producerEnabled||producerLock.current||!context||!sameScope(context.scope,props.binding))return;
    const command=candidateContactSearch(company);
    const accepted=Boolean(command&&handler.current?.(command));
    follow.current=true;
    context.append(props.binding,locale,tr("Verifica contatto: ","Check contact: ")+company.name,
      accepted?tr("Cerco questa identità aziendale nel selettore RFQ. Verifica i risultati: nessun destinatario viene aggiunto automaticamente.","Checking this company identity in the RFQ picker. Review the results: no recipient is added automatically."):
      tr("La verifica commerciale non è disponibile in questo momento. Non ho aggiunto destinatari.","Commercial verification is unavailable right now. No recipients were added."));
  }

  async function submit(raw:string){
    const text=raw.trim();
    if(producerLock.current||!text||text.length>12000||!context||!sameScope(context.scope,props.binding))return;
    const command=parseCampaignDraftCommand(text,props.summary.phase);
    if(command){
      producerDialog?.reset();
      const accepted=handler.current?.(command)===true;
      const response=accepted?(command.kind==="search"?tr("Cerco il fornitore indicato. I risultati si aggiornano nel documento; scegli chi aggiungere alla bozza.","Searching for that supplier. Results update in the document; choose whom to add to the draft."):command.kind==="message"?tr("Ho aggiornato il messaggio nella bozza. Verificalo nel documento: non è stato inviato nulla.","I updated the draft message. Review the document; nothing was sent."):tr("Ho aggiornato la scadenza nella bozza. Nulla è stato inviato.","I updated the draft deadline. Nothing was sent.")):tr("Non posso modificare questo campo adesso. Controlla che la preparazione sia disponibile e riprova.","I cannot change this field right now. Check that preparation is available and retry.");
      follow.current=true;context.append(props.binding,locale,text,response);setValue("");
      if(accepted)setPreviewState(current=>current==="closed"?"auto":current);
      return;
    }
    if(producerDialog?.matches(text)){
      const key=producerContextKey;
      producerLock.current=true;setProducerPending(true);setProducerOpen(true);setValue("");
      try{
        const reply=await producerDialog.turn(text,false);
        if(!producerAlive.current||producerContextRef.current!==key)return;
        follow.current=true;context.append(props.binding,locale,text,reply);
      }catch{
        if(producerAlive.current&&producerContextRef.current===key)
          context.append(props.binding,locale,text,tr("Ricerca tecnica non disponibile. Nessun destinatario aggiunto.","Technical search unavailable. No recipients added."));
      }finally{
        producerLock.current=false;if(producerAlive.current)setProducerPending(false);
      }
      return;
    }
    producerDialog?.reset();
    const answer=answerCampaignConversation(text,props.summary,locale);
    follow.current=true;
    const reply=answer.open==="suppliers"&&props.summary.selectedNames===null?tr("Non posso verificare i destinatari già aggiunti. Controlla la selezione nella conversazione prima di continuare.","I cannot verify the recipients already added. Check selection in the conversation before continuing."):answer.open==="suppliers"?tr("Continuiamo con la scelta dei fornitori qui nella chat. Il documento mostra i risultati e i destinatari già aggiunti. Per cercare un nome scrivi, ad esempio, «Cerca fornitore: nome azienda». Nessun destinatario viene aggiunto automaticamente.","Continue choosing suppliers here in chat. The document shows results and added recipients. To search by name, enter “Find supplier: company name”. No recipient is added automatically."):answer.open==="review"?tr("Prepariamo la richiesta. Puoi cambiare il messaggio scrivendo «Messaggio: …» e la scadenza con «Scadenza: AAAA-MM-GG HH:mm». La conferma finale resta esplicita.","Prepare the request. To change the text, enter “Message: …”; for the deadline, use “Deadline: YYYY-MM-DD HH:mm”. Final confirmation remains explicit."):answer.message;
    context.append(props.binding,locale,text,reply);
    setValue("");
    if(answer.open){
      setPreviewState(current=>current==="closed"?"auto":current);
      // Navigation only, never synthesize an Add, Review or Send click.
      if(answer.open!==props.summary.phase)router.push(answer.open==="suppliers"?props.step2Href:props.step3Href);
    }
  }

  return <CampaignUiContext.Provider value={bridge}><div data-testid="super-ai1-continuous-workspace" data-preview-state={previewState} className={styles.workspace}>
    <header className={styles.toolbar}>
      <div className="min-w-0">
        <p className="text-sm font-bold text-[#173f35]">Smart Steel Intelligence</p>
        <p className="text-xs text-[#52685b]">{tr("Conversazione privata","Private conversation")} · {props.summary.phase==="suppliers"?tr("Fornitori","Suppliers"):tr("Anteprima RFQ","RFQ preview")}</p>
      </div>
      <button type="button" className={styles.desktopToggle+" ui-action ui-action-secondary min-h-11 rounded-xl px-3 text-xs font-semibold"}
        aria-controls="super-ai1-commercial-preview" aria-expanded={previewState!=="closed"} onClick={()=>setPreviewState(x=>x==="closed"?"open":"closed")}>
        {previewState==="closed"?tr("Mostra documento","Show document"):tr("Chiudi documento","Hide document")}
      </button>
      <button type="button" className={styles.mobileToggle+" ui-action ui-action-secondary min-h-11 rounded-xl px-3 text-xs font-semibold"}
        aria-controls="super-ai1-commercial-preview" aria-expanded={previewState==="open"} onClick={()=>setPreviewState(x=>x==="open"?"closed":"open")}>
        {previewState==="open"?tr("Chiudi documento","Hide document"):tr("Documento","Document")}
      </button>
    </header>
    <div className={styles.chat}>
      <section aria-label={tr("Assistente della richiesta","Request assistant")} className={styles.conversation}>
        <div ref={threadRef} className={styles.thread} onScroll={event=>{const el=event.currentTarget;follow.current=el.scrollHeight-el.scrollTop-el.clientHeight<72;}}>
          <div role="log" aria-live="polite" aria-relevant="additions" data-testid="super-ai1-continued-thread" className="space-y-4">
            {!turns.length?<div className={styles.welcome}>
              <span aria-hidden="true" className="text-2xl text-[#175640]">✦</span>
              <h2 className="text-lg font-semibold text-[#173f35]">{tr("Continuiamo con la richiesta","Continue with your request")}</h2>
              <p className="text-sm leading-6 text-[#52685b]">{tr("Non c'è una conversazione precedente per questa richiesta nella scheda. Puoi chiedermi dei materiali, dei destinatari e del prossimo passo.","No previous conversation for this request in this tab. Ask about materials, recipients and the next step.")}</p>
            </div>:null}
            {turns.map(turn=><div key={turn.id} className={turn.role==="user"?"flex justify-end":"flex items-start gap-2"}
              data-testid={turn.role==="user"?"commercial-rfq-user-message":"commercial-rfq-assistant-message"}>
              {turn.role==="assistant"?<span aria-hidden="true" className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#175640] text-[11px] text-white">✦</span>:null}
              <p className={turn.role==="user"?"max-w-[88%] whitespace-pre-wrap break-words rounded-xl rounded-br-sm bg-[#eaf3ee] px-3 py-2 text-sm leading-5 text-[#173f35]":"max-w-[calc(100%-2rem)] whitespace-pre-wrap break-words text-sm leading-5 text-[#2c4738]"}>{turn.content}</p>
            </div>)}
          </div>
          <div className="mt-4 border-t border-[#dce5df] pt-3" data-testid="super-ai1-commercial-chat-tools">
            <p className="mb-2 text-xs font-semibold text-[#52685b]">{props.summary.phase==="suppliers"?tr("Scegli i fornitori da contattare","Choose the suppliers to contact"):tr("Prepara e verifica la richiesta","Prepare and review the request")}</p>
            {producerEnabled?<section className="mb-3 rounded-xl border border-[#bfd0c5] bg-white p-3" aria-label={tr("Ricerca tecnica produttori","Technical producer discovery")}>
              <button type="button" className="ui-action ui-action-secondary min-h-11 w-full rounded-lg px-3 text-left text-sm font-semibold" aria-expanded={producerOpen} aria-controls="campaign-producer-evidence"
                onClick={()=>setProducerOpen(open=>!open)}>{producerOpen?tr("Chiudi ricerca tecnica","Hide technical search"):tr("Cerca produttori per la distinta","Find producers for the bill")}</button>
              <p className="mt-2 text-xs leading-5 text-[#52685b]">{tr("Evidenze tecniche e cataloghi, non disponibilità o autorizzazione al contatto. Nessun produttore viene aggiunto ai destinatari automaticamente.","Technical evidence and catalogues, not availability or contact permission. No producer is added as a recipient automatically.")}</p>
              <div id="campaign-producer-evidence" hidden={!producerOpen} className="mt-3">
                <IndustrialCoveragePanel ref={coverageRef} lines={producerLines} locale={locale} ready={producerEnabled} analyze={analyzeIndustrialDistinta} analyzeCandidates={analyzeIndustrialCandidates} campaign commercialCompanyIds={supplierDocument?.rfqId===props.binding.rfqId&&supplierDocument.state==="ready"?supplierDocument.rows.filter(row=>row.reachable).flatMap(row=>row.networkCompanyId?[row.networkCompanyId]:[]):[]} onCheckContact={checkProducerContact} onReveal={()=>setProducerOpen(true)}/>
              </div>
            </section>:props.summary.phase==="suppliers"?<p className="mb-3 text-xs text-[#52685b]">{tr("Ricerca tecnica non disponibile: la distinta salvata non è verificabile.","Technical search unavailable: the saved bill could not be verified.")}</p>:null}
            <div className={styles.campaignPreview}>{props.children}</div>
          </div>
        </div>
        <form data-testid="super-ai1-bottom-composer" className={styles.composer} onSubmit={event=>{event.preventDefault();submit(value);}}>
          <div className="flex flex-wrap gap-1.5 pb-2">
            {[tr("Peso distinta","Bill summary"),...(producerEnabled?[tr("Cerca produttori","Find producers")]:[]),tr("Fornitori scelti","Selected suppliers"),props.summary.phase==="suppliers"?tr("Prepara richiesta","Prepare request"):tr("Mostra fornitori","Show suppliers")].map(command=><button type="button" key={command} disabled={producerPending}
              className="ui-action ui-action-secondary min-h-9 rounded-lg px-2 text-xs" onClick={()=>submit(command)}>
              {command}
            </button>)}
          </div>
          <div className="flex min-w-0 items-end gap-2 rounded-2xl border border-[#bfd0c5] bg-white p-2 focus-within:ring-2 focus-within:ring-[#175640]/20">
            <textarea rows={2} maxLength={12000} disabled={producerPending} value={value} onChange={event=>setValue(event.target.value)}
              aria-label={tr("Messaggio privato all'assistente","Private message to assistant")}
              placeholder={tr("Continua la conversazione…","Continue the conversation…")}
              onKeyDown={event=>{if(event.nativeEvent.isComposing||event.key!=="Enter"||event.shiftKey)return;event.preventDefault();submit(value);}}
              className="min-w-0 flex-1 resize-none bg-transparent p-1 text-sm leading-5 text-[#173f35] outline-none"/>
            <button type="submit" disabled={!value.trim()||producerPending} className="ui-action ui-action-primary flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-lg font-bold disabled:opacity-50"
              aria-label={tr("Invia alla chat privata","Submit to private chat")}>↑</button>
          </div>
          {producerPending?<p role="status" className="pt-1 text-xs text-[#52685b]">{tr("Verifico la richiesta tecnica…","Checking the technical request…")}</p>:null}
          <p className="pt-1 text-[11px] text-[#52685b]">{tr("Chat privata · nessun invio ai fornitori","Private chat · no supplier dispatch")}</p>
        </form>
      </section>
    </div>
    <div id="super-ai1-commercial-preview" className={styles.preview}>
      <SuperAi1CampaignDocument data={props.document} summary={props.summary} locale={locale}
        suppliers={supplierDocument?.rfqId===props.binding.rfqId?supplierDocument:null}
        dispatch={dispatchDocument?.rfqId===props.binding.rfqId?dispatchDocument:null}/>
    </div>
  </div></CampaignUiContext.Provider>;
}
