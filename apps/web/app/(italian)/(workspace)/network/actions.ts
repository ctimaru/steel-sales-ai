"use server";

import { safeErrorMessage, toUserFacingIssue } from "@/lib/user-facing-error";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { recordPilotUsageEvent } from "@/app/(workspace)/telemetry/actions";
import { requireNetworkAccess } from "@/lib/network-access";
import { descriptionDecisionInput, isDescriptionFingerprint, parseDescriptionAssistantDecision, type DescriptionAssistantActionState } from "@/lib/company-description-assistant";
import { industrialDecisionInput, parseIndustrialDecision, type IndustrialActionState } from "@/lib/company-industrial-assistant";
import { companyInventoryInput, type CompanyInventorySaveResult } from "@/lib/company-inventory-workspace";
import { getManagedNetworkInventory } from "@/lib/network-stock";
import { parseStockCsvImport, stockCsvSignature } from "@/lib/ssp1d-stock-csv";
import { ssp1dStockImportPilotEnabled } from "@/lib/ssp1d-stock-import-pilot";
import { companyContactSaveMessage } from "@/lib/company-contact-publication";
import { createClient } from "@/lib/supabase/server";
import { requireWorkspaceAdmin, requireWorkspaceWriteRole } from "@/lib/workspace-context";

function textValue(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

export async function requestNetworkClaim(formData: FormData) {
  const context = await requireWorkspaceAdmin();
  const companyId = textValue(formData, "network_company_id");
  const note = textValue(formData, "note");
  const authorityConfirmed = textValue(formData, "authority_confirmed") === "true";

  if (!companyId) redirect("/network?error=Claim%20non%20valido");
  if (!authorityConfirmed) {
    redirect(
      "/network/" +
        companyId +
        "/claim?error=" +
        encodeURIComponent("Conferma di essere autorizzato a rappresentare l'azienda."),
    );
  }
  if (note.length > 2000) {
    redirect(
      "/network/" +
        companyId +
        "/claim?error=" +
        encodeURIComponent("La nota non può superare 2000 caratteri."),
    );
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("p3_6_request_company_claim", {
    p_network_company_id: companyId,
    p_organization_id: context.organizationId,
    p_note: note || "Requested from HP5 claim experience",
  });

  if (error) {
    redirect(
      "/network/" +
        companyId +
        "/claim?error=" +
        encodeURIComponent(safeErrorMessage(error, "Operazione Network non completata. Aggiorna la pagina e riprova.")),
    );
  }

  const result = (data ?? {}) as {
    proof_status?: string;
    proof_method?: string;
    shared_company_domain?: boolean;
  };

  const message =
    result.proof_status === "verified"
      ? "Richiesta inviata. Appartenenza all’azienda confermata tramite email aziendale; resta l’approvazione della piattaforma."
      : result.shared_company_domain
        ? "Richiesta inviata. Il dominio è condiviso da più società: la relazione con l’azienda sarà verificata."
        : "Richiesta inviata. La relazione con l’azienda sarà verificata prima di abilitare la gestione.";

  revalidatePath("/network/" + companyId);
  revalidatePath("/network/" + companyId + "/claim");
  revalidatePath("/network/manage");
  revalidatePath("/platform/company-claims");
  redirect(
    "/network/" +
      companyId +
      "/claim?message=" +
      encodeURIComponent(message),
  );
}

export async function updateManagedNetworkProfile(formData: FormData) {
  const context = await requireWorkspaceAdmin();
  const companyId = textValue(formData, "network_company_id");
  const expectedDescriptionHash = textValue(formData, "expected_description_hash");
  if (!companyId) redirect("/network/manage?error=Profilo%20non%20valido#overview");
  if (!isDescriptionFingerprint(expectedDescriptionHash)) {
    redirect(managedProfilePath("overview", "error", "Aggiorna la pagina prima di salvare la descrizione."));
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("company_ux2c1_update_overview", {
    p_organization_id: context.organizationId,
    p_network_company_id: companyId,
    p_expected_description_hash: expectedDescriptionHash,
    p_trading_name: textValue(formData, "trading_name") || null,
    p_website_url: textValue(formData, "website_url") || null,
    p_description: textValue(formData, "description") || null,
  });

  if (error) {
    if (error.code === "40001") {
      redirect(managedProfilePath("overview", "error", "La descrizione è stata aggiornata da un’altra sessione. Rileggi il testo attuale prima di salvare."));
    }
    redirect("/network/manage?error=" + encodeURIComponent(safeErrorMessage(error, "Operazione Network non completata. Aggiorna la pagina e riprova.")) + "#overview");
  }

  revalidateManagedProfile(companyId);
  redirect("/network/manage?message=Profilo%20Network%20aggiornato#overview");
}

export async function decideManagedCompanyDescription(
  _previous: DescriptionAssistantActionState,
  formData: FormData,
): Promise<DescriptionAssistantActionState> {
  const context = await requireWorkspaceAdmin();
  const input = descriptionDecisionInput(formData);
  if (!input) return { status: "error", message: "Controlla la descrizione: inserisci da 1 a 4.000 caratteri e riprova con un confronto aggiornato." };

  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("company_ux2c1_decide_description", {
      p_organization_id: context.organizationId,
      p_network_company_id: input.companyId,
      p_expected_proposal_hash: input.proposalHash,
      p_expected_description_hash: input.descriptionHash,
      p_action: input.decision,
      // Acceptance always takes the authoritative proposal from the database.
      p_description: input.description,
    });
    if (error?.message?.includes("company_ux2c1_overview_requires_review")) return {
      status: "error",
      message: "Prima di usare la proposta, rileggi e salva i dati dell’overview per allineare il profilo. Poi aggiorna il confronto; la bozza resta disponibile.",
    };
    if (error?.code === "40001") return {
      status: "stale",
      message: "La descrizione o la proposta è cambiata. Aggiorna il confronto prima di confermare; il testo in modifica rimane disponibile qui.",
    };
    if (error?.code === "42501") return {
      status: "error",
      message: "Non hai più l’autorizzazione per aggiornare questo profilo. Verifica l’accesso alla tua azienda.",
    };
    if (error) return { status: "error", message: "La decisione non è stata salvata. Riprova dopo aver aggiornato il confronto." };
    const result = parseDescriptionAssistantDecision(data);
    if (!result) return { status: "error", message: "Non è stato possibile confermare l’esito. Aggiorna il confronto per verificare la decisione registrata." };
    revalidateManagedProfile(input.companyId);
    return {
      status: result.decision,
      message: result.decision === "ignored"
        ? "Proposta ignorata. La descrizione aziendale rimane invariata."
        : result.decision === "edited"
          ? "Descrizione modificata e salvata come dichiarazione dell’azienda."
          : "Proposta salvata come descrizione dichiarata dall’azienda.",
      description: result.description,
      descriptionHash: result.descriptionHash,
      changed: result.changed,
    };
  } catch {
    return { status: "error", message: "Non è stato possibile confermare il salvataggio. La bozza è ancora disponibile: aggiorna il confronto prima di riprovare." };
  }
}

export async function decideManagedCompanyIndustrialData(
  _previous: IndustrialActionState,
  formData: FormData,
): Promise<IndustrialActionState> {
  const context = await requireWorkspaceAdmin();
  const input = industrialDecisionInput(formData);
  if (!input) return { status: "error", message: "Scegli la categoria e completa i campi richiesti prima di confermare. Puoi ignorare la proposta anche senza completarli." };

  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("company_ux2c2_decide_industrial", {
      p_organization_id: context.organizationId,
      p_network_company_id: input.companyId,
      p_expected_proposal_hash: input.proposalHash,
      p_expected_state_hash: input.stateHash,
      p_action: input.action,
      p_selection: input.selection,
    });
    if (error?.code === "40001" || error?.code === "40P01") return {
      status: "stale", contentKey: input.contentKey,
      message: "La ricerca o i dati del profilo sono cambiati. Aggiorna il confronto e rileggi la selezione prima di confermare; le tue scelte restano disponibili.",
    };
    if (error?.code === "42501") return {
      status: "error", contentKey: input.contentKey,
      message: "Non hai più l’autorizzazione per aggiornare questo profilo. Verifica l’accesso alla tua azienda.",
    };
    if (error) return {
      status: "error", contentKey: input.contentKey,
      message: "Il dato non è stato registrato. Aggiorna il confronto e verifica categoria, relazione e sede selezionate prima di riprovare.",
    };
    const result = parseIndustrialDecision(data);
    if (!result) return {
      status: "error", contentKey: input.contentKey,
      message: "Non è stato possibile confermare l’esito. Aggiorna il confronto per verificare la decisione registrata.",
    };
    revalidateManagedProfile(input.companyId);
    return {
      status: result.effect === "already_present" ? "already_present" : result.decision,
      contentKey: input.contentKey,
      message: result.decision === "ignored"
        ? "Proposta ignorata. I dati industriali del profilo rimangono invariati."
        : result.effect === "already_present"
          ? "Il dato è già presente nel profilo. È stata registrata la scelta senza modificare il dato esistente."
          : "Dato aggiunto al profilo come dichiarazione dell’azienda.",
      targetId: result.targetId, selection: input.selection, changed: result.changed, stateHash: result.stateHash,
    };
  } catch {
    return {
      status: "error", contentKey: input.contentKey,
      message: "Non è stato possibile confermare il salvataggio. Le tue scelte sono ancora disponibili: aggiorna il confronto prima di riprovare.",
    };
  }
}

function managedProfilePath(section: string, key: "message" | "error", value: string) {
  return "/network/manage?" + key + "=" + encodeURIComponent(value) + "#" + section;
}

function revalidateManagedProfile(companyId: string) {
  revalidatePath("/company/profile");
  revalidatePath("/network/manage");
  revalidatePath("/network/" + companyId);
  revalidatePath("/network");
}

export async function setManagedCompanyRole(formData: FormData) {
  await requireWorkspaceAdmin();
  const companyId = textValue(formData, "network_company_id");
  const roleKey = textValue(formData, "role_key");
  const enabled = textValue(formData, "enabled") !== "false";
  const isPrimary = textValue(formData, "is_primary") === "true";

  if (!companyId || !roleKey) redirect(managedProfilePath("positioning", "error", "Ruolo non valido."));

  const supabase = await createClient();
  const { error } = await supabase.rpc("p3_7b_set_role", {
    p_network_company_id: companyId,
    p_role_key: roleKey,
    p_enabled: enabled,
    p_is_primary: isPrimary,
  });

  if (error) redirect(managedProfilePath("positioning", "error", safeErrorMessage(error, "Operazione Network non completata. Aggiorna la pagina e riprova.")));
  revalidateManagedProfile(companyId);
  redirect(managedProfilePath("positioning", "message", enabled ? "Ruolo aziendale aggiornato." : "Ruolo rimosso."));
}

export async function setManagedCompanySubtype(formData: FormData) {
  await requireWorkspaceAdmin();
  const companyId = textValue(formData, "network_company_id");
  const subtypeKey = textValue(formData, "subtype_key");
  const enabled = textValue(formData, "enabled") !== "false";

  if (!companyId || !subtypeKey) redirect(managedProfilePath("positioning", "error", "Sottotipo non valido."));

  const supabase = await createClient();
  const { error } = await supabase.rpc("p3_7b_set_subtype", {
    p_network_company_id: companyId,
    p_subtype_key: subtypeKey,
    p_enabled: enabled,
  });

  if (error) redirect(managedProfilePath("positioning", "error", safeErrorMessage(error, "Operazione Network non completata. Aggiorna la pagina e riprova.")));
  revalidateManagedProfile(companyId);
  redirect(managedProfilePath("positioning", "message", enabled ? "Sottotipo aggiunto." : "Sottotipo rimosso."));
}

export async function setManagedCompanyProduct(formData: FormData) {
  await requireWorkspaceAdmin();
  const companyId = textValue(formData, "network_company_id");
  const productKey = textValue(formData, "product_key");
  const relationshipType = textValue(formData, "relationship_type");
  const facilityId = textValue(formData, "facility_id") || null;
  const enabled = textValue(formData, "enabled") !== "false";

  if (!companyId || !productKey || !relationshipType) {
    redirect(managedProfilePath("products", "error", "Relazione prodotto non valida."));
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("p3_7b_set_product", {
    p_network_company_id: companyId,
    p_product_key: productKey,
    p_relationship_type: relationshipType,
    p_facility_id: facilityId,
    p_enabled: enabled,
  });

  if (error) redirect(managedProfilePath("products", "error", safeErrorMessage(error, "Operazione Network non completata. Aggiorna la pagina e riprova.")));
  revalidateManagedProfile(companyId);
  redirect(managedProfilePath("products", "message", enabled ? "Prodotto aggiunto al profilo." : "Relazione prodotto rimossa."));
}

export async function setManagedProductStandardScope(formData: FormData) {
  await requireWorkspaceAdmin();
  const companyId = textValue(formData, "network_company_id");
  const companyProductId = textValue(formData, "company_product_id");
  const standardId = textValue(formData, "standard_id");
  const enabled = textValue(formData, "enabled") !== "false";

  if (!companyId || !companyProductId || !standardId) {
    redirect(managedProfilePath("products", "error", "Norma tecnica non valida."));
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("p3_7e_set_product_standard", {
    p_company_product_id: companyProductId,
    p_standard_id: standardId,
    p_enabled: enabled,
  });

  if (error) redirect(managedProfilePath("products", "error", safeErrorMessage(error, "Operazione Network non completata. Aggiorna la pagina e riprova.")));
  revalidateManagedProfile(companyId);
  redirect(
    managedProfilePath("products", "message",
      enabled ? "Norma aggiunta allo scope tecnico." : "Norma rimossa dallo scope tecnico.",
    ),
  );
}

export async function setManagedProductGradeScope(formData: FormData) {
  await requireWorkspaceAdmin();
  const companyId = textValue(formData, "network_company_id");
  const companyProductId = textValue(formData, "company_product_id");
  let standardId = textValue(formData, "standard_id");
  let materialGradeId = textValue(formData, "material_grade_id");
  const combinedScope = textValue(formData, "grade_scope");
  const enabled = textValue(formData, "enabled") !== "false";

  if ((!standardId || !materialGradeId) && combinedScope.includes(":")) {
    [standardId, materialGradeId] = combinedScope.split(":", 2);
  }

  if (!companyId || !companyProductId || !standardId || !materialGradeId) {
    redirect(managedProfilePath("products", "error", "Grado materiale non valido."));
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("p3_7e_set_product_grade", {
    p_company_product_id: companyProductId,
    p_standard_id: standardId,
    p_material_grade_id: materialGradeId,
    p_enabled: enabled,
  });

  if (error) redirect(managedProfilePath("products", "error", safeErrorMessage(error, "Operazione Network non completata. Aggiorna la pagina e riprova.")));
  revalidateManagedProfile(companyId);
  redirect(
    managedProfilePath("products", "message",
      enabled ? "Grado aggiunto allo scope tecnico." : "Grado rimosso dallo scope tecnico.",
    ),
  );
}

export async function upsertManagedProductDimensionScope(formData: FormData) {
  await requireWorkspaceAdmin();
  const companyId = textValue(formData, "network_company_id");
  const companyProductId = textValue(formData, "company_product_id");
  const dimensionType = textValue(formData, "dimension_type");
  const minMm = Number(textValue(formData, "min_mm"));
  const maxMm = Number(textValue(formData, "max_mm"));

  if (
    !companyId ||
    !companyProductId ||
    !dimensionType ||
    !Number.isFinite(minMm) ||
    !Number.isFinite(maxMm) ||
    minMm <= 0 ||
    maxMm < minMm
  ) {
    redirect(managedProfilePath("products", "error", "Range dimensionale non valido."));
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("p3_7e_upsert_product_dimension", {
    p_company_product_id: companyProductId,
    p_dimension_type: dimensionType,
    p_min_mm: minMm,
    p_max_mm: maxMm,
  });

  if (error) redirect(managedProfilePath("products", "error", safeErrorMessage(error, "Operazione Network non completata. Aggiorna la pagina e riprova.")));
  revalidateManagedProfile(companyId);
  redirect(managedProfilePath("products", "message", "Range dimensionale aggiornato."));
}

export async function removeManagedProductDimensionScope(formData: FormData) {
  await requireWorkspaceAdmin();
  const companyId = textValue(formData, "network_company_id");
  const companyProductId = textValue(formData, "company_product_id");
  const dimensionType = textValue(formData, "dimension_type");

  if (!companyId || !companyProductId || !dimensionType) {
    redirect(managedProfilePath("products", "error", "Range dimensionale non valido."));
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("p3_7e_remove_product_dimension", {
    p_company_product_id: companyProductId,
    p_dimension_type: dimensionType,
  });

  if (error) redirect(managedProfilePath("products", "error", safeErrorMessage(error, "Operazione Network non completata. Aggiorna la pagina e riprova.")));
  revalidateManagedProfile(companyId);
  redirect(managedProfilePath("products", "message", "Range dimensionale rimosso."));
}

export async function upsertManagedFacility(formData: FormData) {
  await requireWorkspaceAdmin();
  const companyId = textValue(formData, "network_company_id");
  const facilityId = textValue(formData, "facility_id") || null;

  if (!companyId) redirect(managedProfilePath("facilities", "error", "Profilo non valido."));

  const payload = {
    name: textValue(formData, "name"),
    facility_type: textValue(formData, "facility_type"),
    address_line_1: textValue(formData, "address_line_1") || null,
    address_line_2: textValue(formData, "address_line_2") || null,
    postal_code: textValue(formData, "postal_code") || null,
    city: textValue(formData, "city") || null,
    region: textValue(formData, "region") || null,
    country_code: textValue(formData, "country_code").toUpperCase(),
    website_url: textValue(formData, "website_url") || null,
    publication_status: textValue(formData, "publication_status") || "published",
  };

  const supabase = await createClient();
  const { error } = await supabase.rpc("p3_7b_upsert_facility", {
    p_network_company_id: companyId,
    p_facility_id: facilityId,
    p_payload: payload,
  });

  if (error) redirect(managedProfilePath("facilities", "error", safeErrorMessage(error, "Operazione Network non completata. Aggiorna la pagina e riprova.")));
  revalidateManagedProfile(companyId);
  redirect(managedProfilePath("facilities", "message", facilityId ? "Sede aggiornata." : "Sede aggiunta al profilo."));
}

export async function archiveManagedFacility(formData: FormData) {
  await requireWorkspaceAdmin();
  const companyId = textValue(formData, "network_company_id");
  const facilityId = textValue(formData, "facility_id");
  if (!companyId || !facilityId) redirect(managedProfilePath("facilities", "error", "Sede non valida."));

  const supabase = await createClient();
  const { error } = await supabase.rpc("p3_7b_archive_facility", {
    p_network_company_id: companyId,
    p_facility_id: facilityId,
  });

  if (error) redirect(managedProfilePath("facilities", "error", safeErrorMessage(error, "Operazione Network non completata. Aggiorna la pagina e riprova.")));
  revalidateManagedProfile(companyId);
  redirect(managedProfilePath("facilities", "message", "Sede archiviata."));
}

export async function setManagedFacilityCapability(formData: FormData) {
  await requireWorkspaceAdmin();
  const companyId = textValue(formData, "network_company_id");
  const facilityId = textValue(formData, "facility_id");
  const capabilityKey = textValue(formData, "capability_key");
  const enabled = textValue(formData, "enabled") !== "false";

  if (!companyId || !facilityId || !capabilityKey) {
    redirect(managedProfilePath("facilities", "error", "Capability non valida."));
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("p3_7b_set_facility_capability", {
    p_network_company_id: companyId,
    p_facility_id: facilityId,
    p_capability_key: capabilityKey,
    p_enabled: enabled,
  });

  if (error) redirect(managedProfilePath("facilities", "error", safeErrorMessage(error, "Operazione Network non completata. Aggiorna la pagina e riprova.")));
  revalidateManagedProfile(companyId);
  redirect(managedProfilePath("facilities", "message", enabled ? "Capability aggiunta." : "Capability rimossa."));
}

export async function setManagedCompanyMarket(formData: FormData) {
  await requireWorkspaceAdmin();
  const companyId = textValue(formData, "network_company_id");
  const marketKey = textValue(formData, "market_key");
  const enabled = textValue(formData, "enabled") !== "false";

  if (!companyId || !marketKey) redirect(managedProfilePath("markets", "error", "Mercato non valido."));

  const supabase = await createClient();
  const { error } = await supabase.rpc("p3_7b_set_market", {
    p_network_company_id: companyId,
    p_market_key: marketKey,
    p_enabled: enabled,
  });

  if (error) redirect(managedProfilePath("markets", "error", safeErrorMessage(error, "Operazione Network non completata. Aggiorna la pagina e riprova.")));
  revalidateManagedProfile(companyId);
  redirect(managedProfilePath("markets", "message", enabled ? "Mercato aggiunto." : "Mercato rimosso."));
}

export async function upsertManagedCertification(formData: FormData) {
  await requireWorkspaceAdmin();
  const companyId = textValue(formData, "network_company_id");
  const certificationId = textValue(formData, "certification_id") || null;
  if (!companyId) redirect(managedProfilePath("certifications", "error", "Profilo non valido."));

  const payload = {
    certification_type_key: textValue(formData, "certification_type_key"),
    facility_id: textValue(formData, "facility_id") || null,
    issuer: textValue(formData, "issuer") || null,
    certificate_identifier: textValue(formData, "certificate_identifier") || null,
    valid_from: textValue(formData, "valid_from") || null,
    valid_to: textValue(formData, "valid_to") || null,
    scope_text: textValue(formData, "scope_text") || null,
    evidence_reference: textValue(formData, "evidence_reference") || null,
  };

  const supabase = await createClient();
  const { error } = await supabase.rpc("p3_7b_upsert_certification", {
    p_network_company_id: companyId,
    p_certification_id: certificationId,
    p_payload: payload,
  });

  if (error) redirect(managedProfilePath("certifications", "error", safeErrorMessage(error, "Operazione Network non completata. Aggiorna la pagina e riprova.")));
  revalidateManagedProfile(companyId);
  redirect(managedProfilePath("certifications", "message", certificationId ? "Certificazione aggiornata." : "Certificazione aggiunta."));
}

export async function removeManagedCertification(formData: FormData) {
  await requireWorkspaceAdmin();
  const companyId = textValue(formData, "network_company_id");
  const certificationId = textValue(formData, "certification_id");
  if (!companyId || !certificationId) {
    redirect(managedProfilePath("certifications", "error", "Certificazione non valida."));
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("p3_7b_remove_certification", {
    p_network_company_id: companyId,
    p_certification_id: certificationId,
  });

  if (error) redirect(managedProfilePath("certifications", "error", safeErrorMessage(error, "Operazione Network non completata. Aggiorna la pagina e riprova.")));
  revalidateManagedProfile(companyId);
  redirect(managedProfilePath("certifications", "message", "Certificazione rimossa."));
}


const COMPANY_LOGO_BUCKET = "network-company-media";
const COMPANY_LOGO_MAX_BYTES = 2 * 1024 * 1024;
const COMPANY_LOGO_MIME_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

export async function uploadManagedCompanyLogo(formData: FormData) {
  await requireWorkspaceAdmin();
  const companyId = textValue(formData, "network_company_id");
  const file = formData.get("logo");

  if (!companyId) redirect(managedProfilePath("overview", "error", "Profilo non valido."));
  if (!file || typeof file === "string" || file.size === 0) {
    redirect(managedProfilePath("overview", "error", "Seleziona un file immagine."));
  }
  if (!COMPANY_LOGO_MIME_TYPES.has(file.type)) {
    redirect(managedProfilePath("overview", "error", "Formato logo non supportato. Usa PNG, JPEG o WebP."));
  }
  if (file.size > COMPANY_LOGO_MAX_BYTES) {
    redirect(managedProfilePath("overview", "error", "Il logo non può superare 2 MB."));
  }

  const supabase = await createClient();
  const logoPath = companyId + "/logo";
  const bytes = await file.arrayBuffer();

  const { error: uploadError } = await supabase.storage
    .from(COMPANY_LOGO_BUCKET)
    .upload(logoPath, bytes, {
      contentType: file.type,
      upsert: true,
      cacheControl: "3600",
    });

  if (uploadError) {
    redirect(managedProfilePath("overview", "error", safeErrorMessage(uploadError, "Caricamento logo non completato. Riprova.")));
  }

  const { error: profileError } = await supabase.rpc("p3_7d_set_logo_path", {
    p_network_company_id: companyId,
    p_logo_path: logoPath,
  });

  if (profileError) {
    await supabase.storage.from(COMPANY_LOGO_BUCKET).remove([logoPath]);
    redirect(managedProfilePath("overview", "error", safeErrorMessage(profileError, "Aggiornamento profilo non completato. Aggiorna la pagina e riprova.")));
  }

  revalidateManagedProfile(companyId);
  redirect(managedProfilePath("overview", "message", "Logo aziendale aggiornato."));
}

export async function removeManagedCompanyLogo(formData: FormData) {
  await requireWorkspaceAdmin();
  const companyId = textValue(formData, "network_company_id");
  const logoPath = textValue(formData, "logo_path");

  if (!companyId) redirect(managedProfilePath("overview", "error", "Profilo non valido."));

  const supabase = await createClient();
  const { error: profileError } = await supabase.rpc("p3_7d_set_logo_path", {
    p_network_company_id: companyId,
    p_logo_path: null,
  });

  if (profileError) redirect(managedProfilePath("overview", "error", safeErrorMessage(profileError, "Aggiornamento profilo non completato. Aggiorna la pagina e riprova.")));

  if (logoPath) {
    const { error: removeError } = await supabase.storage
      .from(COMPANY_LOGO_BUCKET)
      .remove([logoPath]);

    if (removeError) {
      revalidateManagedProfile(companyId);
      redirect(
        managedProfilePath("overview", "message",
          "Logo rimosso dal profilo. La pulizia del file storage richiede una verifica tecnica.",
        ),
      );
    }
  }

  revalidateManagedProfile(companyId);
  redirect(managedProfilePath("overview", "message", "Logo aziendale rimosso."));
}

export async function upsertManagedPublicContact(formData: FormData) {
  await requireWorkspaceAdmin();
  const companyId = textValue(formData, "network_company_id");
  const contactId = textValue(formData, "contact_id") || null;

  if (!companyId) redirect(managedProfilePath("contacts", "error", "Profilo non valido."));

  const payload = {
    contact_type: textValue(formData, "contact_type"),
    display_name: textValue(formData, "display_name") || null,
    email: textValue(formData, "email") || null,
    phone: textValue(formData, "phone") || null,
    website_url: textValue(formData, "website_url") || null,
    facility_id: textValue(formData, "facility_id") || null,
    publication_status: textValue(formData, "publication_status") || "published",
  };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("p3_7d_upsert_contact", {
    p_network_company_id: companyId,
    p_contact_id: contactId,
    p_payload: payload,
  });

  if (error) redirect(managedProfilePath("contacts", "error", safeErrorMessage(error, "Operazione Network non completata. Aggiorna la pagina e riprova.")));

  revalidateManagedProfile(companyId);
  const message = companyContactSaveMessage(data, contactId);
  if (!message) redirect(managedProfilePath("contacts", "error", "Esito del salvataggio da verificare. Controlla i contatti aggiornati prima di riprovare."));
  redirect(
    managedProfilePath("contacts", "message",
      message,
    ),
  );
}

export async function archiveManagedPublicContact(formData: FormData) {
  await requireWorkspaceAdmin();
  const companyId = textValue(formData, "network_company_id");
  const contactId = textValue(formData, "contact_id");

  if (!companyId || !contactId) {
    redirect(managedProfilePath("contacts", "error", "Contatto pubblico non valido."));
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("p3_7d_archive_contact", {
    p_network_company_id: companyId,
    p_contact_id: contactId,
  });

  if (error) redirect(managedProfilePath("contacts", "error", safeErrorMessage(error, "Operazione Network non completata. Aggiorna la pagina e riprova.")));

  revalidateManagedProfile(companyId);
  redirect(managedProfilePath("contacts", "message", "Contatto pubblico archiviato."));
}

/** UX2.D.1: keep the editor open on validation or writer errors. Ownership is checked again in SQL. */
export async function saveCompanyInventory(formData: FormData): Promise<CompanyInventorySaveResult> {
  const context = await requireWorkspaceAdmin();
  const parsed = companyInventoryInput(formData);
  if (!parsed.ok) return { status: "error", message: parsed.message };
  const input = parsed.input;
  const unconfirmedMessage = "Non è stato possibile confermare il salvataggio. I dati restano nel modulo: verifica la lista aggiornata prima di riprovare.";
  try {
    const supabase = await createClient();
    const { error } = await supabase.rpc("netprofile_ux1b_upsert", {
      p_organization_id: context.organizationId,
      p_company_id: input.companyId,
      p_item_id: input.itemId,
      p_kind: input.kind,
      p_product_name: input.productName,
      p_standard: input.standard,
      p_grade: input.grade,
      p_dimensions: input.dimensions,
      p_quantity: input.quantity,
      p_unit: input.unit,
      p_location: input.location,
      p_available_on: input.availableOn,
      p_publication_status: input.publicationStatus,
    });
    if (error) {
      const issue = toUserFacingIssue(error, "Impossibile aggiornare la disponibilità. Verifica autorizzazioni e dati.");
      return { status: "error", message: issue.code === "temporary_unavailable" ? unconfirmedMessage : issue.message };
    }
    revalidateManagedProfile(input.companyId);
    return { status: "saved", message: input.publicationStatus === "published"
      ? "Disponibilità pubblicata nel Network."
      : input.publicationStatus === "archived" ? "Disponibilità archiviata." : "Bozza privata salvata." };
  } catch {
    return {
      status: "error",
      message: unconfirmedMessage,
    };
  }
}

export type StockCsvImportPilotResult = {
  status: "saved" | "error" | "partial";
  message: string;
  imported: number;
  skipped: number;
};

/**
 * SSP1.D.1 controlled Stock+ pilot. Reuses the existing owner guard and
 * authorized per-item RPC; each row is private (draft). No bulk publication,
 * no paid entitlements and no new grants. Individual writes are NOT atomic:
 * errors stop the batch and report the count already confirmed.
 */
export async function importStockPilotCsv(companyId: string, csv: string): Promise<StockCsvImportPilotResult> {
  const context = await requireWorkspaceAdmin();
  const fail = (message: string): StockCsvImportPilotResult => ({
    status: "error", message, imported: 0, skipped: 0,
  });

  if (!ssp1dStockImportPilotEnabled(context.organizationId)) {
    return fail("L'importazione guidata è riservata alle aziende abilitate al pilota.");
  }
  const parsed = parseStockCsvImport(csv, companyId);
  if (!parsed.ok) return fail(parsed.message);

  // The reader is claim-gated and returns only the managed company's rows.
  const current = await getManagedNetworkInventory(context.organizationId, companyId);
  if (!current.ready) return fail("Impossibile verificare il magazzino aziendale. Nessuna riga importata.");
  // A 100-row view can be truncated; never claim it contains the complete key set.
  if (current.items.length >= 100) {
    return fail("Il magazzino supera la vista del pilota (100 righe). Usa l'editor manuale, senza importare duplicati.");
  }
  const existing = new Set(current.items.map((row) => stockCsvSignature({
    kind: row.kind,
    productName: row.product_name,
    standard: row.standard,
    grade: row.grade,
    dimensions: row.dimensions,
    unit: row.unit,
    location: row.location,
    availableOn: row.available_on,
  })));
  const newRows = parsed.rows.filter(({ signature }) => !existing.has(signature)).length;
  if (current.items.length + newRows > 100) {
    return fail("Il lotto supera la vista di 100 posizioni gestite: riduci il CSV prima di importare.");
  }
  const supabase = await createClient();
  let imported = 0;
  let skipped = 0;
  for (const { input, signature } of parsed.rows) {
    if (existing.has(signature)) {
      skipped++;
      continue;
    }
    try {
      const { error } = await supabase.rpc("netprofile_ux1b_upsert", {
        p_organization_id: context.organizationId,
        p_company_id: input.companyId,
        p_item_id: null,
        p_kind: input.kind,
        p_product_name: input.productName,
        p_standard: input.standard,
        p_grade: input.grade,
        p_dimensions: input.dimensions,
        p_quantity: input.quantity,
        p_unit: input.unit,
        p_location: input.location,
        p_available_on: input.availableOn,
        p_publication_status: "draft",
      });
      if (error) {
        if (imported) revalidateManagedProfile(companyId);
        return {
          status: imported ? "partial" : "error",
          imported, skipped,
          message: "Importazione interrotta alla riga " + (imported + skipped + 2) +
            ". Confermate " + imported + " nuove bozze. Verifica l'elenco aggiornato prima di riprovare il file: il salvataggio non è atomico.",
        };
      }
    } catch {
      if (imported) revalidateManagedProfile(companyId);
      return {
        status: imported ? "partial" : "error", imported, skipped,
        message: "Connessione interrotta: " + imported +
          " salvataggi confermati, ma l'ultima richiesta potrebbe essere arrivata. Verifica l'elenco prima di ripetere l'importazione.",
      };
    }
    imported++;
    existing.add(signature);
  }
  if (imported) revalidateManagedProfile(companyId);
  return {
    status: "saved", imported, skipped,
    message: "CSV elaborato: " + imported + " nuove bozze private, " + skipped +
      " posizioni già presenti ignorate. Nessuna disponibilità è stata pubblicata.",
  };
}

/** Legacy redirect entry point shares the same validation, context and SQL writer. */
export async function saveManagedNetworkInventory(formData: FormData) {
  const result = await saveCompanyInventory(formData);
  redirect(managedProfilePath("stock", result.status === "saved" ? "message" : "error", result.message));
}

async function activeOrganizationId() {
  await requireWorkspaceWriteRole();
  await requireNetworkAccess();
  const supabase = await createClient();
  const { data: authData } = await supabase.auth.getUser();
  const userId = authData.user?.id;
  if (!userId) redirect("/login");

  const { data: memberships, error } = await supabase
    .from("organization_memberships")
    .select("organization_id,is_default,status")
    .eq("user_id", userId)
    .eq("status", "active");

  if (error) throw new Error("network_context_unavailable");
  const membership = memberships?.find((row) => row.is_default) ?? memberships?.[0];
  if (!membership) redirect("/network?error=Nessuna%20organization%20attiva");

  return { supabase, userId, organizationId: membership.organization_id };
}

function safeNetworkReturnPath(formData: FormData, fallback: string) {
  const requested = textValue(formData, "return_to");
  if (!requested || !requested.startsWith("/network") || requested.startsWith("//")) {
    return fallback;
  }
  return requested;
}

function withNetworkFlash(path: string, key: "message" | "error", value: string) {
  const url = new URL(path, "https://smartsteelsales.local");
  url.searchParams.set(key, value);
  return url.pathname + url.search + url.hash;
}

export async function saveNetworkCompany(formData: FormData) {
  const companyId = textValue(formData, "network_company_id");
  if (!companyId) redirect("/network?error=Azienda%20non%20valida");
  const returnTo = safeNetworkReturnPath(formData, "/network/" + companyId);

  const { supabase, userId, organizationId } = await activeOrganizationId();
  const { error } = await supabase.from("network_saved_companies").upsert(
    {
      organization_id: organizationId,
      user_id: userId,
      network_company_id: companyId,
    },
    { onConflict: "organization_id,user_id,network_company_id", ignoreDuplicates: true },
  );

  if (error) {
    redirect(withNetworkFlash(returnTo, "error", safeErrorMessage(error, "Operazione Network non completata. Aggiorna la pagina e riprova.")));
  }

  await recordPilotUsageEvent({
    eventName: "network_saved_created",
    entityType: "network_company",
    entityId: companyId,
    metadata: { surface: returnTo.startsWith("/network?") || returnTo === "/network" ? "network_directory" : "network_company_profile" },
  });
  revalidatePath("/network");
  revalidatePath("/network/" + companyId);
  revalidatePath("/network/saved");
  redirect(withNetworkFlash(returnTo, "message", "Azienda salvata"));
}

export async function removeSavedNetworkCompany(formData: FormData) {
  const companyId = textValue(formData, "network_company_id");
  if (!companyId) redirect("/network/saved?error=Azienda%20non%20valida");
  const returnTo = safeNetworkReturnPath(formData, "/network/saved");

  const { supabase, userId, organizationId } = await activeOrganizationId();
  const { error } = await supabase
    .from("network_saved_companies")
    .delete()
    .eq("organization_id", organizationId)
    .eq("user_id", userId)
    .eq("network_company_id", companyId);

  if (error) {
    redirect(withNetworkFlash(returnTo, "error", safeErrorMessage(error, "Operazione Network non completata. Aggiorna la pagina e riprova.")));
  }

  await recordPilotUsageEvent({
    eventName: "network_saved_removed",
    entityType: "network_company",
    entityId: companyId,
    metadata: { surface: returnTo.startsWith("/network?") || returnTo === "/network" ? "network_directory" : "network_saved_companies" },
  });
  revalidatePath("/network");
  revalidatePath("/network/" + companyId);
  revalidatePath("/network/saved");
  redirect(withNetworkFlash(returnTo, "message", "Azienda rimossa dai salvati"));
}


export async function submitNetworkInquiry(formData: FormData) {
  await requireWorkspaceWriteRole();
  await requireNetworkAccess();
  const companyId = textValue(formData, "network_company_id");
  const organizationId = textValue(formData, "organization_id");
  const subject = textValue(formData, "subject");
  const body = textValue(formData, "body");

  if (!companyId || !organizationId) {
    redirect("/network?error=Inquiry%20non%20valida");
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("p4_submit_inquiry", {
    p_sender_organization_id: organizationId,
    p_recipient_network_company_id: companyId,
    p_subject: subject,
    p_body: body,
  });

  if (error) {
    redirect("/network/" + companyId + "/inquiry?error=" + encodeURIComponent(safeErrorMessage(error, "Operazione Network non completata. Aggiorna la pagina e riprova.")));
  }

  await recordPilotUsageEvent({
    eventName: "network_inquiry_submitted",
    entityType: "network_company",
    entityId: companyId,
    metadata: { surface: "network_inquiry_compose" },
  });
  revalidatePath("/network/inquiries");
  redirect("/network/inquiries?box=sent&message=Inquiry%20inviata");
}

export async function transitionNetworkInquiry(formData: FormData) {
  await requireWorkspaceWriteRole();
  await requireNetworkAccess();
  const inquiryId = textValue(formData, "inquiry_id");
  const organizationId = textValue(formData, "organization_id");
  const newStatus = textValue(formData, "new_status");
  const box = textValue(formData, "box") === "sent" ? "sent" : "received";

  if (!inquiryId || !organizationId || !newStatus) {
    redirect("/network/inquiries?error=Transizione%20non%20valida");
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("p4_transition_inquiry", {
    p_inquiry_id: inquiryId,
    p_actor_organization_id: organizationId,
    p_new_status: newStatus,
  });

  if (error) {
    redirect("/network/inquiries?box=" + box + "&error=" + encodeURIComponent(safeErrorMessage(error, "Operazione Network non completata. Aggiorna la pagina e riprova.")));
  }

  await recordPilotUsageEvent({
    eventName: "network_inquiry_state_changed",
    entityType: "network_inquiry",
    entityId: inquiryId,
    metadata: { surface: "network_inquiries" },
  });
  revalidatePath("/network/inquiries");
  redirect("/network/inquiries?box=" + box + "&message=Stato%20inquiry%20aggiornato");
}

export async function reportNetworkInquiry(formData: FormData) {
  await requireWorkspaceWriteRole();
  await requireNetworkAccess();
  const inquiryId = textValue(formData, "inquiry_id");
  const organizationId = textValue(formData, "organization_id");
  const reason = textValue(formData, "reason");
  const details = textValue(formData, "details");
  const box = textValue(formData, "box") === "sent" ? "sent" : "received";

  const supabase = await createClient();
  const { error } = await supabase.rpc("p4_report_inquiry", {
    p_inquiry_id: inquiryId,
    p_reporter_organization_id: organizationId,
    p_reason: reason,
    p_details: details || null,
  });

  if (error) {
    redirect("/network/inquiries?box=" + box + "&error=" + encodeURIComponent(safeErrorMessage(error, "Operazione Network non completata. Aggiorna la pagina e riprova.")));
  }

  redirect("/network/inquiries?box=" + box + "&message=Segnalazione%20inviata");
}

export async function setInquiryPreferences(formData: FormData) {
  await requireWorkspaceAdmin();
  const organizationId = textValue(formData, "organization_id");
  const enabled = textValue(formData, "inquiries_enabled") === "true";

  const supabase = await createClient();
  const { error } = await supabase.rpc("p4_set_inquiry_preferences", {
    p_organization_id: organizationId,
    p_inquiries_enabled: enabled,
  });

  if (error) {
    redirect("/network/manage?error=" + encodeURIComponent(safeErrorMessage(error, "Operazione Network non completata. Aggiorna la pagina e riprova.")) + "#inquiries");
  }

  revalidatePath("/network/manage");
  redirect("/network/manage?message=Preferenze%20inquiry%20aggiornate#inquiries");
}

export async function blockInquirySenderOrganization(formData: FormData) {
  await requireWorkspaceWriteRole();
  await requireNetworkAccess();
  const blockingOrganizationId = textValue(formData, "blocking_organization_id");
  const blockedOrganizationId = textValue(formData, "blocked_organization_id");

  const supabase = await createClient();
  const { error } = await supabase.rpc("p4_block_organization", {
    p_blocking_organization_id: blockingOrganizationId,
    p_blocked_organization_id: blockedOrganizationId,
  });

  if (error) {
    redirect("/network/inquiries?box=received&error=" + encodeURIComponent(safeErrorMessage(error, "Operazione Network non completata. Aggiorna la pagina e riprova.")));
  }

  redirect("/network/inquiries?box=received&message=Organizzazione%20bloccata");
}


export async function followNetworkCompany(formData: FormData) {
  const companyId = textValue(formData, "network_company_id");
  if (!companyId) redirect("/network?error=Azienda%20non%20valida");
  const returnTo = safeNetworkReturnPath(formData, "/network/" + companyId);

  const { supabase, organizationId } = await activeOrganizationId();
  const { error } = await supabase.rpc("p4_follow_company", {
    p_organization_id: organizationId,
    p_network_company_id: companyId,
  });

  if (error) {
    redirect(withNetworkFlash(returnTo, "error", safeErrorMessage(error, "Operazione Network non completata. Aggiorna la pagina e riprova.")));
  }

  await recordPilotUsageEvent({
    eventName: "network_follow_created",
    entityType: "network_company",
    entityId: companyId,
    metadata: { surface: returnTo.startsWith("/network?") || returnTo === "/network" ? "network_directory" : "network_company_profile" },
  });
  revalidatePath("/network");
  revalidatePath("/network/" + companyId);
  revalidatePath("/network/following");
  revalidatePath("/network/activity");
  redirect(withNetworkFlash(returnTo, "message", "Azienda seguita"));
}

export async function unfollowNetworkCompany(formData: FormData) {
  const companyId = textValue(formData, "network_company_id");
  if (!companyId) redirect("/network/following?error=Azienda%20non%20valida");
  const returnTo = safeNetworkReturnPath(formData, "/network/following");

  const { supabase, organizationId } = await activeOrganizationId();
  const { error } = await supabase.rpc("p4_unfollow_company", {
    p_organization_id: organizationId,
    p_network_company_id: companyId,
  });

  if (error) {
    redirect(withNetworkFlash(returnTo, "error", safeErrorMessage(error, "Operazione Network non completata. Aggiorna la pagina e riprova.")));
  }

  await recordPilotUsageEvent({
    eventName: "network_follow_removed",
    entityType: "network_company",
    entityId: companyId,
    metadata: { surface: returnTo.startsWith("/network?") || returnTo === "/network" ? "network_directory" : "network_following" },
  });
  revalidatePath("/network");
  revalidatePath("/network/" + companyId);
  revalidatePath("/network/following");
  revalidatePath("/network/activity");
  redirect(withNetworkFlash(returnTo, "message", "Follow rimosso"));
}

export async function markNetworkActivityRead(formData: FormData) {
  const activityEventId = textValue(formData, "activity_event_id");
  const companyId = textValue(formData, "network_company_id");
  if (!activityEventId) redirect("/network/activity?error=Activity%20non%20valida");

  const { supabase, organizationId } = await activeOrganizationId();
  const { error } = await supabase.rpc("p4_mark_activity_read", {
    p_organization_id: organizationId,
    p_activity_event_id: activityEventId,
  });

  if (error) {
    redirect("/network/activity?error=" + encodeURIComponent(safeErrorMessage(error, "Operazione Network non completata. Aggiorna la pagina e riprova.")));
  }

  revalidatePath("/network/activity");
  if (companyId) {
    await recordPilotUsageEvent({
      eventName: "network_activity_item_opened",
      entityType: "network_company",
      entityId: companyId,
      metadata: { surface: "network_activity" },
    });
    redirect("/network/" + companyId);
  }
  redirect("/network/activity");
}

export async function markAllNetworkActivityRead() {
  const { supabase, organizationId } = await activeOrganizationId();
  const { error } = await supabase.rpc("p4_mark_all_activity_read", {
    p_organization_id: organizationId,
  });

  if (error) {
    redirect("/network/activity?error=" + encodeURIComponent(safeErrorMessage(error, "Operazione Network non completata. Aggiorna la pagina e riprova.")));
  }

  revalidatePath("/network/activity");
  redirect("/network/activity?message=Activity%20segnate%20come%20lette");
}

/** NET-CONNECT1. A commercial connection is a consent-based, purpose-tagged
 * private request; it does not imply supplier qualification or a follow.
 */
export async function submitNetworkConnection(formData: FormData) {
  const context=await requireWorkspaceWriteRole();
  const companyId=textValue(formData,"network_company_id");
  const purpose=textValue(formData,"purpose");
  const message=textValue(formData,"message");
  // NET-CONN2: purchase requests go through the RFQ Hub only.
  const allowed=["offer_products_services","collaboration"];
  if(!/^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i.test(companyId))
    redirect("/network?error="+encodeURIComponent("Azienda non valida."));
  if(!allowed.includes(purpose)||message.length<30||message.length>2000)
    redirect("/network/"+companyId+"/connect?error="+encodeURIComponent("Seleziona uno scopo e descrivi la proposta (30–2000 caratteri)."));
  const supabase=await createClient();
  const {error}=await supabase.rpc("netconnect1_submit",{
   p_sender_organization_id:context.organizationId,
   p_recipient_network_company_id:companyId,
   p_purpose:purpose,p_message:message,
  });
  if(error)redirect("/network/"+companyId+"/connect?error="+encodeURIComponent(
    safeErrorMessage(error,"Richiesta non inviata. Verifica che l'azienda sia attiva e riprova.")));
  revalidatePath("/network/connections");
  revalidatePath("/network/start");
  revalidatePath("/network");
  revalidatePath("/network/"+companyId);
  redirect("/network/connections?box=sent&message="+encodeURIComponent("Richiesta di connessione inviata. In attesa della risposta dell'azienda."));
}

export async function decideNetworkConnection(formData: FormData) {
  const context=await requireWorkspaceWriteRole();
  const requestId=textValue(formData,"request_id");
  const decision=textValue(formData,"decision");
  const box=decision==="withdrawn"?"sent":decision==="accepted"?"connected":"received";
  if(!/^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i.test(requestId)||
    !["accepted","declined","withdrawn"].includes(decision))
    redirect("/network/connections?error="+encodeURIComponent("Azione non valida."));
  const supabase=await createClient();
  const {error}=await supabase.rpc("netconnect1_decide",{
   p_request_id:requestId,p_actor_organization_id:context.organizationId,p_decision:decision
  });
  if(error)redirect("/network/connections?box="+box+"&error="+encodeURIComponent(
    safeErrorMessage(error,"Impossibile aggiornare la richiesta.")));
  revalidatePath("/network/connections");
  revalidatePath("/network/start");
  revalidatePath("/network");
  redirect("/network/connections?box="+box+"&message="+encodeURIComponent(
   decision==="accepted"?"Connessione accettata. Potete iniziare a collaborare.":
   decision==="declined"?"Richiesta rifiutata.":"Richiesta ritirata."));
}
