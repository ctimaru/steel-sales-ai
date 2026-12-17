/** AGENTS1.C3.B2: actual local GoTrue actors, no web or email provider. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { priceServiceOffer } from "../lib/industrial-service-quote.ts";
const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
assert.equal(url,"http://127.0.0.1:54321");
assert.equal(process.env.CI,"true");
assert.equal(process.env.PGPASSWORD,"postgres");
const key=process.env.DEMOTEST23_LOCAL_SERVICE_ROLE_KEY,anon=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
assert.ok(key&&anon&&process.env.RUNNER_TEMP);
const options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const service=createClient(url,key,options);
const people=JSON.parse(readFileSync(path.join(process.env.RUNNER_TEMP,"demotest23-personas.json"),"utf8"));
const clients=new Map();
function ok(r,label){assert.equal(r.error,null,label);return r.data;}
async function call(db,name,args){return ok(await db.rpc("ags_service_"+name,args),name);}
async function denies(db,name,args,code){const r=await db.rpc("ags_service_"+name,args);assert.equal(r.error?.code,code,"Expected "+code+" for "+name);}
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const snapshot="00000000-0000-0000-0000-000000023311", foreign="00000000-0000-0000-0000-000000023313";
const sourceIds=["00000000-0000-0000-0000-000000023331","00000000-0000-0000-0000-000000023332"];
const foreignLine="00000000-0000-0000-0000-000000023334";
const requestId=id(8101),cutId=id(8102),setupId=id(8103);
const lines=[{id:cutId,kind:"operation",capabilityKey:"cut_to_length",description:"QA cut 40 pieces; customer supplied material",unit:"piece",quantity:"40",sourceLineIds:sourceIds},{id:setupId,kind:"setup",capabilityKey:"cut_to_length",description:"QA setup",unit:"lot",quantity:"1",sourceLineIds:sourceIds}];
const offer={currency:"EUR",responses:[{lineId:cutId,status:"quoted",unit:"piece",quantity:"40",rateEur:"3,50"},{lineId:setupId,status:"quoted",unit:"lot",quantity:"1",rateEur:"60"}]};
const partial={...offer,responses:[{...offer.responses[0],quantity:"20"},offer.responses[1]]};
const otherOffer={...offer,responses:[{...offer.responses[0],rateEur:"4.25"},offer.responses[1]]};
const price=o=>priceServiceOffer({snapshotId:snapshot,lineIds:sourceIds},{sourceSnapshotId:snapshot,materialOwnership:"customer_supplied",lines},o);
// Owner SQL is restricted to this disposable, exact loopback CI database.
function admission(person,area,active){
  assert.ok(person.email.endsWith("@example.test")&&/^[0-9a-f-]{36}$/.test(person.org));
  assert.ok(["purchasing","commercial"].includes(area));
  const approved=active?"statement_timestamp()":"statement_timestamp()-interval '2 hours'";
  const expires=active?"statement_timestamp()+interval '2 hours'":"statement_timestamp()-interval '1 hour'";
  const sql="insert into industrial_service_private.pilot_admissions(organization_id,area,approval_ref,approved_at,expires_at) values ('"+person.org+"'::uuid,'"+area+"','LOCAL SYNTHETIC CI',"+approved+","+expires+") on conflict(organization_id,area) do update set approved_at=excluded.approved_at,expires_at=excluded.expires_at,approval_ref=excluded.approval_ref";
  execFileSync("psql",["-X","-h","127.0.0.1","-p","54322","-U","postgres","-d","postgres","-v","ON_ERROR_STOP=1","-c",sql],{stdio:["ignore","ignore","pipe"]});
}
let stage="login";
try{
  for(const p of people){
    assert.ok(p.email.endsWith("@example.test"));
    const db=createClient(url,anon,options);
    ok(await db.auth.signInWithPassword({email:p.email,password:p.password}),"local login "+p.id);
    clients.set(p.id,db);
  }
  const buyer=clients.get("buyer"),processor=clients.get("processor"),second=clients.get("trader"),producer=clients.get("producer"),viewer=clients.get("buyerViewer");
  const guest=createClient(url,anon,options);
  stage="local-network-fixtures";
  // Second synthetic Processor uses the independent trader test organization
  // only here. No production role changes or baseline actor reruns.
  const companies=[["processor",id(8111)],["trader",id(8112)],["producer",id(8113)]];
  for(const [role,company] of companies){
    const p=people.find(x=>x.id===role),db=clients.get(role);
    ok(await service.from("network_companies").insert({id:company,legal_name:"DEMO Service QA "+role,country_code:"IT",website_domain:"service-qa-"+role+".example.test",website_url:"https://service-qa-"+role+".example.test",publication_status:"published",claimed_status:"claimed",verification_status:"unverified"}),"company");
    const now=new Date().toISOString();
    const claim=ok(await service.from("network_company_claims").insert({network_company_id:company,organization_id:p.org,requested_by:p.userId,status:"approved",reviewed_by:p.userId,reviewed_at:now,proof_method:"manual_review",proof_status:"verified",proof_verified_by:p.userId,proof_verified_at:now}).select("id").single(),"claim");
    ok(await service.from("organization_network_company_links").insert({organization_id:p.org,network_company_id:company,claim_id:claim.id,linked_by:p.userId,link_status:"active"}),"company link");
    ok(await db.rpc("p3_7b_set_role",{p_network_company_id:company,p_role_key:role==="producer"?"producer":"processor_service_provider",p_enabled:true,p_is_primary:true}),"declared role");
    if(role!=="producer"){
      const facility=ok(await db.rpc("p3_7b_upsert_facility",{p_network_company_id:company,p_facility_id:null,p_payload:{name:"DEMO local cutting",facility_type:"processing",country_code:"IT",publication_status:"published"}}),"facility");
      ok(await db.rpc("p3_7b_set_facility_capability",{p_network_company_id:company,p_facility_id:facility.facility_id,p_capability_key:"cut_to_length",p_enabled:true}),"capability");
    }
  }
  const owner=people.find(p=>p.id==="buyer");
  ok(await service.from("organization_product_entitlement_events").insert({organization_id:owner.org,product_key:"network_access",event_type:"granted",source_kind:"pilot",source_reference:"AGENTS1-C3B2-local-only",idempotency_key:"agents1.c3b2.local",actor_authority_type:"system",metadata:{synthetic:true}}),"local entitlement");
  const before=ok(await service.from("buyer_distinta_lines").select("*").eq("distinta_id",snapshot).order("line_position"),"source before");
  const counts=async()=>Object.fromEntries(await Promise.all(["buyer_distintas","buyer_rfq_campaigns","buyer_rfq_suppliers","buyer_rfq_quotes","buyer_rfq_dispatches","buyer_distinta_deliveries"].map(async table=>{const r=await service.from(table).select("id",{count:"exact",head:true});assert.equal(r.error,null,table);return [table,r.count];})));
  const beforeCounts=await counts();
  stage="create-and-authorization";
  const args={p_id:requestId,p_snapshot:snapshot,p_lines:lines};
  stage="rollout-default-deny";
  const processorPerson=people.find(p=>p.id==="processor"),secondPerson=people.find(p=>p.id==="trader");
  await denies(buyer,"create",args,"42501");
  await denies(buyer,"buyer_index",{p_org:owner.org,p_snapshot:snapshot},"42501");
  await denies(processor,"processor_index",{p_org:processorPerson.org},"42501");
  admission(owner,"purchasing",true);
  admission(processorPerson,"commercial",true);
  admission(secondPerson,"commercial",false);
  await denies(second,"processor_index",{p_org:secondPerson.org},"42501");
  await denies(buyer,"processor_index",{p_org:owner.org},"42501");
  stage="create-and-authorization";
  // PostgREST may hide non-granted functions rather than return 42501 for anon.
  const anonymous=await guest.rpc("ags_service_create",args);assert.ok(anonymous.error&&["42501","PGRST202"].includes(anonymous.error.code),"Anonymous create denied");
  await denies(viewer,"create",args,"42501");
  await denies(producer,"create",args,"42501");
  await denies(buyer,"create",{...args,p_snapshot:foreign},"42501");
  await denies(buyer,"create",{...args,p_lines:[{...lines[0],sourceLineIds:[foreignLine]},lines[1]]},"42501");
  await denies(buyer,"create",{...args,p_lines:[{...lines[0],quantity:"40.5"},lines[1]]},"22023");
  assert.equal(await call(buyer,"create",args),requestId);
  let own=await call(buyer,"buyer_read",{p_id:requestId});
  assert.equal(own.status,"draft");assert.equal(own.lines.length,2);assert.equal(own.recipients.length,0);
  assert.deepEqual(own.lines[0].materials.map(x=>x.sourceLineId).sort(),[...sourceIds].sort());
  await denies(processor,"buyer_read",{p_id:requestId},"42501");
  await denies(processor,"processor_read",{p_recipient:requestId},"42501");
  stage="workspace-index-and-shortlist";
  const buyerIndex=await call(buyer,"buyer_index",{p_org:owner.org,p_snapshot:snapshot});
  assert.equal(buyerIndex.requests[0].id,requestId);
  assert.ok(buyerIndex.capabilities.some(c=>c.key==="cut_to_length"));
  await denies(producer,"buyer_index",{p_org:owner.org,p_snapshot:snapshot},"42501");
  const processorOrg=people.find(p=>p.id==="processor").org;
  await denies(buyer,"processor_index",{p_org:processorOrg},"42501");
  assert.deepEqual(await call(processor,"processor_index",{p_org:processorOrg}),[]);
  const candidateArgs={p_org:owner.org,p_request:requestId};
  assert.deepEqual(await call(buyer,"candidates",candidateArgs),[],"No implicit recipient");
  await denies(buyer,"release",{p_id:requestId,p_company_ids:[companies[0][1]],p_confirmed:true},"42501");
  assert.equal((await call(buyer,"buyer_read",{p_id:requestId})).recipients.length,0,"Unsaved recipient cannot be released directly");
  await denies(second,"candidates",candidateArgs,"42501");
  for(const [,company] of companies)ok(await buyer.from("network_saved_companies").insert({organization_id:owner.org,user_id:owner.userId,network_company_id:company}),"Save local company");
  const limited=await call(buyer,"candidates",candidateArgs);
  assert.deepEqual(limited.map(x=>x.id),[companies[0][1]],"Expired processor not eligible");
  await denies(buyer,"release",{p_id:requestId,p_company_ids:[companies[1][1]],p_confirmed:true},"42501");
  admission(secondPerson,"commercial",true);
  const eligible=await call(buyer,"candidates",candidateArgs);
  assert.deepEqual(eligible.map(x=>x.id).sort(),[companies[0][1],companies[1][1]].sort(),"Saved and eligible only, no material-only Producer");
  assert.ok(eligible.every(x=>Object.keys(x).sort().join(",")==="country,id,name"),"No private supplier data");
  console.log("AGENTS1.C3B3 INDEX PASS",JSON.stringify({eligible:2,unsavedExcluded:true,unsavedReleaseDenied:true,foreignDenied:true}));
  stage="confirm-processor-scope";
  const release={p_id:requestId,p_company_ids:[companies[0][1],companies[1][1]],p_confirmed:true};
  await denies(buyer,"release",{...release,p_confirmed:false},"22023");
  await denies(buyer,"release",{...release,p_company_ids:[companies[0][1],companies[0][1]]},"22023");
  await denies(buyer,"release",{...release,p_company_ids:[companies[0][1],companies[2][1]]},"42501");
  assert.equal((await call(buyer,"buyer_read",{p_id:requestId})).recipients.length,0,"Atomic rejection, no partial recipient list");
  assert.equal(await call(buyer,"release",release),2);
  await denies(buyer,"release",release,"22023");
  own=await call(buyer,"buyer_read",{p_id:requestId});
  const a=own.recipients.find(x=>x.companyId===companies[0][1]).id,b=own.recipients.find(x=>x.companyId===companies[1][1]).id;
  const inbox=await call(processor,"processor_index",{p_org:processorOrg});
  assert.deepEqual(inbox.map(x=>x.id),[a]);assert.equal(inbox[0].lineCount,2);
  assert.equal((await call(second,"processor_index",{p_org:people.find(p=>p.id==="trader").org}))[0].id,b);
  await denies(producer,"processor_index",{p_org:people.find(p=>p.id==="producer").org},"42501");
  const proc=await call(processor,"processor_read",{p_recipient:a});
  assert.equal(proc.lines.length,2);assert.equal(proc.draftVersion,0);assert.equal(proc.revisions.length,0);
  for(const forbidden of ["sourceSnapshotId","sourceLineId","target_eur","targetEur","target_total","note","buyer_org_id","recipients"])assert.ok(!JSON.stringify(proc).includes('"'+forbidden+'"'),"No private source field "+forbidden);
  assert.ok(!JSON.stringify(proc).includes(snapshot)&&!JSON.stringify(proc).includes(b));
  await denies(second,"processor_read",{p_recipient:a},"42501");
  await denies(producer,"processor_read",{p_recipient:a},"42501");
  await denies(buyer,"processor_read",{p_recipient:a},"42501");
  console.log("AGENTS1.C3B2 SCOPE PASS",JSON.stringify({recipients:2,sourceLines:2,unconfirmedDenied:true,foreignDenied:true}));
  stage="draft-validation";
  const save={p_recipient:a,p_expected_version:0,p_offer:offer};
  await denies(second,"save",save,"42501");
  for(const extra of [{quantity:"41"},{unit:"eur_t"},{rateEur:"-1"},{rateEur:"1.00001"}])await denies(processor,"save",{...save,p_offer:{...offer,responses:[{...offer.responses[0],...extra},offer.responses[1]]}},"22023");
  await denies(processor,"save",{...save,p_offer:{...offer,responses:[offer.responses[0],offer.responses[0]]}},"22023");
  const saved=await call(processor,"save",save);
  assert.equal(saved.draftVersion,1);assert.equal(saved.offer.fullServiceTotalCents,price(offer).fullServiceTotalCents);assert.equal(saved.offer.fullServiceTotalCents,20000);
  assert.equal((await call(buyer,"buyer_read",{p_id:requestId})).recipients.find(x=>x.id===a).revisions.length,0,"Buyer must not read draft");
  assert.ok(!JSON.stringify(await call(buyer,"buyer_read",{p_id:requestId})).includes('"draft"'));
  await denies(processor,"save",save,"40001");
  await denies(processor,"submit",{p_recipient:a,p_expected_version:1,p_confirmed:false},"22023");
  const submitted=await call(processor,"submit",{p_recipient:a,p_expected_version:1,p_confirmed:true});
  assert.equal(submitted.revisionNo,1);assert.equal(submitted.draftVersion,2);
  await denies(processor,"submit",{p_recipient:a,p_expected_version:1,p_confirmed:true},"40001");
  stage="revision-and-isolation";
  const first=(await call(buyer,"buyer_read",{p_id:requestId})).recipients.find(x=>x.id===a).revisions[0];
  assert.equal(first.offer.fullServiceTotalCents,20000);
  const two=(await call(second,"save",{p_recipient:b,p_expected_version:0,p_offer:otherOffer}));
  assert.equal(two.offer.fullServiceTotalCents,price(otherOffer).fullServiceTotalCents);
  await call(second,"submit",{p_recipient:b,p_expected_version:1,p_confirmed:true});
  assert.ok(!JSON.stringify(await call(processor,"processor_read",{p_recipient:a})).includes(two.offer.fullServiceTotalCents.toString()),"Competing offer must not leak");
  const revised=await call(processor,"save",{p_recipient:a,p_expected_version:2,p_offer:partial});
  assert.equal(revised.offer.quotedSubtotalCents,price(partial).quotedSubtotalCents);
  assert.equal(revised.offer.fullServiceTotalCents,null);
  assert.deepEqual((await call(buyer,"buyer_read",{p_id:requestId})).recipients.find(x=>x.id===a).revisions,[first]);
  await call(processor,"submit",{p_recipient:a,p_expected_version:3,p_confirmed:true});
  own=await call(buyer,"buyer_read",{p_id:requestId});
  const revisions=own.recipients.find(x=>x.id===a).revisions;
  assert.equal(revisions.length,2);assert.deepEqual(revisions[0],first);assert.equal(revisions[1].revisionNo,2);assert.equal(revisions[1].offer.fullServiceTotalCents,null);
  assert.equal(own.recipients.find(x=>x.id===b).revisions.length,1);
  console.log("AGENTS1.C3B2 PRICING PASS",JSON.stringify({fullCents:20000,partialCents:13000,partialFullTotal:null,revisions:3,sqlTsParity:true}));
  stage="rollout-expiry";
  admission(owner,"purchasing",false);
  await denies(buyer,"buyer_read",{p_id:requestId},"42501");
  await denies(processor,"processor_read",{p_recipient:a},"42501");
  assert.deepEqual(await call(processor,"processor_index",{p_org:processorOrg}),[],"Buyer expiry removes shared scope");
  admission(owner,"purchasing",true);
  admission(secondPerson,"commercial",false);
  await denies(second,"processor_read",{p_recipient:b},"42501");
  await denies(second,"save",{p_recipient:b,p_expected_version:2,p_offer:otherOffer},"42501");
  assert.equal((await call(buyer,"buyer_read",{p_id:requestId})).recipients.find(x=>x.id===b).revisions.length,1,"Buyer history preserved");
  admission(secondPerson,"commercial",true);
  console.log("AGENTS1.C3B5 ROLLOUT PASS",JSON.stringify({defaultDenied:true,wrongOfficeDenied:true,expiredRecipientDenied:true,buyerExpiryHidden:true,historyPreserved:true}));
  stage="revoke-and-safety";
  await denies(processor,"revoke",{p_request:requestId,p_recipient:a},"42501");
  assert.equal(await call(buyer,"revoke",{p_request:requestId,p_recipient:a}),true);
  await denies(processor,"processor_read",{p_recipient:a},"42501");
  assert.deepEqual(await call(processor,"processor_index",{p_org:processorOrg}),[],"Revoked removed from inbox");
  await denies(processor,"save",{p_recipient:a,p_expected_version:4,p_offer:offer},"42501");
  assert.equal((await call(buyer,"buyer_read",{p_id:requestId})).recipients.find(x=>x.id===a).revisions.length,2,"Buyer retains submitted history");
  assert.equal((await call(second,"processor_read",{p_recipient:b})).revisions.length,1);
  assert.deepEqual(await counts(),beforeCounts,"Existing material transactions remain unchanged");
  assert.deepEqual(ok(await service.from("buyer_distinta_lines").select("*").eq("distinta_id",snapshot).order("line_position"),"source after"),before);
  console.log("AGENTS1.C3B2 PASS",JSON.stringify({requests:1,processors:2,submittedRevisions:3,materialMutations:0,externalDispatches:0}));
}catch(e){console.error("AGENTS1.C3B2 FAIL",stage,e?.name??"Error",String(e?.message??"").slice(0,350));throw new Error("Service persistence acceptance failed at "+stage);}
finally{for(const db of clients.values())await db.auth.signOut({scope:"local"});}
