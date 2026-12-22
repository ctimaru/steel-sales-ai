import test from "node:test";
import assert from "node:assert/strict";
import {buildSupplierNegotiationView,formatSupplierRate} from "../lib/commercial-supplier-negotiation-view.ts";
const row={line_id:"line-1",position:1,description:"SHS 100",basis:"eur_t",value:"700.000001",eur_t:"700.000001",eur_m:"14.000000"};
const message={id:"target-2",sender_role:"buyer",message_type:"counter_target",round_no:2,body:"Richiesta",request_due_at:null,created_at:"2026-12-03T10:00:00Z",counter_targets:[row]};
const negotiation={valid:true,exists:true,status:"awaiting_supplier",active_request_type:"counter_target",round_no:2,can_message:true,messages:[
 {...message,id:"old",round_no:1,counter_targets:[{...row,value:"600.000000",eur_t:"600.000000"}]},message,
 {...message,id:"reminder",message_type:"reminder",counter_targets:[]}]};
const quote={revision_no:3,status:"submitted",lines:[{line_id:"line-1",response_status:"quoted",normalized_eur_t:735,normalized_eur_m:14.7},
 {line_id:"line-2",response_status:"quoted",normalized_eur_t:999,normalized_eur_m:19.98}]};
const base={negotiation,portalCanRespond:true,quote,requestedLineIds:["line-1","line-2"]};
test("E1 only the active recipient round and own comparable price are in summary",()=>{
 const x=buildSupplierNegotiationView(base);
 assert.equal(x.active.id,"target-2");assert.equal(x.targets.length,1);assert.equal(x.targets[0].requested,"700,000001");
 assert.equal(x.targets[0].own,"735,000000");assert.equal(x.targets[0].relation,"lower");assert.equal(x.currentQuote.revision,3);
 assert.equal(x.canRevise,true);assert.equal(x.canMessage,true);
 assert.ok(!JSON.stringify(x.targets).includes("999")&&!JSON.stringify(x.targets).includes("600,"));
});
test("E1 unavailable/closed/expired portal cannot offer write actions; missing values are not zero",()=>{
 for(const patch of [{negotiation:null},{negotiation:{...negotiation,valid:false}},{portalCanRespond:false},
  {negotiation:{...negotiation,can_message:undefined}},{negotiation:{...negotiation,status:"closed"}}]){
  const x=buildSupplierNegotiationView({...base,...patch});assert.equal(x.canMessage,false);assert.equal(x.canRevise,false);
 }
 for(const v of [null,undefined,"","0",-1,Infinity,"1e2","invalid"])assert.equal(formatSupplierRate(v),"—");
 const x=buildSupplierNegotiationView({...base,quote:{...quote,lines:[]}});assert.equal(x.targets[0].own,null);assert.equal(x.targets[0].relation,"unknown");
});
test("E1 rejects ambiguous round, foreign/duplicate line and inconsistent price basis",()=>{
 for(const messages of [[message,{...message,id:"duplicate"}],[{...message,round_no:1}],
  [{...message,counter_targets:[{...row,line_id:"other"}]}],[{...message,counter_targets:[row,row]}],
  [{...message,counter_targets:[{...row,eur_t:"701.000000"}]}]]){
  const x=buildSupplierNegotiationView({...base,negotiation:{...negotiation,messages}});
  assert.equal(x.targets.length,0);assert.equal(x.canRevise,false);assert.equal(x.inconsistent,true);
 }
});
test("E1 draft does not create another revision; completed round cannot revive old targets",()=>{
 const draft=buildSupplierNegotiationView({...base,quote:{...quote,status:"draft",revision_no:4}});
 assert.equal(draft.canRevise,false);assert.equal(draft.currentQuote.status,"Bozza");
 const complete=buildSupplierNegotiationView({...base,negotiation:{...negotiation,active_request_type:null,status:"awaiting_buyer"}});
 assert.equal(complete.targets.length,0);assert.equal(complete.canRevise,false);
});
