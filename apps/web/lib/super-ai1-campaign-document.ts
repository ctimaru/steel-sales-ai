/** UI-only, explicit and bounded commands. No supplier mutations or dispatch. */
export type CampaignDraftCommand =
  | {kind:"search";value:string;networkCompanyId?:string}
  | {kind:"message";value:string}
  | {kind:"deadline";value:string};
export type CampaignDocumentData={
  title:string;
  materials:readonly {id:string;description:string;detail:string}[]|null;
  recipients:readonly {id:string;name:string;email:string|null}[]|null;
};
export type SupplierDocumentState={
  rfqId:string;
  query:string;
  label:string;
  state:"loading"|"unavailable"|"ready";
  count:number|null;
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
export type ContactSearchReadback =
  | {status:"ready";count:number}
  | {status:"unavailable"|"cancelled"};
export type CampaignCommandHandler=(command:CampaignDraftCommand,receive?: (result:ContactSearchReadback)=>void)=>boolean;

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
  if(result.count===0)return (intent.exact?tr("Non ho trovato un recapito selezionabile per ","I couldn't find a selectable contact for "):tr("Non ho trovato recapiti selezionabili cercando ","I couldn't find selectable contacts when searching for "))+name+tr(" nei risultati autorizzati di questa richiesta. Possiamo verificare un altro produttore o usare un tuo contatto aziendale. Questo non esclude che possa fornire il materiale."," in the authorised results for this request. We can check another producer or use one of your business contacts. This doesn't rule out a material match.");
  if(!intent.exact)return tr("La ricerca per ","The search for ")+name+tr(" ha restituito "," returned ")+result.count+tr(result.count===1?" risultato selezionabile. Controlla l'identità in Destinatari prima di aggiungerlo.":" risultati selezionabili. Controlla le identità in Destinatari prima di scegliere.",result.count===1?" selectable result. Check its identity in Recipients before adding it.":" selectable results. Check their identities in Recipients before choosing.")+tr(" Non ho aggiunto nessuno."," I haven't added anyone.");
  return tr(result.count===1?"Ho trovato un recapito selezionabile per ":"Ho trovato recapiti selezionabili per ",result.count===1?"I found a selectable contact for ":"I found selectable contacts for ")+name+tr(". Puoi verificarli in Destinatari e scegliere se aggiungerli. La compatibilità del materiale resta da confermare. Non ho contattato nessuno.",". You can review them in Recipients and choose whether to add them. Material compatibility still needs confirmation. I haven't contacted anyone.");
}
