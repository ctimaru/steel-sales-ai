import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
const read=p=>fs.readFileSync(new URL(p,import.meta.url),"utf8");
const source=read("../lib/net-eu-engine1-operations.ts");
const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {parseOperationsState,parseReviewQuery,reviewProposal,parseOperationForm,receiptAccepted}=await import("data:text/javascript;base64,"+Buffer.from(js).toString("base64"));
const observed="2026-12-04T13:00:00+00:00";
function state(){return {contract:"net-eu-owner-operations-v1",observed_at:observed,token:"a".repeat(64),revision:0,periodic_enabled:true,cycle_cap:6,
  markets:[{country:"DE",weight:1,weight_allowed:true},{country:"RO",weight:2,weight_allowed:false}],history:[]};}
function form(){const f=new FormData();for(const [k,v] of Object.entries({action:"lower_cap",country:"",value:"3",reason:"capacity",request_id:"00000000-0000-4000-8000-000000000001",observed_at:observed,token:"a".repeat(64),confirmed:"yes"}))f.append(k,v);return f;}
test("F2 strict policy state and bounded immutable audit projection",()=>{
  assert.equal(parseOperationsState(null),null);
  const x=state();x.internal="secret";x.markets[0].domain="secret";assert.doesNotMatch(JSON.stringify(parseOperationsState(x)),/secret/);
  for(const mutate of [s=>s.token="invalid",s=>s.cycle_cap=0,s=>s.markets[0].weight=4,s=>s.markets[1].country="DE",s=>s.revision=1,s=>s.observed_at="yesterday"]){
    const s=state();mutate(s);assert.equal(parseOperationsState(s),null);
  }
  const s=state();s.revision=1;s.history=[{revision:1,action:"pause",country:null,reason:"incident",before:true,after:false,applied_at:observed,actor_id:"hidden"}];
  assert.equal(parseOperationsState(s).history.length,1);assert.doesNotMatch(JSON.stringify(parseOperationsState(s)),/actor_id/);
  s.history[0].before=false;assert.equal(parseOperationsState(s),null);
});
test("F2 GET preview accepts only explicit bounded actions and valid current state",()=>{
  const s=parseOperationsState(state());
  const pause=parseReviewQuery({op:"pause",reason:"incident"});
  assert.deepEqual(reviewProposal(s,pause),{before:true,after:false});
  assert.deepEqual(reviewProposal(s,parseReviewQuery({op:"lower_cap",value:"2",reason:"capacity"})),{before:6,after:2});
  assert.equal(reviewProposal(s,parseReviewQuery({op:"lower_cap",value:"7",reason:"capacity"})),null);
  assert.equal(reviewProposal(s,parseReviewQuery({op:"set_weight",country:"RO",value:"3",reason:"balance"})),null);
  assert.deepEqual(reviewProposal(s,parseReviewQuery({op:"set_weight",country:"DE",value:"3",reason:"balance"})),{before:1,after:3});
  for(const q of [{op:"resume",reason:"incident"},{op:"pause",reason:"toString"},{op:"lower_cap",value:"0",reason:"capacity"},{op:["pause","lower_cap"],reason:"incident"},{op:"set_weight",country:"IT",value:"2",reason:"balance"}])assert.equal(parseReviewQuery(q),null);
});
test("F2 confirmation form rejects missing/duplicate confirmation, forged actions and malformed values",()=>{
  const p=parseOperationForm(form());assert.equal(p.value,3);assert.equal(p.confirmed,true);
  for(const mutate of [f=>f.delete("confirmed"),f=>f.set("confirmed","false"),f=>f.append("action","pause"),f=>f.set("action","resume"),f=>f.set("value","3.0"),f=>f.set("request_id","bad"),f=>f.set("reason","constructor"),f=>f.set("token","bad")]){
    const f=form();mutate(f);assert.equal(parseOperationForm(f),null);
  }
});
test("F2 receipts checked against the actual confirmed operation",()=>{
  const p=parseOperationForm(form());const r={contract:"net-eu-owner-operation-receipt-v1",status:"applied",revision:1,action:"lower_cap",before:6,after:3};
  assert.equal(receiptAccepted(r,p),true);
  assert.equal(receiptAccepted({...r,status:"replayed"},p),true);
  assert.equal(receiptAccepted({...r,after:4},p),false);
  assert.equal(receiptAccepted({...r,before:2},p),false);
  assert.equal(receiptAccepted({...r,status:"ok"},p),false);
});
test("F2 owner-only POST action, GET previews and confirmed current values",()=>{
  const root="../app/(italian)/(platform)/platform/company-discovery/europe/";
  const action=read(root+"actions.ts"),page=read(root+"page.tsx"),view=read("../components/eu-discovery-operations.tsx");
  assert.match(action,/^"use server"/);
  assert.ok(action.indexOf("await requirePlatformSuperadmin()")<action.indexOf("parseOperationForm(form)"));
  assert.ok(action.indexOf("parseOperationForm(form)")<action.indexOf('client.rpc("net_eu_engine1_owner_operation"'));
  assert.match(action,/receiptAccepted\(data,request\)/);
  assert.match(page,/await requirePlatformSuperadmin\(\)/);
  assert.match(page,/client.rpc\("net_eu_engine1_owner_operations"\)/);
  assert.match(view,/method="get"/);assert.match(view,/form action=\{submit\}/);
  assert.match(view,/name="confirmed" value="yes" required/);
  assert.match(view,/Valore attuale/);assert.match(view,/Nuovo valore/);
  assert.match(view,/Comandi non disponibili/);
  assert.doesNotMatch(action+page+view,/service_role|SUPABASE_SERVICE|\.insert\(|\.update\(|\.delete\(|periodic_tick|dispatch_commit/);
});
