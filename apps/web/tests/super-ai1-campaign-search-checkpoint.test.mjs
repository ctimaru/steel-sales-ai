import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import ts from "typescript";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const lib=read("../lib/super-ai1-campaign-search-checkpoint.ts");
const js=ts.transpileModule(lib,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {campaignSearchKeys:keys,CAMPAIGN_SEARCH_HINT_TTL:ttl,searchHintFingerprint:fingerprint,encodeCampaignSearchHint:encode,decodeCampaignSearchHint:decode,readCampaignSearchHint:load,writeCampaignSearchHint:save,resumeSearchHint:resume}=await import("data:text/javascript;base64,"+Buffer.from(js).toString("base64"));
const id="00000000-0000-4000-8000-000000000001";
const fp="a".repeat(64),other="b".repeat(64),now=100000000;
const hint={country:"IT",mode:"broader",lastCheckedProducerId:id};
function storage(){
 const m=new Map();
 return {m,getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};
}
test("A.6.15 stores only a strict bounded search hint and an opaque revision digest",async()=>{
 const raw=encode(fp,hint,now);
 assert.deepEqual(decode(raw,fp,now),hint);
 assert.ok(raw.length<512);
 assert.deepEqual(Object.keys(JSON.parse(raw)).sort(),["fingerprint","hint","savedAt","version"]);
 assert.equal(encode(fp,{...hint,transcript:"private"},now),null);
 assert.equal(encode(fp,{...hint,contact:"private@example.invalid"},now),null);
 assert.equal(encode(fp,{...hint,lastCheckedProducerId:"name only"},now),null);
 assert.equal(encode(fp,{...hint,country:"DE"},now),null);
 assert.equal(encode("raw commercial material",hint,now),null);
 const scope=JSON.stringify(["org-a","user-a","rfq-a","bill-a","323.9x10",500]);
 const digest=await fingerprint(scope);
 assert.match(digest,/^[0-9a-f]{64}$/);
 assert.equal(await fingerprint(scope),digest);
 assert.notEqual(await fingerprint(scope.replace("500","501")),digest);
 assert.notEqual(await fingerprint(scope.replace("user-a","user-b")),digest);
 assert.doesNotMatch(encode(digest,hint,now),/org-a|user-a|rfq-a|bill-a|323\.9x10/);
});
test("A.6.15 reload recovery expires and isolates scopes; malformed or unavailable storage fails closed",()=>{
 const s=storage();assert.equal(save(fp,hint,s,now),true);
 assert.deepEqual(load(fp,s,now+1),hint);
 assert.equal(load(other,s,now+1),null);assert.equal(s.m.size,0);
 save(fp,hint,s,now);
 assert.equal(load(fp,s,now+ttl+1),null);assert.equal(s.m.size,0);
 save(fp,hint,s,now);
 assert.equal(load(fp,s,now-1),null);assert.equal(s.m.size,0);
 const raw=encode(fp,hint,now);
 assert.equal(decode(raw.replace('"version":1','"version":2'),fp,now),null);
 assert.equal(decode('{"garbage":true}',fp,now),null);
 const denied={getItem(){throw Error("denied")},setItem(){throw Error("denied")},removeItem(){throw Error("denied")}};
 assert.equal(load(fp,denied,now),null);assert.equal(save(fp,hint,denied,now),false);
 assert.equal(load(fp,null,now),null);
});
test("A.6.15 search recovery does not guess territory or broaden an unrelated country",()=>{
 assert.deepEqual(resume("",hint),hint);
 assert.deepEqual(resume("IT",hint),hint);
 assert.deepEqual(resume("DE",hint),{country:"DE",mode:"standard"});
 assert.deepEqual(resume("IT",null),{country:"IT",mode:"standard"});
 assert.equal(resume("",null),null);
 assert.equal(resume("",{country:"DE",mode:"broader"}),null);
});
test("A.6.15 only an explicit alternatives turn may recover and re-read; old evidence still expires",()=>{
 const ui=read("../components/super-ai1-campaign-workspace.tsx"),panel=read("../components/super-ai1-industrial-coverage-panel.tsx");
 const branch=ui.slice(ui.indexOf('continuation==="alternatives"'),ui.indexOf("const contactName="));
 assert.match(branch,/await recallSearchHint\(key\)/);
 assert.match(branch,/planIndustrialTurn\(/);
 assert.match(branch,/searchAlternatives\(plan.country,plan.broaden===true,previous\)/);
 assert.match(branch,/producerContextRef.current!==key/);
 assert.match(branch,/outcome==="busy"/);
 assert.doesNotMatch(branch,/setTimeout|setInterval|launchBuyerRfq|addSupplier|\.click\(/);
 assert.equal((ui.match(/await recallSearchHint\(key\)/g)||[]).length,1);
 assert.match(ui,/hintEpoch.current===epoch/);
 assert.match(ui,/age>=0&&age<=CAMPAIGN_SEARCH_HINT_TTL/);
 assert.match(ui,/return readCampaignSearchHint\(digest\)/);
 assert.match(panel,/setTimeout\(\(\)=>\{setResponse\(null\);setChanged\(true\);\},120000\)/);
 assert.match(panel,/searchAlternatives:\(requestedCountry,broaden,previous\)=>campaign\?submit/);
 assert.match(panel,/if\(current!==requestId.current\)return "stale"/);
 assert.doesNotMatch(ui+panel,/window\.sessionStorage|window\.localStorage/);
 assert.doesNotMatch(lib,/fetch\(|localStorage|launchBuyerRfq|addSupplierToBuyerRfq|pendingRef/);
});

test("an English search survives an Italian UI fallback without sharing live replies or other bills",async()=>{
 const binding={organizationId:"org",userId:"user",rfqId:"request",distintaId:"bill"};
 const lines=[{id:"A",quantity:"500",grade:"S355"},{id:"B",quantity:"20",grade:"S355J2H"}];
 const en=keys(binding,"suppliers","en",lines,true);
 const it=keys({...binding},"suppliers","it",structuredClone(lines),true);
 assert.notEqual(en.producerContextKey,it.producerContextKey);
 const raw=encode(await fingerprint(en.searchHintScope),hint,now);
 assert.deepEqual(decode(raw,await fingerprint(it.searchHintScope),now+1),hint);
 assert.equal(decode(raw,await fingerprint(it.searchHintScope),now+ttl+1),null);
 for(const changed of [
   ...Object.keys(binding).map(k=>keys({...binding,[k]:"other"},"suppliers","it",lines,true)),
   keys(binding,"review","it",lines,true),keys(binding,"suppliers","it",lines,false),
   keys(binding,"suppliers","it",[lines[0],{...lines[1],quantity:"21"}],true)
 ])assert.equal(decode(raw,await fingerprint(changed.searchHintScope),now+1),null);
 const ui=read("../components/super-ai1-campaign-workspace.tsx");
 assert.equal((ui.match(/searchHintFingerprint\(searchHintScope\)/g)||[]).length,2);
 assert.match(ui,/campaignSearchKeys\(props.binding,props.summary.phase,locale,producerLines,producerEnabled\)/);
});
