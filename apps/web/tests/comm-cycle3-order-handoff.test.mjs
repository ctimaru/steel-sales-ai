import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { hasConfirmedCustomerOrder, purchaseDraftLinkState } from "../lib/comm-cycle3-order-handoff.ts";

test("the order must reference an RFQ and be confirmed or later, not merely received",()=>{
  for (const status of ["confirmed","in_production","ready","shipped","delivered"])
    assert.equal(hasConfirmedCustomerOrder({rfq_id:"request",status}),true);
  for (const status of ["received","cancelled","draft",null])
    assert.equal(hasConfirmedCustomerOrder({rfq_id:"request",status}),false);
  assert.equal(hasConfirmedCustomerOrder({rfq_id:null,status:"confirmed"}),false);
});
test("only an unlinked draft is editable; existing and conflicting links are distinct",()=>{
  assert.equal(purchaseDraftLinkState({status:"draft",commercial_order_id:null},"a"),"linkable");
  assert.equal(purchaseDraftLinkState({status:"issued",commercial_order_id:"a"},"a"),"linked");
  assert.equal(purchaseDraftLinkState({status:"draft",commercial_order_id:"b"},"a"),"other");
  assert.equal(purchaseDraftLinkState({status:"issued",commercial_order_id:null},"a"),"unavailable");
  assert.equal(purchaseDraftLinkState({status:"cancelled",commercial_order_id:"a"},"a"),"unavailable");
});
test("the action reuses only the linking RPC and never issues, creates or sends a purchase order",()=>{
  const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
  const source=read("../app/(italian)/(workspace)/commercial/cycle3-order-actions.ts");
  assert.match(source,/hasConfirmedCustomerOrder\(order\)/);
  assert.match(source,/eq\("customer_rfq_id",order.rfq_id\)\.eq\("campaign_id",draft.rfq_id\)/);
  assert.match(source,/db\.rpc\("comm_cycle3_link_customer_order"/);
  const migration=read("../../../supabase/migrations/20261221091000_comm_cycle3_customer_procurement_link.sql");
  assert.match(migration,/return public\.rfqh7_link_commercial_order\(p_po_draft_id,p_order_id\)/);
  assert.match(migration,/create function public\.comm_cycle3_link_customer_order[^]*?language sql security invoker/);
  assert.doesNotMatch(migration,/create or replace function private\.rfqh7_link_commercial_order_impl/);
  assert.doesNotMatch(source,/rpc\("rfqh9_|\.insert\(|\.update\(|\.delete\(/);
});
