import test from "node:test";
import assert from "node:assert/strict";
import {PREVIEW,DEPLOYMENT,allowedRequest,exactDocument,validCookieRedirect,stockScope,archiveArgs} from "./stock-c62b-hosted-browser.mjs";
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
