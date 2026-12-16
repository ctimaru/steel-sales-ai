/** UI-only, explicit and bounded commands. No supplier mutations or dispatch. */
export type CampaignDraftCommand =
  | {kind:"search";value:string;networkCompanyId?:string}
  | {kind:"select_contact";value:string;networkCompanyId:string}
  | {kind:"message";value:string}
  | {kind:"deadline";value:string}
  | {kind:"contacts"}
  | {kind:"manual_contact"};
export type CampaignDocumentData={
  title:string;
  draftMessage?:string|null;
  materials:readonly {id:string;description:string;detail:string}[]|null;
  recipients:readonly {id:string;name:string;email:string|null}[]|null;
};
/** Presentation hints from the authenticated picker, not contact identity
 * inference, current dispatch eligibility or permission. */
export type CompanyContactHints={
  selectableCompanyIds:readonly string[];
  privateContactCompanyIds:readonly string[];
};
export function pickerCompanyContactHints(rows:readonly {group:string;reachable:boolean;supplier_network_company_id?:string|null}[]|null):CompanyContactHints|null{
  if(rows===null)return null;
  const selectable=new Set<string>(),contacts=new Set<string>();
  for(const row of rows){
    const id=row.supplier_network_company_id;
    if(!row.reachable||typeof id!=="string"||!["saved","recent","contacts","recommended","search"].includes(row.group)||
       !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))continue;
    selectable.add(id);
    if(row.group==="contacts")contacts.add(id);
  }
  return {selectableCompanyIds:[...selectable].sort(),privateContactCompanyIds:[...contacts].sort()};
}
export type SupplierDocumentState={
  rfqId:string;
  query:string;
  label:string;
  state:"loading"|"unavailable"|"ready";
  count:number|null;
  companyHints?:CompanyContactHints|null;
  rows:readonly {key:string;name:string;country:string|null;reachable:boolean;checked:boolean;networkCompanyId?:string|null}[];
};
export type DispatchDocumentState={
  rfqId:string;
  message:string;
  deadline:string;
  busy:boolean;
};
export function parseCampaignDraftCommand(input:string,phase:"suppliers"|"review"):CampaignDraftCommand|null{
  const s=input.trim();
  if(phase==="suppliers"){
    const match=/^(?:cerca (?:il )?fornitore|cerca azienda|find supplier|search supplier)(?:\s*:\s*|\s+)([^\r\n\x00-\x1f]{2,120})$/i.exec(s);
    return match&&match[1].trim().length>=2?{kind:"search",value:match[1].trim()}:null;
  }
  const message=/^(?:messaggio|message|scrivi ai fornitori|imposta il messaggio|set message)\s*:\s*([\s\S]{1,4000})$/i.exec(s);
  if(message&&message[1].trim()&&!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(message[1]))
    return {kind:"message",value:message[1].trim()};
  const deadline=/^(?:scadenza|deadline)\s*:\s*(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})$/i.exec(s);
  if(!deadline)return null;
  const value=deadline[1]+"T"+deadline[2],d=new Date(value);
  if(!Number.isFinite(d.getTime()))return null;
  const pad=(n:number)=>String(n).padStart(2,"0");
  if(d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate())+"T"+pad(d.getHours())+":"+pad(d.getMinutes())!==value)return null;
  return {kind:"deadline",value};
}


/** Presentation-only bridge to the existing, authorized RFQ picker.
 * A company name is a search hint; the canonical Network ID is the filter.
 * Neither is a recipient authorization or a command to add/send. */
export function candidateContactSearch(company:{companyId:string;name:string}):Extract<CampaignDraftCommand,{kind:"search"}>|null{
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(company.companyId))return null;
  const name=company.name.trim();
  if(name.length<2||name.length>120||/[\r\n\x00-\x1f]/.test(name))return null;
  return {kind:"search",value:name,networkCompanyId:company.companyId};
}


/** Read-only, revision-local contact checking. Only the canonical picker
 * supplies results. Neither a name nor a technical observation is permission. */
export type ObservedProducer={companyId:string;name:string};
/** A short answer refers only to the ordered companies actually presented in
 * the last assistant turn. This ephemeral snapshot is not a permission or
 * a recipient list; it expires with the industrial evidence. */
export type ProducerDecisionList={version:number;companies:readonly ObservedProducer[]};
export type CampaignDecisionSnapshot=ProducerDecisionList&{
  scope:string;turnId:number;savedAt:number;allowAffirmation:boolean;
  contactRecovery?:{checkedCompanyIds:readonly string[];nextCompanyId:string|null};
};
export const CAMPAIGN_DECISION_TTL=120000;
export type CampaignShortDecision={kind:"affirm"}|{kind:"ordinal";index:number}|{kind:"next"};
export function parseCampaignShortDecision(input:string):CampaignShortDecision|null{
  const s=input.trim().normalize("NFD").replace(/\p{M}/gu,"").replace(/[’‘]/g,"'").toLowerCase().replace(/[.!?]+$/,"").trim();
  if(/^(?:si(?:,? (?:grazie|procedi|procediamo|andiamo avanti))?|va bene(?:,? (?:procedi|procediamo))?|certo|ok|okay|procedi|procediamo|andiamo avanti|continuiamo|yes(?:,? (?:please|go ahead|let's proceed))?|sure|go ahead|let's proceed)$/.test(s))return {kind:"affirm"};
  // An explicit next check needs a completed lookup in the current list.
  if(/^(?:(?:verifica|controlla|proviamo con|prova con) (?:il )?(?:successivo|prossimo)(?: produttore)?|(?:check|verify|try) (?:the )?next(?: producer| one)?)$/.test(s))return {kind:"next"};
  const m=/^(?:(?:verifica|controlla|proviamo con|prova con) (?:il )?|(?:check|verify|try) (?:the )?|(?:il|the) )?(primo|secondo|terzo|first|second|third)$/.exec(s);
  if(!m)return null;
  const index=["primo","first"].includes(m[1])?0:["secondo","second"].includes(m[1])?1:2;
  return {kind:"ordinal",index};
}
/** Reuse the same validity boundary for decisions and exclusions of the
 * last presented list. No persisted or stale evidence is revived. */
export function currentCampaignDecisionSnapshot(
  snapshot:CampaignDecisionSnapshot|null,current:{scope:string;turnId:number|null;version:number|null},now:number,
):CampaignDecisionSnapshot|null{
  if(!snapshot||current.version===null||snapshot.scope!==current.scope||snapshot.turnId!==current.turnId||
     snapshot.version!==current.version||now<snapshot.savedAt||now-snapshot.savedAt>CAMPAIGN_DECISION_TTL||
     !Number.isFinite(now)||!Number.isFinite(snapshot.savedAt))return null;
  return snapshot;
}
export function resolveCampaignProducerDecision(
  decision:CampaignShortDecision,snapshot:CampaignDecisionSnapshot|null,
  current:{scope:string;turnId:number|null;version:number|null},now:number,
):Extract<SupplierContactIntent,{kind:"search"}>|null{
  const active=currentCampaignDecisionSnapshot(snapshot,current,now);
  if(!active||decision.kind==="affirm"&&!active.allowAffirmation)return null;
  const recovery=active.contactRecovery;
  const nextId=recovery?.nextCompanyId;
  // "Next" is explicit consent to a read-only check, not an acceptance of
  // the current contact or preview. Without a recorded lookup it is ambiguous.
  if(decision.kind==="next"&&(!recovery||!recovery.checkedCompanyIds.length||!nextId||recovery.checkedCompanyIds.includes(nextId)))return null;
  const index=decision.kind==="ordinal"?decision.index:recovery
    ?active.companies.findIndex(company=>company.companyId===nextId)
    :decision.kind==="affirm"?0:-1;
  if(!Number.isInteger(index)||index<0||index>=3)return null;
  const company=active.companies[index];
  const command=company?candidateContactSearch(company):null;
  return company&&command?{kind:"search",command,name:company.name,exact:true}:null;
}
/** Preserve the original presented order, evidence version and expiry.
 * An unsuccessful exact readback can propose one untried company, never
 * silently perform a second check or create a recipient. */
export function recoverCampaignContactDecision(
  snapshot:CampaignDecisionSnapshot|null,current:{scope:string;turnId:number|null;version:number|null},
  now:number,nextTurnId:number,checkedCompanyId:string,observed:readonly ObservedProducer[],
):CampaignDecisionSnapshot|null{
  const active=currentCampaignDecisionSnapshot(snapshot,current,now);
  if(!active)return null;
  const observedIds=new Set(observed.filter(company=>candidateContactSearch(company)).map(company=>company.companyId));
  const companies=active.companies.slice(0,3).filter(company=>candidateContactSearch(company)&&observedIds.has(company.companyId));
  if(companies.length!==active.companies.length||new Set(companies.map(company=>company.companyId)).size!==companies.length||
    !companies.some(company=>company.companyId===checkedCompanyId))return null;
  const availableIds=new Set(companies.map(company=>company.companyId));
  const checkedCompanyIds=[...new Set([...(active.contactRecovery?.checkedCompanyIds??[]),checkedCompanyId])].filter(id=>availableIds.has(id));
  const next=companies.find(company=>!checkedCompanyIds.includes(company.companyId));
  return {...active,turnId:nextTurnId,allowAffirmation:Boolean(next),
    contactRecovery:{checkedCompanyIds,nextCompanyId:next?.companyId??null}};
}
export function campaignContactRecoveryReply(snapshot:CampaignDecisionSnapshot,locale:"it"|"en"):string{
  const it=locale==="it",tr=(a:string,b:string)=>it?a:b;
  const next=snapshot.companies.find(company=>company.companyId===snapshot.contactRecovery?.nextCompanyId);
  if(next&&snapshot.allowAffirmation)return tr(" Posso verificare ora il recapito di "," May I check the contact for ")+next.name+"?";
  return tr(" Ho esaurito le verifiche di questa lista. Puoi chiedermi di controllare i tuoi contatti o di mostrarti altre alternative."," I have checked the contacts in this list. You can ask me to review your contacts or show other alternatives.");
}

export type ContactSearchReadback =
  | {status:"ready";count:number;canSelect?:true}
  | {status:"unavailable"|"cancelled"};
export type CampaignCommandHandler=(command:CampaignDraftCommand,receive?: (result:ContactSearchReadback)=>void)=>boolean;


/** A selection is a local checkbox proposal, never a saved recipient or send.
 * Only an explicit offer tied to the last turn can be accepted. */
export type ContactSelectionOffer={
  scope:string;turnId:number;savedAt:number;
  command:Extract<CampaignDraftCommand,{kind:"select_contact"}>;
};
export type ContactSelectionIntent={kind:"current"}|{kind:"named";name:string};
export function parseCampaignContactSelection(input:string):ContactSelectionIntent|null{
  const s=input.trim().replace(/[’‘]/g,"'").replace(/[.!?]+$/,"").trim();
  if(!s||s.length>160||/[\r\n\x00-\x1f;]/.test(s))return null;
  if(/^(?:seleziona|spunta) (?:il recapito|questo (?:contatto|recapito|produttore)|quel contatto)$|^(?:selezionalo|spuntalo|select (?:this|the) (?:contact|recipient)|tick this contact)$/i.test(s))return {kind:"current"};
  const name=/^(?:seleziona|spunta|select|tick) (.+)$/i.exec(s)?.[1]?.trim();
  if(!name||name.length<2||name.length>120||!/^[\p{L}\p{N}][\p{L}\p{N} .,&'()/-]*$/u.test(name)||
    /(?:^|\s)(?:invia|manda|spedisci|aggiungi|elimina|conferma|send|dispatch|add|remove|confirm|ignore|ignora|e poi|and then|e anche|and also)(?:\s|$)/i.test(name)||
    /^(?:(?:il |the )?(?:primo|secondo|terzo|first|second|third)|tutti|tutte|all)$/i.test(name))return null;
  return {kind:"named",name};
}
export function currentContactSelectionCommand(offer:ContactSelectionOffer|null,scope:string,turnId:number|null,now:number):ContactSelectionOffer["command"]|null{
  if(!offer||offer.scope!==scope||offer.turnId!==turnId||!Number.isFinite(now)||!Number.isFinite(offer.savedAt)||
    now<offer.savedAt||now-offer.savedAt>CAMPAIGN_DECISION_TTL)return null;
  const command=offer.command;
  const exact=candidateContactSearch({companyId:command.networkCompanyId,name:command.value});
  return command.kind==="select_contact"&&exact&&exact.value===command.value?command:null;
}
/** Only the exact reachable row of the latest canonical picker response is
 * eligible for preselection. Multiple contacts require manual review. */
export function uniqueVerifiedContact<Row extends {identity_key:string;supplier_network_company_id?:string|null;reachable:boolean}>(rows:readonly Row[]|null,companyId:string):Row|null{
  if(!rows||!candidateContactSearch({companyId,name:"Contact"}))return null;
  const matching=rows.filter(row=>row.supplier_network_company_id===companyId);
  return matching.length===1&&matching[0].reachable&&matching[0].identity_key.trim()?matching[0]:null;
}

export function parseSupplierContactIntent(input:string):string|null{
  const s=input.trim().replace(/[’‘]/g,"'").replace(/[.!?]+$/,"").trim();
  if(s.length>240||/[\r\n\x00-\x1f;]/.test(s))return null;
  const patterns=[
    /^(?:(?:verifica|controlla)(?: se)? )?possiamo (?:chiedere|richiedere) (?:un'offerta|una quotazione|un preventivo) a (.+)$/i,
    /^(?:(?:verifica|controlla)(?: se)? )?possiamo contattare (.+)$/i,
    /^(?:verifica|controlla)(?: (?:il contatto|i contatti|la contattabilità) (?:di|per)) (.+)$/i,
    /^(?:can we|check if we can) ask (.+) for (?:a quote|an offer)$/i,
    /^(?:can we|check if we can) contact (.+)$/i,
    /^(?:check|verify) (?:the )?contacts? (?:for|at) (.+)$/i,
  ];
  for(const p of patterns){
    const value=p.exec(s)?.[1]?.trim();
    if(value&&value.length>=2&&value.length<=120&&/^[\p{L}\p{N}][\p{L}\p{N} .,&'()/-]*$/u.test(value)&&
      !/(?:^|\s)(?:invia|manda|spedisci|aggiungi|elimina|conferma|send|dispatch|add|remove|confirm|ignore|ignora|e poi|and then|e anche|and also)(?:\s|$)/i.test(value))return value;
  }
  return null;
}
function companyWords(value:string):string{
  return value.normalize("NFKD").replace(/\p{M}/gu,"").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
}
export type SupplierContactIntent=
  | {kind:"search";command:Extract<CampaignDraftCommand,{kind:"search"}>;name:string;exact:boolean}
  | {kind:"ambiguous";names:string[]};
export function resolveSupplierContactIntent(name:string,observed:readonly ObservedProducer[]):SupplierContactIntent{
  const q=companyWords(name);
  const known=[...new Map(observed.filter(x=>candidateContactSearch(x)).map(x=>[x.companyId,x])).values()];
  const exact=known.filter(x=>companyWords(x.name)===q);
  const matches=exact.length?exact:known.filter(x=>q.length>=3&&companyWords(x.name).startsWith(q+" "));
  if(matches.length>1)return {kind:"ambiguous",names:matches.slice(0,4).map(x=>x.name)};
  if(matches.length===1){
    const company=matches[0],command=candidateContactSearch(company);
    if(command)return {kind:"search",command,name:company.name,exact:true};
  }
  // An expired/absent technical result must not be reconstructed from chat.
  // Search the existing picker by name, but never claim an identity match.
  return {kind:"search",command:{kind:"search",value:name},name,exact:false};
}

export function contactSearchReadback(command:Extract<CampaignDraftCommand,{kind:"search"}>,rows:readonly {identity_key:string;supplier_network_company_id?:string|null}[]|null):ContactSearchReadback{
  if(rows===null)return {status:"unavailable"};
  const matching=rows.filter(row=>!command.networkCompanyId||row.supplier_network_company_id===command.networkCompanyId);
  return {status:"ready",count:new Set(matching.map(row=>row.identity_key)).size};
}
export function supplierContactReply(intent:SupplierContactIntent,result:ContactSearchReadback|null,locale:"it"|"en"):string{
  const it=locale==="it",tr=(a:string,b:string)=>it?a:b;
  if(intent.kind==="ambiguous")return tr("Ho trovato più aziende con quel nome: ","I found more than one company with that name: ")+intent.names.join("; ")+tr(". Quale intendi? Non ho avviato la verifica.",". Which do you mean? I haven't started a check.");
  const name=intent.name;
  if(!result||result.status!=="ready")return tr("Non sono riuscito a verificare i contatti per ","I couldn't check contacts for ")+name+tr(" in questo momento. Possiamo riprovare. Non ho aggiunto destinatari."," right now. We can try again. I haven't added recipients.");
  if(result.count===0)return (intent.exact?tr("Non ho trovato un recapito selezionabile per ","I couldn't find a selectable contact for "):tr("Non ho trovato recapiti selezionabili cercando ","I couldn't find selectable contacts when searching for "))+name+tr(" nei risultati autorizzati di questa richiesta. Possiamo controllare i tuoi contatti, valutare altri produttori o inserire un contatto aziendale che conosci. Questo non esclude che possa fornire il materiale."," in the authorised results for this request. We can review your contacts, look at other producers or enter a business contact you know. This doesn't rule out a material match.");
  if(!intent.exact)return tr("La ricerca per ","The search for ")+name+tr(" ha restituito "," returned ")+result.count+tr(result.count===1?" risultato selezionabile. Controlla l'identità in Destinatari prima di aggiungerlo.":" risultati selezionabili. Controlla le identità in Destinatari prima di scegliere.",result.count===1?" selectable result. Check its identity in Recipients before adding it.":" selectable results. Check their identities in Recipients before choosing.")+tr(" Non ho aggiunto nessuno."," I haven't added anyone.");
  return tr(result.count===1?"Ho trovato un recapito selezionabile per ":"Ho trovato recapiti selezionabili per ",result.count===1?"I found a selectable contact for ":"I found selectable contacts for ")+name+tr(". Puoi verificarli in Destinatari e scegliere se aggiungerli. La compatibilità del materiale resta da confermare. Non ho contattato nessuno.",". You can review them in Recipients and choose whether to add them. Material compatibility still needs confirmation. I haven't contacted anyone.");
}


/** Next steps remain presentation-only. Exact, whole-turn intents avoid
 * turning a combined instruction into a recipient mutation or dispatch. */
export type CampaignContinuityIntent="contacts"|"manual_contact"|"alternatives"|"recommend"|"prepare"|"preview"|"next";
export function parseCampaignContinuityIntent(input:string):CampaignContinuityIntent|null{
  const s=input.trim().replace(/[’‘]/g,"'").replace(/[.!?]+$/,"").trim().toLowerCase();
  if(!s||s.length>200||/[\r\n\x00-\x1f;]/.test(s))return null;
  if(/^(?:(?:controlla|verifica|mostra|mostrami|consulta|vediamo|controlliamo|verifichiamo) (?:i )?(?:(?:miei|nostri) )?contatti(?: aziendali)?|(?:quali contatti|che contatti) (?:abbiamo|ho)(?: già)?|abbiamo (?:già )?(?:dei )?contatti(?: aziendali)?|(?:check|review|show) (?:my|our|the) (?:business )?contacts|what contacts do we have)$/.test(s))return "contacts";
  if(/^(?:ho un contatto(?: aziendale)?|conosco un (?:contatto|fornitore)|(?:vorrei|voglio|possiamo) (?:inserire|aggiungere|usare) un (?:mio )?contatto(?: aziendale| conosciuto)?|(?:inserisci|apri) (?:un contatto manuale|il modulo contatto)|aggiungi un contatto manualmente|i have a (?:business )?contact|(?:can we|i want to) (?:enter|use|add) a (?:business )?contact|open (?:the )?manual contact form)$/.test(s))return "manual_contact";
  if(/^(?:a chi (?:(?:mi consigli|ci consigli|consigli) di|posso|possiamo) chiedere (?:un'offerta|un preventivo)|(?:quali|che) (?:produttori|fornitori) (?:mi consigli|ci consigli|consiglieresti|consigli)|chi (?:mi consigli|ci consigli) di contattare|chi (?:produce|fabbrica|fornisce) (?:questi tubi|questa misura|questo materiale)|chi li produce|da chi iniziamo|da quale (?:produttore|fornitore) iniziamo|(?:who|which suppliers|which producers) (?:would you recommend|do you recommend)|who should we (?:contact|ask for a quote)|who can (?:we|i) ask for a quote|who (?:makes|manufactures|supplies|can supply) (?:these tubes|this material|this size)|who should we start with)$/.test(s))return "recommend";
  if(/^(?:ci sono (?:altre )?alternative|hai (?:altre )?alternative|quali altre alternative (?:abbiamo|ci sono)|(?:are there|do we have) (?:any )?(?:other )?alternatives|any other (?:options|alternatives))$/.test(s))return "alternatives";
  if(/^(?:quali altri produttori(?: possiamo (?:verificare|contattare))?|possiamo contattare altri produttori|hai altri produttori(?: da suggerire)?|(?:mostra|mostrami|proponi|proponimi|suggerisci|suggeriscimi) altri produttori|(?:show|suggest) (?:me )?(?:other|alternative) producers|what other producers can we (?:check|contact))$/.test(s))return "alternatives";
  if(/^(?:(?:prepara|preparami|prepariamo|scrivi|scrivimi) (?:il testo|una bozza)(?: (?:della|per la) richiesta(?: d'offerta| di offerta)?)?|(?:prepara|prepariamo) (?:la|una) richiesta(?: d'offerta| di offerta)?|(?:prepare|draft) (?:the |a )?(?:rfq message|request for quotation|quote request|draft message)|let's prepare the request)$/.test(s))return "prepare";
  if(/^(?:anteprima completa|(?:mostra|mostrami|fammi vedere|apri) (?:la richiesta completa|l'anteprima completa)|(?:show|open) (?:the )?(?:full preview|complete request|complete rfq))$/.test(s))return "preview";
  if(/^(?:e adesso|come procediamo|come continuiamo|cosa facciamo|cosa manca|what now|what next|what is missing|what\x27s missing|how do we proceed)$/.test(s))return "next";
  return null;
}

/** Only the existing authenticated picker group is counted. Never expose
 * private email addresses to the conversational transcript. */
export function existingContactsReadback(rows:readonly {identity_key:string;group:string;reachable:boolean}[]|null):ContactSearchReadback{
  if(rows===null)return {status:"unavailable"};
  return {status:"ready",count:new Set(rows.filter(r=>r.group==="contacts"&&r.reachable).map(r=>r.identity_key)).size};
}
export function existingContactsReply(result:ContactSearchReadback|null,locale:"it"|"en"):string{
  const it=locale==="it",tr=(a:string,b:string)=>it?a:b;
  if(!result||result.status!=="ready")return tr("Non riesco a verificare l'elenco dei tuoi contatti in questo momento. Controlliamolo nel documento.","I can't check your contact list right now. Let's review it in the document.");
  if(!result.count)return tr("Nei contatti disponibili per questa richiesta non ho trovato recapiti selezionabili. Possiamo inserire un contatto che conosci o valutare altri produttori.","There are no selectable contacts in the contact list available for this request. We can enter a contact you know or review other producers.");
  return tr("Ho trovato ","I found ")+result.count+tr(result.count===1?" contatto selezionabile tra i tuoi contatti.":" contatti selezionabili tra i tuoi contatti.",result.count===1?" selectable contact in your contacts.":" selectable contacts in your contacts.")+tr(" Li trovi in Destinatari: verifica che siano pertinenti al materiale e scegli a chi chiedere l'offerta. Non ho aggiunto nessuno."," You'll find them in Recipients: check whether they are relevant to the material and choose whom to ask for a quote. I haven't added anyone.");
}

/** Exclude the previously checked identity only from the current, authorised
 * observations. A name-only search is not a verified company identity. */
export function excludedProducerIds(previous:{companyId?:string;name:string}|null,observed:readonly ObservedProducer[]):string[]{
  if(!previous)return [];
  if(previous.companyId)return observed.filter(p=>p.companyId===previous.companyId).map(p=>p.companyId);
  const name=companyWords(previous.name);
  return observed.filter(p=>name.length>=3&&(companyWords(p.name)===name||companyWords(p.name).startsWith(name+" "))).map(p=>p.companyId);
}

export type CampaignPreparationPlan={message:string;panel:"summary"|"operations";openReview:boolean;fullPreview:boolean};
/** The saved bill and the existing default/saved draft are the source. Never
 * claim a commercial preview has been verified or manufacture a deadline. */
export function campaignPreparationPlan(intent:"prepare"|"preview",phase:"suppliers"|"review",data:CampaignDocumentData,dispatch:DispatchDocumentState|null,locale:"it"|"en"):CampaignPreparationPlan{
  const it=locale==="it",tr=(a:string,b:string)=>it?a:b;
  const summary=(message:string):CampaignPreparationPlan=>({message,panel:"summary",openReview:false,fullPreview:true});
  if(!data.materials?.length)return summary(tr("Non riesco a leggere la Distinta salvata. Prima di preparare la richiesta, controlla il documento.","I can't read the saved bill. Check the document before preparing the request."));
  const draft=phase==="review"?dispatch?.message:data.draftMessage;
  if(!draft?.trim())return summary(tr("Il testo della bozza non è disponibile. Controlliamo la richiesta nel documento, senza inviarla.","The draft text is unavailable. Let's review the request in the document without sending it."));
  if(data.recipients===null)return summary(tr("Il testo è disponibile in bozza, ma non riesco a verificare i destinatari. Controlliamoli prima di continuare.","The draft text is available, but I can't verify the recipients. Let's check them before continuing."));
  if(!data.recipients.length)return summary(tr("Ti ho preparato il testo della richiesta nel documento. Manca ancora almeno un destinatario: scegli un contatto e poi potremo completare scadenza e verifica.","I've prepared the request text in the document. At least one recipient is still missing: choose a contact, then we can complete the deadline and review."));
  if(data.recipients.some(r=>!r.email?.trim()))return summary(tr("La bozza è disponibile, ma almeno un destinatario non ha un recapito. Controlla i destinatari prima di procedere.","The draft is available, but at least one recipient has no email address. Check the recipients before proceeding."));
  if(phase==="suppliers"){
    if(intent==="preview")return summary(tr("Ecco la bozza con Distinta, destinatari e testo. Per completare la scadenza e la verifica, possiamo preparare la richiesta.","Here is the draft with the bill, recipients and text. To complete the deadline and review, we can prepare the request."));
    return {message:tr("Ti apro la richiesta per i destinatari scelti, con il testo già predisposto. Controlla la scadenza e il messaggio prima della conferma.","I'll open the request for the chosen recipients with the prepared text. Review the deadline and message before confirmation."),panel:"operations",openReview:true,fullPreview:false};
  }
  if(dispatch?.busy||!dispatch?.deadline||!Number.isFinite(new Date(dispatch.deadline).getTime())||new Date(dispatch.deadline).getTime()<=Date.now())
    return summary(tr("La bozza è nel documento, ma la scadenza o la verifica non è ancora pronta. Controlla i campi in Verifica RFQ.","The draft is in the document, but the deadline or review is not ready yet. Check the fields in Review RFQ."));
  return summary(tr("Ecco l'anteprima della richiesta: Distinta, destinatari, testo e scadenza. Rileggila e usa Verifica RFQ per il controllo e la conferma finale. Non ho inviato nulla.","Here is the request preview: bill, recipients, text and deadline. Review it and use Review RFQ for the final check and confirmation. I haven't sent anything."));
}
