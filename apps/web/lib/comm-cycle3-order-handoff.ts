const confirmedStatuses = ["confirmed","in_production","ready","shipped","delivered"];

export function hasConfirmedCustomerOrder(order: {rfq_id:string|null;status:string|null}) {
  return Boolean(order.rfq_id && order.status && confirmedStatuses.includes(order.status));
}

export function purchaseDraftLinkState(draft: {status:string;commercial_order_id:string|null}, orderId:string) {
  if (draft.status === "cancelled") return "unavailable";
  if (draft.commercial_order_id === orderId) return "linked";
  if (draft.commercial_order_id !== null) return "other";
  return draft.status === "draft" ? "linkable" : "unavailable";
}
