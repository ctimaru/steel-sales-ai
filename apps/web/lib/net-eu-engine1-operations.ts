/** F2 contract, intentionally independent from the F1 telemetry loader. */
export const operationRoute="/platform/company-discovery/europe";
export const reasons={incident:"Incidente operativo",capacity:"Contenimento capacità",quality:"Qualità dei dati",maintenance:"Manutenzione",balance:"Bilanciamento mercati"} as const;
export type Reason=keyof typeof reasons;
export type Operation="pause"|"lower_cap"|"set_weight";
export type Country="DE"|"RO";
export type Proposal={action:Operation;country:Country|null;value:number|null;reason:Reason};
type Change={revision:number;action:Operation;country:Country|null;reason:Reason;before:number|boolean;after:number|boolean;applied_at:string};
export type OperationsState={
  contract:"net-eu-owner-operations-v1";observed_at:string;token:string;revision:number;
  periodic_enabled:boolean;cycle_cap:number;markets:{country:Country;weight:number;weight_allowed:boolean}[];history:Change[];
};
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const integer=(v:unknown,min:number,max:number):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=min&&v<=max;
const timestamp=(v:unknown):v is string=>typeof v==="string"&&/^20\d{2}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}:\d{2})$/.test(v)&&Number.isFinite(Date.parse(v));
const token=(v:unknown):v is string=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const country=(v:unknown):v is Country=>v==="DE"||v==="RO";
const reason=(v:unknown):v is Reason=>typeof v==="string"&&Object.hasOwn(reasons,v);
const action=(v:unknown):v is Operation=>v==="pause"||v==="lower_cap"||v==="set_weight";
function validChange(v:unknown):v is Change{
  if(!record(v)||!integer(v.revision,1,Number.MAX_SAFE_INTEGER)||!action(v.action)||!reason(v.reason)||!timestamp(v.applied_at))return false;
  if(v.action==="pause")return v.country===null&&v.before===true&&v.after===false;
  if(v.action==="lower_cap")return v.country===null&&integer(v.before,2,100)&&integer(v.after,1,v.before-1);
  return country(v.country)&&integer(v.before,1,3)&&integer(v.after,1,3)&&v.before!==v.after;
}
export function parseOperationsState(v:unknown):OperationsState|null{
  if(!record(v)||v.contract!=="net-eu-owner-operations-v1"||!timestamp(v.observed_at)||!token(v.token)||
    !integer(v.revision,0,Number.MAX_SAFE_INTEGER)||typeof v.periodic_enabled!=="boolean"||!integer(v.cycle_cap,1,100)||
    !Array.isArray(v.markets)||v.markets.length!==2||!Array.isArray(v.history)||v.history.length>12)return null;
  const markets:OperationsState["markets"]=[];
  for(const m of v.markets){
    if(!record(m)||!country(m.country)||markets.some(x=>x.country===m.country)||!integer(m.weight,1,3)||typeof m.weight_allowed!=="boolean")return null;
    markets.push({country:m.country,weight:m.weight,weight_allowed:m.weight_allowed});
  }
  const history:Change[]=[];
  if(v.history.length!==Math.min(v.revision,12))return null;
  for(let i=0;i<v.history.length;i++){
    const h=v.history[i];
    if(!validChange(h)||h.revision!==v.revision-i)return null;
    history.push({revision:h.revision,action:h.action,country:h.country,reason:h.reason,before:h.before,after:h.after,applied_at:h.applied_at});
  }
  return {contract:"net-eu-owner-operations-v1",observed_at:v.observed_at,token:v.token,revision:v.revision,periodic_enabled:v.periodic_enabled,cycle_cap:v.cycle_cap,markets,history};
}
export function parseProposal(v:unknown):Proposal|null{
  if(!record(v)||!action(v.action)||!reason(v.reason))return null;
  if(v.action==="pause")return v.country===null&&v.value===null?{action:v.action,country:null,value:null,reason:v.reason}:null;
  if(v.action==="lower_cap")return v.country===null&&integer(v.value,1,99)?{action:v.action,country:null,value:v.value,reason:v.reason}:null;
  return country(v.country)&&integer(v.value,1,3)?{action:v.action,country:v.country,value:v.value,reason:v.reason}:null;
}
export function parseReviewQuery(query:Record<string,string|string[]|undefined>):Proposal|null{
  const {op,country:c,value,reason:r}=query;
  if(typeof op!=="string"||typeof r!=="string"||(c!==undefined&&typeof c!=="string")||(value!==undefined&&typeof value!=="string"))return null;
  if(value!==undefined&&!/^[1-9][0-9]?$/.test(value))return null;
  return parseProposal({action:op,country:c??null,value:value===undefined?null:Number(value),reason:r});
}
export function reviewProposal(state:OperationsState,p:Proposal):{before:number|boolean;after:number|boolean}|null{
  if(p.action==="pause")return state.periodic_enabled?{before:true,after:false}:null;
  if(p.action==="lower_cap")return p.value!==null&&p.value<state.cycle_cap?{before:state.cycle_cap,after:p.value}:null;
  const m=state.markets.find(x=>x.country===p.country);
  return m?.weight_allowed&&p.value!==null&&m.weight!==p.value?{before:m.weight,after:p.value}:null;
}
export type OperationRequest=Proposal&{contract:"net-eu-owner-operation-v1";request_id:string;observed_at:string;token:string;confirmed:true};
export function parseOperationForm(form:FormData):OperationRequest|null{
  // Reject duplicates instead of accepting browser/parser ambiguity.
  const keys=["action","country","value","reason","request_id","observed_at","token","confirmed"];
  for(const k of keys)if(form.getAll(k).length!==1||typeof form.get(k)!=="string")return null;
  const get=(k:string)=>form.get(k) as string;
  const v=get("value");
  if(v!==""&&!/^[1-9][0-9]?$/.test(v))return null;
  const p=parseProposal({action:get("action"),country:get("country")||null,value:v===""?null:Number(v),reason:get("reason")});
  if(!p||get("confirmed")!=="yes"||!token(get("token"))||!timestamp(get("observed_at"))||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(get("request_id")))return null;
  return {...p,contract:"net-eu-owner-operation-v1",request_id:get("request_id"),observed_at:get("observed_at"),token:get("token"),confirmed:true};
}
export function receiptAccepted(v:unknown,p:OperationRequest):boolean{
  if(!record(v)||v.contract!=="net-eu-owner-operation-receipt-v1"||!(v.status==="applied"||v.status==="replayed")||
    !integer(v.revision,1,Number.MAX_SAFE_INTEGER)||v.action!==p.action)return false;
  if(p.action==="pause")return v.before===true&&v.after===false;
  if(p.action==="lower_cap")return integer(v.before,2,100)&&v.after===p.value&&p.value!==null&&p.value<v.before;
  return integer(v.before,1,3)&&v.after===p.value&&v.before!==v.after;
}
