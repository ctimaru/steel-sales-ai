/** NETWORK-AGENTS1.C3.A: real Processor-managed declaration and Buyer
 * technical discovery, using ONLY disposable local identities. No material
 * RFQ is created and no service price is misrepresented as material pricing.
 */
import assert from "node:assert/strict";
function ok(r,label){assert.equal(r.error,null,label);return r.data;}
export async function runProcessorDiscovery({specs,localActor,closeLocalSession,session,login,navigate,dismiss,row}){
  assert.equal(process.env.CI,"true");
  assert.equal(process.env.NETWORK_AGENTS1_SCOPE,"processor");
  assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL,"http://127.0.0.1:54321");
  assert.equal(process.env.DEMOTEST23_WEB_URL,"http://127.0.0.1:3000");
  assert.equal(process.env.NEXT_PUBLIC_SITE_URL,"http://127.0.0.1:3000");
  const processor=specs.find(s=>s.id==="processor"),buyer=specs.find(s=>s.id==="buyer");
  assert.ok(processor&&buyer&&processor.person.email.endsWith("@example.test")&&buyer.person.email.endsWith("@example.test"));
  let stage="processor-declaration",run,facilityId,draftId;
  const publishedName="DEMO QA Published cutting facility";
  const draftName="DEMO QA Private laser facility";
  const baseArgs={p_network_company_id:processor.company};
  try{
    const db=await localActor(processor.person);
    try{
      const payload=(name,status)=>({name,facility_type:"processing",country_code:"IT",publication_status:status});
      const made=ok(await db.rpc("p3_7b_upsert_facility",{...baseArgs,p_facility_id:null,p_payload:payload(publishedName,"published")}),"Own published facility");
      assert.equal(made.created,true);assert.equal(made.verification_status,"unverified");facilityId=made.facility_id;
      assert.match(facilityId,/^[0-9a-f-]{36}$/i);
      ok(await db.rpc("p3_7b_set_facility_capability",{...baseArgs,p_facility_id:facilityId,p_capability_key:"cut_to_length",p_enabled:true}),"Own declared cutting capability");
      const draft=ok(await db.rpc("p3_7b_upsert_facility",{...baseArgs,p_facility_id:null,p_payload:payload(draftName,"draft")}),"Own unpublished facility");
      draftId=draft.facility_id;assert.ok(draftId&&draftId!==facilityId);
      ok(await db.rpc("p3_7b_set_facility_capability",{...baseArgs,p_facility_id:draftId,p_capability_key:"laser_cutting",p_enabled:true}),"Own unpublished capability");
      console.log("NETWORK-AGENTS1.C3A DECLARATION PASS",JSON.stringify({published:1,draft:1,capabilities:2,verified:false}));
    }finally{await closeLocalSession(db);}
    stage="buyer-authorization-and-search";
    const dbBuyer=await localActor(buyer.person);
    try{
      const rejected=await dbBuyer.rpc("p3_7b_set_facility_capability",{...baseArgs,p_facility_id:facilityId,p_capability_key:"cut_to_length",p_enabled:false});
      assert.equal(rejected.error?.code,"42501","Buyer must not remove Processor capability");
      const query=async key=>ok(await dbBuyer.rpc("m6_search_network",{p_query:"DEMO Net Roadmap",p_role_keys:["processor_service_provider"],p_product_keys:null,p_capability_keys:[key],p_country_codes:["IT"],p_market_keys:null,p_limit:18,p_offset:0}),"Actual buyer technical search");
      const visible=await query("cut_to_length");
      assert.deepEqual(visible.items.map(x=>x.id),[processor.company],"Exact published capability match");
      assert.ok(visible.items[0].capabilities.some(x=>x.key==="cut_to_length"));
      assert.ok(!visible.items[0].capabilities.some(x=>x.key==="laser_cutting"),"Draft capability not disclosed");
      const hidden=await query("laser_cutting");
      assert.equal(hidden.items.length,0,"Unpublished capacity must not enter discovery");
      const profile=ok(await dbBuyer.rpc("p3_7c_public_company_profile",{p_company_id:processor.company}),"Buyer profile");
      const f=profile.facilities.find(x=>x.id===facilityId);
      assert.ok(f&&f.name===publishedName);
      assert.equal(f.verification_status,"unverified");
      assert.equal(f.provenance_kind,"company_declared");
      const cap=f.capabilities.find(x=>x.key==="cut_to_length");
      assert.ok(cap);assert.equal(cap.verification_status,"unverified");assert.equal(cap.provenance_kind,"company_declared");
      assert.ok(!profile.facilities.some(x=>x.id===draftId),"Unpublished facility not disclosed");
      console.log("NETWORK-AGENTS1.C3A DISCOVERY PASS",JSON.stringify({matches:1,draftMatches:0,foreignWriteDenied:true,source:"company_declared"}));
    }finally{await closeLocalSession(dbBuyer);}
    stage="buyer-browser";
    run=await session(buyer);
    await login(run,buyer);
    const p=run.page;
    await navigate(p,"/network?country=IT&q="+encodeURIComponent("DEMO Net Roadmap")+"&role=processor_service_provider&capability=cut_to_length");
    await dismiss(p);
    assert.equal(new URL(p.url()).pathname,"/network");
    await row(p,processor).waitFor({state:"visible",timeout:60000});
    const offer=row(p,processor).getByTestId("network-row-offer");
    assert.match(await offer.innerText(),/Taglio a misura/i);
    assert.doesNotMatch(await offer.innerText(),/Taglio laser/i);
    for(const s of specs.filter(s=>s.id!=="processor"))assert.equal(await row(p,s).count(),0,"Capability filter excludes other actors");
    const save=row(p,processor).getByTestId("network-save-toggle");
    await save.click();
    await p.waitForFunction(id=>{const b=document.getElementById("directory-company-"+id)?.querySelector('[data-testid="network-save-toggle"]');return b?.getAttribute("aria-pressed")==="true"&&!b.hasAttribute("data-pending");},processor.company);
    await p.getByTestId("network-shortlist-link").click();
    await p.waitForURL(u=>u.pathname==="/network/saved");
    const link=p.getByTestId("network-saved-list").getByRole("link",{name:"Apri profilo di "+processor.name,exact:true});
    await link.click();
    await p.waitForURL(u=>u.pathname==="/network/"+processor.company);
    const profile=p.getByTestId("network-profile-ux1a");
    await profile.getByRole("heading",{level:1,name:processor.name,exact:true}).waitFor({timeout:60000});
    assert.ok(!(await profile.innerText()).includes(draftName),"No unpublished facility in profile UI");
    const dims=await p.evaluate(()=>({w:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));
    assert.ok(dims.scroll<=dims.w+12,"Mobile profile overflow");
    assert.deepEqual(run.errors,[],"Browser runtime errors");
    console.log("NETWORK-AGENTS1.C3A BROWSER PASS",JSON.stringify({viewport:buyer.width,processorSaved:true,profileOpened:true}));
  }catch(error){
    console.error("NETWORK-AGENTS1.C3A FAIL",stage,error?.name??"Error",String(error?.message??"").slice(0,500));
    throw new Error("Processor discovery failed at "+stage);
  }finally{if(run)await run.context.close();}
}
