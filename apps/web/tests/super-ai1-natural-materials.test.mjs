import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import ts from "typescript";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const lib=n=>ts.transpileModule(read("../lib/"+n+".ts"),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const url=s=>"data:text/javascript;base64,"+Buffer.from(s).toString("base64");
const compile=(n,deps={})=>url(Object.entries(deps).reduce((s,[k,v])=>s.replace(JSON.stringify(k),JSON.stringify(v)),lib(n)));
const parser=compile("rfq-ai-v1-text");
const {extractV1RfqText:extract}=await import(parser);
const {isNewRfqMaterialRequest:isNew,appendRfqTextProposals:append}=await import(compile("rfq-ai-conversation-intent",{"@/lib/rfq-ai-v1-text":parser}));
const docs=compile("buyer-distinta-documents");
const buyer=compile("buyer-distinta",{"@/lib/buyer-distinta-documents":docs});
const mass=compile("international-tube-mass");
const guidance=compile("buyer-tube-guidance",{"@/lib/international-tube-mass":mass});
const {makeRfqAiIntakeBatch,normalizeRfqAiCandidate}=await import(compile("rfq-ai-intake-contract",{"@/lib/buyer-distinta":buyer,"@/lib/buyer-tube-guidance":guidance}));
const {calculateBuyerDistintaLine}=await import(buyer);
const correction=compile("commercial-rfq-line-correction");
const {nextRfqReviewQuestion:question,canConfirmRfqAiCandidate:ready}=await import(compile("rfq-ai-conversational-review",{"@/lib/buyer-distinta":buyer,"@/lib/commercial-rfq-line-correction":correction}));
function result(input,sourceId){
  const x=extract(input);
  const batch=makeRfqAiIntakeBatch({sourceId,channel:"free_text"},"buyer_request",x.rows);
  return {candidates:batch.candidates,rawById:Object.fromEntries(x.rows.map(row=>[row.candidateId,row.raw])),warnings:x.warnings};
}
test("A.6.5 founder shorthand: 500 metres CHS OD 323.9 wall 10 S355, no invented standard or bar length",()=>{
  const text="500 m di 323,9x10 s355";
  const x=result(text,"text:short");
  const row=x.candidates[0],raw=x.rawById[row.candidateId];
  assert.equal(x.candidates.length,1);
  assert.equal(raw.sourceText,text);assert.equal(raw.outerDiameterMm,"323,9");assert.equal(raw.thicknessMm,"10");
  assert.equal(raw.widthMm,null);assert.equal(raw.heightMm,null);
  assert.equal(raw.quantity,"500");assert.equal(raw.quantityUnit,"M");
  assert.equal(raw.standard,"");assert.equal(raw.grade,"S355");assert.equal(raw.lengthMm,null);
  assert.equal(row.proposedLine.description,"Tubo tondo Ø 323,9 × 10 mm");
  assert.equal(row.proposedLine.quantityMode,"meters");assert.equal(row.proposedLine.grade,"S355");
  assert.equal(ready(row),false);assert.equal(row.approvalState,"pending_human_review");
  assert.equal(calculateBuyerDistintaLine(row.proposedLine).meters,500);
  assert.equal(calculateBuyerDistintaLine(row.proposedLine).tonnes,null);
  assert.equal(question(x.candidates,x.rawById).field,"standard");
  const completed=normalizeRfqAiCandidate(row.source,row.candidateId,row.locator,row.sourceIntent,{...raw,standard:"EN 10219"});
  assert.equal(completed.proposedLine.grade,"S355");assert.equal(ready(completed),true);
  assert.ok(calculateBuyerDistintaLine(completed.proposedLine).tonnes>0);
});
test("A.6.5 bounded natural variations, no unsupported sections or mixed actions",()=>{
  for(const s of ["500m 323.9×10 S355","mi servono 500 metri di 323,9x10 S355","aggiungi 500 m di tubo 323,9x10 s355","500 m di 323,9x10 s355 EN 10219","500 m di 323,9x10 S355; 40 barre quadro 100x100x5 S355J2H da 12 m EN 10219"])
    assert.equal(isNew(s),true,s);
  for(const s of ["323,9x10 s355","500 m di 100x100x5","500 m di 20x10 S355","500 m di 323,9x10 S355 invia","500 m di 323,9x10 S355 e manda RFQ","500 di 323,9x10 S355","500 m di 323,9x10 S355 EN 10219 EN 10210","riga 1: 500 m","355","10219"])
    assert.equal(isNew(s),false,s);
});
test("A.6.5 append while a proposal is pending preserves original human evidence, source and units",()=>{
  const old=result("40 barre quadro 100x100x5 S355J2H da 12 m EN 10219","text:first");
  const first=old.candidates[0],id=first.candidateId;
  old.candidates[0]={...first,evidence:{...first.evidence,grade:{origin:"human",locator:first.locator,rawValue:"S355J2H"}}};
  const incoming=result("500 m di 323,9x10 s355","text:second");
  assert.equal(incoming.candidates[0].candidateId,id,"parser identifiers are batch-local");
  const merged=append(old,incoming,2);
  assert.equal(merged.candidates.length,2);
  assert.equal(merged.candidates[0],old.candidates[0]);
  assert.equal(merged.rawById[id],old.rawById[id]);
  const next=merged.candidates[1];assert.notEqual(next.candidateId,id);
  assert.equal(next.proposedLine.id,next.candidateId);
  assert.equal(next.source.sourceId,"text:second");
  assert.equal(merged.rawById[next.candidateId].quantity,"500");
  assert.equal(next.approvalState,"pending_human_review");assert.equal(ready(next),false);
  assert.equal(append(merged,incoming,2),null,"no duplicate local batch key");
  assert.equal(append(old,{...incoming,candidates:[{...incoming.candidates[0],sourceIntent:"supplier_quote"}]},3),null);
  assert.equal(old.candidates.length,1);
});
test("A.6.5 new requests go through authorised intake; one reviewer retains prior state",()=>{
  const intake=read("../components/rfq-ai-intake-ux.tsx"),review=read("../components/rfq-ai-text-review.tsx");
  assert.match(intake,/const appendTo=focused&&industrialDialog&&textResult&&!contextual&&isNewRfqMaterialRequest\(submitted\)/);
  assert.match(intake,/if \(textResult && focused && !appendTo\)/);
  assert.match(intake,/if\(!appendTo\)\{setTextResult\(null\);onPreviewChange\?\.\(null\);\}/);
  assert.match(intake,/await analyzeRfqAiFreeText\(submitted\)/);
  assert.match(intake,/appendRfqTextProposals\(appendTo,response.result,version\)/);
  assert.match(review,/const busy=externalBusy\|\|\(conversational&&appended.length>0\)/);
  assert.match(review,/setCandidates\(current=>\[\.\.\.current,\.\.\.additions\.filter/);
  assert.match(review,/approved\.some\(row=>!canConfirm\(row\)\)/);
  assert.match(intake,/if \(!onInsertTextLines\(items\)\) return false/);
  assert.doesNotMatch(intake,/analyzeRfqAiFreeText\((?:conversationTurns|history|messages)/);
});

test("A.6.5 keeps decimal quantities before full unit names and separates adjacent items",()=>{
  const square="12,5 metri di tubo quadro 100x100x5 S355J2H EN 10219";
  const round="1,25 tonnellate di tubo tondo Ø 323,9x10 S355 EN 10219";
  for(const text of [square,round,"Mi servono "+square,"Aggiungi anche "+round]){
    assert.equal(isNew(text),true,text);
    const x=result(text,"text:decimal"),row=x.candidates[0];
    assert.equal(x.candidates.length,1);
    assert.equal(x.rawById[row.candidateId].sourceText,text);
    assert.equal(row.approvalState,"pending_human_review");
    const line=calculateBuyerDistintaLine(row.proposedLine);
    if(text.endsWith(square))assert.equal(line.meters,12.5);
    else assert.equal(line.tonnes,1.25);
  }
  for(const separator of [", ",",","; "," e ","\n"]){
    const x=extract(square+separator+round);
    assert.deepEqual(x.rows.map(r=>[r.raw.sourceText,r.raw.quantity,r.raw.quantityUnit,r.locator.line]),
      [[square,"12,5","M",1],[round,"1,25","T",separator==="\n"?2:1]]);
  }
  for(const prefix of ["12,500 metri","12, 5 metri","12;5 metri","1,5 barre","1,5,2 metri"]){
    assert.equal(isNew(prefix+" di tubo quadro 100x100x5 S355J2H EN 10219"),false,prefix);
  }
  assert.equal(isNew(square+" e invia RFQ"),false);
});

test("A.6.5 does not turn thousands into fractions when passing a reviewed quantity to the bill",()=>{
  for(const [amount,unit,mode,expected] of [
    ["10000","metri","meters",10000],
    ["10250,25","metri","meters",10250.25],
    ["125000","barre","bars",125000],
    ["12500,5","tonnellate","tonnes",12500.5],
  ]){
    const text=amount+" "+unit+" di tubo quadro 100x100x5 S355J2H EN 10219"+(mode==="bars"?" da 3 m":"");
    const x=result(text,"text:large"),row=x.candidates[0];
    assert.equal(x.rawById[row.candidateId].quantity,amount);
    assert.equal(row.proposedLine.quantity,amount);
    const line=calculateBuyerDistintaLine(row.proposedLine);
    assert.equal(line.quantityMode,mode);
    assert.equal(line.quantity,expected);
    if(mode==="tonnes")assert.equal(line.tonnes,expected);
    else assert.equal(line.meters,expected*(mode==="bars"?3:1));
    assert.equal(ready(row),true);
    assert.equal(row.approvalState,"pending_human_review");
  }
  for(const input of ["10.000","10,000"])
    assert.equal(isNew(input+" metri di tubo quadro 100x100x5 S355J2H EN 10219"),false);
});
