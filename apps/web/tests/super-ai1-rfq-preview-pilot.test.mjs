import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const mod=s=>"data:text/javascript;base64,"+Buffer.from(s).toString("base64");
const compile=(p,deps={})=>mod(Object.entries(deps).reduce((s,[from,to])=>
  s.replaceAll(JSON.stringify(from),JSON.stringify(to)),ts.transpileModule(read(p),{
    compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}
  }).outputText));
const pilot=compile("../lib/super-ai1-rfq-preview-pilot.ts");
const {readRfqPreviewPilot,purchasingPilotIdentity}=await import(pilot);
const uuid=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const actor=uuid(1),org=uuid(2),rfq=uuid(3),supplier=uuid(4);
const email="sales@tci-preview-official.invalid", secret="a".repeat(64), now=Date.now();
const env={
 // Model the hosted request independently from the runner. The fixture restores CI in finally.
 CI:"false",VERCEL_ENV:"production",NEXT_PUBLIC_SUPABASE_URL:"https://ecrafjdummcdfycznitx.supabase.co",
 SUPER_AI1_TCI_PILOT_ENABLED:"1",SUPER_AI1_TCI_PILOT_ACTOR:actor,SUPER_AI1_TCI_PILOT_ORG:org,
 SUPER_AI1_TCI_PILOT_RFQ:rfq,SUPER_AI1_TCI_PILOT_SUPPLIER:supplier,SUPER_AI1_TCI_PILOT_RECIPIENT:email,
 SUPER_AI1_TCI_PILOT_SECRET:secret,SUPER_AI1_TCI_PILOT_EXPIRES_AT:new Date(now+30_000).toISOString(),
};
const buyer={id:actor,is_anonymous:false}, membership={role:"member",business_role:"purchasing",status:"active"};
const authority={user_id:actor,is_platform_owner:false,is_platform_staff:false,roles:[],permissions:[]};

test("exact short-lived envelope and non-admin purchasing profile; other actors, real recipients and environments denied",()=>{
 assert.equal(readRfqPreviewPilot(env,now)?.supplier,supplier);
 for(const edit of [{CI:"true"},{VERCEL_ENV:"preview"},{NEXT_PUBLIC_SUPABASE_URL:"https://lwrrrphakpbjhbzljqhn.supabase.co"},
  {SUPER_AI1_TCI_PILOT_ENABLED:"0"},{SUPER_AI1_TCI_PILOT_RECIPIENT:"sales@example.com"},
  {SUPER_AI1_TCI_PILOT_RECIPIENT:"sales@tci.example.test"},
  {SUPER_AI1_TCI_PILOT_RECIPIENT:"other@tci-preview-official.invalid"},
  {SUPER_AI1_TCI_PILOT_SECRET:""},{RFQ_INVITE_SECRET:secret},{SUPER_AI1_E1B2_REVIEW_SECRET:secret},
  {SUPER_AI1_TCI_PILOT_EXPIRES_AT:new Date(now).toISOString()},
  {SUPER_AI1_TCI_PILOT_EXPIRES_AT:new Date(now+3_600_001).toISOString()}])
   assert.equal(readRfqPreviewPilot({...env,...edit},now),null);
 assert.ok(purchasingPilotIdentity(actor,buyer,membership,authority));
 for(const role of ["owner","admin","viewer"])assert.equal(purchasingPilotIdentity(actor,buyer,{...membership,role},authority),false);
 assert.equal(purchasingPilotIdentity(actor,{...buyer,id:uuid(8)},membership,authority),false);
 assert.equal(purchasingPilotIdentity(actor,buyer,{...membership,business_role:"salesperson"},authority),false);
 assert.equal(purchasingPilotIdentity(actor,buyer,membership,{...authority,is_platform_staff:true}),false);
});

test("production uses one read-only RPC, renders only exact qualified synthetic recipient, and cannot confirm or send",async()=>{
 const state={actor:buyer,membership,authority,email,confirmationAllowed:false,rpc:[]};
 globalThis.__tciPilotClient={
  auth:{getUser:async()=>({data:{user:state.actor},error:null})},
  from(table){assert.equal(table,"organization_memberships");return {
   select(){return this;},
   eq(k,v){assert.equal(v,{user_id:actor,organization_id:org,status:"active"}[k]);return this;},
   async maybeSingle(){return {data:state.membership,error:null};},
  };},
  async rpc(name,input){
   state.rpc.push(name);
   if(name==="platform_access_context")return {data:state.authority,error:null};
   assert.equal(name,"super_ai1_tci_commercial_preview");
   assert.deepEqual(input,{p_secret:secret,p_rfq:rfq,p_expected_supplier_ids:[supplier]});
   return {error:null,data:{
    contract:"tci-commercial-preview-v1",mode:"read_only_preview",sendAllowed:false,
    confirmationAllowed:state.confirmationAllowed,rfqId:rfq,title:"Synthetic beam",
    buyerOrganizationName:"Synthetic Office",recipients:[{id:supplier,name:"Synthetic Mill",email:state.email}],
    lines:[{position:1,description:"Synthetic beam",quantityMode:"meters",quantity:10,barLengthM:null,
      weightKgM:4,lineMeters:10,lineTonnes:0.04,standardCode:null,gradeCode:null,finishCode:null,note:null}],
   }};
  },
 };
 const entries=Object.entries(env).map(([k,v])=>[k,v,process.env[k]]);
 for(const [k,v] of entries)process.env[k]=v;
 try {
  const {readProductionCommercialPreviewPilot:readPilot}=await import(compile("../lib/rfqh3-commercial-preview.server.ts",{
    "@/lib/supabase/server":mod("export const createClient=async()=>globalThis.__tciPilotClient;"),
    "@/lib/office-profile-guard":mod("export const officeWriteDenied=()=>{throw Error('workspace writer not permitted');};"),
    "@/lib/super-ai1-e1b2-staging-mode":mod("export const commercialPreviewMode=()=>false, trustedReviewEnabled=()=>false;"),
    "@/lib/super-ai1-rfq-preview-pilot":pilot,
    "@/lib/rfqh3-dispatch":mod("export const buildRfqh3Email=x=>({subject:x.title,text:x.inviteUrl});"),
  }));
  const r=await readPilot();assert.ok(r,"authorized synthetic purchasing preview expected");assert.equal(r.recipients[0].email,email);
  assert.equal(r.sendAllowed,false);assert.equal(r.confirmationAllowed,false);
  assert.deepEqual(state.rpc,["platform_access_context","super_ai1_tci_commercial_preview"]);
  assert.ok(!JSON.stringify(r).includes(secret));
  state.email="changed@tci-preview-official.invalid";
  assert.equal(await readPilot(),null);
  state.email=email;
  state.confirmationAllowed=true;
  await assert.rejects(readPilot,/TCI_PREVIEW_REJECTED/);
  state.confirmationAllowed=false;state.membership={...membership,role:"viewer"};
  state.rpc.length=0;assert.equal(await readPilot(),null);
  assert.deepEqual(state.rpc,["platform_access_context"]);
  const page=read("../app/(italian)/collaudo-rfq/page.tsx");
  assert.doesNotMatch(page,/<(?:button|form)\b|on(?:Submit|Click)=|prepareStaging|confirmStaging/i);
  assert.match(page,/Conferma e invio non sono disponibili/);
 }finally{
  for(const [k,,original] of entries)if(original===undefined)delete process.env[k];else process.env[k]=original;
  delete globalThis.__tciPilotClient;
 }
});
