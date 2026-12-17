/** Decode only the explicit service RPC contract. No privileged client. */
import { priceServiceRows, type ServiceOffer, type ServicePriceLine, type ServiceUnit } from "./industrial-service-quote";
import type { SavedServiceDraft } from "./industrial-service-workspace-model";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const serviceId=(x:unknown):x is string=>typeof x==="string"&&uuid.test(x);
function check(v:unknown):asserts v { if(!v)throw new Error("Invalid service workspace response"); }
function obj(x:unknown):Record<string,unknown>{check(x&&typeof x==="object"&&!Array.isArray(x));return x as Record<string,unknown>;}
function arr(x:unknown,max:number):unknown[]{check(Array.isArray(x)&&x.length<=max);return x;}
function str(x:unknown,max=2000):string{check(typeof x==="string"&&x.length<=max);return x;}
function opt(x:unknown):string|null{return x==null?null:str(x);}
function id(x:unknown):string{check(serviceId(x));return x;}
function int(x:unknown,min=0):number{check(typeof x==="number"&&Number.isSafeInteger(x)&&x>=min);return x;}
function bool(x:unknown):boolean{check(typeof x==="boolean");return x;}
function dec(x:unknown):string{check(typeof x==="number"&&Number.isFinite(x)||typeof x==="string");const s=String(x);check(/^[0-9]{1,9}([.,][0-9]{1,4})?$/.test(s));return s;}
function date(x:unknown):string{const s=str(x,80);check(Number.isFinite(Date.parse(s)));return s;}
function unit(x:unknown):ServiceUnit{check(x==="piece"||x==="lot"||x==="hour"||x==="meter");return x;}
export type ServiceMaterial = {position:number;description:string;standard:string|null;grade:string|null;finish:string|null;quantityLabel:string;sourceLineId?:string};
export type ScopedServiceLine = ServicePriceLine & {position:number;materials:ServiceMaterial[]};
export type ServiceRevision = {id:string;revisionNo:number;submittedAt:string;offer:ServiceOffer;fullServiceTotalCents:number|null;quotedSubtotalCents:number;coveredLines:number;requestedLines:number};
export type ServiceRecipient = {id:string;companyId:string;companyName?:string;revoked:boolean;revisions:ServiceRevision[]};
export type BuyerServiceDetail = {id:string;sourceSnapshotId:string;status:"draft"|"released";lines:ScopedServiceLine[];recipients:ServiceRecipient[]};
export type ServiceRequestSummary = {id:string;status:"draft"|"released";createdAt:string;lineCount:number};
export type ServiceCandidate = {id:string;name:string;country:string};
export type BuyerServiceIndex = {archived:boolean;requests:ServiceRequestSummary[];capabilities:{key:string;label:string}[]};
export type BuyerServiceWorkspace = BuyerServiceIndex & {detail:BuyerServiceDetail|null;candidates:ServiceCandidate[];candidatesAvailable:boolean};
export type ProcessorInboxItem = {id:string;requestId:string;releasedAt:string;lineCount:number;revisionCount:number};
export type ProcessorServiceDetail = {recipientId:string;requestId:string;lines:ScopedServiceLine[];version:number;savedDraft:SavedServiceDraft|null;revisions:ServiceRevision[]};
export type ProcessorServiceWorkspace = {inbox:ProcessorInboxItem[];detail:ProcessorServiceDetail|null};
export type ServiceActionResult<T> = {ok:true;value:T}|{ok:false;message:string};
function status(x:unknown):"draft"|"released"{check(x==="draft"||x==="released");return x;}
function material(x:unknown,buyer:boolean):ServiceMaterial{
 const m=obj(x), mode=str(m.quantityMode,20), q=dec(m.quantity);
 check(mode==="bars"||mode==="meters"||mode==="tonnes");
 return {position:int(m.position,1),description:str(m.description),standard:opt(m.standard),grade:opt(m.grade),finish:opt(m.finish),
   quantityLabel:q+(mode==="bars"?" barre":mode==="meters"?" m":" t")+(mode==="bars"&&m.barLengthM!==null&&m.barLengthM!==undefined?" da "+dec(m.barLengthM)+" m":""),
   ...(buyer?{sourceLineId:id(m.sourceLineId)}:{})};
}
function scope(x:unknown,buyer:boolean):ScopedServiceLine[]{
 return arr(x,200).map(raw=>{const s=obj(raw),k=s.kind;check(k==="operation"||k==="setup");
   const materials=arr(s.materials,500).map(v=>material(v,buyer));check(materials.length>0);
   return {id:id(s.id),position:int(s.position,1),kind:k,capabilityKey:str(s.capabilityKey,64),description:str(s.description,1000),unit:unit(s.unit),quantity:dec(s.quantity),materials};});
}
function priced(x:unknown,lines:readonly ScopedServiceLine[]){
 const p=obj(x);check(p.currency==="EUR");
 const responses:ServiceOffer["responses"][number][]=arr(p.responses,200).map(raw=>{
   const r=obj(raw),lineId=id(r.lineId);
   if(r.status==="not_available")return {lineId,status:"not_available"};
   check(r.status==="quoted");
   return {lineId,status:"quoted",unit:unit(r.unit),quantity:dec(r.quantity),rateEur:dec(r.rateEur)};
 });
 const offer:ServiceOffer={currency:"EUR",responses};
 const totals=priceServiceRows(lines,offer);
 check(p.quotedSubtotalCents===totals.quotedSubtotalCents&&p.fullServiceTotalCents===totals.fullServiceTotalCents&&p.coveredLines===totals.coveredLines&&p.requestedLines===totals.requestedLines);
 return {offer,fullServiceTotalCents:totals.fullServiceTotalCents,quotedSubtotalCents:totals.quotedSubtotalCents,coveredLines:totals.coveredLines,requestedLines:totals.requestedLines};
}
function revisions(x:unknown,lines:readonly ScopedServiceLine[]):ServiceRevision[]{
 check(Array.isArray(x));
 return x.map(raw=>{const v=obj(raw);return {id:id(v.id),revisionNo:int(v.revisionNo,1),submittedAt:date(v.submittedAt),...priced(v.offer,lines)};});
}
export function decodeBuyerIndex(x:unknown):BuyerServiceIndex{
 const d=obj(x);return {archived:bool(d.archived),requests:arr(d.requests,30).map(raw=>{const r=obj(raw);return {id:id(r.id),status:status(r.status),createdAt:date(r.createdAt),lineCount:int(r.lineCount,1)};}),
 capabilities:arr(d.capabilities,100).map(raw=>{const c=obj(raw);return {key:str(c.key,64),label:str(c.label,200)};})};
}
export function decodeBuyerDetail(x:unknown):BuyerServiceDetail{
 const d=obj(x);check(d.materialOwnership==="customer_supplied");const lines=scope(d.lines,true);
 return {id:id(d.id),sourceSnapshotId:id(d.sourceSnapshotId),status:status(d.status),lines,recipients:arr(d.recipients,10).map(raw=>{const r=obj(raw);return {id:id(r.id),companyId:id(r.companyId),revoked:bool(r.revoked),revisions:revisions(r.revisions,lines)};})};
}
export function decodeServiceCandidates(x:unknown):ServiceCandidate[]{return arr(x,100).map(raw=>{const c=obj(raw);return {id:id(c.id),name:str(c.name,500),country:str(c.country,2)};});}
export function decodeProcessorInbox(x:unknown):ProcessorInboxItem[]{return arr(x,30).map(raw=>{const r=obj(raw);return {id:id(r.id),requestId:id(r.requestId),releasedAt:date(r.releasedAt),lineCount:int(r.lineCount,1),revisionCount:int(r.revisionCount)};});}
export function decodeProcessorDetail(x:unknown):ProcessorServiceDetail{
 const d=obj(x);check(d.materialOwnership==="customer_supplied");const lines=scope(d.lines,false),version=int(d.draftVersion);
 return {recipientId:id(d.recipientId),requestId:id(d.requestId),lines,version,savedDraft:d.draft===null?null:{version,offer:priced(d.draft,lines).offer},revisions:revisions(d.revisions,lines)};
}
