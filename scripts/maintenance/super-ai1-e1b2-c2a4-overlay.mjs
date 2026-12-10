/** A4 exact ordinary PO path overlay. No order authority granted to SUPER-AI1. */
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync,writeFileSync} from "node:fs";
import path from "node:path";
import {execFileSync} from "node:child_process";
const root=path.resolve(process.argv[2]??"");
assert.equal(path.basename(root),"candidate");
assert.equal(execFileSync("git",["rev-parse","HEAD"],{cwd:root,encoding:"utf8"}).trim(),"d1fffe3c4df8a6f46f63dc2673fe41c07d8d715f");
const file=path.join(root,"apps/web/app/(italian)/(workspace)/marketplace/rfq-hub/[rfqId]/po-actions.ts");
const bytes=readFileSync(file);
assert.equal(createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex"),"e0255b667e1eed96e871117f4434c48fa06eba94");
const once=(s,a,b)=>{assert.equal(s.split(a).length,2,"Nonunique PO overlay anchor");return s.replace(a,()=>b);};
let s=bytes.toString("utf8");
s=once(s,'"use server";','"use server";\n\nimport { postCommercialEmail } from "@/lib/super-ai1-e1b2-commercial-egress";');
s=once(s,"const recipient = prepared.supplier_email?.trim() || null;","const recipient = prepared.supplier_email?.trim().toLowerCase() || null;");
const a=s.indexOf('    const response = await fetch("https://api.resend.com/emails", {');
const b=s.indexOf("\n\n    const payload =",a);
assert.ok(a>=0&&b>a);
s=once(s,s.slice(a,b),String.raw`    const versionId = prepared.po_version_id;
    const endpoint = process.env.FLOW1_LOCAL_PROVIDER === "true"
      ? "http://127.0.0.1:38081/emails" : "https://api.resend.com/emails";
    const response = await postCommercialEmail({
      endpoint, apiKey, recipient, idempotencyKey: security.idempotencyKey,
      body: JSON.stringify({
        from: process.env.PO_EMAIL_FROM || process.env.RFQ_EMAIL_FROM ||
          "Smart Steel Sales <orders@smartsteelsales.com>",
        to: [recipient], subject: email.subject, html: email.html, text: email.text,
        reply_to: user.email ? [user.email] : undefined,
      }),
    }, async () => {
      const {data,error} = await supabase.rpc("rfqh9_delivery_preflight", {
        p_po_version_id: versionId, p_token_hash: security.tokenHash,
        p_recipient_email: recipient, p_idempotency_key: security.idempotencyKey,
      });
      return !error && data === true;
    });`);
writeFileSync(file,s);
console.log("E1B2_C2A4_PO_OVERLAY_PASS: exact ordinary PO POST behind shared gate, no new order authority");
