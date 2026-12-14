"use client";

import {useEffect,useRef,useState,type ReactNode} from "react";
import {useRouter} from "next/navigation";
import {useSuperAi1Continuity} from "./super-ai1-continuity-provider";
import {recordMatches,sameScope,answerCampaignConversation,type ContinuityBinding,type CampaignSummary} from "@/lib/super-ai1-commercial-continuity";
import styles from "./super-ai1-workspace.module.css";

type Props={binding:ContinuityBinding;summary:CampaignSummary;step2Href:string;step3Href:string;children:ReactNode};

/** Same private assistant across steps 2/3, using the existing supplier picker
 * and dispatch review as the contextual panel, never a second RFQ editor. */
export function SuperAi1CampaignWorkspace(props:Props){
  const context=useSuperAi1Continuity();
  const router=useRouter();
  const [value,setValue]=useState("");
  const [previewOpen,setPreviewOpen]=useState(true);
  const threadRef=useRef<HTMLDivElement>(null);
  const follow=useRef(true);
  const record=recordMatches(context?.record??null,props.binding)?context!.record:null;
  const turns=record?.turns??[];
  const locale=record?.locale??"it";
  const it=locale==="it",tr=(a:string,b:string)=>it?a:b;
  const lastId=turns[turns.length-1]?.id;
  useEffect(()=>{
    const el=threadRef.current;
    if(el&&follow.current)el.scrollTop=el.scrollHeight;
  },[lastId,props.summary.phase]);
  if(!context||!sameScope(context.scope,props.binding))return props.children;

  function submit(raw:string){
    const text=raw.trim();
    if(!text||text.length>12000||!context||!sameScope(context.scope,props.binding))return;
    const answer=answerCampaignConversation(text,props.summary,locale);
    follow.current=true;
    context.append(props.binding,locale,text,answer.message);
    setValue("");
    if(answer.open){
      setPreviewOpen(true);
      // Navigation only, never synthesize an Add, Review or Send click.
      if(answer.open!==props.summary.phase)router.push(answer.open==="suppliers"?props.step2Href:props.step3Href);
    }
  }

  return <div data-testid="super-ai1-continuous-workspace" data-preview-state={previewOpen?"open":"closed"} data-preview-width="wide" className={styles.workspace}>
    <header className={styles.toolbar}>
      <div className="min-w-0">
        <p className="text-sm font-bold text-[#173f35]">Smart Steel Intelligence</p>
        <p className="text-xs text-[#52685b]">{tr("Conversazione privata","Private conversation")} · {props.summary.phase==="suppliers"?tr("Fornitori","Suppliers"):tr("Anteprima RFQ","RFQ preview")}</p>
      </div>
      <button type="button" className="ui-action ui-action-secondary min-h-11 rounded-xl px-3 text-xs font-semibold"
        aria-controls="super-ai1-commercial-preview" aria-expanded={previewOpen} onClick={()=>setPreviewOpen(x=>!x)}>
        {previewOpen?tr("Chiudi anteprima","Hide preview"):tr("Mostra anteprima","Show preview")}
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
        </div>
        <form data-testid="super-ai1-bottom-composer" className={styles.composer} onSubmit={event=>{event.preventDefault();submit(value);}}>
          <div className="flex flex-wrap gap-1.5 pb-2">
            {["Peso distinta","Fornitori scelti",props.summary.phase==="suppliers"?"Prepara richiesta":"Mostra fornitori"].map((command,index)=><button type="button" key={command}
              className="ui-action ui-action-secondary min-h-9 rounded-lg px-2 text-xs" onClick={()=>submit(command)}>
              {it?command:index===0?"Bill summary":index===1?"Selected suppliers":props.summary.phase==="suppliers"?"Prepare request":"Show suppliers"}
            </button>)}
          </div>
          <div className="flex min-w-0 items-end gap-2 rounded-2xl border border-[#bfd0c5] bg-white p-2 focus-within:ring-2 focus-within:ring-[#175640]/20">
            <textarea rows={2} maxLength={12000} value={value} onChange={event=>setValue(event.target.value)}
              aria-label={tr("Messaggio privato all'assistente","Private message to assistant")}
              placeholder={tr("Continua la conversazione…","Continue the conversation…")}
              onKeyDown={event=>{if(event.nativeEvent.isComposing||event.key!=="Enter"||event.shiftKey)return;event.preventDefault();submit(value);}}
              className="min-w-0 flex-1 resize-none bg-transparent p-1 text-sm leading-5 text-[#173f35] outline-none"/>
            <button type="submit" disabled={!value.trim()} className="ui-action ui-action-primary flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-lg font-bold disabled:opacity-50"
              aria-label={tr("Invia alla chat privata","Submit to private chat")}>↑</button>
          </div>
          <p className="pt-1 text-[11px] text-[#52685b]">{tr("Chat privata · nessun invio ai fornitori","Private chat · no supplier dispatch")}</p>
        </form>
      </section>
    </div>
    <div id="super-ai1-commercial-preview" className={styles.preview+" "+styles.campaignPreview}>
      {props.children}
    </div>
  </div>;
}
