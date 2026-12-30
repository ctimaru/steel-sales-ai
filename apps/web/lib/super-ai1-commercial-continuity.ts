import type {CommercialRfqTurn} from "../components/rfq-ai-intake-ux";

/** UX2.A.5 — ephemeral, same-tab presentation continuity only.
 * Never use this record as authorization or commercial truth. The campaign
 * server page independently checks Auth, owner, role, tenant and pilot scope. */
export type ContinuityScope = {organizationId:string;userId:string};
export type ContinuityBinding = ContinuityScope & {rfqId:string;distintaId:string};
export type ContinuityLocale = "it"|"en";
export type ContinuityRecord = {binding:ContinuityBinding;locale:ContinuityLocale;turns:CommercialRfqTurn[]};
export type CampaignSummary = {
  phase:"suppliers"|"review";
  lineCount:number|null;
  totalMeters:number|null;
  totalTonnes:number|null;
  selectedNames:readonly string[]|null;
};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const sameScope=(a:ContinuityScope,b:ContinuityScope)=>
  [a.organizationId,a.userId,b.organizationId,b.userId].every(id=>UUID.test(id))&&a.organizationId===b.organizationId&&a.userId===b.userId;
const bindingValid=(b:ContinuityBinding)=>sameScope(b,b)&&UUID.test(b.rfqId)&&UUID.test(b.distintaId);
export function recordMatches(record:ContinuityRecord|null,binding:ContinuityBinding):record is ContinuityRecord{
  return Boolean(record&&bindingValid(binding)&&sameScope(record.binding,binding)&&
    record.binding.rfqId===binding.rfqId&&record.binding.distintaId===binding.distintaId);
}
const MAX_TURNS=49;
const MAX_TURN_CHARS=12000;
function copyTurns(turns:readonly CommercialRfqTurn[]):CommercialRfqTurn[]{
  return turns.slice(-MAX_TURNS).map(t=>({id:t.id,role:t.role,content:t.content.slice(0,MAX_TURN_CHARS),state:t.state}));
}
function appendTurns(turns:readonly CommercialRfqTurn[],messages:readonly Omit<CommercialRfqTurn,"id">[]):CommercialRfqTurn[]{
  const safe=copyTurns(turns);
  let id=safe.reduce((n,t)=>Math.max(n,t.id),0);
  return copyTurns([...safe,...messages.map(t=>({...t,id:++id}))]);
}
export function attachContinuity(scope:ContinuityScope,binding:ContinuityBinding,turns:readonly CommercialRfqTurn[],locale:ContinuityLocale):ContinuityRecord|null{
  if(!sameScope(scope,binding)||!bindingValid(binding))return null;
  const message=locale==="en"?"Your private RFQ draft has been created. Continue by choosing recipients; nothing has been sent.":"La tua richiesta è stata creata come bozza privata. Continuiamo con la scelta dei fornitori: non è stato inviato nulla.";
  return {binding:{...binding},locale,turns:appendTurns(turns,[{role:"assistant",content:message,state:"result"}])};
}
export function appendContinuity(scope:ContinuityScope,record:ContinuityRecord|null,binding:ContinuityBinding,locale:ContinuityLocale,message:string,answer:string):ContinuityRecord|null{
  if(!sameScope(scope,binding)||!bindingValid(binding)||!message.trim()||message.length>MAX_TURN_CHARS||!answer.trim())return null;
  const prior=recordMatches(record,binding)?record.turns:[];
  return {binding:{...binding},locale,turns:appendTurns(prior,[{role:"user",content:message},{role:"assistant",content:answer,state:"result"}])};
}
export type CampaignReply={message:string;open:"suppliers"|"review"|null;offersPreview?:true};
const fold=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim().replace(/[.!?]+$/,"").trim().replace(/\s+/g," ");
export function answerCampaignConversation(message:string,summary:CampaignSummary,locale:ContinuityLocale):CampaignReply{
  const it=locale==="it",tr=(a:string,b:string)=>it?a:b;
  // Match complete, ordinary questions rather than a keyword anywhere in a
  // message. These are navigation and readback only, never dispatch.
  const s=fold(message).replace(/[’‘]/g,"'");
  const reply=(message:string,open:CampaignReply["open"]=null):CampaignReply=>({message,open});
  const fmt=(n:number)=>new Intl.NumberFormat(it?"it-IT":"en-GB",{maximumFractionDigits:3}).format(n);
  const selected=summary.selectedNames;
  const count=selected?.length??null;
  if(/^(?:grazie(?: mille)?|perfetto grazie|thanks|thank you)$/.test(s))
    return reply(tr("Prego!","You're welcome!"));
  if(/^(?:e adesso|come procediamo|cosa manca|cosa facciamo|come continuiamo|what next|what now|what is missing|what's missing|how do we proceed)$/.test(s)){
    if(summary.phase==="review")return reply(tr("Possiamo rivedere il messaggio e la scadenza prima della conferma.","We can review the message and deadline before confirming."));
    if(count===null)return reply(tr("Non riesco a verificare i destinatari. Controlliamoli nel documento.","I cannot verify the recipients. Let's check them in the document."),"suppliers");
    if(!count)return reply(tr("Scegliamo prima a chi chiedere l'offerta. In quale Paese vuoi cercare i produttori?","Let's choose who to ask for a quote first. Which country would you like to search?"));
    return {offersPreview:true,open:null,message:tr("Possiamo preparare la richiesta per i fornitori scelti. Vuoi vedere l'anteprima?","We can prepare the request for the selected suppliers. Would you like to see the preview?")};
  }
  if(/^(?:quanto pesa(?: adesso| ora)?(?: la)? distinta|quanto pesa(?: in tutto| il materiale| tutto)?|quante tonnellate(?: sono| in tutto)?|quanto materiale (?:abbiamo|serve)|how much does it weigh|how many tonnes(?: in total)?|peso(?: totale)?(?:(?: della)? distinta)?|riepilogo(?: della distinta)?|quanti articoli(?: ci sono)?|how much does the bill weigh(?: now)?|bill summary|total weight|how many items)$/.test(s)){
    if(summary.lineCount===null||summary.totalMeters===null||summary.totalTonnes===null)return reply(tr("I totali della Distinta salvata non sono disponibili. Controlla il riepilogo nell'anteprima.","Saved bill totals are unavailable. Review the summary in the preview."));
    const items=summary.lineCount===1?tr(" articolo, "," item, "):tr(" articoli, "," items, ");
    return reply(tr("Distinta associata a questa richiesta: ","Bill attached to this request: ")+summary.lineCount+items+fmt(summary.totalMeters)+" m · "+fmt(summary.totalTonnes)+tr(" t. Valori della bozza, non pesi di consegna."," t. Draft values, not delivered weight."));
  }
  if(/^(?:chi ho selezionato|chi abbiamo (?:scelto|selezionato)|chi ho scelto|quanti destinatari abbiamo|who have we (?:chosen|selected)|(?:quali|quanti) fornitori(?: ho selezionato| sono stati scelti)?|fornitori scelti|destinatari(?: selezionati)?|selected suppliers|who have i selected|how many suppliers|recipients)$/.test(s)){
    if(count===null)return reply(tr("L'elenco dei destinatari non è disponibile. Controlla l'anteprima prima di continuare.","The recipient list is unavailable. Review the preview before continuing."));
    if(!count)return reply(tr("Non hai ancora aggiunto destinatari a questa bozza. Puoi sceglierli nell'anteprima.","No recipients have been added to this draft. Choose them in the preview."),"suppliers");
    const recipients=count===1
      ?tr(" destinatario aggiunto alla bozza: "," recipient added to the draft: ")
      :tr(" destinatari aggiunti alla bozza: "," recipients added to the draft: ");
    return reply(count+recipients+selected!.slice(0,12).join("; ")+(count>12?tr("; altri ","; another ")+(count-12):"")+tr(". La selezione non equivale a un invio.",". Selection does not mean dispatch."));
  }
  if(/^(?:(?:mostra|apri|scegli|cerca(?:mi)?|trova(?:mi)?|modifica)(?: i| gli)? (?:fornitori|produttori)(?: italiani(?: compatibili)?| compatibili(?: in italia)?| in italia)?|(?:show|open|choose|find|search for|edit)(?: the)? (?:suppliers|producers)(?: in italy)?|fornitori|suppliers)$/.test(s))
    return reply(tr("Ti apro i destinatari nel documento. Non ho avviato ricerche: hai già un'azienda in mente?","I'll open the recipients in the document. I have not started a search: do you have a company in mind?"),"suppliers");
  // The workspace labels are also navigation commands. Match the entire
  // request so a second intent cannot piggyback on preview navigation.
  const preview=/^(?:anteprima rfq|rfq preview|(?:mostra|apri|rivedi) (?:la |l['’])?anteprima(?: rfq)?|(?:show|open|review) (?:the )?(?:rfq )?preview)$/.test(s);
  const proceed=/^(?:andiamo avanti|procediamo|continuiamo|possiamo (?:preparare|fare) (?:la|una) richiesta(?: di offerta)?|prepariamo (?:la|una) richiesta(?: di offerta)?|vorrei vedere l'anteprima(?: rfq)?|let's proceed|let's prepare the request|can we prepare the request|I'd like to see the preview)$/i.test(s);
  if(preview||proceed||/^(?:prepara(?: la| una)? (?:rfq|richiesta(?: di offerta)?)|(?:mostra|apri|rivedi)(?: la)? (?:rfq|richiesta)|messaggio e scadenza|prepare(?: the)? (?:rfq|request)|review(?: the)? (?:rfq|request))$/.test(s)){
    if(count===null)return reply(tr("Non posso verificare i destinatari. Controlla la selezione prima di preparare l'invio.","I cannot verify recipients. Review the selection before preparing dispatch."),"suppliers");
    if(!count)return reply(tr("Scegli almeno un fornitore prima di preparare il messaggio e la scadenza.","Choose at least one supplier before preparing the message and deadline."),"suppliers");
    return reply(tr("Prepariamo l'offerta da richiedere. Puoi rivedere il messaggio e la scadenza nel documento prima di confermare.","Let's prepare the request. You can review the message and deadline in the document before confirming."),"review");
  }
  if(/^(?:chiedi(?: una| la)? valutazione(?: a un esperto)?|chiedi(?: il)? prezzo a un esperto|ask (?:an )?expert|ask for (?:a )?valuation|quanto potrebbero costare|quanto costa(?:no)?|how much (?:could|would) (?:they|it) cost)$/.test(s))
    return reply(tr("Non invento prezzi. La valutazione dell'esperto resta sulla Distinta originale: aprila, rivedi il riepilogo e conferma l'invio. Non è un'offerta del fornitore.","I do not invent prices. Expert valuation stays on the original bill: open it, review the summary and confirm. It is not a supplier offer."));
  if(/^(?:invia|manda|spedisci|conferma invio|send|dispatch)(?: (?:la|una|the)?\s*(?:rfq|richiesta(?: di offerta)?|offerta|request))?$/.test(s))
    return reply(tr("Non invio richieste dalla chat. L'invio richiede la verifica e la conferma esplicita nella schermata dedicata.","I do not dispatch from chat. Sending requires review and explicit confirmation in the dedicated panel."));
  if(/^(?:modifica|cambia|aggiorna|raddoppia|elimina|aggiungi|porta|imposta|riduci|aumenta|edit|change|update|double|remove|delete|add|set)\b/.test(s))
    return reply(tr("Questa richiesta usa la Distinta già salvata. Non modifico le sue righe dalla chat; per cambiare i materiali occorre preparare una nuova Distinta privata.","This request uses the saved bill. I cannot edit its rows from chat; prepare a new private bill to change the materials."));
  return reply(summary.phase==="suppliers"
    ?tr("Non ho capito bene. Vuoi cercare un produttore o hai già un'azienda in mente?","I didn't quite understand. Would you like to find a producer, or do you have a company in mind?")
    :tr("Non ho capito bene. Vuoi modificare il messaggio o la scadenza?","I didn't quite understand. Would you like to change the message or the deadline?"));
}
