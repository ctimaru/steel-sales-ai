/** Apply candidate-only overlay to the exact previously accepted checkout.
 * Never invoked against the main working tree or hosted runtime.
 */
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync,writeFileSync,copyFileSync} from "node:fs";
import path from "node:path";
import {execFileSync} from "node:child_process";
const root=path.resolve(process.argv[2]??"");
assert.equal(path.basename(root),"candidate");
assert.equal(execFileSync("git",["rev-parse","HEAD"],{cwd:root,encoding:"utf8"}).trim(),"d1fffe3c4df8a6f46f63dc2673fe41c07d8d715f");
const blob=b=>createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");
function once(s,a,b){assert.equal(s.split(a).length,2,"Nonunique overlay anchor "+a);return s.replace(a,()=>b);}
function edit(file,expected,fn){
 const p=path.join(root,file),bytes=readFileSync(p);assert.equal(blob(bytes),expected,file);
 const s=bytes.toString("utf8"),next=fn(s);assert.notEqual(s,next);writeFileSync(p,next);
}
const helper=readFileSync(new URL("./super-ai1-e1b2-commercial-egress.ts",import.meta.url));
assert.equal(blob(helper),"6d279645ca51455134d8519aa2a507bd4d79cc14");
writeFileSync(path.join(root,"apps/web/lib/super-ai1-e1b2-commercial-egress.ts"),helper);
const directive='"use server";';
const imported=directive+'\n\nimport { postCommercialEmail } from "@/lib/super-ai1-e1b2-commercial-egress";';
function fetchBlock(s,start,end,endpoint){
 const a=s.indexOf(start),b=s.indexOf(end,a);assert.ok(a>=0&&b>a);
 const old=s.slice(a,b),i=old.indexOf("    body: "),j=old.indexOf("\n    cache:",i);
 assert.ok(i>=0&&j>i);
 const body=old.slice(i,j);
 if(endpoint==="endpoint")assert.equal(body,"    body: serializeRfqh3Envelope(input),");
 else assert.ok(body.startsWith("    body: JSON.stringify({")&&body.endsWith("}),"));
 const replacement='  const response = await postCommercialEmail({\n    endpoint: '+endpoint+',\n    apiKey: input.apiKey,\n    recipient: input.recipient,\n    idempotencyKey: input.idempotencyKey,\n'+body+'\n  }, input.authorize);\n';
 return once(s,old,replacement);
}
edit("apps/web/app/(italian)/(workspace)/marketplace/rfq-hub/actions.ts","97cdbbf2a403e254b93068061d9e0ee8123b75bb",s=>{
 s=once(s,directive,imported);
 s=once(s,'async function sendRfqh3Email(input: {\n','async function sendRfqh3Email(input: {\n  authorize: () => Promise<boolean>;\n');
 s=once(s,'  if (error || data !== true) throw new Error("Destinatario non più idoneo all\'invio RFQ.");','  if (error || data !== true) throw new Error("Destinatario non più idoneo all\'invio RFQ.");\n  return true;');
 const re=/      await requireRfqh3DeliveryPreflight\(([^;\n]+)\);\n      const providerMessageId = await sendRfqh3Email\(\{\n/g;
 assert.equal([...s.matchAll(re)].length,3);
 s=s.replace(re,(_,args)=>'      const providerMessageId = await sendRfqh3Email({\n        authorize: () => requireRfqh3DeliveryPreflight('+args+'),\n');
 return fetchBlock(s,"  const response = await fetch(endpoint, {","\n  const body =", "endpoint");
});
edit("apps/web/app/(italian)/(workspace)/marketplace/rfq-hub/[rfqId]/negotiation-actions.ts","3e23abb01c38a6ff2aafdbe44c71f3637d7b1b29",s=>{
 s=once(s,directive,imported);
 s=once(s,'async function sendEmail(input: {\n','async function sendEmail(input: {\n  authorize: () => Promise<boolean>;\n');
 s=once(s,'    const providerMessageId = await sendEmail({\n','    const providerMessageId = await sendEmail({\n      authorize: async () => {\n        const {data,error} = await input.supabase.rpc("rfqh6_delivery_preflight", {\n          p_message_id: input.messageId, p_dispatch_id: context.dispatch.id,\n          p_recipient_email: context.supplier.supplier_email_normalized!,\n          p_idempotency_key: "rfqh6-" + input.messageId,\n        });\n        return !error && data === true;\n      },\n');
 return fetchBlock(s,'  const response = await fetch("https://api.resend.com/emails", {',"\n  const payload =",'process.env.FLOW1_LOCAL_PROVIDER === "true" ? "http://127.0.0.1:38081/emails" : "https://api.resend.com/emails"');
});
edit("apps/web/lib/commercial-negotiation-delivery-transport.ts","8d92889805a8dc00a3726430d41180b29271f492",s=>{
 s=once(s,'import { createHash } from "node:crypto";','import { createHash } from "node:crypto";\nimport { assertCommercialEgress, postCommercialEmail } from "./super-ai1-e1b2-commercial-egress.ts";');
 s=once(s,'  let reservation:Reservation;','  const envelope={endpoint:target.url,apiKey:target.key,recipient:prepared.intent.identity.recipient,idempotencyKey:prepared.idempotencyKey,body:prepared.requestBody};\n  try{assertCommercialEgress(envelope);}catch{return result("blocked");}\n  let reservation:Reservation;');
 const a=s.indexOf('    if(await store.authorizePost('),b=s.indexOf('\n    if(!response.ok)',a);
 assert.ok(a>=0&&b>a);
 return once(s,s.slice(a,b),'    const response=await postCommercialEmail(envelope,()=>store.authorizePost(prepared.intent,lease));');
});
// Discover other direct provider egress in the exact application; inventory
// is a release blocker, not proof that three known send sites are exhaustive.
const matches=execFileSync("git",["grep","-l","-e","api.resend.com/emails","-e","new Resend(","-e",".emails.send(","--","apps/web"],{cwd:root,encoding:"utf8"}).trim().split("\n").filter(Boolean);
console.log("E1B2_C2A2_PROVIDER_INVENTORY",JSON.stringify(matches));
console.log("E1B2_C2A2_OVERLAY_PASS: exact three transport sources patched; shared egress before POST");
