export const identityFields = ["legal_name", "vat_id", "registration_id"] as const;
export type IdentityField = typeof identityFields[number];
export const identityLabels: Record<IdentityField,string> = {
  legal_name: "Ragione sociale", vat_id: "Partita IVA", registration_id: "Numero di registrazione",
};
export type IdentityActionState = { status: "idle" | "success" | "error" | "held"; message: string };
export const identityInitial: IdentityActionState = { status: "idle", message: "" };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isIdentityUuid = (v: unknown): v is string => typeof v === "string" && uuid.test(v);
export const isIdentityField = (v: unknown): v is IdentityField => typeof v === "string" && (identityFields as readonly string[]).includes(v);
export const identityStatus: Record<string,string> = {
  pending_verification: "Da verificare", disputed: "Contestata", withdrawn: "Ritirata",
  not_applied: "Non applicata", applied: "Applicata", restored: "Ripristinata",
  changed_since_application: "Modificata successivamente",
  submitted: "Proposta registrata", owner_supported: "Confermata dal proprietario",
  owner_disputed: "Contestata dal proprietario", owner_withdrawn: "Ritirata dal proprietario",
  apply: "Aggiornamento", restore: "Ripristino",
  requested: "Richiesta di verifica registrata", dispatched: "Verifica autorizzata, esito non disponibile",
  corroborated: "Fonti concordanti", discordant: "Fonti discordanti", insufficient: "Evidenze insufficienti",
  blocked: "Verifica bloccata", stale: "Verifica superata",
  conflicting_evidence: "Fonti discordanti", mixed: "Evidenze contraddittorie", historical_only: "Solo evidenze storiche",
};
export const identityReason: Record<string,string> = {
  missing_valid_vat: "È necessaria una Partita IVA valida già associata al profilo.",
  missing_https_site: "Inserisci e salva il sito ufficiale HTTPS nell’overview.",
  field_not_supported: "La verifica diretta riguarda per ora la ragione sociale.",
  duplicate_identity: "La piattaforma deve prima riconciliare un’identità potenzialmente duplicata.",
  inactive_claim: "La rivendicazione o l’autorizzazione non è più attiva.",
  stale_correction: "La proposta non è più attuale.",
  already_processed: "La proposta è già stata elaborata.",
  invalid_legal_name: "La ragione sociale proposta non soddisfa i requisiti del controllo.",
  source_restricted: "La fonte non è utilizzabile.",
  exact_name_and_vat: "Ragione sociale e P.IVA concordanti sul sito ufficiale e in VIES.",
  name_differs: "Il nome restituito dalle fonti è differente.",
  vat_differs: "La P.IVA del sito differisce da quella associata al profilo.",
  missing_name: "Ragione sociale esatta non riscontrata.",
  missing_vat: "P.IVA aziendale non riscontrata sul sito.",
  site_unavailable: "Sito ufficiale non consultabile.",
  vies_unavailable: "Servizio VIES non disponibile.",
  not_in_vies: "P.IVA non riscontrata nel VIES; non equivale a invalidità nazionale.",
  reuse_restricted: "Sono presenti limitazioni al riutilizzo.",
  snapshot_changed: "I dati o la proposta sono cambiati.",
  reader_unavailable: "La verifica non è stata completata.",
};
type Obj = Record<string,unknown>;
function object(v: unknown): v is Obj { return v !== null && typeof v === "object" && !Array.isArray(v); }
function text(v: unknown, max=500): v is string { return typeof v === "string" && v.length<=max; }
function nullable(v: unknown, max=500): v is string|null { return v===null || text(v,max); }
function timestamp(v: unknown): v is string { return text(v,80) && Number.isFinite(Date.parse(v)); }
const ownerStates=["pending_verification","disputed","withdrawn"];
const applicationStates=["not_applied","applied","restored","changed_since_application"];
const refreshStates=["requested","dispatched","corroborated","discordant","insufficient","blocked","stale"];
const ownerEvents=["submitted","owner_supported","owner_disputed","owner_withdrawn"];
export type IdentityCorrection = {
  id:string; field:IdentityField; previous:string|null; proposed:string; status:string;
  createdAt:string; application:string; sourceKind:string; sourceUrl:string|null; note:string|null;
  events:{kind:string; at:string; note:string|null}[];
  history:{action:string; at:string; before:string; after:string}[];
  assessment:{status:string; reliability:string; at:string}|null;
  refresh:{status:string; reason:string|null; requestedAt:string; recordedAt:string|null; sourceUrl:string|null; historical:boolean}|null;
};
export type IdentityReview = { current:Record<IdentityField,string|null>; corrections:IdentityCorrection[]; nextCursor:string|null };
export function parseIdentityReview(raw:unknown):IdentityReview|null {
  if(!object(raw)||raw.contract!=="company-identity-b5b-owner-v1"||!object(raw.current_identity)||
     !Array.isArray(raw.corrections)||raw.corrections.length>10||
     !(raw.next_cursor===null||isIdentityUuid(raw.next_cursor)))return null;
  const current=raw.current_identity;
  if(!identityFields.every(f=>nullable(current[f],255)))return null;
  const corrections:IdentityCorrection[]=[];
  for(const item of raw.corrections){
    if(!object(item)||!isIdentityUuid(item.correction_id)||!isIdentityField(item.field)||
       !nullable(item.previous_value,255)||!text(item.proposed_value,255)||!timestamp(item.created_at)||
       typeof item.status!=="string"||!ownerStates.includes(item.status)||
       typeof item.application_state!=="string"||!applicationStates.includes(item.application_state)||
       !["owner_declaration","first_party_reference"].includes(String(item.source_kind))||
       !nullable(item.source_url)||!nullable(item.owner_note,400)||
       !Array.isArray(item.events)||item.events.length>20||
       !Array.isArray(item.application_history)||item.application_history.length>2)return null;
    const events:IdentityCorrection["events"]=[];
    for(const ev of item.events){
      if(!object(ev)||typeof ev.kind!=="string"||!ownerEvents.includes(ev.kind)||!timestamp(ev.occurred_at)||!nullable(ev.note,400))return null;
      events.push({kind:ev.kind,at:ev.occurred_at,note:ev.note});
    }
    const history:IdentityCorrection["history"]=[];
    for(const ev of item.application_history){
      if(!object(ev)||typeof ev.action!=="string"||!["apply","restore"].includes(ev.action)||!timestamp(ev.at)||!text(ev.before,255)||!text(ev.after,255))return null;
      history.push({action:ev.action,at:ev.at,before:ev.before,after:ev.after});
    }
    let refresh:IdentityCorrection["refresh"]=null;
    if(item.refresh!==null){
      const r=item.refresh;
      if(!object(r)||typeof r.status!=="string"||!refreshStates.includes(r.status)||!nullable(r.reason,100)||
         !timestamp(r.requested_at)||!(r.recorded_at===null||timestamp(r.recorded_at))||
         !nullable(r.source_url)||typeof r.historical!=="boolean")return null;
      refresh={status:r.status,reason:r.reason,requestedAt:r.requested_at,recordedAt:r.recorded_at,sourceUrl:r.source_url,historical:r.historical};
    }
    let assessment:IdentityCorrection["assessment"]=null;
    if(item.assessment!==null){
      const a=item.assessment;
      if(!object(a)||typeof a.status!=="string"||!["corroborated","conflicting_evidence","mixed","historical_only","insufficient","blocked"].includes(a.status)||
         typeof a.reliability!=="string"||!["strong","moderate","low","not_assessable"].includes(a.reliability)||!timestamp(a.at))return null;
      assessment={status:a.status,reliability:a.reliability,at:a.at};
    }
    corrections.push({id:item.correction_id,field:item.field,previous:item.previous_value,proposed:item.proposed_value,
      createdAt:item.created_at,status:item.status,application:item.application_state,sourceKind:String(item.source_kind),
      sourceUrl:item.source_url,note:item.owner_note,events,history,assessment,refresh});
  }
  return {current:current as IdentityReview["current"],corrections,nextCursor:raw.next_cursor};
}
