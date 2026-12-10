/** A3 exact fourth-path overlay. Run only on A2's pinned disposable checkout. */
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync,writeFileSync} from "node:fs";
import path from "node:path";
import {execFileSync} from "node:child_process";
const root=path.resolve(process.argv[2]??"");
assert.equal(path.basename(root),"candidate");
assert.equal(execFileSync("git",["rev-parse","HEAD"],{cwd:root,encoding:"utf8"}).trim(),"d1fffe3c4df8a6f46f63dc2673fe41c07d8d715f");
const file=path.join(root,"apps/web/app/(italian)/(public)/rfq/respond/[token]/actions.ts");
const bytes=readFileSync(file),blob=createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex");
assert.equal(blob,"9733c4e4fe47d9fe20838a82944efb706f0f8c21");
const once=(s,a,b)=>{assert.equal(s.split(a).length,2,"Nonunique supplier overlay anchor");return s.replace(a,()=>b);};
let s=bytes.toString("utf8");
s=once(s,'"use server";','"use server";\n\nimport { postCommercialEmail } from "@/lib/super-ai1-e1b2-commercial-egress";');
const a=s.indexOf('        const response = await fetch("https://api.resend.com/emails", {');
const b=s.indexOf("\n\n        if (!response.ok)",a);
assert.ok(a>=0&&b>a);
s=once(s,s.slice(a,b),String.raw`        const recipient = context.buyer_email.trim().toLowerCase();
        const messageId = postPayload.message_id;
        const key = "rfqh6-supplier-" + messageId;
        const endpoint = process.env.FLOW1_LOCAL_PROVIDER === "true"
          ? "http://127.0.0.1:38081/emails" : "https://api.resend.com/emails";
        const response = await postCommercialEmail({
          endpoint, apiKey, recipient, idempotencyKey: key,
          body: JSON.stringify({
            from: process.env.RFQ_EMAIL_FROM || "Smart Steel Sales <rfq@smartsteelsales.com>",
            to: [recipient], subject: email.subject, html: email.html, text: email.text,
          }),
        }, async () => {
          const {data,error} = await supabase.rpc("rfqh6_supplier_delivery_preflight", {
            p_token_hash: hash, p_message_id: messageId,
            p_recipient_email: recipient, p_idempotency_key: key, p_body: cleanBody,
          });
          return !error && data === true;
        });`);
const oldError='          const providerError = await response.text().catch(() => "");\n          console.error(\n            "RFQH6 supplier-to-buyer notification failed:",\n            providerError || response.statusText,\n          );';
s=once(s,oldError,'          console.error("RFQH6 supplier-to-buyer notification failed:", response.status);');
writeFileSync(file,s);
const direct=execFileSync("git",["grep","-l","-e","api.resend.com/emails","-e","new Resend(","-e",".emails.send(","--","apps/web"],{cwd:root,encoding:"utf8"}).trim().split("\n").filter(Boolean);
const classified=[
 "apps/web/app/(italian)/(public)/rfq/respond/[token]/actions.ts",
 "apps/web/app/(italian)/(workspace)/marketplace/rfq-hub/[rfqId]/negotiation-actions.ts",
 "apps/web/app/(italian)/(workspace)/marketplace/rfq-hub/[rfqId]/po-actions.ts",
 "apps/web/app/(italian)/(workspace)/marketplace/rfq-hub/actions.ts",
 "apps/web/lib/commercial-negotiation-delivery-transport.ts",
 "apps/web/lib/registration-outcome-email.server.ts",
 "apps/web/lib/rfqc1-received-email-api.ts",
 "apps/web/tests/product-flow1-local-email-server.cjs",
 "apps/web/tests/product-flow1-local-provider.test.mjs",
 "apps/web/tests/rfqc1-email1c-received-api.test.mjs"
].sort();
assert.deepEqual(direct.sort(),classified,"Provider inventory drift requires reconciliation");
console.log("E1B2_C2A3_OVERLAY_PASS: exact fourth path with message/token/recipient gate; ten tracked provider references classified; PO remains separate release gate");
