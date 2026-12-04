/** Read-only owner aggregate. Missing backend is not a measured zero. */
export type AiBudgetState="unconfigured"|"paused"|"revoked"|"expired"|"exhausted"|"held"|"overrun"|"authorized";
export type AiBudget={
 contract:"net-eu-owner-ai-budget-v1";observed_at:string;state:AiBudgetState;enabled:boolean;
 daily_attempts:number;daily_cap:number;monthly_cap_microusd:number;trial_cap_microusd:number;
 month_confirmed_microusd:number;month_reserved_microusd:number;trial_booked_microusd:number;
 unresolved:number;unresolved_microusd:number;expires_at:string|null;attested_until:string|null;
 reservation_microusd:25000;actual_cost_basis:"provider_reconciled_rounded_up_micro_usd";
};
const states=["unconfigured","paused","revoked","expired","exhausted","held","overrun","authorized"] as const;
const fields=["daily_attempts","daily_cap","monthly_cap_microusd","trial_cap_microusd","month_confirmed_microusd","month_reserved_microusd","trial_booked_microusd","unresolved","unresolved_microusd"] as const;
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const count=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0;
const ts=(v:unknown):v is string=>typeof v==="string"&&/^20\d{2}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}:\d{2})$/.test(v)&&Number.isFinite(Date.parse(v));
export function parseAiBudget(v:unknown):AiBudget|null{
 if(!record(v)||v.contract!=="net-eu-owner-ai-budget-v1"||!ts(v.observed_at)||typeof v.state!=="string"||
  !states.includes(v.state as AiBudgetState)||typeof v.enabled!=="boolean"||
  !fields.every(k=>count(v[k]))||(v.expires_at!==null&&!ts(v.expires_at))||(v.attested_until!==null&&!ts(v.attested_until))||
  v.reservation_microusd!==25000||v.actual_cost_basis!=="provider_reconciled_rounded_up_micro_usd")return null;
 const n=Object.fromEntries(fields.map(k=>[k,v[k]])) as Pick<AiBudget,typeof fields[number]>;
 if(n.unresolved>1||n.unresolved_microusd!==n.unresolved*25000||n.month_reserved_microusd>n.unresolved_microusd)return null;
 if(!((n.daily_cap===0&&n.monthly_cap_microusd===0&&n.trial_cap_microusd===0)||
      (n.daily_cap===5&&n.monthly_cap_microusd===5000000&&n.trial_cap_microusd===5000000)))return null;
 if(n.daily_cap===0&&(v.enabled||v.state!=="unconfigured"||v.expires_at!==null||v.attested_until!==null||n.unresolved!==0))return null;
 if(n.daily_cap>0&&(!ts(v.expires_at)||!ts(v.attested_until)||Date.parse(v.attested_until)>Date.parse(v.expires_at)))return null;
 if(v.state==="authorized"&&(!v.enabled||n.unresolved||n.daily_attempts>=n.daily_cap||
    n.month_confirmed_microusd+n.month_reserved_microusd+25000>n.monthly_cap_microusd||
    n.trial_booked_microusd+25000>n.trial_cap_microusd||
    !ts(v.attested_until)||Date.parse(v.attested_until)<=Date.parse(v.observed_at)))return null;
 if(v.state==="held"&&n.unresolved!==1)return null;
 if((v.state==="paused"||v.state==="overrun")&&v.enabled)return null;
 return {contract:"net-eu-owner-ai-budget-v1",observed_at:v.observed_at,state:v.state as AiBudgetState,enabled:v.enabled,
  ...n,expires_at:v.expires_at as string|null,attested_until:v.attested_until as string|null,reservation_microusd:25000,
  actual_cost_basis:"provider_reconciled_rounded_up_micro_usd"};
}
