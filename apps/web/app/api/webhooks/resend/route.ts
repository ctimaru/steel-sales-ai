import { createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { verifiedRfqh3LifecycleFields } from "@/lib/rfqh3-trusted-envelope";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function verifySvixSignature(input: {
  payload: string;
  id: string | null;
  timestamp: string | null;
  signature: string | null;
  secret: string;
}) {
  if (!input.id || !input.timestamp || !input.signature) return false;

  const timestampSeconds = Number(input.timestamp);
  if (!Number.isFinite(timestampSeconds)) return false;

  const nowSeconds = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSeconds - timestampSeconds) > 300) return false;

  const rawSecret = input.secret.startsWith("whsec_")
    ? input.secret.slice("whsec_".length)
    : input.secret;

  let secretBytes: Uint8Array;
  try {
    secretBytes = Uint8Array.from(Buffer.from(rawSecret, "base64"));
  } catch {
    return false;
  }

  const expected = Uint8Array.from(
    createHmac("sha256", secretBytes)
      .update(input.id + "." + input.timestamp + "." + input.payload)
      .digest(),
  );

  const candidates = input.signature
    .split(" ")
    .map((value) => value.trim())
    .filter(Boolean)
    .map((value) => {
      const [version, signature] = value.split(",", 2);
      return version === "v1" && signature ? signature : null;
    })
    .filter((value): value is string => Boolean(value));

  return candidates.some((candidate) => {
    try {
      const actual = Uint8Array.from(Buffer.from(candidate, "base64"));
      return actual.length === expected.length && timingSafeEqual(actual, expected);
    } catch {
      return false;
    }
  });
}

export async function POST(request: NextRequest) {
  const webhookSecret = process.env.RESEND_WEBHOOK_SECRET;
  const dbSecret = process.env.RFQ_WEBHOOK_DB_SECRET;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!webhookSecret || !dbSecret || !supabaseUrl || !publishableKey) {
    return NextResponse.json({ ok: false }, { status: 503 });
  }

  const payloadText = await request.text();
  const verified = verifySvixSignature({
    payload: payloadText,
    id: request.headers.get("svix-id"),
    timestamp: request.headers.get("svix-timestamp"),
    signature: request.headers.get("svix-signature"),
    secret: webhookSecret,
  });

  if (!verified) {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  let payload: {
    type?: string;
    data?: { email_id?: string; id?: string; tags?: unknown };
    created_at?: unknown;
  };

  try {
    payload = JSON.parse(payloadText) as typeof payload;
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  if (!payload || typeof payload !== "object" || Array.isArray(payload) ||
      typeof payload.type !== "string" ||
      (payload.data !== undefined && (!payload.data || typeof payload.data !== "object" || Array.isArray(payload.data)))) {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  const eventType = payload.type.trim();
  const providerMessageId =
    (typeof payload.data?.email_id === "string" ? payload.data.email_id.trim() : "") ||
    (typeof payload.data?.id === "string" ? payload.data.id.trim() : "") || null;
  const eventId = request.headers.get("svix-id") || "";

  const trackedEvents = new Set([
    "email.sent",
    "email.delivered",
    "email.delivery_delayed",
    "email.bounced",
    "email.complained",
    "email.failed",
    "email.suppressed",
  ]);

  if (!trackedEvents.has(eventType)) {
    return NextResponse.json({ ok: true, ignored: true });
  }

  const supabase = createSupabaseClient(supabaseUrl, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Signature already verified over the exact raw body. Assisted receipts
  // are matched by the durable opaque correlation, NEVER by a latest
  // dispatch or recipient. Unknown/malformed assisted tags cannot fall
  // back to the legacy handler. During rollout a missing RPC fails closed.
  const tags = payload.data?.tags;
  // The trusted first-invite writer is staging-only and disabled by default.
  // Tagged receipts never fall through to an ordinary or assisted writer.
  if (tags && typeof tags === "object" && !Array.isArray(tags) &&
      Object.prototype.hasOwnProperty.call(tags, "sss_rfq_invite_v1")) {
    if (Object.prototype.hasOwnProperty.call(tags, "sss_negotiation_v1")) {
      return NextResponse.json({ ok: false }, { status: 400 });
    }
    const correlation = (tags as Record<string, unknown>).sss_rfq_invite_v1;
    if (typeof correlation !== "string" || !/^[0-9a-f]{64}$/.test(correlation)) {
      return NextResponse.json({ ok: false }, { status: 400 });
    }
    const local = process.env.CI === "true" &&
      supabaseUrl === "http://127.0.0.1:54321" &&
      process.env.NEXT_PUBLIC_SITE_URL === "http://127.0.0.1:3000" &&
      !process.env.VERCEL_ENV && !process.env.RESEND_API_KEY &&
      !process.env.SUPABASE_SERVICE_ROLE_KEY;
    const staging = process.env.VERCEL_ENV === "preview" &&
      supabaseUrl === "https://lwrrrphakpbjhbzljqhn.supabase.co" &&
      process.env.CI !== "true";
    if (process.env.SUPER_AI1_E1B2_STAGING_RECEIPTS !== "1" || (!local && !staging)) {
      return NextResponse.json({ ok: false }, { status: 503 });
    }
    const fields = verifiedRfqh3LifecycleFields(eventId, payload, payloadText);
    if (!fields || !/^[^@\s]+@[^@\s]+\.example\.test$/.test(fields.recipient)) {
      return NextResponse.json({ ok: false }, { status: 400 });
    }
    const { data, error } = await supabase.rpc("super_ai1_e1b2_ingest_verified_receipt", {
      p_db_secret: dbSecret, p_event: fields.event, p_event_hash: fields.event_hash,
      p_provider: fields.provider, p_correlation: fields.correlation,
      p_sender_hash: fields.sender_hash, p_recipient_hash: fields.recipient_hash,
      p_subject_hash: fields.subject_hash, p_occurred: fields.occurred,
      p_kind: fields.kind, p_recipient: fields.recipient,
    });
    if (error) {
      // Preserve signed-event conflict and retry behavior; never log raw evidence.
      return NextResponse.json({ ok: false }, { status: error.code === "42501" ? 403 : 500 });
    }
    if (data === "unmatched" || data === "not_authorized") {
      return NextResponse.json({ ok: false, status: data }, { status: 409 });
    }
    if (typeof data !== "string" ||
        !["accepted","delayed","delivered","bounced","complained","failed","suppressed","duplicate","conflict"].includes(data)) {
      return NextResponse.json({ ok: false }, { status: 500 });
    }
    return NextResponse.json({ ok: true, status: data });
  }
  if (tags && typeof tags === "object" && !Array.isArray(tags) &&
      Object.prototype.hasOwnProperty.call(tags, "sss_negotiation_v1")) {
    const correlation = (tags as Record<string, unknown>).sss_negotiation_v1;
    if (typeof correlation !== "string" || !/^[0-9a-f]{64}$/.test(correlation)) {
      return NextResponse.json({ ok: false }, { status: 400 });
    }
    const { error: assistedError } = await supabase.rpc("rfqh6_assisted_ingest_resend_event", {
      p_db_secret: dbSecret,
      p_event_id: eventId,
      p_event: payload,
    });
    if (assistedError) {
      // No raw provider event, recipient, signature, capability or SQL
      // exception text is emitted to logs.
      console.error("Assisted negotiation webhook receipt failed:", assistedError.code);
      return NextResponse.json({ ok: false }, { status: assistedError.code === "22023" ? 400 : 503 });
    }
    return NextResponse.json({ ok: true });
  }
  const { error } = await supabase.rpc("rfqh3_ingest_resend_event", {
    p_db_secret: dbSecret,
    p_event_id: eventId,
    p_event_type: eventType,
    p_provider_message_id: providerMessageId,
    p_payload: payload,
  });

  if (error) {
    console.error("RFQH3 Resend webhook ingest failed:", error.code);
    return NextResponse.json({ ok: false }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
