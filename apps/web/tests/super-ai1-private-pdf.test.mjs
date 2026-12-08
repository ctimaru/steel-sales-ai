import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import test from "node:test";
import ts from "typescript";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const transpile=p=>ts.transpileModule(read(p),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText.replace(/^import .*$/gm,"").replace(/^export /gm,"");
const buyer=new Function(transpile("../lib/buyer-distinta.ts")+"\nreturn {calculateBuyerDistintaLine};")();
const section=new Function(transpile("../lib/international-tube-mass.ts")+"\nreturn calculateTubeSection;")();
const guided=new Function("calculateTubeSection",transpile("../lib/buyer-tube-guidance.ts")+"\nreturn {guidedTubeMassKgM};")(section);
const engine=new Function("calculateBuyerDistintaLine","guidedTubeMassKgM",transpile("../lib/rfq-ai-intake-contract.ts")+"\nreturn {makeRfqAiIntakeBatch};")(buyer.calculateBuyerDistintaLine,guided.guidedTubeMassKgM);
const adapter=new Function("makeRfqAiIntakeBatch",transpile("../lib/rfq-ai-parser-v4-adapter.ts")+"\nreturn {makeRfqAiBatchFromParserV4,mapParserV4Observation};")(engine.makeRfqAiIntakeBatch);
const prepare=new Function("makeRfqAiBatchFromParserV4",transpile("../lib/super-ai1-private-document.ts")+"\nreturn preparePrivateDocumentIntake;")(adapter.makeRfqAiBatchFromParserV4);
const path="../app/(italian)/(workspace)/rfq-hub/distinta/private-pdf-actions.ts";
const scope={organizationId:"00000000-0000-4000-8000-000000000001",userId:"00000000-0000-4000-8000-000000000002"};
const pilotAllowed=new Function(transpile("../lib/super-ai1-private-pdf-pilot.ts")+"\nreturn privatePdfPilotAllowed;")();
const cfg={env:{NEXT_PUBLIC_SUPER_AI1_PRIVATE_PDF_ENABLED:"1",NEXT_PUBLIC_SUPABASE_URL:"http://127.0.0.1:54321",SUPER_AI1_PRIVATE_PDF_PILOT_ACTORS:scope.organizationId+":"+scope.userId,SUPER_AI1_PRIVATE_PDF_ENABLED:"1",SUPER_AI1_PRIVATE_PDF_TOKEN:"x".repeat(40),SUPER_AI1_PRIVATE_PDF_WORKER_URL:"https://worker.example.test/"}};
const bytes=Buffer.from("%PDF-1.7\nsynthetic transport fixture");
const digest=b=>createHash("sha256").update(b).digest("hex");
const form=(data=bytes,confirmed=true,name="request.pdf")=>{const f=new FormData();f.set("file",new File([data],name,{type:"application/pdf"}));if(confirmed)f.set("buyerRequest","yes");return f;};
const make=(response,config=cfg,auth=async()=>scope)=>{
  const calls=[];
  const fn=new Function("createHash","randomUUID","requireWorkspaceWriteRole","privatePdfPilotAllowed","preparePrivateDocumentIntake","mapParserV4Observation","fetch","process",transpile(path)+"\nreturn analyzePrivatePdf;")(
    createHash,randomUUID,auth,(s)=>pilotAllowed(s,config.env),prepare,adapter.mapParserV4Observation,
    async (url,opt)=>{calls.push({url:String(url),opt});return new Response(JSON.stringify(response),{status:200});},config);
  return {fn,calls};
};
const observation={source_text:"Richiesta 40 pz tubo 200x100x6 S355J2H EN 10219 lunghezza 12 m",width_mm:200,height_mm:100,thickness_mm:6,standard:"EN 10219",grade:"S355J2H",quantity:40,quantity_unit:"PZ",length_mm:12000,item_role:"requested",confidence:0.98,metadata:{parser_contract_version:"v4",validation:{status:"valid"}}};
const payload=(data=bytes)=>({contract:"super-ai1-private-pdf-worker-v1",status:"ready",documentSha256:digest(data),rows:[{observation,locator:{kind:"pdf_page",page:1}}]});
test("disabled or unauthenticated route never sends private bytes",async()=>{
  const disabled=make(payload(),{env:{}});
  assert.equal((await disabled.fn(form())).ok,false);assert.equal(disabled.calls.length,0);
  const denied=make(payload(),cfg,async()=>{throw Error("denied");});
  await assert.rejects(denied.fn(form()),/denied/);assert.equal(denied.calls.length,0);
});
test("invalid MIME content, size, no consent and wrong endpoint fail before transfer",async()=>{
  for(const f of [form(bytes,false),form(bytes,true,"request.exe"),form(Buffer.alloc(512*1024+1)),form(Buffer.from("not pdf"))]){
    const m=make(payload());assert.equal((await m.fn(f)).ok,false);assert.equal(m.calls.length,0);
  }
  for(const url of ["http://worker.example.test/","https://user:pass@worker.example.test/","https://worker.example.test/path"]){
    const m=make(payload(),{env:{...cfg.env,SUPER_AI1_PRIVATE_PDF_WORKER_URL:url}});
    assert.equal((await m.fn(form())).ok,false);assert.equal(m.calls.length,0);
  }
});
test("trusted worker digest and actual page bind private review; no automatic insert",async()=>{
  const m=make(payload());const r=await m.fn(form());
  assert.equal(r.ok,true);
  assert.equal(r.result.candidates[0].approvalState,"pending_human_review");
  assert.equal(r.result.candidates[0].source.channel,"uploaded_file");
  assert.equal(r.result.candidates[0].source.sha256,digest(bytes));
  assert.deepEqual(r.result.candidates[0].locator,{kind:"pdf_page",page:1});
  assert.equal(buyer.calculateBuyerDistintaLine(r.result.candidates[0].proposedLine).meters,480);
  assert.equal(m.calls[0].url,"https://worker.example.test/v1/super-ai1/private-pdf/preview");
  assert.equal(m.calls[0].opt.redirect,"error");
  assert.equal(m.calls[0].opt.headers["content-type"],"application/pdf");
  assert.deepEqual(Buffer.from(m.calls[0].opt.body),bytes);
  assert.equal((await m.fn(form())).ok,false);assert.equal(m.calls.length,1);
});
test("tampered digest, ambiguous rows and invented provenance return no draft",async()=>{
  for(const response of [{...payload(),documentSha256:"b".repeat(64)},{...payload(),status:"manual_review"},{...payload(),rows:[{observation:{...observation,item_role:"offered"},locator:{kind:"pdf_page",page:1}}]},{...payload(),rows:[{observation,locator:{kind:"pdf_page",page:16}}]}]){
    const m=make(response);const r=await m.fn(form());assert.equal(r.ok,false);assert.equal("result" in r,false);
  }
});
test("actual PDF bytes parsed by worker enter canonical review",{skip:!process.env.SSS_C3_PDF_FIXTURE},async()=>{
  const f=JSON.parse(readFileSync(process.env.SSS_C3_PDF_FIXTURE,"utf8"));
  const data=Buffer.from(f.base64,"base64"),m=make(f.result);
  const r=await m.fn(form(data));assert.equal(r.ok,true);
  const c=r.result.candidates[0];
  assert.equal(c.approvalState,"pending_human_review");
  assert.equal(c.proposedLine.quantity,"40");assert.equal(c.proposedLine.barLengthM,"12");
  assert.equal(buyer.calculateBuyerDistintaLine(c.proposedLine).meters,480);
});
test("single existing Distinta chat mounts feature-gated upload and existing review",()=>{
  const chooser=read("../components/rfq-ai-intake-ux.tsx"),box=read("../components/distinta-smart-box.tsx"),input=read("../components/super-ai1-private-pdf-input.tsx"),shell=read("../components/commercial-ai-native-shell.tsx");
  assert.match(chooser,/documentInput: <SuperAi1PrivatePdfInput/);
  assert.match(chooser,/setTextResult\(result\)/);assert.match(chooser,/<RfqAiTextReview/);
  assert.match(box,/ai\.documentInput/);assert.match(input,/NEXT_PUBLIC_SUPER_AI1_PRIVATE_PDF_ENABLED/);
  assert.match(input,/buyerRequest/);assert.match(shell,/newRequestHref\(\) \+ "#commercial-ai-intake"/);
  assert.doesNotMatch(read(path),/\b(?:saveBuyerDistinta|createBuyerRfqCampaign|sendRfq|upload_private_object|ingest_knowledge_upload)\b/);
  for(const [name,source] of [["chooser.tsx",chooser],["box.tsx",box],["input.tsx",input],["shell.tsx",shell]]) {
    const ast=ts.createSourceFile(name,source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
    assert.deepEqual(ast.parseDiagnostics,[],name);
  }
});

test("pilot authority requires exact actor pair, preview/staging DB and server flag",async()=>{
  for(const env of [
    {...cfg.env,VERCEL_ENV:"production"},
    {...cfg.env,NEXT_PUBLIC_SUPABASE_URL:"https://ecrafjdummcdfycznitx.supabase.co"},
    {...cfg.env,SUPER_AI1_PRIVATE_PDF_PILOT_ACTORS:""},
    {...cfg.env,SUPER_AI1_PRIVATE_PDF_PILOT_ACTORS:cfg.env.SUPER_AI1_PRIVATE_PDF_PILOT_ACTORS+",invalid"},
    {...cfg.env,NEXT_PUBLIC_SUPER_AI1_PRIVATE_PDF_ENABLED:"0"}
  ]){
    const m=make(payload(),{env});assert.equal((await m.fn(form())).ok,false);assert.equal(m.calls.length,0);
  }
  for(const actor of [{...scope,userId:"00000000-0000-0000-0000-000000000099"},{...scope,organizationId:"00000000-0000-0000-0000-000000000099"}]){
    const m=make(payload(),cfg,async()=>actor);assert.equal((await m.fn(form())).ok,false);assert.equal(m.calls.length,0);
  }
  assert.equal(pilotAllowed(scope,{...cfg.env,VERCEL_ENV:"preview",NEXT_PUBLIC_SUPABASE_URL:"https://lwrrrphakpbjhbzljqhn.supabase.co"}),true);
});
