"use server";

import { postCommercialEmail } from "@/lib/super-ai1-e1b2-commercial-egress";
import { isProtectedReviewMode } from "@/lib/super-ai1-e1b2-staging-mode";

import { selectRfqc1ReplyToFromServer } from "@/lib/rfqc1-inbound-email";
import { serializeRfqh3Envelope } from "@/lib/rfqh3-trusted-envelope";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";

import {
  buildRfqh3Email,
  buildRfqh3RecipientLinks,
  buildRfqh3ReminderEmail,
  createRfqh3DispatchSecurity,
  createRfqh3ReminderIdempotencyKey,
  type Rfqh3EmailLine,
} from "@/lib/rfqh3-dispatch";
import { legalIdentityConfigured } from "@/lib/legal";
import { trackServerProductEvent } from "@/lib/product-analytics-events.server";
import { matchesConfirmedRecipients } from "@/lib/rfq-dispatch-recipient-check";
import { officeWriteDenied } from "@/lib/office-profile-guard";
import { parseNetworkProAccess } from "@/lib/network-pro-coverage";
import { rfqNetworkScope, type RfqNetworkScope } from "@/lib/rfq-network-scope-display";
import { createClient } from "@/lib/supabase/server";

export type SupplierCandidate = {
  identity_key: string;
  source:
    | "recent"
    | "private_contact"
    | "private_company"
    | "network_contact"
    | "network_company"
    | "platform_organization";
  company_name: string | null;
  contact_name: string | null;
  email: string | null;
  country_code: string | null;
  delivery_channel: "email" | "platform" | "both";
  supplier_company_id: string | null;
  supplier_contact_id: string | null;
  supplier_network_company_id: string | null;
  supplier_network_contact_id: string | null;
  supplier_organization_id: string | null;
  last_used_at: string | null;
  preferred: boolean;
};

export type SupplierCandidateResult = {
  ok: boolean;
  networkEnabled?: boolean;
  candidates?: SupplierCandidate[];
  error?: string;
};

type AddSupplierInput = {
  rfqId: string;
  identitySource?: SupplierCandidate["source"] | "manual";
  supplierName?: string | null;
  supplierEmail?: string | null;
  supplierCompanyId?: string | null;
  supplierContactId?: string | null;
  supplierNetworkCompanyId?: string | null;
  supplierNetworkContactId?: string | null;
  supplierOrganizationId?: string | null;
  suppressAnalytics?: boolean;
};

export async function searchBuyerRfqSuppliers(
  rfqId: string,
  query = "",
): Promise<SupplierCandidateResult> {
  const supabase = await createClient();
  const { data: authData } = await supabase.auth.getUser();

  if (!authData.user) {
    return { ok: false, error: "Accedi per cercare i fornitori." };
  }

  const cleanRfqId = rfqId.trim();
  if (!cleanRfqId) return { ok: false, error: "RFQ non valido." };

  const { data, error } = await supabase.rpc("rfqh2_supplier_candidates", {
    p_rfq_id: cleanRfqId,
    p_query: query.trim() || null,
    p_limit: 40,
  });

  if (error || !data || typeof data !== "object" || Array.isArray(data)) {
    console.error("RFQH2 supplier candidate search failed:", error?.message);
    return { ok: false, error: "Non è stato possibile cercare i fornitori." };
  }

  const payload = data as {
    network_enabled?: unknown;
    candidates?: unknown;
  };

  const rawCandidates = Array.isArray(payload.candidates)
    ? payload.candidates.filter(
        (candidate): candidate is Omit<SupplierCandidate, "preferred"> =>
          Boolean(
            candidate &&
              typeof candidate === "object" &&
              !Array.isArray(candidate) &&
              typeof (candidate as SupplierCandidate).identity_key === "string",
          ),
      )
    : [];

  const networkCompanyIds = Array.from(
    new Set(
      rawCandidates
        .map((candidate) => candidate.supplier_network_company_id)
        .filter((value): value is string => Boolean(value)),
    ),
  );

  let preferredNetworkIds = new Set<string>();
  let preferredIdentityKeys = new Set<string>();

  const { data: campaign } = await supabase
    .from("buyer_rfq_campaigns")
    .select("organization_id")
    .eq("id", cleanRfqId)
    .maybeSingle();

  if (campaign?.organization_id) {
    const identityKeys = rawCandidates.map((candidate) => candidate.identity_key);

    const [savedResult, profileResult] = await Promise.all([
      networkCompanyIds.length
        ? supabase
            .from("network_saved_companies")
            .select("network_company_id")
            .eq("organization_id", campaign.organization_id)
            .eq("user_id", authData.user.id)
            .in("network_company_id", networkCompanyIds)
        : Promise.resolve({ data: [], error: null }),
      identityKeys.length
        ? supabase
            .from("buyer_supplier_profiles")
            .select("identity_key")
            .eq("organization_id", campaign.organization_id)
            .eq("owner_user_id", authData.user.id)
            .eq("preferred", true)
            .in("identity_key", identityKeys)
        : Promise.resolve({ data: [], error: null }),
    ]);

    if (savedResult.error) {
      console.error("RFQH2 Network saved supplier lookup failed:", savedResult.error.message);
    } else {
      preferredNetworkIds = new Set(
        (savedResult.data ?? []).map((row) => row.network_company_id),
      );
    }

    if (profileResult.error) {
      console.error("RFQH11 preferred supplier lookup failed:", profileResult.error.message);
    } else {
      preferredIdentityKeys = new Set(
        (profileResult.data ?? []).map((row) => row.identity_key),
      );
    }
  }

  const candidates: SupplierCandidate[] = rawCandidates.map((candidate) => ({
    ...candidate,
    preferred: Boolean(
      preferredIdentityKeys.has(candidate.identity_key) ||
        (candidate.supplier_network_company_id &&
          preferredNetworkIds.has(candidate.supplier_network_company_id)),
    ),
  }));

  return {
    ok: true,
    networkEnabled: payload.network_enabled === true,
    candidates,
  };
}

export async function addSupplierToBuyerRfq(
  input: AddSupplierInput,
): Promise<{ ok: boolean; supplierId?: string; error?: string }> {
  const supabase = await createClient();
  const { data: authData } = await supabase.auth.getUser();

  if (!authData.user) {
    return { ok: false, error: "Accedi per modificare il RFQ." };
  }
  const profileDenied = await officeWriteDenied("purchasing");
  if (profileDenied) return { ok: false, error: profileDenied };

  const rfqId = input.rfqId.trim();
  const supplierName = input.supplierName?.trim() || null;
  const supplierEmail = input.supplierEmail?.trim() || null;
  const hasResolvedIdentity = Boolean(
    input.supplierCompanyId ||
      input.supplierContactId ||
      input.supplierNetworkCompanyId ||
      input.supplierNetworkContactId ||
      input.supplierOrganizationId,
  );

  if (!rfqId) return { ok: false, error: "RFQ non valido." };
  if (!supplierEmail && !hasResolvedIdentity) {
    return { ok: false, error: "Inserisci l'email del fornitore." };
  }

  const { data, error } = await supabase.rpc("rfqh2_add_supplier", {
    p_rfq_id: rfqId,
    p_identity_source: input.identitySource ?? "manual",
    p_supplier_name: supplierName,
    p_supplier_email: supplierEmail,
    p_supplier_company_id: input.supplierCompanyId ?? null,
    p_supplier_contact_id: input.supplierContactId ?? null,
    p_supplier_network_company_id: input.supplierNetworkCompanyId ?? null,
    p_supplier_network_contact_id: input.supplierNetworkContactId ?? null,
    p_supplier_organization_id: input.supplierOrganizationId ?? null,
  });

  if (error) {
    console.error("RFQH2 add supplier failed:", error.message);
    return {
      ok: false,
      error: error.message.includes("already added")
        ? "Questo fornitore è già presente nel RFQ."
        : error.message.includes("Scoped Network recipient is no longer eligible")
          ? "Il destinatario non rientra più nel modulo attivo o il suo recapito non è più verificato. Aggiorna la selezione."
        : error.message.includes("Network access required")
          ? "Il Network non è incluso nel piano attivo di questa azienda."
          : error.message.includes("no usable email")
            ? "Questo fornitore non ha ancora un canale email o un account collegato utilizzabile."
            : error.message.includes("invalid")
              ? "L'indirizzo email del fornitore non è valido."
              : "Non è stato possibile aggiungere il fornitore.",
    };
  }

  const supplierId = typeof data === "string" ? data : null;
  if (!supplierId) {
    return { ok: false, error: "Fornitore aggiunto senza identificativo." };
  }

  revalidatePath("/marketplace/rfq-hub");
  revalidatePath("/marketplace/rfq-hub/" + rfqId);
  if (!input.suppressAnalytics) await trackServerProductEvent("rfq_supplier_added", { mode: "single", supplier_count: 1 });
  return { ok: true, supplierId };
}


// BD14: one client request for up to 20 selected supplier identities.
// Individual existing authorization, identity resolution, dedupe and entitlement
// checks remain enforced by addSupplierToBuyerRfq / rfqh2_add_supplier.
export async function addSuppliersToBuyerRfqBulk(input: {
  rfqId: string;
  candidates: SupplierCandidate[];
}): Promise<{ ok: boolean; addedKeys: string[]; failed: Array<{ key: string; error: string }>; error?: string }> {
  if (!Array.isArray(input.candidates) || input.candidates.length < 1 || input.candidates.length > 20) {
    return { ok: false, addedKeys: [], failed: [], error: "Seleziona da 1 a 20 fornitori per volta." };
  }
  const seen = new Set<string>();
  const addedKeys: string[] = [];
  const failed: Array<{ key: string; error: string }> = [];
  for (const candidate of input.candidates) {
    const key = typeof candidate?.identity_key === "string" ? candidate.identity_key : "";
    if (!key || seen.has(key)) {
      failed.push({ key, error: "Identità mancante o ripetuta nella selezione." });
      continue;
    }
    seen.add(key);
    try {
      const result = await addSupplierToBuyerRfq({
        rfqId: input.rfqId,
        identitySource: candidate.source,
        supplierName: candidate.company_name,
        supplierEmail: candidate.email,
        supplierCompanyId: candidate.supplier_company_id,
        supplierContactId: candidate.supplier_contact_id,
        supplierNetworkCompanyId: candidate.supplier_network_company_id,
        supplierNetworkContactId: candidate.supplier_network_contact_id,
        supplierOrganizationId: candidate.supplier_organization_id,
        suppressAnalytics: true,
      });
      if (result.ok) addedKeys.push(key);
      else failed.push({ key, error: result.error || "Aggiunta non riuscita." });
    } catch {
      failed.push({ key, error: "Errore temporaneo durante l'aggiunta." });
    }
  }
  if (addedKeys.length > 0) await trackServerProductEvent("rfq_supplier_added", { mode: "bulk", supplier_count: addedKeys.length });
  return { ok: failed.length === 0, addedKeys, failed };
}

// DISTINTA2: step 2 «A chi lo chiedi». Groups of suppliers for a draft RFQ
// (saved in the Network, already used, private contacts, recommended for the
// product families of the bill). Read-only; adding still goes through
// addSupplierToBuyerRfq / addSuppliersToBuyerRfqBulk and their checks.
export type SupplierPickerGroup = "saved" | "recent" | "contacts" | "recommended";
export type SupplierPickerCandidate = SupplierCandidate & {
  group: SupplierPickerGroup;
  reachable: boolean;
  reason: string | null;
};
export type SupplierPickerResult = {
  ok: boolean;
  networkEnabled?: boolean;
  networkScope?: RfqNetworkScope;
  families?: string[];
  candidates?: SupplierPickerCandidate[];
  error?: string;
};

const pickerGroups = new Set<SupplierPickerGroup>(["saved", "recent", "contacts", "recommended"]);

export async function getBuyerRfqSupplierPicker(rfqId: string): Promise<SupplierPickerResult> {
  const supabase = await createClient();
  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) return { ok: false, error: "Accedi per scegliere i fornitori." };
  const cleanRfqId = rfqId.trim();
  if (!cleanRfqId) return { ok: false, error: "RFQ non valido." };

  const { data, error } = await supabase.rpc("distinta2_supplier_picker", { p_rfq_id: cleanRfqId });
  if (error || !data || typeof data !== "object" || Array.isArray(data)) {
    console.error("DISTINTA2 supplier picker failed:", error?.message);
    return { ok: false, error: "Non è stato possibile caricare i fornitori." };
  }
  const payload = data as { network_enabled?: unknown; legacy_full_network?: unknown; families?: unknown; candidates?: unknown };
  const candidates = (Array.isArray(payload.candidates) ? payload.candidates : [])
    .filter((item): item is Record<string, unknown> =>
      Boolean(item && typeof item === "object" && !Array.isArray(item)
        && typeof (item as Record<string, unknown>).identity_key === "string"
        && pickerGroups.has((item as Record<string, unknown>).group as SupplierPickerGroup)))
    .map((item) => ({
      ...(item as unknown as Omit<SupplierPickerCandidate, "preferred">),
      reachable: item.reachable === true,
      // Same role wording as the Network (lib/network-taxonomy-it.ts).
      reason: typeof item.reason === "string"
        ? item.reason.replace(/\bDistributore\b/, "Commerciante").replace(/\bLavorazioni\b/, "Terzista")
        : null,
      preferred: item.group === "saved",
    }));
  // Display only: the existing owner-bound picker is still the authority
  // for candidate visibility. Never turn a module grant into full Network access.
  const networkEnabled = payload.network_enabled === true;
  const legacyNetworkEnabled = typeof payload.legacy_full_network === "boolean" ? payload.legacy_full_network : networkEnabled;
  let networkScope = rfqNetworkScope(legacyNetworkEnabled, null);
  if (!legacyNetworkEnabled) {
    try {
      const owned = await supabase.from("buyer_rfq_campaigns")
        .select("organization_id").eq("id", cleanRfqId)
        .eq("owner_user_id", authData.user.id).in("status", ["draft", "ready"]).maybeSingle();
      if (!owned.error && owned.data?.organization_id) {
        const scope = await supabase.rpc("netpro1b_access_state", {
          p_organization_id: owned.data.organization_id,
        });
        if (!scope.error && scope.data?.organization_id === owned.data.organization_id) {
          networkScope = rfqNetworkScope(false, parseNetworkProAccess(scope.data));
        }
      }
    } catch { /* Unknown is a display state, never an unlock or a billing claim. */ }
  }
  return {
    ok: true,
    networkEnabled,
    networkScope,
    families: Array.isArray(payload.families) ? payload.families.filter((f): f is string => typeof f === "string") : [],
    candidates,
  };
}

export async function removeSupplierFromBuyerRfq(
  rfqId: string,
  supplierId: string,
): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createClient();
  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) return { ok: false, error: "Accedi per modificare la RFQ." };
  const profileDenied = await officeWriteDenied("purchasing");
  if (profileDenied) return { ok: false, error: profileDenied };
  if (!rfqId.trim() || !supplierId.trim()) return { ok: false, error: "Fornitore non valido." };

  const { error } = await supabase.rpc("distinta2_remove_supplier", {
    p_rfq_id: rfqId.trim(),
    p_supplier_id: supplierId.trim(),
  });
  if (error) {
    console.error("DISTINTA2 remove supplier failed:", error.message);
    return {
      ok: false,
      error: error.message.includes("before the RFQ is sent") || error.message.includes("already has activity")
        ? "La richiesta è già partita: questo fornitore non si può più togliere."
        : "Non è stato possibile togliere il fornitore.",
    };
  }
  revalidatePath("/rfq-hub/" + rfqId.trim());
  return { ok: true };
}

// BD16: non-blocking operational funnel signal. Never accepts a supplier list,
// email, campaign title, quote, recipient address or tracking identifier.
export async function recordBuyerRfqRecipientReview(rfqId: string): Promise<void> {
  if (!/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(rfqId)) return;
  const supabase = await createClient();
  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) return;
  const { data: owned } = await supabase
    .from("buyer_rfq_campaigns")
    .select("id")
    .eq("id", rfqId)
    .eq("owner_user_id", authData.user.id)
    .in("status", ["draft", "ready"])
    .maybeSingle();
  if (!owned) return;
  await trackServerProductEvent("rfq_recipient_reviewed");
}

type LaunchBuyerRfqInput = {
  rfqId: string;
  dueAt?: string | null;
  buyerMessage?: string | null;
  /** BD14: compare the reviewed recipient list with the live server-side set. */
  expectedSupplierIds?: string[];
};

async function loadRfqh3EmailContext(
  supabase: Awaited<ReturnType<typeof createClient>>,
  rfqId: string,
) {
  const { data: campaign } = await supabase
    .from("buyer_rfq_campaigns")
    .select("id,title,status,organization_id,source_distinta_id,due_at,buyer_message")
    .eq("id", rfqId)
    .maybeSingle();

  if (!campaign) return null;

  const [{ data: organization }, { data: suppliers }, { data: lines }] = await Promise.all([
    supabase
      .from("organizations")
      .select("name")
      .eq("id", campaign.organization_id)
      .maybeSingle(),
    supabase
      .from("buyer_rfq_suppliers")
      .select("id,supplier_name,supplier_email_normalized,status,supplier_network_contact_id,supplier_organization_id")
      .eq("rfq_id", rfqId)
      .order("created_at", { ascending: true }),
    supabase
      .from("buyer_distinta_lines")
      .select("line_position,description,standard_code,grade_code,finish_code,quantity_mode,quantity,bar_length_m,weight_kg_m,line_meters,line_tonnes,note")
      .eq("distinta_id", campaign.source_distinta_id)
      .order("line_position", { ascending: true }),
  ]);

  return {
    campaign,
    organizationName: organization?.name || "Buyer Smart Steel Sales",
    suppliers: suppliers ?? [],
    lines: (lines ?? []).map((line) => ({
      position: Number(line.line_position),
      description: line.description,
      standardCode: line.standard_code,
      gradeCode: line.grade_code,
      finishCode: line.finish_code,
      quantityMode: line.quantity_mode,
      quantity: Number(line.quantity),
      barLengthM: line.bar_length_m === null ? null : Number(line.bar_length_m),
      weightKgM: Number(line.weight_kg_m),
      lineMeters: Number(line.line_meters),
      lineTonnes: Number(line.line_tonnes),
      note: line.note,
    })) satisfies Rfqh3EmailLine[],
  };
}

// Last check against current authenticated DB state, not the earlier UI
// preview or cached recipient list. Fail closed on RPC error or absence.
async function requireRfqh3DeliveryPreflight(
  supabase: Awaited<ReturnType<typeof createClient>>,
  dispatchId: string, recipient: string, key: string, kind: "invite" | "reminder",
) {
  const {data,error} = await supabase.rpc("rfqh3_delivery_preflight", {
    p_dispatch_id: dispatchId, p_recipient_email: recipient,
    p_idempotency_key: key, p_kind: kind,
  });
  if (error || data !== true) throw new Error("Destinatario non più idoneo all'invio RFQ.");
  return true;
}

async function sendRfqh3Email(input: {
  authorize: () => Promise<boolean>;
  apiKey: string;
  from: string;
  replyTo: string | null;
  recipient: string;
  idempotencyKey: string;
  subject: string;
  html: string;
  text: string;
  headers?: Record<string, string>;
}) {
  // The CI fixture must NEVER fall through to the real Resend endpoint.
  // Only a disposable 127.0.0.1 Next+Supabase environment may use the local
  // adapter, which itself validates two synthetic recipients and idempotency.
  const localFlow1 = process.env.FLOW1_LOCAL_PROVIDER === "true";
  if (input.apiKey === "flow1-local-synthetic" && !localFlow1) {
    throw new Error("Synthetic Resend credential cannot be used outside FLOW1 CI");
  }
  let endpoint = "https://api.resend.com/emails";
  if (localFlow1) {
    const safe = process.env.CI === "true" &&
      process.env.NODE_ENV !== "production" &&
      process.env.RESEND_API_KEY === "flow1-local-synthetic" &&
      process.env.NEXT_PUBLIC_SITE_URL === "http://127.0.0.1:3000" &&
      process.env.NEXT_PUBLIC_SUPABASE_URL === "http://127.0.0.1:54321" &&
      process.env.FLOW1_EMAIL_LOCAL_URL === "http://127.0.0.1:38081/emails";
    if (!safe) throw new Error("FLOW1 local email transport refused unsafe configuration");
    endpoint = "http://127.0.0.1:38081/emails";
  }
  const response = await postCommercialEmail({
    endpoint: endpoint,
    apiKey: input.apiKey,
    recipient: input.recipient,
    idempotencyKey: input.idempotencyKey,
    body: serializeRfqh3Envelope(input),
  }, input.authorize);

  const body = (await response.json().catch(() => ({}))) as {
    id?: string;
    message?: string;
  };

  if (!response.ok || !body.id) {
    throw new Error(body.message || "Resend provider error");
  }

  return body.id;
}

export async function launchBuyerRfq(
  input: LaunchBuyerRfqInput,
): Promise<{ ok: boolean; sentCount?: number; failedCount?: number; error?: string }> {
  if (isProtectedReviewMode()) return { ok:false, error:"Trasmissione disattivata nella preview protetta." };
  const supabase = await createClient();
  const { data: authData } = await supabase.auth.getUser();
  const user = authData.user;

  if (!user) return { ok: false, error: "Accedi per inviare la RFQ." };
  const profileDenied = await officeWriteDenied("purchasing");
  if (profileDenied) return { ok: false, error: profileDenied };

  const apiKey = process.env.RESEND_API_KEY;
  const inviteSecret = process.env.RFQ_INVITE_SECRET;
  if (!apiKey || !inviteSecret) {
    return {
      ok: false,
      error: "Il canale email RFQ non è ancora configurato sul server.",
    };
  }

  const context = await loadRfqh3EmailContext(supabase, input.rfqId.trim());
  if (!context) return { ok: false, error: "RFQ non trovata." };
  if (input.expectedSupplierIds && !matchesConfirmedRecipients(input.expectedSupplierIds, context.suppliers.map((supplier) => supplier.id))) {
    return { ok: false, error: "I destinatari sono cambiati dopo la conferma. Ricarica la pagina e verifica di nuovo prima dell’invio." };
  }
  if (!["draft", "ready"].includes(context.campaign.status)) {
    return { ok: false, error: "Questa RFQ è già stata avviata." };
  }
  if (!context.suppliers.length) {
    return { ok: false, error: "Aggiungi almeno un fornitore prima dell'invio." };
  }
  // RFQ-MAIL2: companies reached only through a Network public company
  // channel (not registered on the platform) receive email only once the
  // controller identity is configured for /privacy and the email footer.
  if (
    !legalIdentityConfigured() &&
    context.suppliers.some(
      (supplier) => supplier.supplier_network_contact_id && !supplier.supplier_organization_id,
    )
  ) {
    return {
      ok: false,
      error:
        "L'invio ad aziende non registrate non è ancora attivo. Rimuovi i fornitori trovati nel Network senza account oppure attendi l'attivazione del canale email.",
    };
  }
  if (context.suppliers.some((supplier) => !supplier.supplier_email_normalized)) {
    return {
      ok: false,
      error: "Tutti i fornitori devono avere un indirizzo email utilizzabile prima del launch.",
    };
  }

  const dueAt = input.dueAt?.trim() || null;
  const buyerMessage = input.buyerMessage?.trim() || null;

  const dispatches = context.suppliers.map((supplier) => {
    const dispatchId = randomUUID();
    const security = createRfqh3DispatchSecurity({
      dispatchId,
      rfqId: context.campaign.id,
      supplierId: supplier.id,
      attemptVersion: 1,
    });
    return { supplier, dispatchId, ...security };
  });

  const { error: launchError } = await supabase.rpc("rfqh3_launch_campaign", {
    p_rfq_id: context.campaign.id,
    p_due_at: dueAt,
    p_buyer_message: buyerMessage,
    p_dispatches: dispatches.map((dispatch) => ({
      dispatch_id: dispatch.dispatchId,
      supplier_id: dispatch.supplier.id,
      token_hash: dispatch.tokenHash,
      idempotency_key: dispatch.idempotencyKey,
    })),
  });

  if (launchError) {
    console.error("RFQH3 launch failed:", launchError.message);
    return {
      ok: false,
      error: launchError.message.includes("Scoped Network recipient is no longer eligible")
        ? "Un destinatario non è più idoneo. Torna alla selezione e verifica i recapiti prima di confermare."
        : launchError.message.includes("suppressed")
        ? "Uno o più indirizzi sono bloccati per bounce o complaint."
        : launchError.message.includes("limit reached")
          ? "Limite temporaneo di invio RFQ raggiunto. Riprova più tardi."
          : "Non è stato possibile avviare la RFQ.",
    };
  }

  const from =
    process.env.RFQ_EMAIL_FROM || "Smart Steel Sales <rfq@smartsteelsales.com>";
  let sentCount = 0;
  let failedCount = 0;

  for (const dispatch of dispatches) {
    const links = buildRfqh3RecipientLinks(dispatch.token);
    const email = buildRfqh3Email({
      buyerOrganizationName: context.organizationName,
      supplierName: dispatch.supplier.supplier_name,
      title: context.campaign.title,
      buyerMessage,
      dueAt,
      inviteUrl: links.inviteUrl,
      optOutUrl: links.optOutUrl,
      lines: context.lines,
    });

    try {
      const providerMessageId = await sendRfqh3Email({
        authorize: () => requireRfqh3DeliveryPreflight(supabase, dispatch.dispatchId, dispatch.supplier.supplier_email_normalized!, dispatch.idempotencyKey, "invite"),
        apiKey,
        from,
        replyTo: selectRfqc1ReplyToFromServer({
          buyerReplyTo: user.email ?? null,
          identity: {
            rfqId: context.campaign.id,
            dispatchId: dispatch.dispatchId,
            supplierId: dispatch.supplier.id,
            supplierEmail: dispatch.supplier.supplier_email_normalized!,
          },
        }),
        recipient: dispatch.supplier.supplier_email_normalized!,
        idempotencyKey: dispatch.idempotencyKey,
        headers: links.headers,
        ...email,
      });

      await supabase.rpc("rfqh3_mark_dispatch_result", {
        p_dispatch_id: dispatch.dispatchId,
        p_success: true,
        p_provider_message_id: providerMessageId,
        p_error: null,
      });
      sentCount += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Provider email error";
      await supabase.rpc("rfqh3_mark_dispatch_result", {
        p_dispatch_id: dispatch.dispatchId,
        p_success: false,
        p_provider_message_id: null,
        p_error: message,
      });
      failedCount += 1;
    }
  }

  revalidatePath("/marketplace/rfq-hub");
  revalidatePath("/marketplace/rfq-hub/" + context.campaign.id);

  if (sentCount > 0) {
    await trackServerProductEvent("rfq_dispatch_launch", {
      supplier_count: dispatches.length,
      sent_count: sentCount,
      failed_count: failedCount,
    });
  }

  return { ok: sentCount > 0, sentCount, failedCount };
}

export async function retryFailedBuyerRfq(
  rfqId: string,
): Promise<{ ok: boolean; sentCount?: number; failedCount?: number; error?: string }> {
  if (isProtectedReviewMode()) return { ok:false, error:"Trasmissione disattivata nella preview protetta." };
  const supabase = await createClient();
  const { data: authData } = await supabase.auth.getUser();
  const user = authData.user;

  if (!user) return { ok: false, error: "Accedi per riprovare gli invii." };
  const profileDenied = await officeWriteDenied("purchasing");
  if (profileDenied) return { ok: false, error: profileDenied };

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey || !process.env.RFQ_INVITE_SECRET) {
    return { ok: false, error: "Il canale email RFQ non è configurato." };
  }

  const context = await loadRfqh3EmailContext(supabase, rfqId.trim());
  if (!context) return { ok: false, error: "RFQ non trovata." };

  const { data: failed } = await supabase
    .from("buyer_rfq_dispatches")
    .select("id,supplier_id,attempt_count,status")
    .eq("rfq_id", context.campaign.id)
    .eq("status", "failed");

  const failedRows = failed ?? [];
  if (!failedRows.length) return { ok: false, error: "Non ci sono invii falliti da riprovare." };

  const supplierById = new Map(context.suppliers.map((supplier) => [supplier.id, supplier]));
  const from =
    process.env.RFQ_EMAIL_FROM || "Smart Steel Sales <rfq@smartsteelsales.com>";
  let sentCount = 0;
  let failedCount = 0;

  for (const dispatch of failedRows) {
    const supplier = supplierById.get(dispatch.supplier_id);
    if (!supplier?.supplier_email_normalized) {
      failedCount += 1;
      continue;
    }

    const version = Number(dispatch.attempt_count) + 1;
    const security = createRfqh3DispatchSecurity({
      dispatchId: dispatch.id,
      rfqId: context.campaign.id,
      supplierId: supplier.id,
      attemptVersion: version,
    });

    const { error: prepareError } = await supabase.rpc("rfqh3_prepare_retry", {
      p_dispatch_id: dispatch.id,
      p_token_hash: security.tokenHash,
      p_idempotency_key: security.idempotencyKey,
    });

    if (prepareError) {
      failedCount += 1;
      continue;
    }

    const retryLinks = buildRfqh3RecipientLinks(security.token);
    const email = buildRfqh3Email({
      buyerOrganizationName: context.organizationName,
      supplierName: supplier.supplier_name,
      title: context.campaign.title,
      buyerMessage: context.campaign.buyer_message,
      dueAt: context.campaign.due_at,
      inviteUrl: retryLinks.inviteUrl,
      optOutUrl: retryLinks.optOutUrl,
      lines: context.lines,
    });

    try {
      const providerMessageId = await sendRfqh3Email({
        authorize: () => requireRfqh3DeliveryPreflight(supabase, dispatch.id, supplier.supplier_email_normalized, security.idempotencyKey, "invite"),
        apiKey,
        from,
        replyTo: selectRfqc1ReplyToFromServer({
          buyerReplyTo: user.email ?? null,
          identity: {
            rfqId: context.campaign.id,
            dispatchId: dispatch.id,
            supplierId: supplier.id,
            supplierEmail: supplier.supplier_email_normalized,
          },
        }),
        recipient: supplier.supplier_email_normalized,
        idempotencyKey: security.idempotencyKey,
        headers: retryLinks.headers,
        ...email,
      });

      await supabase.rpc("rfqh3_mark_dispatch_result", {
        p_dispatch_id: dispatch.id,
        p_success: true,
        p_provider_message_id: providerMessageId,
        p_error: null,
      });
      sentCount += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Provider email error";
      await supabase.rpc("rfqh3_mark_dispatch_result", {
        p_dispatch_id: dispatch.id,
        p_success: false,
        p_provider_message_id: null,
        p_error: message,
      });
      failedCount += 1;
    }
  }

  revalidatePath("/marketplace/rfq-hub/" + context.campaign.id);
  return { ok: sentCount > 0, sentCount, failedCount };
}


export async function sendBuyerRfqReminders(
  rfqId: string,
): Promise<{
  ok: boolean;
  sentCount?: number;
  failedCount?: number;
  skippedCount?: number;
  error?: string;
}> {
  if (isProtectedReviewMode()) return { ok:false, error:"Trasmissione disattivata nella preview protetta." };
  const supabase = await createClient();
  const { data: authData } = await supabase.auth.getUser();
  const user = authData.user;

  if (!user) return { ok: false, error: "Accedi per inviare i promemoria." };
  const profileDenied = await officeWriteDenied("purchasing");
  if (profileDenied) return { ok: false, error: profileDenied };

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey || !process.env.RFQ_INVITE_SECRET) {
    return { ok: false, error: "Il canale email RFQ non è configurato." };
  }

  const context = await loadRfqh3EmailContext(supabase, rfqId.trim());
  if (!context) return { ok: false, error: "RFQ non trovata." };
  if (!["launched", "collecting"].includes(context.campaign.status)) {
    return { ok: false, error: "Questa RFQ non è aperta ai promemoria." };
  }

  const { data: dispatches, error: dispatchError } = await supabase
    .from("buyer_rfq_dispatches")
    .select("id,supplier_id,attempt_count,reminder_count,status")
    .eq("rfq_id", context.campaign.id)
    .order("created_at", { ascending: true });

  if (dispatchError) {
    console.error("RFQH3 reminder dispatch lookup failed:", dispatchError.message);
    return { ok: false, error: "Non è stato possibile preparare i promemoria." };
  }

  const supplierById = new Map(
    context.suppliers.map((supplier) => [supplier.id, supplier]),
  );
  const from =
    process.env.RFQ_EMAIL_FROM || "Smart Steel Sales <rfq@smartsteelsales.com>";

  let sentCount = 0;
  let failedCount = 0;
  let skippedCount = 0;

  for (const dispatch of dispatches ?? []) {
    const supplier = supplierById.get(dispatch.supplier_id);
    if (!supplier?.supplier_email_normalized) {
      skippedCount += 1;
      continue;
    }

    const reminderSequence = Number(dispatch.reminder_count) + 1;
    const idempotencyKey = createRfqh3ReminderIdempotencyKey(
      dispatch.id,
      reminderSequence,
    );

    const { data: prepared, error: prepareError } = await supabase.rpc(
      "rfqh3_prepare_reminder",
      {
        p_dispatch_id: dispatch.id,
        p_idempotency_key: idempotencyKey,
      },
    );

    if (prepareError) {
      skippedCount += 1;
      continue;
    }

    const preparedPayload =
      prepared && typeof prepared === "object" && !Array.isArray(prepared)
        ? (prepared as {
            attempt_count?: unknown;
            reminder_sequence?: unknown;
          })
        : null;

    const attemptVersion = Number(
      preparedPayload?.attempt_count ?? dispatch.attempt_count,
    );
    const preparedSequence = Number(
      preparedPayload?.reminder_sequence ?? reminderSequence,
    );

    if (!Number.isFinite(attemptVersion) || attemptVersion < 1) {
      skippedCount += 1;
      continue;
    }

    const security = createRfqh3DispatchSecurity({
      dispatchId: dispatch.id,
      rfqId: context.campaign.id,
      supplierId: supplier.id,
      attemptVersion,
    });

    const reminderLinks = buildRfqh3RecipientLinks(security.token);
    const email = buildRfqh3ReminderEmail({
      buyerOrganizationName: context.organizationName,
      supplierName: supplier.supplier_name,
      title: context.campaign.title,
      dueAt: context.campaign.due_at,
      inviteUrl: reminderLinks.inviteUrl,
      optOutUrl: reminderLinks.optOutUrl,
      reminderSequence: preparedSequence,
    });

    try {
      const providerMessageId = await sendRfqh3Email({
        authorize: () => requireRfqh3DeliveryPreflight(supabase, dispatch.id, supplier.supplier_email_normalized, idempotencyKey, "reminder"),
        apiKey,
        from,
        replyTo: selectRfqc1ReplyToFromServer({
          buyerReplyTo: user.email ?? null,
          identity: {
            rfqId: context.campaign.id,
            dispatchId: dispatch.id,
            supplierId: supplier.id,
            supplierEmail: supplier.supplier_email_normalized,
          },
        }),
        recipient: supplier.supplier_email_normalized,
        idempotencyKey,
        headers: reminderLinks.headers,
        ...email,
      });

      const { error: markError } = await supabase.rpc(
        "rfqh3_mark_reminder_result",
        {
          p_dispatch_id: dispatch.id,
          p_idempotency_key: idempotencyKey,
          p_success: true,
          p_provider_message_id: providerMessageId,
          p_error: null,
        },
      );

      if (markError) {
        console.error("RFQH3 reminder success ledger failed:", markError.message);
        failedCount += 1;
        continue;
      }

      sentCount += 1;
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Provider email error";

      await supabase.rpc("rfqh3_mark_reminder_result", {
        p_dispatch_id: dispatch.id,
        p_idempotency_key: idempotencyKey,
        p_success: false,
        p_provider_message_id: null,
        p_error: message,
      });
      failedCount += 1;
    }
  }

  revalidatePath("/marketplace/rfq-hub/" + context.campaign.id);

  return {
    ok: true,
    sentCount,
    failedCount,
    skippedCount,
  };
}
