/** D4 generated migration + actual buyer button + loopback provider.
 * Runs ONLY in the disposable FLOW1 environment, after E1's supplier revision.
 * No production transport, credentials or persistent hosted pilot admission.
 */
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {createHash,createHmac,randomUUID} from "node:crypto";
import {createServer} from "node:http";
import {readFileSync} from "node:fs";
import path from "node:path";
import {chromium} from "playwright";
import {createClient} from "@supabase/supabase-js";

const url="http://127.0.0.1:54321",web="http://127.0.0.1:3000";
assert.equal(process.env.CI,"true");assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL,url);
assert.equal(process.env.NEXT_PUBLIC_SITE_URL,web);assert.equal(process.env.FLOW1_LOCAL_PROVIDER,"true");
assert.equal(process.env.RESEND_API_KEY,"flow1-local-synthetic");assert.equal(process.env.PGPASSWORD,"postgres");
assert.equal(process.env.RFQ_ASSISTED_DELIVERY_LOCAL_URL,"http://127.0.0.1:38779/emails");
assert.equal(process.env.RFQ_ASSISTED_DELIVERY_ENABLED,"1");assert.ok(!process.env.VERCEL_ENV&&process.env.VERCEL!=="1");
const secret=process.env.RFQ_ASSISTED_TRANSPORT_SECRET,webhook=process.env.RESEND_WEBHOOK_SECRET;
assert.match(secret??"",/^[a-f0-9]{64}$/);assert.ok(webhook?.startsWith("whsec_"));
const temp=process.env.RUNNER_TEMP;assert.ok(temp&&path.isAbsolute(temp));
const people=JSON.parse(readFileSync(path.join(temp,"demotest23-personas.json"),"utf8"));
const owner=people.find(p=>p.id==="buyer"),foreign=people.find(p=>p.id==="processor");
assert.equal(owner.email,"dt23-buyer@example.test");assert.equal(owner.org,"00000000-0000-0000-0000-000000023301");
assert.equal(foreign.org,"00000000-0000-0000-0000-000000023304");
const uuid=v=>typeof v==="string"&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
const args=["-XAtq","-h","127.0.0.1","-p","54322","-U","postgres","-d","postgres","-v","ON_ERROR_STOP=1"];
const literal=s=>"'"+String(s).replaceAll("'","''")+"'";
let stage="preflight";
function sql(q){try{return execFileSync("psql",args,{input:q+"\n",encoding:"utf8",stdio:["pipe","pipe","pipe"],timeout:20000}).trim();}catch{throw Error("D4 local SQL failed at "+stage);}}
const read=q=>JSON.parse(sql(q));
const opts={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const client=createClient(url,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,opts);
const other=createClient(url,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,opts);
let mock,browser,ctx;let posted=0,body=null,idempotencyKey=null;
const providerId=randomUUID();
try{
 const rfq=read("select jsonb_build_object('id',c.id,'supplierId',q.supplier_id,'quoteId',q.id,'revisionNo',q.revision_no) from public.buyer_rfq_campaigns c join public.buyer_rfq_quotes q on q.rfq_id=c.id where c.title='FLOW1 E2E LOCAL 390' and c.organization_id="+literal(owner.org)+"::uuid and c.owner_user_id="+literal(owner.userId)+"::uuid and q.status='submitted' and q.revision_no=2 order by q.id limit 1;");
 assert.ok(uuid(rfq.id)&&uuid(rfq.supplierId)&&uuid(rfq.quoteId));assert.equal(rfq.revisionNo,2);
 assert.equal(sql("select count(*) from rfqh_assisted_private.admissions;"),"0");
 assert.equal(sql("select (transport_secret_sha256 is null) from rfqh_assisted_private.settings where singleton;"),"t");
 assert.equal(sql("select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='rfqh_assisted_private' and c.relkind='r' and (not c.relrowsecurity or has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE') or has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE') or has_table_privilege('service_role',c.oid,'SELECT,INSERT,UPDATE,DELETE'));"),"0");
 assert.equal((await client.auth.signInWithPassword({email:owner.email,password:owner.password})).error,null);
 assert.equal((await other.auth.signInWithPassword({email:foreign.email,password:foreign.password})).error,null);
 const ready=async(who,p_secret=secret)=>who.rpc("rfqh6_assisted_ready",{p_secret,p_rfq:rfq.id});
 assert.equal((await ready(client)).data,false,"No seed admission");
 stage="local-admission";
 // A disposable fixture admission only. Hosted migration contains neither.
 sql("update rfqh_assisted_private.settings set transport_secret_sha256="+literal(createHash("sha256").update(secret).digest("hex"))+" where singleton; insert into rfqh_assisted_private.admissions(organization_id,expires_at) values("+literal(owner.org)+"::uuid,clock_timestamp()+interval '1 hour');");
 assert.equal((await ready(client)).data,true);assert.equal((await ready(other)).data,false);
 assert.equal((await ready(client,"wrong-secret")).data,false);
 const unauth=createClient(url,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,opts);
 assert.ok((await ready(unauth)).error);
 stage="loopback-provider";
 mock=createServer(async(req,res)=>{
  try{
   if(req.socket.remoteAddress!=="127.0.0.1"||req.method!=="POST"||req.url!=="/emails"||
     req.headers.authorization!=="Bearer flow1-local-synthetic"){res.writeHead(403).end();return;}
   const chunks=[];let size=0;for await(const part of req){size+=part.length;if(size>131072){res.writeHead(413).end();return;}chunks.push(part);}
   const data=JSON.parse(Buffer.concat(chunks).toString("utf8"));
   const key=req.headers["idempotency-key"];
   if(typeof key!=="string"||!/^rfqh6-[a-f0-9-]{36}$/.test(key)||!Array.isArray(data.to)||data.to.length!==1||
      !["@example.test"].some(s=>data.to[0].endsWith(s))||data.tags?.length!==1||data.tags[0].name!=="sss_negotiation_v1"){
     res.writeHead(422).end();return;
   }
   posted++;body=data;idempotencyKey=key;
   res.writeHead(200,{"content-type":"application/json"}).end(JSON.stringify({id:providerId}));
  }catch{res.writeHead(400).end();}
 });
 await new Promise((resolve,reject)=>{mock.once("error",reject);mock.listen(38779,"127.0.0.1",resolve);});
 stage="buyer-browser";
 browser=await chromium.launch({channel:"chrome",headless:true});
 ctx=await browser.newContext({viewport:{width:1440,height:900},locale:"it-IT",reducedMotion:"reduce",serviceWorkers:"block"});
 await ctx.route("**/*",route=>["127.0.0.1","localhost","[::1]"].includes(new URL(route.request().url()).hostname)?route.continue():route.abort());
 const page=await ctx.newPage(),errors=[];page.on("pageerror",()=>errors.push("page-error"));
 const targetPath="/rfq-hub/"+rfq.id;
 await page.goto(web+"/login?next="+encodeURIComponent(targetPath),{waitUntil:"domcontentloaded",timeout:90000});
 const consent=page.getByRole("dialog",{name:"Cookie e privacy",exact:true});
 if(await consent.isVisible())await consent.getByRole("button",{name:"Accetta necessari",exact:true}).click();
 await page.locator('input[name="email"]').fill(owner.email);
 await page.locator('input[name="password"]').fill(owner.password);
 await page.getByRole("button",{name:"Accedi",exact:true}).click();
 await page.waitForURL(u=>u.origin===web&&u.pathname===targetPath,{timeout:90000});
 if(await consent.isVisible())await consent.getByRole("button",{name:"Accetta necessari",exact:true}).click();
 const workspace=page.getByTestId("rfqc1-chat-workspace");
 const supplierTab=workspace.getByTestId("negotiation-supplier-tab").and(page.locator('[data-supplier-id="'+rfq.supplierId+'"]'));
 await supplierTab.click();
 const insights=workspace.getByTestId("commercial-negotiation-insights");
 await insights.getByTestId("negotiation-selected-offer").getByText(/Rev\. 2/).waitFor();
 const open=insights.getByRole("button",{name:"Simula controproposta",exact:true});assert.equal(await open.isEnabled(),true);
 await open.click();
 const scenario=workspace.getByTestId("commercial-negotiation-scenario");
 const target=scenario.getByTestId("negotiation-target-row").first().getByRole("textbox",{name:"Target riga 1",exact:true});
 await target.fill("750");
 await scenario.getByTestId("negotiation-scenario-result").waitFor();
 await scenario.getByRole("button",{name:"Rivedi controproposta",exact:true}).click();
 const dialog=page.getByTestId("negotiation-review-dialog"),button=dialog.getByRole("button",{name:"Conferma e invia",exact:true});
 await dialog.waitFor({state:"visible"});
 await dialog.getByTestId("assisted-confirmation-status").getByText(/Anteprima verificata/).waitFor({timeout:30000});
 assert.equal(await button.isEnabled(),true);assert.equal(posted,0);
 assert.equal(sql("select count(*) from rfqh_assisted_private.confirmations;"),"0");
 assert.equal(sql("select count(*) from rfqh_assisted_private.review_grants;"),"1");
 await page.setViewportSize({width:390,height:900});
 assert.equal(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.getBoundingClientRect().right<=innerWidth+1),true);
 await page.screenshot({path:path.join(temp,"agents1-c4e-synthetic-visual","buyer-assisted-ready-390.png"),animations:"disabled",fullPage:false});
 await page.setViewportSize({width:1440,height:900});
 await page.screenshot({path:path.join(temp,"agents1-c4e-synthetic-visual","buyer-assisted-ready-1440.png"),animations:"disabled",fullPage:false});
 stage="explicit-confirmation";
 await button.click();
 await dialog.getByTestId("assisted-confirmation-status").getByText(/Notifica accettata dal provider/).waitFor({timeout:60000});
 assert.equal(await button.isEnabled(),false);assert.equal(posted,1);
 assert.ok(body&&body.text.includes("Revisione di riferimento: 2")&&body.text.includes("750,000000"));
 const r=read("select jsonb_build_object('operationId',g.operation_id,'input',g.input,'messageId',r.message_id,'ledgerId',r.ledger_id,'providerId',i.acknowledged_provider_id,'state',i.delivery_state,'authorized',i.post_authorized_at is not null,'correlation',i.correlation,'recipient',r.projection->>'recipient','ledgerStatus',l.status,'ledgerProvider',l.provider_message_id,'messageStatus',m.notification_status,'consumed',g.consumed_at is not null) from rfqh_assisted_private.review_grants g join rfqh_assisted_private.delivery_reservations r using(operation_id) join rfqh_assisted_private.transport_intents i using(operation_id) join public.buyer_rfq_dispatch_messages l on l.id=r.ledger_id join public.buyer_rfq_negotiation_messages m on m.id=r.message_id;");
 assert.ok(uuid(r.operationId)&&uuid(r.messageId)&&uuid(r.ledgerId)&&r.authorized&&r.consumed);
 assert.equal(r.providerId,providerId);assert.equal(r.state,"accepted");assert.equal(r.ledgerStatus,"sent");assert.equal(r.ledgerProvider,providerId);assert.equal(r.messageStatus,"sent");
 assert.equal(idempotencyKey,"rfqh6-"+r.messageId);assert.equal(body.to[0],r.recipient);assert.equal(body.tags[0].value,r.correlation);
 assert.equal(sql("select count(*) from rfqh_assisted_private.confirmations;"),"1");
 stage="duplicate-and-legacy";
 // Same user, DIFFERENT real session: cannot consume the browser grant.
 assert.equal((await client.rpc("rfqh6_assisted_confirm",{p_secret:secret,p_operation:r.operationId})).error?.code,"42501");
 const repeat=await client.rpc("rfqh6_assisted_prepare",{p_secret:secret,p_review:{...r.input,reviewKey:randomUUID()}});
 assert.equal(repeat.error,null);assert.ok(uuid(repeat.data.operationId)&&repeat.data.operationId!==r.operationId);
 assert.equal((await client.rpc("rfqh6_assisted_confirm",{p_secret:secret,p_operation:repeat.data.operationId})).error?.code,"23505");
 assert.equal((await client.rpc("rfqh6_mark_notification",{p_message_id:r.messageId,p_status:"sent",p_provider_message_id:randomUUID(),p_error:null})).error?.code,"42501");
 assert.equal(sql("select count(*) from rfqh_assisted_private.confirmations;"),"1");assert.equal(posted,1);
 stage="signed-reconciliation";
 const callbackKey=Buffer.from(webhook.slice(6),"base64");
 const callback=async(eventId,event)=>{
   const raw=JSON.stringify(event),time=String(Math.floor(Date.now()/1000));
   const signature=createHmac("sha256",callbackKey).update(eventId+"."+time+"."+raw).digest("base64");
   return (await fetch(web+"/api/webhooks/resend",{method:"POST",redirect:"error",signal:AbortSignal.timeout(20000),headers:{
     "content-type":"application/json","svix-id":eventId,"svix-timestamp":time,"svix-signature":"v1,"+signature},body:raw})).status;
 };
 const event=type=>({type,created_at:new Date().toISOString(),data:{email_id:providerId,from:body.from,to:body.to,subject:body.subject,tags:{sss_negotiation_v1:r.correlation}}});
 const delivered=event("email.delivered"),deliveredId="local-d4-delivered-"+randomUUID();
 const legacyCount=sql("select count(*) from public.buyer_rfq_webhook_events;");
 assert.equal(await callback(deliveredId,delivered),200);assert.equal(await callback(deliveredId,delivered),200);
 assert.equal(await callback("local-d4-late-"+randomUUID(),event("email.sent")),200);
 const untagged=event("email.failed");delete untagged.data.tags;
 assert.equal(await callback("local-d4-untagged-"+randomUUID(),untagged),200);
 assert.equal(sql("select count(*) from public.buyer_rfq_webhook_events;"),legacyCount);
 assert.equal(sql("select count(*) from rfqh_assisted_private.transport_event_receipts;"),"2");
 assert.equal(sql("select delivery_state from rfqh_assisted_private.transport_intents;"),"delivered");
 assert.equal(sql("select status from public.buyer_rfq_dispatch_messages where id="+literal(r.ledgerId)+"::uuid;"),"delivered");
 assert.equal(posted,1);assert.equal(errors.length,0);
 stage="closed-after-fixture";
 sql("delete from rfqh_assisted_private.admissions where organization_id="+literal(owner.org)+"::uuid; update rfqh_assisted_private.settings set transport_secret_sha256=null where singleton;");
 assert.equal((await ready(client)).data,false);
 console.log("C5D4 RELEASE CONTRACT PASS",JSON.stringify({cliMigration:true,closedDefault:true,explicitBuyerButton:true,mobile390:true,foreignDenied:true,sessionBound:true,duplicateDenied:true,legacyMarkDenied:true,localPosts:posted,ledger:"delivered",eventReceipts:2,untaggedLegacyIgnored:true,realProviderCalls:0}));
}catch(e){console.error("C5D4 RELEASE CONTRACT FAIL",stage);throw Error("D4 failed at "+stage);}
finally{
 if(ctx)await ctx.close();if(browser)await browser.close();
 if(mock){mock.closeAllConnections();await new Promise(resolve=>mock.close(resolve));}
 await client.auth.signOut({scope:"local"});await other.auth.signOut({scope:"local"});
}
