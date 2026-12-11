import test from "node:test";
import assert from "node:assert/strict";
import {PREVIEW,DEPLOYMENT,allowedRequest,exactDocument} from "./super-ai1-a45-hosted-preview.mjs";
test("exact protected origin and login-only mutation",()=>{
 for(const method of ["GET","HEAD"])assert.equal(allowedRequest(PREVIEW+"/rfq-hub/distinta",method),true);
 assert.equal(allowedRequest(PREVIEW+"/login","POST"),true);
 for(const p of ["/legal/accept","/rfq-hub","/register","/api/webhooks/resend","/forgot-password"])assert.equal(allowedRequest(PREVIEW+p,"POST"),false);
 assert.equal(allowedRequest(PREVIEW+"/api/maintenance","GET"),false);
 for(const u of ["https://smartsteelsales.com/login","https://other.vercel.app/login",PREVIEW+".evil.example/login",PREVIEW.replace("https:","http:")+"/login","not a URL"])assert.equal(allowedRequest(u,"GET"),false);
 for(const m of ["PUT","PATCH","DELETE","OPTIONS"])assert.equal(allowedRequest(PREVIEW+"/login",m),false);
});
test("deployment marker must identify exact qualified artifact",()=>{
 assert.equal(exactDocument('<html data-dpl-id="'+DEPLOYMENT+'">'),true);
 assert.equal(exactDocument('<html data-dpl-id="dpl_other">'),false);
 assert.equal(exactDocument("Vercel Authentication"),false);
});
