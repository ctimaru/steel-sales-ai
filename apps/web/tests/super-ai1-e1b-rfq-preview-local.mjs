/** E.1.B preparation. Only the canonical disposable browser fixture may call this.
 * No hosted credentials, new entitlements, delivery provider or dispatch action.
 * A scoped industrial reader is intentionally NOT treated as legacy Network access.
 */
import assert from "node:assert/strict";
import {randomUUID,createHash} from "node:crypto";
import {app,origin,people,IT,RO,login,access,businessSnapshot} from "./super-ai1-entitlement-evidence-local.mjs";

async function rows(query){
  const r=await query;
  assert.ok(!r.error,"Authenticated fixture read failed");
  assert.ok(Array.isArray(r.data),"Expected rows");
  return r.data;
}
async function rpc(client,name,args){
  const r=await client.rpc(name,args);
  assert.ok(!r.error,"Canonical fixture RPC failed: "+name);
  return r.data;
}
async function denied(client,name,args){
  const r=await client.rpc(name,args);
  assert.equal(r.error?.code,"42501","Expected canonical denial: "+name);
}
async function fits(page){
  const dimensions=await page.evaluate(()=>[document.documentElement.clientWidth,document.documentElement.scrollWidth]);
  assert.ok(dimensions[1]<=dimensions[0]+12,"RFQ screen overflows viewport");
}
async function capture(page,label){
  await fits(page);
  const bytes=await page.screenshot();
  assert.equal(bytes.subarray(0,8).toString("hex"),"89504e470d0a1a0a");
  assert.equal(bytes.readUInt32BE(16),page.viewportSize().width);
  assert.ok(bytes.readUInt32BE(20)>0);
  console.log("SUPER_AI1_E1B_CAPTURE",label,bytes.readUInt32BE(16),createHash("sha256").update(bytes).digest("hex"));
}
export async function runRfqPreview({open,bill,reviewTurn}){
  assert.equal(process.env.CI,"true");
  assert.equal(process.env.SUPER_AI1_DISPOSABLE_ENTITLEMENT_TEST,"1");
  assert.equal(process.env.SUPER_AI1_E1B_PREVIEW_TEST,"1");
  assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL,origin);
  assert.equal(process.env.DEMOTEST23_WEB_URL,app);
  for(const name of ["RESEND_API_KEY","AI_GATEWAY_API_KEY","OPENAI_API_KEY","ANTHROPIC_API_KEY","SUPABASE_SERVICE_ROLE_KEY"])assert.equal(process.env[name]??"","");
  assert.equal(process.env.SUPER_AI1_GENERATIVE_PILOT,"0");
  const baseline=businessSnapshot();
  // A's same-session Italy revocation has already completed. Its EU actor
  // remains a genuine scoped-only user; no grant is added to make RFQ pass.
  const actor=people.trader,client=await login(actor);
  const foreign=await login(people.buyer);
  const viewer=await login(people.buyerViewer);
  let context,checkpoint="scope";
  try{
    await access(client,actor,true,true);
    const title="SUPER-AI1 E1B LOCAL RFQ";
    const contactId=randomUUID(),foreignContactId=randomUUID();
    const contactName="E1B QA Private Supplier";
    const contactEmail="e1b-private-supplier@example.test";
    const foreignName="E1B QA Other Tenant Supplier";
    // Create only synthetic private address-book entries with their respective
    // normal authenticated users. No role override, shared data or public contact.
    checkpoint="private contact fixture";
    for(const [c,p,id,name,email] of [[client,actor,contactId,contactName,contactEmail],
        [foreign,people.buyer,foreignContactId,foreignName,"e1b-other-tenant@example.test"]]){
      const r=await c.from("contacts").insert({id,owner_id:p.userId,organization_id:p.org,full_name:name,email});
      assert.ok(!r.error,"Private contact fixture rejected by normal session");
    }
    checkpoint="bill and explicit guidance";
    const opened=await open(actor,1440);context=opened.context;const page=opened.page;
    await bill(page);
    const sheet=page.getByTestId("distinta-sheet");
    await page.getByLabel("Nome della distinta",{exact:true}).fill(title);
    const second=sheet.getByTestId("distinta-sheet-lines").locator(":scope > li").nth(1);
    const toggle=second.locator("button[aria-expanded]").first();
    if(await toggle.getAttribute("aria-expanded")!=="true")await toggle.click();
    await second.getByRole("combobox",{name:"Unità",exact:true}).selectOption("meters");
    await page.getByLabel("Quantità riga 2",{exact:true}).fill("120");
    await reviewTurn(page,"riepiloga distinta",/2 righe · 600 m · 10[,.]0\d+ t/);
    await reviewTurn(page,"prepara RFQ",/Nessuna RFQ/);
    assert.deepEqual(businessSnapshot(),baseline,"Chat must not create drafts");
    const choose=sheet.getByTestId("distinta-choose-suppliers");
    assert.equal(await choose.evaluate(el=>document.activeElement===el),true);
    checkpoint="explicit draft creation";
    await choose.click();
    await page.waitForURL(u=>/^\/rfq-hub\/[0-9a-f-]{36}$/.test(u.pathname),{timeout:60000});
    const campaignPath=new URL(page.url()).pathname;
    await page.getByRole("heading",{name:title,exact:true}).waitFor({timeout:60000});
    const campaigns=await rows(client.from("buyer_rfq_campaigns").select("*").eq("title",title));
    assert.equal(campaigns.length,1);
    const campaign=campaigns[0],rfqId=campaign.id;
    assert.equal(campaignPath,"/rfq-hub/"+rfqId);
    assert.equal(campaign.status,"draft");
    assert.equal(campaign.owner_user_id,actor.userId);
    assert.equal(campaign.organization_id,actor.org);
    assert.equal(campaign.marketplace_request_id,null);
    const bills=await rows(client.from("buyer_distintas").select("id,line_count,total_meters,total_tonnes").eq("id",campaign.source_distinta_id));
    assert.equal(bills.length,1);assert.equal(Number(bills[0].line_count),2);
    assert.equal(Number(bills[0].total_meters),600);
    const loadLines=()=>rows(client.from("buyer_distinta_lines").select("*").eq("distinta_id",campaign.source_distinta_id).order("line_position"));
    const lines=await loadLines();assert.equal(lines.length,2);
    for(const [index,line] of lines.entries()){
      assert.equal(Number(line.line_position),index+1);
      assert.equal(line.standard_code,"EN 10219");
      assert.equal(line.grade_code,"S355J2H");
      assert.equal(line.quantity_mode,index===0?"bars":"meters");
      assert.equal(Number(line.quantity),index===0?40:120);
      assert.equal(Number(line.line_meters),index===0?480:120);
      if(index===0)assert.equal(Number(line.bar_length_m),12);
      assert.match(line.description,index===0?/100\s*[×x]\s*100\s*[×x]\s*5/:/200\s*[×x]\s*100\s*[×x]\s*6/);
      assert.ok(Math.abs(Number(line.line_tonnes)-Number(line.weight_kg_m)*Number(line.line_meters)/1000)<0.02);
    }
    const suppliers=()=>rows(client.from("buyer_rfq_suppliers").select("*").eq("rfq_id",rfqId));
    const noDispatch=async()=>{
      assert.equal((await rows(client.from("buyer_rfq_dispatches").select("id").eq("rfq_id",rfqId))).length,0);
      assert.equal((await rows(client.from("buyer_rfq_dispatch_messages").select("id").eq("rfq_id",rfqId))).length,0);
      assert.equal((await rows(client.from("buyer_rfq_campaigns").select("status").eq("id",rfqId)))[0].status,"draft");
    };
    assert.equal((await suppliers()).length,0,"No automatic selection");
    checkpoint="tenant and scoped Network boundary";
    const picker=await rpc(client,"distinta2_supplier_picker",{p_rfq_id:rfqId});
    assert.equal(picker.network_enabled,false,"Scoped evidence access is not legacy Network access");
    assert.ok(picker.families.includes("tubes_pipes"));
    assert.ok(picker.candidates.some(c=>c.supplier_contact_id===contactId&&c.reachable===true));
    assert.ok(picker.candidates.every(c=>c.supplier_contact_id!==foreignContactId&&!c.supplier_network_company_id));
    for(const c of [foreign,viewer]){
      await denied(c,"distinta2_supplier_picker",{p_rfq_id:rfqId});
      assert.equal((await rows(c.from("buyer_rfq_campaigns").select("id").eq("id",rfqId))).length,0);
    }
    // A company observed by the scoped PRO reader must not accidentally
    // receive broader legacy access or be turned into a commercial recipient.
    for(const producer of [IT,RO])await denied(client,"rfqh2_add_supplier",{
      p_rfq_id:rfqId,p_identity_source:"network_company",p_supplier_network_company_id:producer.id});
    assert.equal((await suppliers()).length,0);
    await noDispatch();
    checkpoint="explicit private supplier selection";
    const pickerUi=page.getByTestId("rfq-supplier-picker");
    await pickerUi.waitFor({state:"visible",timeout:60000});
    const tab=pickerUi.getByRole("tab",{name:/^Contatti/});
    await tab.click();
    const choice=pickerUi.getByRole("checkbox",{name:"Seleziona "+contactName,exact:true});
    await choice.waitFor({state:"visible",timeout:60000});
    assert.equal(await choice.isEnabled(),true);
    assert.equal(await choice.isChecked(),false);
    assert.equal(await pickerUi.getByRole("checkbox",{name:"Seleziona "+foreignName,exact:true}).count(),0);
    await choice.check();
    await pickerUi.getByRole("button",{name:"Aggiungi 1 alla RFQ",exact:true}).click();
    await page.getByText(/1 fornitore aggiunto alla RFQ/).waitFor({timeout:60000});
    checkpoint="persisted recipient identity";
    const selected=await suppliers();assert.equal(selected.length,1);
    assert.equal(selected[0].supplier_contact_id,contactId);
    assert.equal(selected[0].supplier_email_normalized,contactEmail);
    assert.equal(selected[0].status,"draft");
    assert.equal(selected[0].supplier_network_company_id,null);
    await noDispatch();
    await page.reload({waitUntil:"domcontentloaded"});
    await page.getByRole("heading",{name:title,exact:true}).waitFor({timeout:60000});
    assert.equal((await suppliers()).length,1);
    await page.getByTestId("rfq-step2-continue").waitFor();
    for(const width of [1440,390,320,768]){
      await page.setViewportSize({width,height:900});
      await capture(page,"picker-"+width);
    }
    checkpoint="preview navigation";
    await page.getByTestId("rfq-step2-continue").click();
    const step3=page.getByTestId("rfq-step3");await step3.waitFor({timeout:60000});
    checkpoint="preview message";
    await step3.getByLabel("Messaggio ai fornitori",{exact:true}).fill("E1B synthetic preview only");
    checkpoint="preview source rows";
    const details=step3.locator("details").filter({hasText:"La tua distinta"}).first();
    await details.locator("summary").click();
    const shown=await details.innerText();assert.match(shown,/EN 10219/);assert.match(shown,/S355J2H/);
    assert.match(shown,/40 barre/);assert.match(shown,/120,00\s+m\b/);
    checkpoint="preview open review";
    const openReview=step3.getByRole("button",{name:/Controlla 1 destinatario/});
    await openReview.click();
    const review=step3.getByRole("region",{name:"Conferma finale invio RFQ"});
    await review.waitFor();
    checkpoint="preview exact recipient and confirmation";
    assert.match(await review.innerText(),/e1b-private-supplier@example\.test/);
    assert.doesNotMatch(await review.innerText(),/e1b-other-tenant@example\.test/);
    assert.match(await review.innerText(),/Il Marketplace non verrà pubblicato/);
    const confirm=review.getByRole("button",{name:/Conferma e invia a 1 fornitore/});
    assert.equal(await confirm.isEnabled(),false);
    for(const width of [1440,390,320,768]){
      await page.setViewportSize({width,height:900});
      checkpoint="preview viewport "+width;
      await capture(page,"review-"+width);
    }
    checkpoint="preview cancel and reopen";
    await review.getByRole("button",{name:"Annulla, modifica la RFQ",exact:true}).click();
    await noDispatch();
    await openReview.click();await review.waitFor();
    assert.equal(await confirm.isEnabled(),false);
    // Deliberately never check the send confirmation or click its button.
    await review.getByRole("button",{name:"Annulla, modifica la RFQ",exact:true}).click();
    await noDispatch();
    checkpoint="preview final persistence";
    assert.deepEqual(await loadLines(),lines,"Persisted source rows must remain unchanged");
    assert.equal((await suppliers()).length,1);
    const after=businessSnapshot();
    assert.equal(after.distintas,baseline.distintas+1);
    assert.equal(after.lines,baseline.lines+2);
    assert.equal(after.rfqs,baseline.rfqs+1);
    assert.equal(after.dispatches,baseline.dispatches);
    console.log("SUPER_AI1_E1B_PREVIEW_PASS: private draft, mixed units, scoped denial, explicit private recipient, reload, review and cancellation, zero dispatch");
  }catch{
    console.log("SUPER_AI1_E1B_FAILURE_CHECKPOINT: "+checkpoint);
    throw new Error("SUPER-AI1 E1B disposable acceptance failed: "+checkpoint);
  }finally{
    if(context)await context.close();
    for(const c of [client,foreign,viewer])await c.auth.signOut({scope:"local"});
  }
}
