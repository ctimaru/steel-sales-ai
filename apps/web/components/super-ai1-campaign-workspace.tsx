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
import {planIndustrialTurn} from "@/lib/super-ai1-industrial-dialog";
import {campaignSearchKeys,searchHintFingerprint,readCampaignSearchHint,writeCampaignSearchHint,resumeSearchHint,CAMPAIGN_SEARCH_HINT_TTL,type CampaignSearchHint} from "@/lib/super-ai1-campaign-search-checkpoint";
import {Expert1WorkspaceCta} from "./expert1-workspace-cta";
import {candidateContactSearch,parseCampaignDraftCommand,parseSupplierContactIntent,resolveSupplierContactIntent,supplierContactReply,parseCampaignContinuityIntent,existingContactsReply,excludedProducerIds,campaignPreparationPlan,parseCampaignShortDecision,resolveCampaignProducerDecision,currentCampaignDecisionSnapshot,recoverCampaignContactDecision,campaignContactRecoveryReply,parseCampaignContactSelection,currentContactSelectionCommand,CAMPAIGN_DECISION_TTL,type ContactSelectionOffer,type CampaignDecisionSnapshot,type ProducerDecisionList,type CampaignCommandHandler,type ContactSearchReadback,type CampaignDocumentData,type SupplierDocumentState,type DispatchDocumentState} from "@/lib/super-ai1-campaign-document";

type DocumentPanel="summary"|"producers"|"operations";
type Props={binding:ContinuityBinding;summary:CampaignSummary;document:CampaignDocumentData;step2Href:string;step3Href:string;children:ReactNode;producerLines?:readonly BuyerDistintaDraftLine[]|null};

/** Same private assistant across steps 2/3, using the existing supplier picker
 * and dispatch review as the contextual panel, never a second RFQ editor. */
export function SuperAi1CampaignWorkspace(props:Props){
  const context=useSuperAi1Continuity();
  const router=useRouter();
  const [value,setValue]=useState("");
  const [previewState,setPreviewState]=useState<"auto"|"open"|"closed">(props.summary.phase==="review"?"open":"auto");
  const [panel,setPanel]=useState<DocumentPanel>(props.summary.phase==="review"?"operations":"summary");
  const [contactFeedback,setContactFeedback]=useState("");
  const [fullPreviewKey,setFullPreviewKey]=useState<string|null>(null);
  const decisionRef=useRef<CampaignDecisionSnapshot|null>(null);
  const previewOfferRef=useRef<{scope:string;turnId:number;savedAt:number}|null>(null);
  const contactOfferRef=useRef<ContactSelectionOffer|null>(null);
  const lastMissingContact=useRef<{key:string;name:string;companyId?:string;savedAt:number}|null>(null);
  const searchHintRef=useRef<{key:string;hint:CampaignSearchHint;savedAt:number}|null>(null);
  const hintEpoch=useRef(0);
  const phaseRef=useRef(props.summary.phase);
  const previewRef=useRef<HTMLDivElement>(null);
  const showPanel=useCallback((next:DocumentPanel)=>{
    setPanel(next);setPreviewState("open");
    if(previewRef.current)previewRef.current.scrollTop=0;
  },[]);
  useEffect(()=>{
    if(phaseRef.current!==props.summary.phase){
      phaseRef.current=props.summary.phase;
      setContactFeedback("");
      showPanel("operations");
    }
  },[props.summary.phase,showPanel]);
  const [supplierDocument,setSupplierDocument]=useState<SupplierDocumentState|null>(null);
  const [dispatchDocument,setDispatchDocument]=useState<DispatchDocumentState|null>(null);
  const companyHints=supplierDocument?.rfqId===props.binding.rfqId?supplierDocument.companyHints??null:null;
  const handler=useRef<CampaignCommandHandler|null>(null);
  const register=useCallback((next:CampaignCommandHandler)=>{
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
  const [producerPending,setProducerPending]=useState(false);
  const [contactPending,setContactPending]=useState(false);
  const producerLock=useRef(false);
  const producerAlive=useRef(true);
  const {producerContextKey,searchHintScope}=campaignSearchKeys(props.binding,props.summary.phase,locale,producerLines,producerEnabled);
  const producerContextRef=useRef(producerContextKey);
  producerContextRef.current=producerContextKey;
  const documentKey=JSON.stringify([props.binding,props.summary.phase,props.document]);
  useEffect(()=>{producerAlive.current=true;return()=>{producerAlive.current=false;};},[]);
  const lastId=turns[turns.length-1]?.id;
  useEffect(()=>{decisionRef.current=null;previewOfferRef.current=null;contactOfferRef.current=null;},[producerContextKey,documentKey]);
  function rememberDecision(recommendation:ProducerDecisionList){
    if(!producerEnabled||!producerAlive.current||producerContextRef.current!==producerContextKey)return;
    decisionRef.current={...recommendation,scope:producerContextKey,turnId:(lastId??0)+2,savedAt:Date.now(),allowAffirmation:true};
  }
  const {coverageRef,industrialDialog:producerDialog}=useIndustrialConversation({
    enabled:producerEnabled,lines:producerLines,locale,ready:producerEnabled,allComplete:true,producerSearchOnly:true,onProducerRecommendation:rememberDecision
  });
  useEffect(()=>{
    const el=threadRef.current;
    if(el&&follow.current)el.scrollTop=el.scrollHeight;
  },[lastId,props.summary.phase]);
  if(!context||!sameScope(context.scope,props.binding))return props.children;

  function rememberSearchHint(hint:CampaignSearchHint){
    const key=producerContextKey;
    if(!producerEnabled||!producerAlive.current||producerContextRef.current!==key)return;
    const epoch=++hintEpoch.current,savedAt=Date.now();
    searchHintRef.current={key,hint,savedAt};
    void searchHintFingerprint(searchHintScope).then(digest=>{
      if(digest&&producerAlive.current&&producerContextRef.current===key&&hintEpoch.current===epoch)
        writeCampaignSearchHint(digest,hint,undefined,savedAt);
    });
  }
  function currentSearchHint(key:string):CampaignSearchHint|null{
    const current=searchHintRef.current;
    const age=current?Date.now()-current.savedAt:Infinity;
    return current?.key===key&&age>=0&&age<=CAMPAIGN_SEARCH_HINT_TTL?current.hint:null;
  }
  function currentMissingContact(key:string){
    const current=lastMissingContact.current;
    const age=current?Date.now()-current.savedAt:Infinity;
    return current?.key===key&&age>=0&&age<=CAMPAIGN_SEARCH_HINT_TTL?current:null;
  }
  function acceptedSearch(hint:CampaignSearchHint){
    const previous=currentSearchHint(producerContextKey);
    const checked=hint.lastCheckedProducerId??currentMissingContact(producerContextKey)?.companyId;
    rememberSearchHint({...hint,...(checked?{lastCheckedProducerId:checked}:previous?.country===hint.country&&previous.lastCheckedProducerId?{lastCheckedProducerId:previous.lastCheckedProducerId}:{})});
  }
  async function recallSearchHint(key:string):Promise<CampaignSearchHint|null>{
    if(!producerEnabled||!producerAlive.current||producerContextRef.current!==key)return null;
    const current=currentSearchHint(key);
    if(current)return current;
    const digest=await searchHintFingerprint(searchHintScope);
    if(!digest||!producerAlive.current||producerContextRef.current!==key)return null;
    // Do not renew the lifetime of a stored hint by merely reading it.
    return readCampaignSearchHint(digest);
  }

  function checkProducerContact(company:{companyId:string;name:string}){
    if(!producerEnabled||producerLock.current||!context||!sameScope(context.scope,props.binding))return;
    decisionRef.current=null;previewOfferRef.current=null;contactOfferRef.current=null;producerDialog?.reset();
    const command=candidateContactSearch(company);
    const accepted=Boolean(command&&handler.current?.(command));
    setContactFeedback(accepted?tr("Verifica del contatto: ","Checking contact: ")+company.name:
      tr("Non riesco a verificare il contatto in questo momento.","I cannot verify this contact right now."));
    showPanel("operations");
  }

  async function submit(raw:string){
    const text=raw.trim();
    if(producerLock.current||!text||text.length>12000||!context||!sameScope(context.scope,props.binding))return;
    const short=parseCampaignShortDecision(text);
    const previousDecision=decisionRef.current,previewOffer=previewOfferRef.current,contactOffer=contactOfferRef.current;
    const selection=parseCampaignContactSelection(text),selectionScope=JSON.stringify([producerContextKey,documentKey]);
    // A reply consumes the previous offer. Recovery may re-offer only the
    // exact untried company explicitly presented from the current list.
    decisionRef.current=null;previewOfferRef.current=null;contactOfferRef.current=null;
    const contextualIntent=producerEnabled&&short?resolveCampaignProducerDecision(short,previousDecision,
      {scope:producerContextKey,turnId:lastId??null,version:coverageRef.current?.decisionVersion()??null},Date.now()):null;
    const previewAge=previewOffer?Date.now()-previewOffer.savedAt:Infinity;
    const previewAccepted=short?.kind==="affirm"&&!contextualIntent&&!contactOffer&&previewOffer?.scope===documentKey&&
      previewOffer.turnId===lastId&&previewAge>=0&&previewAge<=CAMPAIGN_DECISION_TTL&&
      props.summary.phase==="suppliers"&&Boolean(props.document.recipients?.length);
    const pendingSelection=currentContactSelectionCommand(contactOffer,selectionScope,lastId??null,Date.now());
    const namedSelection=selection?.kind==="named"&&pendingSelection
      ?resolveSupplierContactIntent(selection.name,coverageRef.current?.observedCompanies()??[]):null;
    const selectionMatches=selection?.kind==="current"||short?.kind==="affirm"||
      (namedSelection?.kind==="search"&&namedSelection.exact&&namedSelection.command.networkCompanyId===pendingSelection?.networkCompanyId);
    if(producerEnabled&&pendingSelection&&selectionMatches&&!contextualIntent&&!previewOffer){
      producerDialog?.reset();setContactFeedback("");showPanel("operations");follow.current=true;setValue("");
      const selected=handler.current?.(pendingSelection)===true;
      context.append(props.binding,locale,text,selected
        ?tr("Ho spuntato il recapito di ","I have checked the contact for ")+pendingSelection.value+
          tr(". Controllalo in Destinatari, poi premi Aggiungi alla RFQ. Non ho ancora aggiunto destinatari né inviato nulla.",". Review it in Recipients, then choose Add to RFQ. No recipient has been added or contacted.")
        :tr("Il recapito non è più selezionabile con i dati attuali. Verifichiamolo di nuovo; non ho aggiunto destinatari.","The contact is no longer selectable in the current results. Let's verify it again; no recipient has been added."));
      return;
    }
    if(selection?.kind==="current"){
      producerDialog?.reset();follow.current=true;setValue("");
      context.append(props.binding,locale,text,tr("Prima verifichiamo il recapito di un produttore. Se ce n'è uno univoco e selezionabile, potrò spuntarlo nella bozza.","Let's verify a producer contact first. If exactly one selectable contact is available, I can check it in the draft."));
      return;
    }
    const broadenAccepted=short?.kind==="affirm"&&!previousDecision&&!previewOffer&&!contactOffer&&producerDialog?.hasBroaderOffer?.()===true;
    if(short&&!contextualIntent&&!previewAccepted&&!broadenAccepted){
      producerDialog?.reset();follow.current=true;setValue("");
      const failed=producerEnabled&&props.document.recipients?.length===0?currentMissingContact(producerContextKey):null;
      context.append(props.binding,locale,text,failed
        ?tr("Il recapito verificato non è selezionabile e non c'è una nuova proposta valida da confermare. Indicami un altro produttore oppure chiedimi di controllare i tuoi contatti. Non ho avviato azioni.","The checked contact is not selectable and there is no current offer to accept. Name another producer or ask me to review your contacts. I haven't started any action.")
        :tr("Quale verifica vuoi fare? Indicami il produttore, chiedimi una nuova raccomandazione o di mostrarti l'anteprima. Non ho avviato azioni.","Which check would you like? Name the producer, ask for a new recommendation or ask to see the preview. I haven't started any action."));
      return;
    }
    const requested=previewAccepted?"preview":parseCampaignContinuityIntent(text);
    const missing=currentMissingContact(producerContextKey);
    if(requested==="next"&&producerEnabled&&props.document.recipients?.length===0){
      const recovery=missing&&previousDecision?.contactRecovery?currentCampaignDecisionSnapshot(previousDecision,
        {scope:producerContextKey,turnId:lastId??null,version:coverageRef.current?.decisionVersion()??null},Date.now()):null;
      if(recovery?.allowAffirmation&&recovery.contactRecovery?.nextCompanyId){
        producerDialog?.reset();setContactFeedback("");follow.current=true;setValue("");
        decisionRef.current={...recovery,turnId:(lastId??0)+2};
        context.append(props.binding,locale,text,tr("Manca un destinatario selezionabile.","A selectable recipient is missing.")+campaignContactRecoveryReply(recovery,locale));
        return;
      }
      if(pendingSelection&&contactOffer){
        producerDialog?.reset();follow.current=true;setValue("");showPanel("operations");
        contactOfferRef.current={...contactOffer,turnId:(lastId??0)+2};
        context.append(props.binding,locale,text,tr("Abbiamo un recapito da selezionare per ","We have a contact to select for ")+pendingSelection.value+
          tr(". Vuoi che lo spunti nella bozza?",". Would you like me to check it in the draft?"));
        return;
      }
      if(supplierDocument?.rfqId===props.binding.rfqId&&supplierDocument.state==="ready"&&supplierDocument.rows.some(row=>row.checked&&row.reachable)){
        producerDialog?.reset();follow.current=true;setValue("");showPanel("operations");
        context.append(props.binding,locale,text,tr("Hai già spuntato un recapito. Controllalo in Destinatari e premi Aggiungi alla RFQ; poi prepariamo l'anteprima.","You have already checked a contact. Review it in Recipients and choose Add to RFQ; then we can prepare the preview."));
        return;
      }
    }
    // A natural "what now?" after a failed contact check can immediately
    // show the existing private contact group. No external query or write.
    const continuation=requested==="next"&&missing&&props.document.recipients?.length===0?"contacts":requested;
    if(continuation==="prepare"||continuation==="preview"){
      producerDialog?.reset();setContactFeedback("");
      const draft=campaignPreparationPlan(continuation,props.summary.phase,props.document,dispatchDocument?.rfqId===props.binding.rfqId?dispatchDocument:null,locale);
      setFullPreviewKey(draft.fullPreview?documentKey:null);showPanel(draft.panel);
      follow.current=true;context.append(props.binding,locale,text,draft.message);setValue("");
      if(draft.openReview)router.push(props.step3Href);
      return;
    }
    if(props.summary.phase==="suppliers"&&continuation==="contacts"){
      producerDialog?.reset();setContactFeedback("");showPanel("operations");follow.current=true;setValue("");
      let readback:ContactSearchReadback|null=null;
      try{handler.current?.({kind:"contacts"},result=>{readback=result;});}catch{/* No usable readback. */}
      context.append(props.binding,locale,text,existingContactsReply(readback,locale));return;
    }
    if(props.summary.phase==="suppliers"&&continuation==="manual_contact"){
      producerDialog?.reset();setContactFeedback("");showPanel("operations");follow.current=true;setValue("");
      const opened=handler.current?.({kind:"manual_contact"})===true;
      context.append(props.binding,locale,text,opened?tr("Ti ho aperto il modulo nei Destinatari. Inserisci il nome e l'email aziendale che conosci, poi scegli Aggiungi. Non inserire il recapito nella chat: nulla viene inviato da questo passaggio.","I've opened the form in Recipients. Enter the business name and email you know, then choose Add. Keep the address out of the chat: nothing is sent from this step."):tr("Non riesco ad aprire il modulo in questo momento. Controlla i Destinatari nel documento.","I can't open the form right now. Check Recipients in the document."));
      return;
    }
    if(props.summary.phase==="suppliers"&&producerEnabled&&(continuation==="alternatives"||continuation==="recommend")){
      producerDialog?.reset();setContactFeedback("");showPanel("producers");follow.current=true;setValue("");
      const observed=coverageRef.current?.observedCompanies()??[];
      const currentHint=resumeSearchHint(coverageRef.current?.country()??"",currentSearchHint(producerContextKey));
      const activePrevious=continuation==="recommend"?null:missing??(currentHint?.lastCheckedProducerId?{companyId:currentHint.lastCheckedProducerId,name:""}:null);
      const presented=continuation==="alternatives"?currentCampaignDecisionSnapshot(previousDecision,
        {scope:producerContextKey,turnId:lastId??null,version:coverageRef.current?.decisionVersion()??null},Date.now())?.companies??[]:[];
      // Exclude the last actually presented companies only while the same
      // evidence is current. Do not retain the exclusions across a new bill.
      const exclusions=[...new Set([...excludedProducerIds(activePrevious,observed),
        ...presented.flatMap(company=>excludedProducerIds(company,observed))])];
      const reply=coverageRef.current?.alternativeReply(exclusions);
      if(reply!==null&&reply!==undefined){
        if(reply.recommendation)rememberDecision(reply.recommendation);
        context.append(props.binding,locale,text,reply.reply);return;
      }
      // A prior result is deliberately not restored. The explicit current
      // request permits a new bounded read of the current saved bill.
      const key=producerContextKey;
      producerLock.current=true;setProducerPending(true);
      try{
        const remembered=await recallSearchHint(key);
        if(!producerAlive.current||producerContextRef.current!==key)return;
        const hint=resumeSearchHint(coverageRef.current?.country()??"",remembered);
        if(!hint){
          const answer=await producerDialog?.turn(it?"Cerca produttori":"Find producers",false);
          if(producerAlive.current&&producerContextRef.current===key)
            context.append(props.binding,locale,text,answer??tr("In quale Paese cerchiamo altri produttori?","Which country should we search for other producers in?"));
          return;
        }
        // Reuse the same deterministic plan and server action. The stored
        // hint is a search preference, not evidence, access or consent.
        const plan=planIndustrialTurn(hint.mode==="broader"?(it?"Amplia la ricerca":"Broaden the search"):(it?"Cerca produttori":"Find producers"),
          {lines:producerLines,locale,country:hint.country,pending:null,allComplete:true,allowExploratory:true,producerSearchOnly:true});
        if(!plan||plan.kind!=="search"){
          if(producerAlive.current&&producerContextRef.current===key)
            context.append(props.binding,locale,text,plan?.message??tr("Controlliamo il Paese e la Distinta prima di cercare.","Let's check the country and bill before searching."));
          return;
        }
        const previous=continuation==="recommend"?null:missing??(hint.lastCheckedProducerId?{companyId:hint.lastCheckedProducerId,name:""}:null);
        const outcome=await coverageRef.current?.searchAlternatives(plan.country,plan.broaden===true,previous);
        if(!producerAlive.current||producerContextRef.current!==key)return;
        if(typeof outcome==="object"&&outcome.status==="ready"&&outcome.recommendation)rememberDecision(outcome.recommendation);
        const answer=typeof outcome==="object"&&outcome.status==="ready"?outcome.reply:
          outcome==="busy"?tr("La ricerca è ancora in attesa. Tra poco puoi chiedermi di verificare altri produttori, senza riscrivere il Paese.","The search is still cooling down. You can ask me to check other producers shortly without repeating the country."):
          outcome==="locked"||outcome==="disabled"?tr("Non posso aggiornare la ricerca in questo Paese con il tuo accesso attuale.","I cannot refresh the search in this country with your current access."):
          tr("Non sono riuscito ad aggiornare i risultati. Possiamo riprovare o verificare i tuoi contatti; non ho una nuova conferma tecnica.","I couldn't refresh the results. We can try again or review your contacts; I don't have new technical confirmation.");
        context.append(props.binding,locale,text,answer);
      }catch{
        if(producerAlive.current&&producerContextRef.current===key)
          context.append(props.binding,locale,text,tr("Non riesco ad aggiornare la ricerca in questo momento.","I can't refresh the search right now."));
      }finally{
        producerLock.current=false;if(producerAlive.current)setProducerPending(false);
      }
      return;
    }
    const contactName=props.summary.phase==="suppliers"&&producerEnabled?(selection?.kind==="named"?selection.name:parseSupplierContactIntent(text)):null;
    if(contextualIntent||contactName){
      producerDialog?.reset();
      const intent=contextualIntent??resolveSupplierContactIntent(contactName!,coverageRef.current?.observedCompanies()??[]);
      follow.current=true;setValue("");
      if(intent.kind==="ambiguous"){
        context.append(props.binding,locale,text,supplierContactReply(intent,null,locale));return;
      }
      const key=producerContextKey;
      producerLock.current=true;setProducerPending(true);setContactPending(true);
      setContactFeedback("");showPanel("operations");
      try{
        const result=await new Promise<ContactSearchReadback>(resolve=>{
          let finished=false;
          const finish=(value:ContactSearchReadback)=>{
            if(finished)return;
            finished=true;window.clearTimeout(timer);resolve(value);
          };
          const timer=window.setTimeout(()=>finish({status:"unavailable"}),15000);
          try{
            if(handler.current?.(intent.command,finish)!==true)finish({status:"unavailable"});
          }catch{finish({status:"unavailable"});}
        });
        if(!producerAlive.current||producerContextRef.current!==key)return;
        lastMissingContact.current=result.status==="ready"&&result.count===0?{key,name:intent.name,companyId:intent.command.networkCompanyId,savedAt:Date.now()}:null;
        // Only a current canonical public company identity may be retained
        // as a navigation exclusion. Never store name-only or contact results.
        const previous=currentSearchHint(key);
        if(previous&&result.status==="ready"){
          const {country,mode}=previous;
          const companyId=lastMissingContact.current?.companyId;
          rememberSearchHint({country,mode,...(companyId?{lastCheckedProducerId:companyId}:{})});
        }
        follow.current=true;
        let answer=supplierContactReply(intent,result,locale);
        const decisionContext={scope:producerContextKey,turnId:lastId??null,version:coverageRef.current?.decisionVersion()??null};
        if(intent.exact&&intent.command.networkCompanyId&&result.status==="ready"&&previousDecision){
          // Every completed lookup counts, even when the user declines a selectable contact.
          // Only a missing contact offers the next producer for an affirmative reply.
          const recovery=recoverCampaignContactDecision(previousDecision,decisionContext,Date.now(),(lastId??0)+2,
            intent.command.networkCompanyId,coverageRef.current?.observedCompanies()??[]);
          if(recovery&&result.count===0){
            decisionRef.current=recovery;
            answer+=campaignContactRecoveryReply(recovery,locale);
          }else if(recovery&&recovery.companies.length>1){
            decisionRef.current={...recovery,allowAffirmation:false};
            answer+=tr(" Se vuoi, indicami un altro produttore della lista precedente."," If you like, name another producer from the previous list.");
          }
        }
        if(result.status==="ready"&&result.count===1&&result.canSelect===true&&intent.exact&&intent.command.networkCompanyId){
          contactOfferRef.current={scope:selectionScope,turnId:(lastId??0)+2,savedAt:Date.now(),
            command:{kind:"select_contact",value:intent.command.value,networkCompanyId:intent.command.networkCompanyId}};
          answer+=tr(" Vuoi che spunti questo recapito nella bozza? Potrai confermare l'aggiunta in Destinatari."," Would you like me to check this contact in the draft? You can confirm adding it in Recipients.");
        }
        context.append(props.binding,locale,text,answer);
      }finally{
        producerLock.current=false;
        if(producerAlive.current){setProducerPending(false);setContactPending(false);}
      }
      return;
    }
    const command=parseCampaignDraftCommand(text,props.summary.phase);
    if(command){
      producerDialog?.reset();
      const accepted=handler.current?.(command)===true;
      const response=accepted?(command.kind==="search"?tr("Cerco questa azienda. Trovi i risultati nel documento.","I'll look for that company. The results are in the document."):command.kind==="message"?tr("Ho aggiornato il messaggio. Puoi rileggerlo nel documento.","I've updated the message. You can review it in the document."):tr("Ho aggiornato la scadenza.","I've updated the deadline.")):tr("Non riesco a farlo in questo momento. Puoi riprovare dal documento.","I can't do that right now. You can try again from the document.");
      follow.current=true;context.append(props.binding,locale,text,response);setValue("");
      if(accepted){setContactFeedback("");showPanel("operations");}
      return;
    }
    const industrialText=broadenAccepted?(it?"sì":"yes"):text;
    if(producerDialog?.matches(industrialText)){
      const key=producerContextKey;
      producerLock.current=true;setProducerPending(true);showPanel("producers");setValue("");
      try{
        const reply=await producerDialog.turn(industrialText,false);
        if(!producerAlive.current||producerContextRef.current!==key)return;
        follow.current=true;context.append(props.binding,locale,text,reply);
      }catch{
        if(producerAlive.current&&producerContextRef.current===key)
          context.append(props.binding,locale,text,tr("Non riesco a completare la ricerca in questo momento. Riproviamo?","I cannot complete the search right now. Shall we try again?"));
      }finally{
        producerLock.current=false;if(producerAlive.current)setProducerPending(false);
      }
      return;
    }
    producerDialog?.reset();
    const answer=answerCampaignConversation(text,props.summary,locale);
    if(answer.offersPreview&&props.summary.phase==="suppliers"&&props.document.recipients?.length)
      previewOfferRef.current={scope:documentKey,turnId:(lastId??0)+2,savedAt:Date.now()};
    follow.current=true;
    context.append(props.binding,locale,text,answer.message);
    setValue("");
    if(answer.open){
      setContactFeedback("");showPanel("operations");
      // Navigation only, never synthesize an Add, Review or Send click.
      if(answer.open!==props.summary.phase)router.push(answer.open==="suppliers"?props.step2Href:props.step3Href);
    }
  }

  return <CampaignUiContext.Provider value={bridge}><div data-testid="super-ai1-continuous-workspace" data-preview-state={previewState} data-preview-width={panel==="operations"?"wide":undefined} className={styles.workspace}>
    <header className={styles.toolbar}>
      <div className="min-w-0">
        <p className="text-sm font-bold text-[#173f35]">Smart Steel Intelligence</p>
        <p className="text-xs text-[#52685b]">{tr("Conversazione privata","Private conversation")}</p>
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
              <h2 className="text-lg font-semibold text-[#173f35]">{tr("Come posso aiutarti?","How can I help?")}</h2>
              <p className="text-sm leading-6 text-[#52685b]">{props.summary.phase==="suppliers"?tr("Possiamo cercare i produttori per la tua Distinta o verificare un’azienda che conosci.","We can find producers for your bill or check a company you know."):tr("Possiamo preparare il messaggio per i tuoi fornitori.","We can prepare a message for your suppliers.")}</p>
            </div>:null}
            {turns.map(turn=><div key={turn.id} className={turn.role==="user"?"flex justify-end":"flex items-start gap-2"}
              data-testid={turn.role==="user"?"commercial-rfq-user-message":"commercial-rfq-assistant-message"}>
              {turn.role==="assistant"?<span aria-hidden="true" className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#175640] text-[11px] text-white">✦</span>:null}
              <p className={turn.role==="user"?"max-w-[88%] whitespace-pre-wrap break-words rounded-xl rounded-br-sm bg-[#eaf3ee] px-3 py-2 text-sm leading-5 text-[#173f35]":"max-w-[calc(100%-2rem)] whitespace-pre-wrap break-words text-sm leading-5 text-[#2c4738]"}>{turn.content}</p>
            </div>)}
          </div>
        </div>
        <form data-testid="super-ai1-bottom-composer" className={styles.composer} onSubmit={event=>{event.preventDefault();submit(value);}}>
          <div className="flex min-w-0 items-end gap-2 rounded-2xl border border-[#bfd0c5] bg-white p-2 focus-within:ring-2 focus-within:ring-[#175640]/20">
            <textarea rows={2} maxLength={12000} disabled={producerPending} value={value} onChange={event=>setValue(event.target.value)}
              aria-label={tr("Messaggio privato all'assistente","Private message to assistant")}
              placeholder={tr("Continua la conversazione…","Continue the conversation…")}
              onKeyDown={event=>{if(event.nativeEvent.isComposing||event.key!=="Enter"||event.shiftKey)return;event.preventDefault();submit(value);}}
              className="min-w-0 flex-1 resize-none bg-transparent p-1 text-sm leading-5 text-[#173f35] outline-none"/>
            <button type="submit" disabled={!value.trim()||producerPending} className="ui-action ui-action-primary flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-lg font-bold disabled:opacity-50"
              aria-label={tr("Invia alla chat privata","Submit to private chat")}>↑</button>
          </div>
          {producerPending?<p role="status" className="pt-1 text-xs text-[#52685b]">{contactPending?tr("Sto verificando i contatti…","Checking contacts…"):tr("Sto cercando…","Searching…")}</p>:null}
          <p className="pt-1 text-[11px] text-[#52685b]">{tr("Chat privata · nessun invio ai fornitori","Private chat · no supplier dispatch")}</p>
          <Expert1WorkspaceCta locale={it?"it":"en"} source="super_ai1" extraQuery={props.binding.distintaId ? `&distintaId=${props.binding.distintaId}` : ""} />
        </form>
      </section>
    </div>
    <div id="super-ai1-commercial-preview" ref={previewRef} className={styles.preview}>
      <div className={styles.previewNav}>
        <p className="text-[11px] font-semibold uppercase tracking-wide text-[#52685b]">{tr("Documento privato","Private document")}</p>
        <h2 className="mt-1 text-base font-semibold text-[#173f35]">{props.document.title}</h2>
        <p className="text-xs text-[#52685b]">{tr("Bozza non inviata","Unsent draft")}</p>
        <ol aria-label={tr("Avanzamento della richiesta","Request progress")} data-testid="super-ai1-document-progress" className="mt-3 grid grid-cols-3 gap-1.5">
          {[tr("Distinta","Bill"),tr("Fornitori","Suppliers"),tr("Anteprima RFQ","RFQ preview")].map((label,index)=>{
            const current=props.summary.phase==="review"?2:1;
            return <li key={label} aria-current={index===current?"step":undefined} className={"min-w-0 rounded-lg border px-2 py-2 text-[11px] leading-4 "+(index===current?"border-[#175640] bg-[#e6f1e9] font-semibold text-[#173f35]":"border-[#d5e1d9] text-[#52685b]")}>
              <span className="block font-semibold">{index<current?"✓":index+1}</span><span>{label}</span>
            </li>;
          })}
        </ol>
        <nav data-testid="super-ai1-document-nav" aria-label={tr("Sezioni del documento","Document sections")} className={styles.previewTabs}>
          <button type="button" aria-controls="campaign-summary" aria-pressed={panel==="summary"} onClick={()=>showPanel("summary")}>{tr("Riepilogo","Summary")}</button>
          {producerEnabled?<button type="button" aria-controls="campaign-producer-evidence" aria-pressed={panel==="producers"} onClick={()=>showPanel("producers")}>{tr("Produttori","Producers")}</button>:null}
          <button type="button" aria-controls="campaign-operations" aria-pressed={panel==="operations"} onClick={()=>showPanel("operations")}>{props.summary.phase==="suppliers"?tr("Destinatari","Recipients"):tr("Verifica RFQ","Review RFQ")}</button>
        </nav>
      </div>
      <div id="campaign-summary" hidden={panel!=="summary"} className={styles.previewBody}>
        <SuperAi1CampaignDocument data={props.document} summary={props.summary} locale={locale} fullPreview={fullPreviewKey===documentKey}
          suppliers={supplierDocument?.rfqId===props.binding.rfqId?supplierDocument:null}
          dispatch={dispatchDocument?.rfqId===props.binding.rfqId?dispatchDocument:null}/>
      </div>
      <div id="campaign-producer-evidence" hidden={panel!=="producers"} className={styles.previewBody}>
        {producerEnabled?<>
          <p className="mb-3 text-xs leading-5 text-[#52685b]">{tr("Evidenze tecniche e cataloghi, non disponibilità o autorizzazione al contatto.","Technical evidence and catalogues, not availability or contact permission.")}</p>
          <IndustrialCoveragePanel ref={coverageRef} lines={producerLines} locale={locale} ready={producerEnabled} analyze={analyzeIndustrialDistinta} analyzeCandidates={analyzeIndustrialCandidates} campaign commercialCompanyIds={companyHints?.selectableCompanyIds??[]} companyHints={companyHints} onCheckContact={checkProducerContact} onSearchAccepted={acceptedSearch} onReveal={()=>showPanel("producers")}/>
        </>:<p className="text-xs text-[#52685b]">{tr("Ricerca tecnica non disponibile per questa Distinta.","Technical search is unavailable for this bill.")}</p>}
      </div>
      <div id="campaign-operations" data-testid="super-ai1-commercial-chat-tools" hidden={panel!=="operations"} className={styles.previewBody}>
        {contactFeedback?<p role="status" className="mb-3 text-xs text-[#52685b]">{contactFeedback}</p>:null}
        <div className={styles.campaignPreview}>{props.children}</div>
      </div>
    </div>
  </div></CampaignUiContext.Provider>;
}
