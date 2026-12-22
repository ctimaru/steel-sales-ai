import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import ts from "typescript";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const lib=n=>ts.transpileModule(read("../lib/"+n+".ts"),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const url=s=>"data:text/javascript;base64,"+Buffer.from(s).toString("base64");
const compile=(n,deps={})=>url(Object.entries(deps).reduce((s,[k,v])=>s.replace(JSON.stringify(k),JSON.stringify(v)),lib(n)));
const intent=compile("commercial-ai-native-intent");
const agent=compile("super-ai1-agent-core",{"./commercial-ai-native-intent":intent});
const evidence=compile("super-ai1-industrial-evidence");
const docs=compile("buyer-distinta-documents");
const buyer=compile("buyer-distinta",{"@/lib/buyer-distinta-documents":docs});
const mass=compile("international-tube-mass");
const d1=compile("super-ai1-industrial-reasoning",{"./super-ai1-agent-core":agent,"./super-ai1-industrial-evidence":evidence,"./international-tube-mass":mass,"./buyer-distinta":buyer});
const d2=compile("super-ai1-multi-item-reasoning",{"./super-ai1-agent-core":agent,"./super-ai1-industrial-evidence":evidence,"./super-ai1-industrial-reasoning":d1});
const countries=compile("network-eu-countries");
const input=compile("super-ai1-chat-coverage-input",{"./super-ai1-industrial-evidence":evidence,"./super-ai1-industrial-reasoning":d1,"./network-eu-countries":countries,"./super-ai1-multi-item-reasoning":d2});
const {parseBillEditCommand:parse,proposeBillEdit:propose,billEditRevision:revision,billEditTotals:totals}=await import(compile("super-ai1-bill-edit",{"./buyer-distinta":buyer,"./super-ai1-chat-coverage-input":input,"./super-ai1-industrial-reasoning":d1}));
const row=(id,patch={})=>({id,description:"Tubo rettangolare 200 × 100 × 6 mm",standard:"EN 10219",grade:"S355J2H",quantityMode:"bars",quantity:"40",barLengthM:"6",weightKgM:"26,402",targetEurT:"900",finish:"Nero",note:"private note",...patch});
const lines=[row("A"),row("B",{description:"Tubo quadro 100 × 100 × 5 mm",grade:"S235JRH",quantity:"20",weightKgM:"14,41"})];
const plan=(message,rows=lines)=>propose(parse(message),rows,"it");
test("UX2.A.4 founder commands prepare a revision-bound draft with canonical quantities and weights",()=>{
 const original=JSON.stringify(lines);
 const q=plan("Porta la quantità del primo articolo a 80 barre");
 assert.equal(q.ok,true);assert.equal(q.review.rows[0].quantity,"80");assert.deepEqual(q.review.rows[1],lines[1]);
 assert.equal(q.review.after.totalMeters,600);assert.equal(q.review.revision,revision(lines,"it"));
 const wall=plan("Cambia lo spessore del secondo tubo a 8 mm");
 assert.equal(wall.ok,true);assert.match(wall.review.rows[1].description,/100 × 100 × 8 mm/);
 assert.ok(Number(wall.review.rows[1].weightKgM)>14.41);
 assert.deepEqual(wall.review.rows[0],lines[0]);assert.equal(wall.review.rows[1].grade,"S235JRH");
 const d=plan("Raddoppia tutte le quantità");
 assert.equal(d.ok,true);assert.deepEqual(d.review.rows.map(x=>x.quantity),["80","40"]);assert.equal(d.review.after.totalMeters,720);
 const remove=plan("Elimina il secondo articolo");
 assert.equal(remove.ok,true);assert.deepEqual(remove.review.rows,[lines[0]]);assert.equal(remove.review.after.totalMeters,240);
 assert.equal(plan("Elimina il primo articolo",[lines[0]]).review.rows.length,0);
 assert.deepEqual(parse("Quanto pesa adesso la distinta?"),{kind:"summary"});
 assert.equal(totals(lines).totalMeters,360);
 assert.equal(JSON.stringify(lines),original);
 assert.notEqual(q.review.revision,revision([row("A",{quantity:"41"}),lines[1]],"it"));
 assert.deepEqual(parse("Set the quantity of the first item to 80 bars"),parse("Porta la quantità del primo articolo a 80 barre"));
});
test("UX2.A.4 refuses ambiguous, invalid, foreign-unit or mixed-intent commands",()=>{
 for(const s of ["riga 2: 20 barre","elimina tutti gli articoli","raddoppia tutte le quantità e invia RFQ","cambia lo spessore a 8 mm","conferma modifica e invia RFQ","80 barre","elimina il secondo articolo e ordina"])assert.equal(parse(s),null,s);
 for(const s of ["Porta la quantità del primo articolo a 1.000 barre","Porta la quantità del primo articolo a 2,5 barre","Porta la quantità del primo articolo a 120 metri","Cambia lo spessore del secondo tubo a 60 mm","Elimina il terzo articolo"])assert.equal(plan(s).ok,false,s);
 assert.equal(plan("Raddoppia tutte le quantità",[row("A",{quantity:"600000"})]).ok,false);
 assert.equal(plan("Cambia lo spessore del primo tubo a 8 mm",[row("A",{description:"200x100x6 oppure 120x80x5"})]).ok,false);
 assert.equal(plan("Cambia lo spessore del primo tubo a 8 mm",[row("A",{grade:""})]).ok,false);
 assert.equal(totals([row("A",{weightKgM:""})]).complete,false);
});
test("UX2.A.4 integrates into the one gated chat and keeps commercial actions separate",()=>{
 const hook=read("../components/use-super-ai1-industrial-conversation.ts");
 const builder=read("../components/buyer-distinta-builder.tsx");
 const intake=read("../components/rfq-ai-intake-ux.tsx");
 assert.match(hook,/if\(hasProposals\)\{clear\(\);return text\(/);
 assert.match(hook,/review\.revision!==billEditRevision\(lines,locale\)/);
 assert.match(hook,/applyBillEdit\?\.\(review\)/);
 assert.match(builder,/applyBillEdit:industrialCoverageEnabled\?applyConversationalBillEdit:undefined/);
 assert.match(builder,/review\.revision!==billEditRevision\(current,/);
 assert.match(builder,/setSavedId\(null\);setSaveMessage\(null\);setRfqMessage\(null\);setCopyState\("idle"\)/);
 assert.match(builder,/data-testid="super-ai1-bill-edit-review"/);
 assert.match(intake,/runTextAnalysis\("conferma modifica"\)/);
 assert.match(intake,/runTextAnalysis\("annulla modifica"\)/);
 assert.equal((builder.match(/<DistintaSheet/g)||[]).length,1);
 assert.equal((builder.match(/<DistintaSmartBox/g)||[]).length,1);
 assert.doesNotMatch(read("../lib/super-ai1-bill-edit.ts"),/fetch\(|localStorage|sessionStorage|saveBuyerDistinta|createBuyerRfqCampaign/);
});

test("UX2.A.4 singular piece edits stay in bars with an explicit review",()=>{
 for(const word of ["barra","pezzo","tubo","tube"]){
   const cmd=parse("Porta la quantità della riga 2 a 1 "+word);
   assert.deepEqual(cmd,{kind:"quantity",row:2,amount:"1",unit:"bars"});
   const edit=propose(cmd,lines,"it");
   assert.equal(edit.review.rows[1].quantity,"1");
   assert.equal(edit.review.after.totalMeters,246);
   assert.equal(lines[1].quantity,"20");
   assert.equal(propose(cmd,[lines[0],row("B",{quantityMode:"meters"})],"it").ok,false);
 }
 for(const word of ["barr","barra e invia"])assert.equal(parse("Porta la quantità della riga 2 a 1 "+word),null);
});

test("A.6.17.B.1 halves decimal quantities without rounding a line to zero or splitting bars",()=>{
 const metric=[row("A",{quantityMode:"tonnes",quantity:"0,001"})];
 const half=plan("Dividi a metà il primo articolo",metric);
 assert.equal(half.review.rows[0].quantity,"0.0005");
 assert.equal(plan("Raddoppia tutto",half.review.rows).review.rows[0].quantity,"0.001");
 assert.equal(plan("Dimezza il primo",[row("A",{quantity:"3"})]).reason,"amount");
 assert.equal(plan("Aggiungi altri 200 metri al primo",lines).reason,"unit");
});
