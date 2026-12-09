import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import ts from "typescript";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const compile=s=>ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const uri=s=>"data:text/javascript;base64,"+Buffer.from(s).toString("base64");
const catalog=uri(compile(read("../lib/network-pro-catalog.ts")));
const {rfqNetworkScope:scope}=await import(uri(compile(read("../lib/rfq-network-scope-display.ts")).replace('"./network-pro-catalog"',JSON.stringify(catalog))));
const access=(patch={})=>({contract:"netpro1b-access-v1",legacyFullNetwork:false,modules:Object.fromEntries(["producers","distributors","end_users","processors"].map(k=>[k,{italy:false,europe:false,...patch[k]}]))});
test("Italy and Europe remain distinct for each active module",()=>{
 assert.deepEqual(scope(false,access({producers:{italy:true}})),{status:"scoped",modules:[{module:"producers",territory:"IT"}]});
 assert.deepEqual(scope(false,access({producers:{italy:true,europe:true},distributors:{italy:true}})),{status:"scoped",modules:[{module:"producers",territory:"EU"},{module:"distributors",territory:"IT"}]});
});
test("Free, unknown, inconsistent and legacy states never imply a module upgrade",()=>{
 assert.equal(scope(false,access()).status,"none");
 assert.equal(scope(false,null).status,"unavailable");
 assert.equal(scope(false,{...access(),legacyFullNetwork:true}).status,"unavailable");
 assert.equal(scope(false,access({producers:{europe:true}})).status,"unavailable");
 assert.equal(scope(true,null).status,"full");
 const x=access();delete x.modules.processors;assert.equal(scope(false,x).status,"unavailable");
});
test("scope uses the RFQ owner-bound tenant and the canonical read only",()=>{
 const a=read("../app/(italian)/(workspace)/marketplace/rfq-hub/actions.ts");
 const block=a.slice(a.indexOf("export async function getBuyerRfqSupplierPicker"),a.indexOf("export async function removeSupplierFromBuyerRfq"));
 assert.match(block,/rpc\("distinta2_supplier_picker"/);
 assert.match(block,/\.eq\("owner_user_id", authData\.user\.id\)/);
 assert.match(block,/\.in\("status", \["draft", "ready"\]\)/);
 assert.match(block,/p_organization_id: owned\.data\.organization_id/);
 assert.match(block,/scope\.data\?\.organization_id === owned\.data\.organization_id/);
 assert.match(block,/parseNetworkProAccess\(scope\.data\)/);
 assert.match(block,/networkEnabled = payload\.network_enabled === true/);
 assert.doesNotMatch(block,/\.insert\(|\.update\(|\.delete\(|module_event|rfqh2_add_supplier/);
 const p=read("../components/rfq-supplier-picker.tsx");
 assert.match(p,/data-testid="rfq-picker-network-scope"/);
 assert.match(p,/setNetworkEnabled\(result\.networkEnabled === true\)/);
 assert.match(p,/selezione commerciale dal Network non è ancora abilitata/);
 assert.match(p,/Stato dei moduli PRO non verificabile/);
});
