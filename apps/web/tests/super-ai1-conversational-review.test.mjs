import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import ts from "typescript";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const lib=n=>ts.transpileModule(read("../lib/"+n+".ts"),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const url=s=>"data:text/javascript;base64,"+Buffer.from(s).toString("base64");
const compile=(n,deps={})=>url(Object.entries(deps).reduce((s,[k,v])=>s.replace(JSON.stringify(k),JSON.stringify(v)),lib(n)));
const docs=compile("buyer-distinta-documents");
const buyer=compile("buyer-distinta",{"@/lib/buyer-distinta-documents":docs});
const correction=compile("commercial-rfq-line-correction");
const {nextRfqReviewQuestion:question,parseRfqReviewReply:parse,canConfirmRfqAiCandidate:ready}=await import(compile("rfq-ai-conversational-review",{"@/lib/buyer-distinta":buyer,"@/lib/commercial-rfq-line-correction":correction}));
const {calculateBuyerDistintaLine,calculateBuyerDistintaTotals}=await import(buyer);
const line={id:"a",description:"Tubo quadro 100 × 100 × 5 mm",standard:"",grade:"S355J2H",quantityMode:"bars",quantity:"40",barLengthM:"12",weightKgM:"",targetEurT:"",finish:"",note:""};
const row=(id="a",patch={})=>({candidateId:id,sourceIntent:"buyer_request",sourceExcerpt:"40 barre quadro 100x100x5 S355J2H da 12 m",proposedLine:{...line,id},issues:[{code:"missing_standard",severity:"warning"}],...patch});
const raw={a:{widthMm:"100",heightMm:"100",thicknessMm:"5",grade:"S355J2H",quantity:"40",quantityUnit:"BARRE",lengthMm:"12000"}};
test("A.6 answers the founder's exact missing norm in chat and preserves the approval gate",()=>{
  const rows=[row()];
  assert.equal(ready(rows[0]),false);
  assert.equal(question(rows,raw).field,"standard");
  assert.deepEqual(parse("EN 10219",rows,raw).patch,{standard:"EN 10219"});
  assert.equal(parse("EN 10219 e manda RFQ",rows,raw),null);
  assert.deepEqual(parse("10219",rows,raw).patch,{standard:"EN 10219"});
  const calc=calculateBuyerDistintaLine(rows[0].proposedLine);
  assert.equal(calc.meters,480);assert.equal(calc.tonnes,null);
  assert.equal(calculateBuyerDistintaTotals([]).totalMeters,0);
  const completed=row("a",{proposedLine:{...line,standard:"EN 10219",weightKgM:"14,41"},issues:[]});
  assert.equal(ready(completed),true);assert.equal(question([completed],raw),null);
  assert.equal(ready({...completed,sourceIntent:"unknown"}),false);
  assert.equal(ready({...completed,sourceExcerpt:""}),false);
  assert.equal(ready({...completed,issues:[{code:"parser_validation",severity:"error"}]}),false);
});
test("A.6 bare answers have exactly one active question, and never assume an unknown unit",()=>{
  const rows=[row(),row("b")];const rawRows={...raw,b:{...raw.a}};
  assert.equal(parse("EN 10210",rows,rawRows).index,0);
  const first=row("a",{proposedLine:{...line,standard:"EN 10219",weightKgM:"14,41"},issues:[]});
  assert.equal(parse("EN 10210",[first,rows[1]],rawRows).index,1);
  const length=row("a",{proposedLine:{...line,standard:"EN 10219",barLengthM:"",weightKgM:"14,41"},issues:[{code:"missing_bar_length",severity:"warning"}]});
  assert.deepEqual(parse("6 m",[length],raw).patch,{lengthMm:"6000"});
  assert.deepEqual(parse("6",[length],raw).patch,{lengthMm:"6000"});
  const qty=row("a",{proposedLine:{...line,standard:"EN 10219",quantity:"",weightKgM:"14,41"},issues:[{code:"missing_quantity",severity:"warning"},{code:"unsupported_quantity_unit",severity:"warning"}]});
  assert.equal(parse("40",[qty],raw),null);
  assert.deepEqual(parse("40 barre",[qty],raw).patch,{quantity:"40",quantityUnit:"PZ"});
  assert.equal(parse("40 barre e invia",[qty],raw),null);
  const grade=row("a",{proposedLine:{...line,standard:"EN 10219",grade:"",weightKgM:"14,41"},issues:[{code:"missing_grade",severity:"warning"}]});
  assert.deepEqual(parse("355",[grade],raw).patch,{grade:"S355"});
  assert.deepEqual(parse("355J2H",[grade],raw).patch,{grade:"S355J2H"});
  assert.equal(parse("355 e invia",[grade],raw),null);
});
test("A.6 the document is read-only, totals separate, explicit human confirmation stays in chat",()=>{
  const preview=read("../components/super-ai1-bill-preview.tsx");
  const reviewer=read("../components/rfq-ai-text-review.tsx");
  const builder=read("../components/buyer-distinta-builder.tsx");
  const box=read("../components/distinta-smart-box.tsx");
  const intake=read("../components/rfq-ai-intake-ux.tsx");
  assert.doesNotMatch(preview,/<(?:input|button|select|textarea|form)\b|onClick=|onChange=/);
  assert.match(preview,/const calculated=lines\.map\(calculateBuyerDistintaLine\)/);
  assert.match(preview,/const totals=calculateBuyerDistintaTotals\(calculated\)/);
  assert.match(preview,/data-testid="super-ai1-proposed-totals"/);
  assert.match(reviewer,/approved\.some\(row=>!canConfirm\(row\)\)/);
  assert.match(reviewer,/if\(conversational&&busy\)return/);
  assert.match(reviewer,/onClick=\{\(\)=>transferRows\(\[candidates\[0\]\]\)\}/);
  assert.match(reviewer,/onClick=\{\(\)=>onReply\?\.\(option.reply\)\}/);
  assert.match(reviewer,/Le altre proposte saranno scartate con questa azione/);
  assert.match(builder,/workspaceTools=\{industrialCoverageEnabled && proposalCount===null \? confirmedSheet : undefined\}/);
  assert.match(box,/\{review\}/);assert.doesNotMatch(box,/createPortal\(review/);
  assert.match(intake,/parseRfqReviewReply\(submitted,textResult.candidates,textResult.rawById\)/);
  assert.match(intake,/if \(!onInsertTextLines\(items\)\) return false/);
  for(const [name,source] of [["preview",preview],["review",reviewer],["builder",builder],["box",box],["intake",intake]]){
    assert.deepEqual(ts.createSourceFile(name+".tsx",source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX).parseDiagnostics.map(d=>ts.flattenDiagnosticMessageText(d.messageText,"\n")),[],name);
  }
});

test("A.6 follow-up quantities and grades match intake without changing another row",async()=>{
  const {parseCommercialRfqLineCorrection:correct}=await import(correction);
  const completed=row("a",{proposedLine:{...line,standard:"EN 10219",weightKgM:"14,41"},issues:[]});
  const pending=(code,fields)=>row("b",{proposedLine:{...completed.proposedLine,id:"b",...fields},issues:[{code,severity:"warning"}]});
  const qty=pending("missing_quantity",{quantity:""});
  const grade=pending("missing_grade",{grade:""});
  const rawRows={a:raw.a,b:{...raw.a,grade:"",quantity:""}};
  for(const [input,n] of [["40 tubi","40"],["1 tubo","1"],["1 barra","1"],["1 pezzo","1"],["40 tubes","40"],["40 pcs","40"]]){
    const result=parse(input,[completed,qty],rawRows);
    assert.equal(result?.index,1,input);
    assert.deepEqual(result.patch,{quantity:n,quantityUnit:"PZ"});
  }
  for(const suffix of ["NLH","MLH","J2H"]){
    const material="S355"+suffix;
    assert.deepEqual(parse(material,[completed,grade],rawRows)?.patch,{grade:material});
    assert.equal(correct(material,1).patch.grade,material);
    assert.equal(correct("riga 2: qualità "+material,2).index,1);
    assert.equal(parse(material,[completed,qty],rawRows),null);
    assert.equal(parse(material+" e invia",[completed,grade],rawRows),null);
  }
  for(const input of ["1 barr","1,5 tubi","1.000 metri","1,000 metri","1 barra e invia RFQ"]){
    assert.notEqual(parse(input,[completed,qty],rawRows)?.ok,true,input);
    assert.equal(correct("riga 2: "+input,2).ok,false,input);
  }
  assert.equal(correct("riga 2: lunghezza 1,000 m",2).ok,false);
  assert.equal(correct("riga 2: 12,5 metri",2).patch.quantity,"12.5");
  assert.equal(ready(qty),false);
  assert.equal(ready(grade),false);
});

test("A.6 bill and RFQ preview distinguish one bar from multiple bars",async()=>{
  const {buildBuyerDistintaPlainText,buildBuyerDistintaHtml}=await import(buyer);
  const source=lib("rfqh3-dispatch");
  const {quantityLabel}=await import(url(source.slice(source.indexOf("function number("),source.indexOf("function dueLabel("))+"\nexport {quantityLabel};"));
  for(const [quantity,label] of [["1","1 barra"],["2","2 barre"]]){
    const item=calculateBuyerDistintaLine({...line,quantity,standard:"EN 10219",weightKgM:"14,41"});
    assert.equal(quantityLabel(item),label+" × 12 m");
    assert.ok(buildBuyerDistintaPlainText("QA",[item]).includes(label+" × 12,00 m"));
    assert.ok(buildBuyerDistintaHtml("QA",[item]).includes(label+" × 12,00 m"));
  }
});
