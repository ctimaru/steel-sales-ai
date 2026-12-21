/** Manual, internal registration only. No documents, outbound messages or product inference. */
export const SALES_RDO_NEW = "/commercial/nuova-rdo";
export const SALES_RDO_CHANNELS = { email: "Email", phone: "Telefono", other: "Altro" } as const;
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export const salesRdoUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

export function salesRdoInput(form: FormData) {
  const id = form.get("request_id"), companyId = form.get("company_id"), assignee = form.get("assignee"), channel = form.get("channel");
  const field = (name: string) => {
    const value = form.get(name);
    return typeof value === "string" ? value.trim() : "";
  };
  const title = field("title"), note = field("note");
  if (!salesRdoUuid(id) || !salesRdoUuid(companyId) || !(assignee === "" || salesRdoUuid(assignee)) ||
    typeof channel !== "string" || !Object.hasOwn(SALES_RDO_CHANNELS, channel) ||
    !title || title.length > 80 || !note || note.length > 2000) return null;
  return { id, companyId, assignee: assignee || null, title,
    notes: "Canale di ricezione: " + SALES_RDO_CHANNELS[channel as keyof typeof SALES_RDO_CHANNELS] + "\n\n" + note };
}

export function canChangeSalesRdoAssignee(input: {
  admin: boolean; actorId: string; assignedTo: string | null; nextAssignee: string | null;
}) {
  if (input.admin) return true;
  return (input.assignedTo === null && input.nextAssignee === input.actorId) ||
    (input.assignedTo === input.actorId && input.nextAssignee === null);
}
