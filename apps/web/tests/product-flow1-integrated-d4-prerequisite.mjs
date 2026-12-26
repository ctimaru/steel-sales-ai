/** Integrated FLOW1 only. Restore the real supplier revision and synthetic
 * webhook key formerly produced by the historical C5.D2 prototype. Do not
 * install that prototype or manufacture submitted rows. Actual portal UI,
 * real anonymous capability and buyer RLS; no external provider or hosted DB.
 */
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import {readFileSync,statSync} from "node:fs";
import path from "node:path";
import {chromium} from "playwright";
import {createClient} from "@supabase/supabase-js";

const url="http://127.0.0.1:54321",web="http://127.0.0.1:3000";
assert.equal(process.env.CI,"true");
assert.equal(process.env.FLOW1_INTEGRATED_D4_PREREQUISITE,"1");
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL,url);
assert.equal(process.env.NEXT_PUBLIC_SITE_URL,web);
assert.equal(process.env.DEMOTEST23_WEB_URL,web);
assert.equal(process.env.FLOW1_LOCAL_PROVIDER,"true");
assert.equal(process.env.RESEND_API_KEY,"flow1-local-synthetic");
assert.equal(process.env.FLOW1_EMAIL_LOCAL_URL,"http://127.0.0.1:38081/emails");
assert.equal(process.env.RFQ_ASSISTED_DELIVERY_LOCAL_URL,"http://127.0.0.1:38779/emails");
assert.equal(process.env.PGPASSWORD,"postgres");
assert.ok(!process.env.VERCEL_ENV&&process.env.VERCEL!=="1");
assert.ok(process.env.RUNNER_TEMP&&path.isAbsolute(process.env.RUNNER_TEMP));
assert.match(process.env.RFQ_WEBHOOK_DB_SECRET??"",/^[a-f0-9]{64}$/);
const opts={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
assert.ok(key);
const buyer=createClient(url,key,opts),guest=createClient(url,key,opts);
const uuid=v=>typeof v==="string"&&/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v);
const hash=v=>createHash("sha256").update(v).digest("hex");
const temp=process.env.RUNNER_TEMP,capturePath=path.join(temp,"product-flow1-provider.jsonl");
let stage="disposable-baseline",browser,ctx;
async function value(p){const {data,error}=await p;assert.equal(error,null);return data;}
function sql(q){return execFileSync("psql",["-XAtq","-w","-h","127.0.0.1","-p","54322","-U","postgres","-d","postgres","-v","ON_ERROR_STOP=1"],{input:q+"\n",encoding:"utf8",stdio:["pipe","pipe","pipe"],timeout:20000}).trim();}
function captures(){return readFileSync(capturePath,"utf8");}
async function portal(tokenHash){const data=await value(guest.rpc("rfqh4_get_portal",{p_token_hash:tokenHash}));assert.equal(data.valid,true);return data;}
try{
 // Require the real installed canonical contracts before any local fixture.
 assert.equal(sql("select (current_database()='postgres' and current_user='postgres' and (select count(*) from supabase_migrations.schema_migrations where version in ('20261204100919','20261209195316','20261210153524','20261211092222'))=4 and to_regclass('c5d2_ci.confirmations') is null and to_regprocedure('public.rfqh3_delivery_preflight(uuid,text,text,text)') is not null and (select count(*) from private.super_ai1_c1_admissions)=0 and (select count(*) from rfqh_assisted_private.admissions)=0 and (select count(*) from rfqh_assisted_private.confirmations)=0 and (select transport_secret_sha256 is null from rfqh_assisted_private.settings where singleton))"),"t");
 stage="buyer-and-capabilities";
 const people=JSON.parse(readFileSync(path.join(temp,"demotest23-personas.json"),"utf8"));
 const owner=people.find(p=>p.id==="buyer");
 assert.equal(owner.email,"dt23-buyer@example.test");assert.equal(owner.org,"00000000-0000-0000-0000-000000023301");assert.ok(uuid(owner.userId));
 const login=await buyer.auth.signInWithPassword({email:owner.email,password:owner.password});
 assert.equal(login.error,null);assert.equal(login.data.user.id,owner.userId);
 const title="FLOW1 E2E LOCAL 390";
 const campaign=await value(buyer.from("buyer_rfq_campaigns").select("id,owner_user_id,organization_id").eq("title",title).eq("owner_user_id",owner.userId).eq("organization_id",owner.org).single());
 assert.ok(uuid(campaign.id));
 const comparison=()=>value(buyer.rpc("rfqh5_quote_comparison",{p_rfq_id:campaign.id}));
 const before=await comparison();
 assert.equal(before.suppliers.length,2);assert.equal(before.lines.length,2);
 assert.equal(before.summary.complete_offer_count,2);
 assert.ok(before.suppliers.every(s=>uuid(s.supplier_id)&&uuid(s.quote_id)&&s.revision_no===1));
 assert.equal(statSync(capturePath).mode&0o777,0o600);
 const raw=captures();
 const invites=raw.trim().split("\n").filter(Boolean).map(JSON.parse).filter(x=>typeof x.subject==="string"&&x.subject.endsWith(title));
 assert.equal(invites.length,2);
 const expected=["rfqh14-producer@example.test","rfqh14-trader@example.test"];
 assert.deepEqual(invites.map(x=>x.recipient).sort(),expected);
 const locate=async(recipient)=>{
   const item=invites.find(x=>x.recipient===recipient);
   assert.ok(item&&typeof item.invitePath==="string");
   const u=new URL(item.invitePath,web);
   assert.equal(u.origin,web);assert.equal(u.username,"");assert.equal(u.password,"");assert.equal(u.search,"");assert.equal(u.hash,"");
   const match=/^\/rfq\/respond\/([A-Za-z0-9_-]+)$/.exec(u.pathname);assert.ok(match);
   const tokenHash=hash(match[1]),data=await portal(tokenHash);
   assert.equal(data.can_respond,true);assert.equal(data.quote.status,"submitted");assert.equal(data.quote.revision_no,1);
   const offer=before.suppliers.find(s=>s.quote_id===data.quote.id);
   assert.ok(offer&&uuid(offer.supplier_id));assert.equal(data.lines.length,2);
   return {pathname:u.pathname,tokenHash,data,offer};
 };
 const target=await locate(expected[0]),other=await locate(expected[1]);
 assert.notEqual(target.offer.supplier_id,other.offer.supplier_id);
 const oldId=target.data.quote.id,oldLines=target.data.quote.lines;
 assert.equal(oldLines.length,2);assert.equal(oldLines[0].price_basis,"eur_t");
 // Verify the exact persisted prior line rows, not just displayed prices.
 const lineRows=id=>value(buyer.from("buyer_rfq_quote_lines").select("*").eq("quote_id",id).order("id"));
 const oldRows=await lineRows(oldId);assert.equal(oldRows.length,2);
 const otherRows=await lineRows(other.data.quote.id);assert.equal(otherRows.length,2);
 stage="supplier-revision-browser";
 browser=await chromium.launch({channel:"chrome",headless:true});
 ctx=await browser.newContext({viewport:{width:390,height:844},locale:"it-IT",reducedMotion:"reduce",serviceWorkers:"block"});
 await ctx.route("**/*",route=>["127.0.0.1","localhost","[::1]"].includes(new URL(route.request().url()).hostname)?route.continue():route.abort());
 const page=await ctx.newPage(),errors=[];
 page.on("pageerror",()=>errors.push("page-error"));
 stage="supplier-revision-page";
 const response=await page.goto(web+target.pathname,{waitUntil:"domcontentloaded",timeout:60000});
 assert.equal(response?.status(),200);
 stage="supplier-revision-ready";
 const form=page.locator("#rfq-supplier-offer");
 await page.locator('[data-supplier-response-ready="true"]').waitFor({state:"visible",timeout:60000});
 await form.getByRole("heading",{name:"Offerta inviata",exact:true}).waitFor();
 stage="supplier-revision-open";
 await form.getByRole("button",{name:"Crea nuova revisione",exact:true}).click();
 await form.getByRole("heading",{name:"Compila la tua offerta",exact:true}).waitFor({timeout:60000});
 stage="supplier-revision-draft";
 const draft=await portal(target.tokenHash);
 assert.equal(draft.quote.status,"draft");assert.equal(draft.quote.revision_no,2);assert.notEqual(draft.quote.id,oldId);
 stage="supplier-revision-prefill";
 const prices=form.locator('input[placeholder="es. 760"]');
 assert.equal(await prices.count(),2);
 for(let i=0;i<2;i++)assert.equal(Number(await prices.nth(i).inputValue()),Number(oldLines.find(x=>x.line_id===target.data.lines[i].line_id).unit_price));
 // Explicit local supplier proposal; never copy a buyer target into a quote.
 stage="supplier-revision-edit";
 await prices.nth(0).fill("770");
 stage="supplier-revision-submit";
 await form.getByRole("button",{name:"Invia offerta",exact:true}).click();
 await form.getByRole("heading",{name:"Offerta inviata",exact:true}).waitFor({timeout:60000});
 stage="revision-readback";
 const latest=await portal(target.tokenHash);
 assert.equal(latest.quote.id,draft.quote.id);assert.equal(latest.quote.status,"submitted");assert.equal(latest.quote.revision_no,2);
 assert.equal(Number(latest.quote.lines.find(x=>x.line_id===target.data.lines[0].line_id).unit_price),770);
 const original=await value(buyer.from("buyer_rfq_quotes").select("id,status,revision_no").eq("id",oldId).single());
 assert.equal(original.status,"superseded");assert.equal(original.revision_no,1);
 assert.deepEqual(await lineRows(oldId),oldRows);
 const unchanged=await portal(other.tokenHash);
 assert.equal(unchanged.quote.id,other.data.quote.id);assert.equal(unchanged.quote.revision_no,1);
 assert.deepEqual(await lineRows(other.data.quote.id),otherRows);
 const after=await comparison();
 assert.equal(after.summary.complete_offer_count,2);
 const revised=after.suppliers.find(x=>x.supplier_id===target.offer.supplier_id);
 assert.equal(revised.quote_id,latest.quote.id);assert.equal(revised.revision_no,2);
 assert.equal(after.suppliers.find(x=>x.supplier_id===other.offer.supplier_id).quote_id,other.offer.quote_id);
 assert.equal(captures(),raw,"Revision must not dispatch another local invitation");
 assert.equal(errors.length,0);
 stage="synthetic-webhook-config";
 // Same generated local webhook digest as the prior C5.D2 fixture. Replace
 // only the exact tracked migration's default digest (NOT NULL) or the
 // same generated fixture digest. Never replace another configured value.
 const initialDigest="012498a202dced520408a69faacbbcd95598b58b8016273b131edbe1d9fddc48";
 const digest=hash(process.env.RFQ_WEBHOOK_DB_SECRET);
 assert.equal(sql("update private.rfqh3_config set webhook_db_secret_sha256='"+digest+"' where singleton and webhook_db_secret_sha256 in ('"+initialDigest+"','"+digest+"') returning 'ok';"),"ok");
 assert.equal(sql("select (webhook_db_secret_sha256='"+digest+"') from private.rfqh3_config where singleton;"),"t");
 console.log("FLOW1 INTEGRATED D4 PREREQUISITE PASS",JSON.stringify({actualSupplierRevision:2,oldLinesPreserved:true,otherSupplierUnchanged:true,buyerComparisonUpdated:true,extraProviderCalls:0,syntheticWebhookConfigured:true}));
}catch{console.error("FLOW1 INTEGRATED D4 PREREQUISITE FAIL",stage);throw Error("D4 prerequisite failed at "+stage);}
finally{try{if(ctx)await ctx.close();}finally{try{if(browser)await browser.close();}finally{await buyer.auth.signOut({scope:"local"});}}}
