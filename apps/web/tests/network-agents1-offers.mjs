/** NETWORK-AGENTS1.C2: continue the very same local C1 RFQ into two
 * isolated supplier responses. Only the existing fail-closed loopback
 * email adapter is permitted. Never print invitation capabilities. */
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const origin="http://127.0.0.1:3000";
const dbUrl="http://127.0.0.1:54321";
const offers=Object.freeze({
  producer:{email:"sales@net-roadmap-producer.example.test",rates:[735,755],width:1440},
  trader:{email:"sales@net-roadmap-trader.example.test",rates:[760,780],width:390},
});
const title="NETWORK-AGENTS1.C1 LOCAL 40 TUBI";
function ok(r,label){assert.equal(r.error,null,label);return r.data;}
function capture(){
  const file=path.join(process.env.RUNNER_TEMP,"product-flow1-provider.jsonl");
  if(!existsSync(file))return [];
  assert.equal(statSync(file).mode&0o777,0o600,"Private capability capture permissions");
  return readFileSync(file,"utf8").trim().split("\n").filter(Boolean).map(JSON.parse);
}
function approx(actual,expected,label){
  assert.ok(actual!==null&&Number.isFinite(Number(actual))&&Math.abs(Number(actual)-expected)<0.11,label);
}
async function source(db,id){
  return ok(await db.from("buyer_distinta_lines").select("id,line_position,standard_code,grade_code,quantity_mode,quantity,bar_length_m,line_meters,line_tonnes,target_eur_t").eq("distinta_id",id).order("line_position"),"Buyer source readback");
}
export async function runSyntheticOffers({browser,page,buyerDb,scenario,suppliers,specs,localActor,closeLocalSession}){
  let stage="environment";
  try{
    assert.equal(process.env.CI,"true");
    assert.equal(process.env.NETWORK_AGENTS1_SCOPE,"offers");
    assert.equal(process.env.FLOW1_LOCAL_PROVIDER,"true");
    assert.equal(process.env.DEMOTEST23_WEB_URL,origin);
    assert.equal(process.env.NEXT_PUBLIC_SITE_URL,origin);
    assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL,dbUrl);
    assert.equal(process.env.RESEND_API_KEY,"flow1-local-synthetic");
    assert.equal(process.env.FLOW1_EMAIL_LOCAL_URL,"http://127.0.0.1:38081/emails");
    assert.ok(process.env.RFQ_INVITE_SECRET&&process.env.RUNNER_TEMP);
    assert.equal((await fetch("http://127.0.0.1:38081/health",{redirect:"error"})).status,200,"Loopback transport required");
    assert.equal(capture().length,0,"No invite before explicit review");
    assert.equal(new URL(page.url()).origin,origin);
    assert.equal(new URL(page.url()).pathname,"/rfq-hub/"+scenario.rfqId);
    stage="source-and-recipient-preflight";
    const original=await source(buyerDb,scenario.id);
    assert.equal(original.length,2);
    for(const l of original){
      assert.equal(Number(l.quantity),20);assert.equal(Number(l.bar_length_m),3);
      assert.equal(l.standard_code,"EN 10219");assert.equal(l.grade_code,"S355J2H");
      assert.equal(l.target_eur_t,null);
    }
    const selected=ok(await buyerDb.from("buyer_rfq_suppliers").select("id,supplier_network_company_id,supplier_email_normalized,status").eq("rfq_id",scenario.rfqId),"Exact synthetic recipients");
    assert.equal(selected.length,2);
    assert.equal(suppliers.length,2);
    const actors=suppliers.map(s=>{
      const expected=offers[s.id];
      assert.ok(expected,"Unknown supplier fixture");
      const row=selected.find(x=>x.supplier_network_company_id===s.company);
      assert.ok(row&&row.status==="draft"&&row.supplier_email_normalized===expected.email,"Recipient differs from exact local allowlist");
      return {...s,...expected,supplierId:row.id};
    });
    const draft=ok(await buyerDb.from("buyer_rfq_campaigns").select("status,source_distinta_id,marketplace_request_id").eq("id",scenario.rfqId).single(),"Own RFQ draft");
    assert.equal(draft.status,"draft");assert.equal(draft.source_distinta_id,scenario.id);assert.equal(draft.marketplace_request_id,null);
    assert.equal(ok(await buyerDb.from("buyer_rfq_dispatches").select("id").eq("rfq_id",scenario.rfqId),"Pre-dispatch ledger").length,0);
    stage="explicit-local-confirmation";
    await page.getByRole("heading",{name:title,exact:true}).waitFor({timeout:60000});
    if(!(await page.getByTestId("rfq-step3").isVisible()))await page.getByTestId("rfq-step2-continue").click();
    await page.getByTestId("rfq-step3").waitFor({timeout:60000});
    await page.getByLabel("Messaggio ai fornitori",{exact:true}).fill("Simulazione interna QA: due offerte sintetiche, nessun invio esterno.");
    await page.getByRole("button",{name:/Controlla 2 destinatari/}).click();
    const review=page.getByRole("region",{name:"Conferma finale invio RFQ"});
    await review.waitFor({timeout:60000});
    const body=await review.innerText();
    for(const s of actors)assert.ok(body.includes(s.email),"Exact synthetic recipient must be reviewed");
    assert.ok(body.includes("Il Marketplace non verrà pubblicato"),"RFQ remains private");
    assert.ok(body.includes("Canale effettivo: email individuali"),"Expected local email channel");
    const confirm=review.getByRole("button",{name:/Conferma e invia a 2 fornitori/});
    assert.equal(await confirm.isEnabled(),false,"Explicit confirmation required");
    assert.equal(capture().length,0);
    await review.getByRole("checkbox",{name:/Ho verificato destinatari e indirizzi/}).check();
    await confirm.click({trial:true,timeout:20000});
    await confirm.click();
    stage="local-dispatch-readback";
    await page.waitForFunction(()=>/RFQ avviata: 2 invii effettuati/.test(document.body.textContent??""),undefined,{timeout:60000,polling:250});
    const captured=capture();
    assert.equal(captured.length,2,"Exactly two intercepted local invitations");
    assert.deepEqual(captured.map(x=>x.recipient).sort(),actors.map(x=>x.email).sort());
    for(const invite of captured){
      assert.ok(typeof invite.subject==="string"&&invite.subject.endsWith(title),"Only the current local scenario");
      assert.ok(/^\/rfq\/respond\/[A-Za-z0-9_-]{43}$/.test(invite.invitePath),"Local capability path only");
      assert.ok(invite.providerId.startsWith("flow1-local-"),"Local provider identity required");
    }
    const ledger=ok(await buyerDb.from("buyer_rfq_dispatches").select("supplier_id,status,provider_message_id,attempt_count").eq("rfq_id",scenario.rfqId),"Local dispatch ledger");
    assert.equal(ledger.length,2);
    for(const s of actors){
      const d=ledger.find(x=>x.supplier_id===s.supplierId);
      assert.ok(d&&d.status==="sent"&&d.attempt_count===1&&d.provider_message_id===captured.find(x=>x.recipient===s.email).providerId,"Only one local delivery per confirmed supplier");
    }
    console.log("NETWORK-AGENTS1.C2 LOCAL DISPATCH PASS",JSON.stringify({localInvitations:2,externalDeliveries:0}));
    for(const s of actors){
      stage="supplier-"+s.id;
      const guest=await browser.newContext({viewport:{width:s.width,height:900},locale:"it-IT",reducedMotion:"reduce",serviceWorkers:"block"});
      try{
        await guest.route("**/*",route=>["127.0.0.1","localhost"].includes(new URL(route.request().url()).hostname)?route.continue():route.abort());
        const invite=captured.find(x=>x.recipient===s.email);
        const token=invite.invitePath.split("/").at(-1);
        const api=createClient(dbUrl,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
        const payload=ok(await api.rpc("rfqh4_get_portal",{p_token_hash:createHash("sha256").update(token).digest("hex")}),"Supplier capability lookup");
        assert.equal(payload.valid,true);assert.equal(payload.quote,null,"No competitor quote in supplier portal");
        assert.equal(payload.lines.length,2);
        assert.ok(!/target_eur_t|target_eur_m|target_total_eur|token_hash|idempotency_key/.test(JSON.stringify(payload)),"Private data omitted");
        const competitor=actors.find(x=>x.id!==s.id);
        assert.ok(!JSON.stringify(payload).includes(competitor.name),"Other supplier identity omitted");
        for(const [i,l] of payload.lines.entries()){
          assert.equal(l.line_id,original[i].id);assert.equal(Number(l.quantity),20);assert.equal(Number(l.bar_length_m),3);
        }
        const portal=await guest.newPage();
        const response=await portal.goto(origin+invite.invitePath,{waitUntil:"domcontentloaded",timeout:90000});
        assert.ok(response&&response.status()<400,"Local portal loads");
        await portal.locator('[data-supplier-response-ready="true"]').waitFor({state:"visible",timeout:60000});
        await portal.getByRole("heading",{name:title,exact:true}).waitFor({timeout:60000});
        const text=await portal.locator("body").innerText();
        assert.ok(text.includes("EN 10219")&&text.includes("S355J2H"),"Technical source visible");
        assert.ok(!text.includes(competitor.name),"Competitor identity not visible");
        const prices=portal.locator('input[placeholder="es. 760"]');
        assert.equal(await prices.count(),2);
        for(let i=0;i<2;i++)await prices.nth(i).fill(String(s.rates[i]));
        for(let i=0;i<2;i++)assert.equal(await prices.nth(i).inputValue(),String(s.rates[i]));
        await portal.getByRole("button",{name:"Salva bozza",exact:true}).click();
        await portal.getByText("Bozza salvata.",{exact:true}).waitFor({timeout:45000});
        await portal.getByRole("button",{name:"Invia offerta",exact:true}).click();
        await portal.getByText(/Offerta inviata al buyer|submitted/i).first().waitFor({timeout:45000});
        const dims=await portal.evaluate(()=>({w:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));
        assert.ok(dims.scroll<=dims.w+12,"Supplier portal horizontal overflow");
        console.log("NETWORK-AGENTS1.C2 OFFER PASS",s.agent,JSON.stringify({rows:2,viewport:s.width}));
      }finally{await guest.close();}
    }
    stage="buyer-comparison";
    await page.reload({waitUntil:"domcontentloaded"});
    await page.getByRole("heading",{name:"Confronto offerte",exact:true}).waitFor({timeout:60000});
    const comparison=ok(await buyerDb.rpc("rfqh5_quote_comparison",{p_rfq_id:scenario.rfqId}),"Owner comparison");
    assert.equal(comparison.rfq_id,scenario.rfqId);
    assert.equal(comparison.summary.complete_offer_count,2);assert.equal(comparison.summary.comparable_supplier_count,2);
    assert.equal(comparison.lines.length,2);assert.equal(comparison.suppliers.length,2);
    assert.deepEqual(comparison.suppliers.map(x=>x.supplier_id).sort(),actors.map(x=>x.supplierId).sort());
    const bodyAfter=await page.locator("body").innerText();
    for(const [i,l] of comparison.lines.entries()){
      assert.equal(l.line_id,original[i].id);assert.equal(Number(l.quantity),20);
      assert.equal(l.quotes.length,2);
      for(const s of actors){
        const q=l.quotes.find(x=>x.supplier_id===s.supplierId);
        assert.ok(q&&q.is_full_line_coverage&&Number(q.quantity_coverage_pct)===100,"Full offer quantity required");
        approx(q.normalized_eur_t,s.rates[i],"Rate must survive normalization");
        approx(q.line_offer_total_eur,Number(original[i].line_tonnes)*s.rates[i],"Line amount matches original tonnes");
        assert.ok(bodyAfter.includes(s.name)&&bodyAfter.includes(String(s.rates[i])),"Both offers visible to buyer");
      }
    }
    for(const s of actors){
      const offer=comparison.suppliers.find(x=>x.supplier_id===s.supplierId);
      const total=original.reduce((sum,l,i)=>sum+Number(l.line_tonnes)*s.rates[i],0);
      approx(offer.full_request_total_eur,total,"Complete offer total matches source");
      assert.equal(offer.full_price_rank,s.id==="producer"?1:2);
    }
    assert.deepEqual(await source(buyerDb,scenario.id),original,"Offers cannot mutate immutable source");
    assert.equal(capture().length,2,"No extra invitations during responses");
    assert.equal(ok(await buyerDb.from("buyer_rfq_dispatches").select("id").eq("rfq_id",scenario.rfqId),"Final local ledger").length,2);
    stage="comparison-tenant-isolation";
    for(const s of specs.filter(x=>x.id!=="buyer")){
      const db=await localActor(s.person);
      try{
        const denied=await db.rpc("rfqh5_quote_comparison",{p_rfq_id:scenario.rfqId});
        assert.equal(denied.error?.code,"42501","Other tenant must not read buyer comparison");
      }finally{await closeLocalSession(db);}
    }
    console.log("NETWORK-AGENTS1.C2 COMPARISON PASS",JSON.stringify({offers:2,rows:2,coverage:100,localInvitations:2,externalDeliveries:0}));
  }catch(error){
    // No raw browser error, URL, token, personal data or provider payload.
    console.error("NETWORK-AGENTS1.C2 FAIL",stage,error?.name??"Error");
    throw new Error("Synthetic offer acceptance failed at "+stage);
  }
}
