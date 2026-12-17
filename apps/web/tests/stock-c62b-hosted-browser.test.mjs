import test from "node:test";
import assert from "node:assert/strict";
import {PREVIEW,DEPLOYMENT,allowedRequest,exactDocument,validCookieRedirect,stockScope,archiveArgs,blockedRequestCode,documentStatusCode,openStock,verifyProfileReads,publicFailureCode,catalogStatusDecision,notificationStatusDecision,DIRECT_LOGIN,directLoginQuery} from "./stock-c62b-hosted-browser.mjs";
const event=(url,method="GET",headers={},extra={})=>({request:{url,method,headers},frameId:"root",resourceType:"Document",...extra});
test("exact deployment and cookie redirect, not arbitrary markup or external destination",()=>{
  assert.equal(exactDocument('<!doctype html><html data-dpl-id="'+DEPLOYMENT+'">'),true);
  assert.equal(exactDocument('<html data-dpl-id="wrong"><!--'+DEPLOYMENT+'-->'),false);
  assert.equal(validCookieRedirect("/login"),true);
  assert.equal(validCookieRedirect("https://example.test/login"),false);
});
test("one explicit same-origin action, redirects and privilege headers denied",()=>{
  const state={armed:"/company/profile",posts:0};
  assert.equal(allowedRequest(event(PREVIEW+"/company/profile"),"root",state),true);
  assert.equal(allowedRequest(event(PREVIEW+"/company/profile","POST"),"root",state),false);
  assert.equal(allowedRequest(event(PREVIEW+"/company/profile","POST",{"next-action":"abc"},{redirectedRequestId:"x"}),"root",state),false);
  assert.equal(allowedRequest(event(PREVIEW+"/company/profile","POST",{"next-action":"abc"}),"root",state),true);
  assert.equal(allowedRequest(event(PREVIEW+"/company/profile","POST",{"next-action":"abc"}),"root",state),false);
  assert.equal(allowedRequest(event("https://www.smartsteelsales.com/login"),"root",state),false);
  assert.equal(allowedRequest(event(PREVIEW+"/login","GET",{"x-vercel-protection-bypass":"dummy"}),"root",state),false);
  assert.equal(allowedRequest(event(PREVIEW+"/network/publish","POST"),"root",state),false);
});

test("public PostgREST argument names, never internal function parameter names",()=>{
 const f={org:"org",company:"company"};
 assert.deepEqual(stockScope(f),{p_organization_id:"org",p_company_id:"company"});
 const row={id:"item",kind:"stock",product_name:"QA",standard:null,grade:null,dimensions:null,quantity:1,unit:"t",location:null,available_on:null};
 assert.deepEqual(archiveArgs(f,row),{p_organization_id:"org",p_company_id:"company",p_item_id:"item",p_kind:"stock",p_product_name:"QA",p_standard:null,p_grade:null,p_dimensions:null,p_quantity:1,p_unit:"t",p_location:null,p_available_on:null,p_publication_status:"archived"});
});

test("failure diagnostics only reveal fixed categories, never URLs or response content",()=>{
  assert.equal(documentStatusCode(200),null);
  assert.equal(documentStatusCode(500),"browser-document-5xx");
  assert.equal(documentStatusCode(401),"browser-document-401");
  assert.equal(documentStatusCode(403),"browser-document-403");
  assert.equal(documentStatusCode(404),"browser-document-404");
  assert.equal(documentStatusCode(302),"browser-document-status");
  assert.equal(blockedRequestCode(event(PREVIEW+"/company/profile#stock")),"browser-profile-fragment-blocked");
  assert.equal(blockedRequestCode(event(PREVIEW+"/network?error=private")),"browser-network-document-blocked");
  assert.equal(blockedRequestCode(event("https://example.test/secret?token=private")),"browser-foreign-origin-document");
  assert.equal(allowedRequest(event(PREVIEW+"/company/profile#stock"),"root",{armed:null,posts:0}),false);
  assert.equal(allowedRequest(event(PREVIEW+"/network?error=private"),"root",{armed:null,posts:0}),false);
});
test("canonical profile document and actual Stock navigation, marker and panel required",async()=>{
  let location=PREVIEW+"/company/profile",clicked=false,imported=false;
  const frame={},state={blocked:false},trace=[];
  const panel={waitFor:async()=>{assert.equal(imported,true);}};
  const manager={waitFor:async()=>{assert.equal(clicked,true);},getByTestId(id){
    if(id==="stock-unavailable")return {count:async()=>0};
    if(id==="stock-import-open")return {isEnabled:async()=>true,click:async()=>{imported=true;}};
    assert.equal(id,"stock-import-panel");return panel;
  }};
  const nav={getByRole(role,o){assert.equal(role,"link");assert.equal(o.name,"Stock e arrivi");return {click:async()=>{clicked=true;location+="#stock";}};},
    locator(selector){assert.equal(selector,'a[href="#stock"][aria-current="page"]');return {waitFor:async()=>{assert.equal(clicked,true);}};}};
  const workspace={waitFor:async()=>{},getByRole(role,o){assert.equal(role,"navigation");assert.equal(o.name,"Gestione azienda");return nav;},getByTestId(id){assert.equal(id,"network-stock-manager");return manager;}};
  const page={goto:async url=>{trace.push(url);return {status:()=>200,url:()=>url,headers:()=>({"content-type":"text/html; charset=utf-8"}),request:()=>({method:()=>"GET",isNavigationRequest:()=>true,frame:()=>frame}),text:async()=>'<html data-dpl-id="'+DEPLOYMENT+'">'};},
    url:()=>location,mainFrame:()=>frame,locator:()=>({getAttribute:async()=>"it"}),getByTestId(id){assert.equal(id,"company-workspace");return workspace;},
    waitForURL:async test=>assert.ok(test(new URL(location)))};
  assert.deepEqual(await openStock(page,state),{manager,panel});
  assert.deepEqual(trace,[PREVIEW+"/company/profile"]);
  const bad={...page,goto:async()=>({status:()=>500})};
  await assert.rejects(openStock(bad,state),e=>publicFailureCode(e)==="browser-document-5xx");
});
test("real-profile reader contract distinguishes each failed RPC",async()=>{
  const f={org:"org",company:"company"},names=[];
  const data={
    p3_7_managed_profile_state:{organization_id:"org",company:{id:"company",publication_status:"pending_review"},completeness:{sections:{}},roles:[],subtypes:[],products:[],facilities:[],markets:[],certifications:[],taxonomy:{roles:[],subtypes:[],products:[],capabilities:[],markets:[],certifications:[]}},
    p3_7d_managed_identity_contacts:{contacts:[]},
    p3_7e_managed_product_scope:{standard_scopes:[],grade_scopes:[],dimension_scopes:[],taxonomy:{standards:[],grades:[]}}
  };
  const make=bad=>({rpc:async(name,args)=>{names.push(name);assert.deepEqual(args,{p_network_company_id:"company"});return name===bad?{error:{message:"secret"}}:{data:data[name]};}});
  await verifyProfileReads(make(null),f);
  assert.deepEqual(names,Object.keys(data));
  for(const [name,code] of [["p3_7_managed_profile_state","browser-profile-rpc-state"],["p3_7d_managed_identity_contacts","browser-profile-rpc-identity"],["p3_7e_managed_product_scope","browser-profile-rpc-scope"]])
    await assert.rejects(verifyProfileReads(make(name),f),e=>publicFailureCode(e)===code);
});

test("optional missing catalogue status read is cancelled locally; no write, foreign scope or route allowed",()=>{
  const company="12345678-1234-4234-8234-123456789abc";
  const state={blocked:false,stockActive:true,catalogStatusMissing:true,fixtureCompany:company,catalogAborted:0,armed:null,posts:0};
  const url="https://lwrrrphakpbjhbzljqhn.supabase.co/rest/v1/rpc/netproducers1_b3c2_catalog_submission";
  const body={p_operation:"status",p_payload:{company_id:company}};
  const request=(v=body,over={})=>({...event(url,"POST",{"Content-Type":"application/json"},{resourceType:"Fetch"}),request:{url,method:"POST",headers:{"Content-Type":"application/json"},postData:JSON.stringify(v)},...over});
  const valid=request();
  assert.equal(catalogStatusDecision(valid,"root",state),"abort");
  assert.equal(allowedRequest(valid,"root",state),false,"must never continue to Supabase");
  const encoded={...valid,request:{...valid.request,postData:undefined,postDataEntries:[{bytes:Buffer.from(JSON.stringify(body)).toString("base64")}]}};
  assert.equal(catalogStatusDecision(encoded,"root",state),"abort");
  for(const payload of [{...body,p_operation:"withdraw"},{...body,p_operation:"submit"},{...body,p_payload:{company_id:"other"}},{...body,p_payload:{company_id:company,catalog_id:"extra"}},{...body,extra:true}])
    assert.equal(catalogStatusDecision(request(payload),"root",state),"invalid");
  for(const patch of [{stockActive:false},{catalogStatusMissing:false},{blocked:true},{fixtureCompany:null}])
    assert.equal(catalogStatusDecision(valid,"root",{...state,...patch}),"invalid");
  assert.equal(catalogStatusDecision(valid,"root",{...state,catalogAborted:8}),"limit");
  assert.equal(catalogStatusDecision({...valid,frameId:"foreign"},"root",state),"invalid");
  assert.equal(catalogStatusDecision({...valid,redirectedRequestId:"x"},"root",state),"invalid");
  assert.equal(catalogStatusDecision({...valid,request:{...valid.request,url:url+"?extra=1"}},"root",state),"invalid");
  assert.equal(catalogStatusDecision({...valid,request:{...valid.request,postData:undefined}},"root",state),"invalid");
  assert.equal(catalogStatusDecision({...valid,request:{...valid.request,headers:{"Content-Type":"application/json","x-vercel-protection-bypass":"dummy"}}},"root",state),"invalid");
  const prod={...valid,request:{...valid.request,url:"https://ecrafjdummcdfycznitx.supabase.co/rest/v1/rpc/netproducers1_b3c2_catalog_submission"}};
  assert.equal(catalogStatusDecision(prod,"root",state),"unrelated");
  assert.equal(allowedRequest(prod,"root",state),false);
  assert.equal(blockedRequestCode(prod),"browser-foreign-origin-write");
});

test("direct Stock login uses only the source-supported next query and rejects dashboard detours",()=>{
  assert.equal(DIRECT_LOGIN,"/login?next=%2Fcompany%2Fprofile");
  const url=PREVIEW+DIRECT_LOGIN;
  const state={directLogin:true,armed:"/login",posts:0};
  assert.equal(directLoginQuery(new URL(url)),true);
  assert.equal(allowedRequest(event(url),"root",state),true);
  for(const path of ["/dashboard","/login","/login?next=/dashboard","/login?next=https://example.test","/login?next=/company/profile&extra=1","/login?next=/company/profile&next=/company/profile","/company/profile?unexpected=1"]){
    assert.equal(allowedRequest(event(PREVIEW+path),"root",state),false,path);
  }
  assert.equal(allowedRequest(event(PREVIEW+"/dashboard","POST",{"next-action":"abc"}),"root",state),false);
  assert.equal(blockedRequestCode(event(PREVIEW+"/dashboard")),"browser-dashboard-detour");
  assert.equal(blockedRequestCode(event(PREVIEW+"/dashboard","POST",{"next-action":"abc"})),"browser-dashboard-post");
  assert.equal(allowedRequest(event(url,"POST",{"next-action":"abc"}),"root",state),true);
  assert.equal(allowedRequest(event(url,"POST",{"next-action":"abc"}),"root",state),false);
  const post=event(PREVIEW+"/company/profile","POST",{"next-action":"abc"},{resourceType:"Fetch"});
  assert.equal(blockedRequestCode(post),"browser-profile-action-unarmed");
});
test("notification polling is locally cancelled only for the exact synthetic organization and read parameters",()=>{
  const org="12345678-1234-4234-8234-123456789abc";
  const state={directLogin:true,stockActive:true,blocked:false,fixtureOrg:org,notificationAborted:0,armed:null,posts:0};
  const url="https://lwrrrphakpbjhbzljqhn.supabase.co/rest/v1/rpc/nc31_workspace_notifications_read";
  const payload={p_organization_id:org,p_filter:"all",p_limit:5,p_offset:0};
  const req=(body=payload)=>({...event(url,"POST",{"content-type":"application/json"},{resourceType:"Fetch"}),request:{url,method:"POST",headers:{"content-type":"application/json"},postData:JSON.stringify(body)}});
  const valid=req();
  assert.equal(notificationStatusDecision(valid,"root",state),"abort");
  assert.equal(allowedRequest(valid,"root",state),false);
  for(const body of [{...payload,p_organization_id:"wrong"},{...payload,p_limit:100},{...payload,p_offset:1},{...payload,p_filter:"unread"},{...payload,extra:true}])
    assert.equal(notificationStatusDecision(req(body),"root",state),"invalid");
  assert.equal(notificationStatusDecision(valid,"root",{...state,notificationAborted:8}),"limit");
  assert.equal(notificationStatusDecision(valid,"root",{...state,directLogin:false}),"invalid");
  assert.equal(notificationStatusDecision(valid,"root",{...state,stockActive:false}),"invalid");
  assert.equal(notificationStatusDecision({...valid,frameId:"foreign"},"root",state),"invalid");
  assert.equal(notificationStatusDecision({...valid,redirectedRequestId:"x"},"root",state),"invalid");
  const write={...valid,request:{...valid.request,url:url.replace("_read","_mark_read")}};
  assert.equal(notificationStatusDecision(write,"root",state),"unrelated");
  assert.equal(allowedRequest(write,"root",state),false);
  const prod={...valid,request:{...valid.request,url:url.replace("lwrrrphakpbjhbzljqhn","ecrafjdummcdfycznitx")}};
  assert.equal(notificationStatusDecision(prod,"root",state),"unrelated");
  assert.equal(allowedRequest(prod,"root",state),false);
});
