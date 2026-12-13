import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import ts from "typescript";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const compile=s=>ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.ES2022,target:ts.ScriptTarget.ES2022}}).outputText;
const data=s=>"data:text/javascript;base64,"+Buffer.from(s).toString("base64");
const massUrl=data(compile(read("../lib/international-tube-mass.ts")));
const docUrl=data(compile(read("../lib/buyer-distinta-documents.ts")));
const buyerUrl=data(compile(read("../lib/buyer-distinta.ts")).replaceAll("@/lib/buyer-distinta-documents",docUrl));
const {normalizePersonalTube,personalTubeMass,personalTubeLine,personalTotals,personalUuid}=await import(data(compile(read("../lib/b2c1-personal-material.ts")).replaceAll("@/lib/international-tube-mass",massUrl).replaceAll("@/lib/buyer-distinta",buyerUrl)));
const {estimatePublicTubeMass}=await import(massUrl);
const raw={shape:"round",method:"geometric",side_a_mm:"40",side_b_mm:null,thickness_mm:"2",length_m:"1,5",pieces:"4"};
test("round tube exact canonical weight, locale and no commercial price",()=>{
 const tube=normalizePersonalTube(raw);assert.ok(tube);const m=personalTubeMass(tube);
 assert.deepEqual(m,estimatePublicTubeMass({shape:"round",standard:"geometric",outerDiameterMm:40,thicknessMm:2,lengthM:1.5,bars:4,densityKgM3:7850}));
 assert.equal(m.totalMeters,6);assert.ok(Math.abs(m.totalKg-Math.PI*2*38*7850/1e6*6)<1e-10);
 assert.equal(personalTubeLine("x",tube,"en").targetTotalEur,null);
});
test("square and rectangular canonical totals",()=>{
 const a=normalizePersonalTube({...raw,shape:"square",method:"en10219",side_a_mm:60});
 const b=normalizePersonalTube({...raw,shape:"rectangular",method:"en10210",side_a_mm:80,side_b_mm:40});
 assert.ok(a&&b);const totals=personalTotals([{id:"a",tube:a},{id:"b",tube:b}],"it");
 assert.equal(totals.totalMeters,12);
 assert.ok(Math.abs(totals.totalTonnes*1000-personalTubeMass(a).totalKg-personalTubeMass(b).totalKg)<1e-10);
 assert.equal(totals.targetTotalEur,null);
});
test("reject nonsteel/material/weight override, invalid geometry, fractions and unsupported sizes",()=>{
 for(const patch of [{material:"aluminium"},{weightKgM:99},{method:"aisc-a500"},{shape:"unknown"},{side_a_mm:4},{thickness_mm:21},{pieces:1.5},{length_m:25},{side_a_mm:"40.1234"},{side_b_mm:12},{shape:"rectangular",side_b_mm:null},{shape:"square",method:"en10219",side_a_mm:10,thickness_mm:2},{length_m:"Infinity"}])assert.equal(normalizePersonalTube({...raw,...patch}),null,JSON.stringify(patch));
 assert.equal(personalUuid("not-a-project"),null);
 assert.equal(personalUuid("00000000-0000-0000-0000-000000000001"),"00000000-0000-0000-0000-000000000001");
});
test("server ownership, retry readback and isolated material storage remain explicit",()=>{
 const a=read("../app/(italian)/progetti/actions.ts"),sql=read("../../../docs/architecture/b2c1-b1-preview-schema.sql");
 assert.match(a,/normalizePersonalTube/);assert.match(a,/owner_user_id:context.userId/);
 assert.match(a,/error.code!=="23505"/);assert.doesNotMatch(a,/buyer_create_distinta_snapshot|default_organization_for_user|service_role/);
 assert.match(sql,/foreign key \(project_id,owner_user_id\)/);assert.match(sql,/b2c1_material_limit/);assert.match(sql,/security invoker/);
});
